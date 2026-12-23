# NIÚMI 3.0 — matriz de validación de Firestore Rules

Estas pruebas deben ejecutarse con Firebase Emulator Suite o en un proyecto de pruebas antes de producción. No se han ejecutado todavía en esta entrega.

| Actor | Operación | Resultado esperado |
|---|---|---|
| Miembro A verificado y activo | Leer `users/A/records` | Permitido
| Miembro A verificado y activo | Leer/escribir `users/A/preferences` y `users/A/devices` | Permitido
| Miembro A verificado y activo | Eliminar `users/A/consents/fitoIA` | Denegado |
| Miembro A verificado y activo | Crear/actualizar `users/A/consents/fitoIA` con `enabled=true` | Permitido |
| Miembro A verificado y activo | Revocar consentimiento con `enabled=false` | Permitido |
| Miembro A verificado y activo | Leer `users/B/consents/fitoIA` | Denegado |
| Miembro A verificado y activo | Leer/escribir `users/B/records` | Denegado |
| Administrador verificado y activo | Listar `groups/niumioax-main/members` | Permitido |
| Administrador verificado y activo | Leer `users/B/records` o `users/B/consents/fitoIA` | Denegado
| Administrador verificado y activo | Leer `users/B/preferences` o `users/B/devices` | Denegado |
| Administrador verificado y activo | Crear invitación pendiente con token hexadecimal de 64 caracteres, correo válido y fechas Timestamp | Permitido |
| Administrador verificado y activo | Crear invitación con ID que no tenga 64 caracteres hexadecimales | Denegado |
| Administrador verificado y activo | Crear invitación con correo mal formado o fechas que no sean Timestamp | Denegado |
| Administrador verificado y activo | Crear invitación con caducidad superior a 8 días | Denegado |
| Invitado con correo coincidente y verificado | Leer su invitación pendiente | Permitido |
| Invitado con correo distinto | Leer invitación de otra persona | Denegado |
| Invitado con correo no verificado | Leer/aceptar invitación | Denegado |
| Invitado correcto | Aceptar invitación y crear membresía en una sola transacción, vinculando `invitedBy` al `createdBy` de la invitación | Permitido |
| Invitado correcto | Crear membresía con campos adicionales o `invitedBy` falsificado | Denegado |
| Invitado correcto | Reutilizar token ya aceptado o usarlo para reactivarse tras revocación | Denegado |
| Invitado correcto | Aceptar invitación caducada | Denegado |
| Miembro revocado | Leer/escribir `users/{uid}/records` y preferencias | Denegado |
| Miembro revocado | Leer su propio consentimiento de Fito y cambiarlo a `enabled=false` | Permitido |
| Miembro revocado | Crear/actualizar consentimiento con `enabled=true` | Denegado |
| Miembro revocado | Cambiar su consentimiento de Fito a `enabled=true` | Denegado |
| Miembro revocado con nueva invitación | Reactivar su propio UID en transacción de aceptación | Permitido |
| Usuario sin membresía | Leer/escribir datos personales en Firestore | Denegado |
| Cualquier usuario | Leer rutas no declaradas | Denegado |

## Casos transaccionales y de sesión

1. Aceptación válida: actualizar invitación `pending → accepted` y crear/actualizar la membresía `revoked → active` en la misma transacción.
2. Aceptación parcial: intentar actualizar solo la invitación o solo la membresía; debe fallar.
3. Carrera de dos dispositivos: ambos intentan aceptar el mismo token; solo una transacción debe completar.
4. Revocación durante sesión: revocar la membresía y repetir lectura de registros; debe fallar en la siguiente operación. La app debe detectar el cambio por el listener de membresía y detener la sincronización.
5. Cambio de cuenta en el mismo navegador: confirmar que los datos locales vinculados a UID A se ocultan al iniciar sesión con UID B y que no se exportan ni sincronizan para UID B.
6. Primera vinculación: con datos locales sin `_accountUid`, confirmar que la app solicita permiso explícito antes de asociarlos a la cuenta.
7. Acceso administrativo: confirmar que el administrador ve correo/rol/estado de integrantes, pero no puede consultar documentos bajo `users/{otroUid}`.
8. Consentimiento Fito: con `enabled=false` o sin documento `consents/fitoIA`, el Worker debe rechazar la solicitud antes de leer perfil, preferencias, memoria o registros.
9. Consentimiento Fito: con `enabled=true`, el Worker solo debe recuperar documentos bajo el UID del token autenticado.


## Rutas explícitas

Las reglas de usuario se limitan intencionalmente a `records`, `preferences` y `devices`. El consentimiento `consents/fitoIA` tiene reglas propias. No se usa un comodín recursivo bajo `users/{uid}` porque se superpondría con el consentimiento y podría volver a permitir operaciones que su regla específica prohíbe.

## RANK — identidad pública por alias

| Actor | Operación | Resultado esperado |
|---|---|---|
| Miembro A verificado y activo | Leer/listar `rankAliases` | Permitido; solo alias, clave de alias y token opaco |
| Miembro A verificado y activo | Crear alias libre junto con su identidad privada en una transacción | Permitido |
| Miembro A verificado y activo | Registrar alias ya reservado por B | Denegado |
| Miembro A verificado y activo | Crear alias sin identidad privada correspondiente | Denegado |
| Miembro A verificado y activo | Cambiar alias propio creando el nuevo y retirando el anterior en una transacción | Permitido |
| Miembro A verificado y activo | Modificar o borrar directamente un alias público | Denegado |
| Miembro A verificado y activo | Leer identidad privada de otro UID | Denegado |
| Miembro A verificado y activo | Leer/listar identidades privadas de perfiles | Denegado salvo lectura individual propia |
| Usuario sin membresía o miembro revocado | Leer o escribir alias públicos o identidad RANK | Denegado |
| Cualquier usuario | Publicar email, UID, nombre real o campos extra en alias público | Denegado por esquema estricto |

El documento público `rankAliases/{aliasKey}` no contiene UID, correo ni identificador de perfil. La relación de propiedad queda en `users/{uid}/rankProfiles/{profileId}`, accesible solo al UID autenticado. La reserva, publicación y cambio de alias deben ejecutarse como una única transacción Firestore. La puntuación competitiva todavía no se escribe en esta colección ni se confía al cliente.


## Family Vault — contrato canónico de época (propuesta de integración)

Estado: **contrato de integración para revisión; no habilita sincronización ni despliegue**. Esta sección resuelve la nomenclatura entre el transporte numérico de `main` y el protocolo criptográfico de los borradores #238/#246. No declara implementada la integración.

### Identidad y secuencia

| Campo | Tipo | Semántica | Regla |
|---|---|---|---|
| `epoch` | entero positivo | Secuencia monotónica compatible con el ancla actual de Firestore | Debe ser igual a `epochSequence`; nunca retrocede ni salta más de uno |
| `epochSequence` | entero positivo | Secuencia autenticada incluida en el manifiesto | Debe ser igual a `epoch` en el sobre y en el head remoto |
| `epochId` | 256 bits hexadecimales | Identidad aleatoria e irrepetible de la generación | Debe coincidir con el manifiesto autenticado activo |
| `previousEpochId` | hex o null | Predecesora criptográfica | En génesis es null; al avanzar debe ser el epochId activo anterior |
| `vaultId` | string estable | Identidad de la bóveda raíz | Debe coincidir en manifiesto, sesión y head |
| `manifestFingerprint` | SHA-256 hex | Identidad del manifiesto autenticado | Se usa para compare-and-swap local y remoto; no sustituye su MAC |

**Decisión de compatibilidad:** `epoch` y `epochSequence` son dos nombres de la misma secuencia y deben ser idénticos. No son contadores independientes. `epochId` no se deriva del número: distingue criptográficamente cada generación, incluso si un dispositivo antiguo intenta reutilizar una secuencia.

### Sobre remoto v2

El protocolo canónico de una operación remota nueva incluye exactamente los campos de sobre v2 definidos por el codec de Family Vault: `application`, `schemaVersion`, `profileId`, `operationId`, `epoch`, `epochId`, `familyEncrypted`, `packet` y `createdAt`. El codec debe rechazar campos extra, secuencias inconsistentes, perfil incorrecto, epochId distinto del activo y cualquier paquete que no esté cifrado y ligado al perfil/operación.

La identidad del documento remoto debe incluir `epochId` además de perfil y operación. Una misma operación lógica bajo otra generación no reutiliza la identidad física de un documento de la generación anterior.

### Fronteras de aceptación

1. **Sesión:** autenticar el manifiesto con material no extraíble derivado de la DEK raíz; comprobar vaultId, fingerprint, secuencia y conjunto de perfiles.
2. **Outbox:** solo se publica una fila cuyo epoch y epochId coinciden con la sesión autenticada. Las filas anteriores quedan en cuarentena; no se reescriben como si fueran nuevas.
3. **Transporte:** validar el sobre v2 y su identidad física antes de aceptar el paquete.
4. **Inbox:** verificar epochId, secuencia y autenticador de operación antes de descifrar/aplicar. Una operación antigua o de otro perfil se rechaza.
5. **Commit local:** volver a comprobar fingerprint/epochId dentro de la misma transacción IndexedDB que aplica los datos, actualiza inbox y causal frontier. Si cambió la época, abortar todo el lote.
6. **Firestore:** el head es monotónico y se actualiza mediante compare-and-swap. Manifiesto y head se publican atómicamente; las operaciones deben coincidir con ambos campos de época. Reglas solo de forma no validan MAC: el cliente debe autenticar el manifiesto y la operación.

### Compatibilidad y migración

- Los sobres v1 con solo `epoch` no se reinterpretan como v2 ni se les inventa un `epochId` al leerlos.
- Antes de activar un head v2, cualquier documento v1 preexistente debe permanecer en cuarentena o ser migrado mediante un procedimiento explícito y autenticado. No se permite aceptar silenciosamente ambas generaciones.
- No desplegar estas reglas ni activar red hasta que los tests unitarios, de inbox, de restauración y Firestore Emulator cubran génesis, avance +1, salto, retroceso, fork, replay, documento v1, epochId obsoleto, cambio de perfil y carrera entre restore/commit.
- Los PR #238/#245/#246 son borradores de referencia; no son una base autorizada para producción. El PR #247 valida el contrato numérico anterior y no demuestra por sí solo la compatibilidad con v2.

### Criterios de salida

La integración solo puede considerarse completa cuando el mismo contrato se aplica en codec, sync engine/coordinator, inbox authentication, IndexedDB atomic commit, vector clocks, restore, Firestore rules y emulator tests; y cuando CI y el build de preview pasan en un PR actualizado contra el `main` vigente. No se considera suficiente que compile únicamente el codec o que pasen pruebas aisladas.
