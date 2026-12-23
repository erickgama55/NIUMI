# Family Vault — auditoría de brechas para integrar épocas v2

Estado: auditoría estática de `main` revisada contra el contrato propuesto en PR #248.
Alcance: documentación y planificación técnica. No habilita sincronización, no cambia reglas desplegadas y no autoriza producción.

## Resultado ejecutivo

El contrato v2 documentado en PR #248 **todavía no está implementado en `main`**. El código de transporte que existe en `main` es v1 y usa una época numérica sin identidad criptográfica de generación. La sincronización permanece deshabilitada y el coordinador no aplica operaciones remotas al dominio.

Por tanto, no debe describirse el sistema como sincronización E2EE v2 integrada. Los checks verdes del PR #248 validan los tests de su estado actual, no una implementación v2 completa.

## Evidencia inspeccionada en main

### 1. Transporte remoto

Archivo: `family-vault-remote-transport.mjs`

- `VERSION = 1`.
- El sobre exacto contiene `application`, `schemaVersion`, `profileId`, `operationId`, `epoch`, `familyEncrypted`, `packet` y `createdAt`.
- `assertEpoch` solo valida un entero positivo.
- `validateFamilyVaultRemoteEnvelope` puede comparar `expectedEpoch`, pero no valida `epochId`, `epochSequence`, `vaultId`, `previousEpochId` ni `manifestFingerprint`.
- `digestDocumentId` calcula la identidad con versión, perfil y operación; no incluye `epochId`.

Conclusión: el transporte actual no implementa el sobre v2 ni el aislamiento físico de identidades por generación.

### 2. Motor de sincronización

Archivo: `family-vault-sync-engine.mjs`

- Convierte las filas pendientes con `createFamilyVaultRemoteEnvelope(row)`; no pasa contexto autenticado de época.
- Valida documentos descargados con `validateFamilyVaultRemoteEnvelope(..., profileId)`; no pasa `expectedEpoch`.
- Hace create-if-absent y trata las diferencias de contenido como conflicto, pero no comprueba una identidad criptográfica de generación.
- El motor reporta que la integración de aplicación no está habilitada.

Conclusión: el motor no vincula todavía cada envío y recepción a un manifiesto autenticado y a un `epochId` activo.

### 3. Coordinador e inbox

Archivos: `family-vault-sync-coordinator.mjs`, `family-vault-inbox.mjs`

- El coordinador tiene `enabled: false` por defecto y declara `domainApplyIncluded: false`.
- El propio coordinador indica que la autenticación de inbox, decisión causal y commit de mutaciones de dominio no están conectados.
- El inbox valida el sobre v1 y guarda paquetes opacos; no recibe un contexto de época esperada ni autentica manifiestos.
- El contrato del inbox declara `domainApplyIncluded: false`.

Conclusión: el transporte no equivale a sincronización de dominio segura. La recepción no puede considerarse aplicación autenticada.

### 4. Reglas Firestore

Archivo: `firebase/firestore.rules`

- La ruta de operaciones requiere un ancla activa y compara el campo numérico `data.epoch` con `anchor.data.epoch`.
- Esa regla no autentica el MAC de un manifiesto ni puede probar por sí sola que el cliente conoce la clave raíz.
- La semántica de reglas actual es la del contrato numérico de `main`, no la del manifiesto/head v2 descrito en los borradores anteriores.

Conclusión: no se debe desplegar una variante v2 de reglas por separado ni asumir que el ancla numérica es equivalente al head criptográfico v2.

### 5. Dependencias de manifiesto

En la raíz de `main` no se encontraron los módulos `family-vault-manifest.mjs`, `family-vault-restore.mjs` ni `family-vault-codec.mjs` bajo esos nombres. La ausencia de esos nombres no demuestra que no existan equivalentes con otra ruta; sí confirma que no pueden importarse con esos paths sin una búsqueda de árbol más amplia.

## Secuencia de integración requerida

1. **Definir una única interfaz canónica** para sesión autenticada: `vaultId`, `epochId`, `epochSequence`, fingerprint autenticado y autenticador del manifiesto. Evitar duplicar contadores; `epoch` y `epochSequence` deben coincidir.
2. **Integrar el material criptográfico de época** desde el flujo de creación/desbloqueo de la bóveda. El material de clave debe permanecer no extraíble y no persistirse en claro.
3. **Versionar el transporte** de forma explícita. V1 no se debe reinterpretar como v2 ni recibir un `epochId` inventado. El ID físico v2 debe incluir `epochId`.
4. **Vincular el motor y el coordinador** a la sesión autenticada. Rechazar outbox de época anterior y validar cada documento entrante contra el head/manifiesto autenticado.
5. **Autenticar inbox antes de aplicar**. La verificación de MAC y de contexto debe ocurrir antes del descifrado/aplicación; el commit IndexedDB debe volver a comprobar la época dentro de la misma transacción que modifica dominio, inbox y causal frontier.
6. **Integrar restauración y causal clocks**. La restauración debe rotar la generación de forma verificable y evitar que filas, inbox o clocks antiguos se conviertan en operaciones activas de la generación nueva.
7. **Alinear reglas y pruebas de emulador** con el contrato exacto. Cubrir génesis, avance +1, salto, retroceso, fork, replay, V1 después del head v2, epochId obsoleto, cambio de perfil y carrera restore/commit.
8. **Mantener apagada la red** hasta que las pruebas anteriores y la revisión de seguridad pasen. El despliegue de reglas y la activación de sincronización son decisiones separadas y requieren autorización expresa.

## Criterio de aceptación

No declarar v2 integrado hasta que codec, sesión, transporte, motor, inbox, commit IndexedDB, causal frontier, restauración, reglas y emulador compartan el mismo contrato y CI lo valide desde una rama actualizada contra `main`.

## Límites de esta auditoría

Esta es una revisión estática de los módulos indicados en `main`; no sustituye una revisión completa de todas las rutas de la aplicación ni pruebas criptográficas independientes. No se hicieron escrituras en producción, despliegues de reglas, activación de red, cambios de facturación ni merges.
