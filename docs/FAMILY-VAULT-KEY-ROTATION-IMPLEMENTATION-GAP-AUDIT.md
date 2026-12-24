# Auditoría de bloqueos para rotación real de claves Family Vault

Fecha: 2026-12-24  
Rama auditada: `integration/family-vault-epoch-e2ee-firestore-v2`  
PR: #246 (draft; sin merge ni despliegue)

## Conclusión

La implementación actual tiene staging y cutover para registros, preferencias y outbox, y la restauración puede avanzar la época de la bóveda. **No existe todavía un protocolo de rotación DEK + claves de perfil**, ni un cutover que cubra todos los datos y estados necesarios. No se debe activar una rotación parcial.

Esta auditoría es documental. No cambia runtime, IndexedDB, reglas Firestore ni sincronización.

## Hallazgos confirmados

### 1. El cutover de datos no incluye inbox ni relojes causales

- `family-vault-cutover.mjs` prepara únicamente `records`, `preferences` y `outbox`.
- `family-vault-cutover-persistence.mjs` persiste y verifica únicamente esos tres conjuntos en `profileVaultRecords`, `profileVaultPreferences` y `profileVaultOutbox`.
- El inbox vive aparte en `profileVaultInbox`; sus cursores se guardan en `vaultMeta` con clave por perfil (`familyVaultInboxCursor:<profileId>`).
- Los relojes viven en `profileVaultClocks` y sus claves están namespaced por época cuando se proporciona `epochId`.

`FamilyVaultRuntime.activateRestore()` conserva inbox y relojes antiguos y reporta su número como `quarantinedCausalRows` al avanzar época. No los migra, no los marca con un estado durable de cuarentena y no define su eliminación o retención. La autenticación posterior rechaza las operaciones cuyo `epochId` no coincide, pero la fila permanece en el almacén.

**Requisito para rotación:** inventariar y procesar inbox, cursores, relojes y cualquier estado causal en el mismo protocolo de migración. Cada elemento debe quedar migrado, explícitamente archivado/cuarentenado o eliminado tras una decisión autenticada. No copiarlo a la nueva generación por defecto.

### 2. El cursor remoto no está aislado por época

`firestore-family-vault-remote-adapter.mjs` consulta todas las operaciones del perfil, ordenadas por `createdAt` y document ID. El query no filtra por `epochId` ni `epochSequence`.

`family-vault-remote-transport.mjs` valida cada documento contra la época activa. El motor falla cerrado ante una fila antigua o sin época y no confirma el cursor de esa página. Esto evita saltarse silenciosamente una operación, pero significa que una página que contenga operaciones de épocas anteriores puede detener el escaneo de la época nueva repetidamente.

Los cursores locales están identificados por perfil, no por época. El cursor tampoco representa un checkpoint validado de una generación concreta.

**Requisito para rotación:** introducir un espacio de transporte/checkpoint por época (preferentemente una ruta remota por generación, o una consulta filtrada y validada por `epochId` + `epochSequence`, con índices/reglas correspondientes). Un cursor de época anterior nunca debe reutilizarse como cursor de la nueva. Las operaciones antiguas necesitan un protocolo histórico autenticado o un archivo separado; no se deben ignorar usando metadatos externos.

### 3. El desbloqueo de dispositivo no tiene identidad de generación criptográfica

En `vault-crypto.mjs`, `createDeviceUnlock()` guarda `vaultCreatedAt` y usa ese valor como AAD. `unlockVaultSessionWithDeviceRecord()` solo comprueba que `record.vaultCreatedAt === vault.createdAt`.

Si una futura rotación reemplaza la DEK pero conserva `createdAt`, un registro de desbloqueo anterior puede seguir abriendo la DEK anterior. Si se cambia `createdAt` como solución implícita, se estaría usando un campo de fecha como identidad de clave, sin contrato explícito de generación.

**Requisito para rotación:** introducir un `keyGenerationId` aleatorio y versionado, autenticado en el descriptor y en cada registro de desbloqueo. Una generación nueva debe invalidar de forma comprobable todos los registros locales de la anterior. Los registros antiguos deben fallar antes de entregar una clave al runtime.

### 4. Las claves de perfil se conservan en respaldos y se reenvuelven, no se regeneran

`family-profile-crypto.mjs` permite crear claves aleatorias por perfil, exportar su material para un respaldo cifrado e importarlo/reenvolverlo bajo otra DEK. `family-vault-backup.mjs` conserva el material de las claves de perfil del respaldo y lo reenvuelve en el destino.

Eso es útil para restauración, pero **no revoca una clave de perfil comprometida**. Una rotación de DEK que conserve las claves de perfil tampoco impide que alguien con una copia de la clave de perfil anterior descifre los paquetes históricos protegidos directamente por ella.

**Requisito para revocación:** generar claves de perfil nuevas para todos los perfiles que continúen autorizados (incluido owner), re-cifrar los datos de cada perfil con su nueva clave y generar descriptores nuevos bajo la DEK nueva. Para el perfil retirado no se debe exportar ni reenvolver su clave anterior en la nueva bóveda.

### 5. El namespace activo no tiene todavía una activación de generación criptográfica

El cutover de perfil escribe filas de destino y verifica su contenido, pero su contrato actual se basa en el DEK familiar actual. La restauración de `FamilyVaultRuntime.activateRestore()` cambia namespace y manifiesto de época en una transacción, pero utiliza el material de época de la sesión existente. No sustituye el descriptor de bóveda ni instala una DEK recién generada.

**Requisito para rotación:** la transacción de activación debe cambiar de forma atómica el identificador de generación, descriptor de DEK, manifiesto de época, estado de cutover y namespace de datos. El runtime debe bloquearse y reconstruirse usando la nueva sesión después del commit. Ningún lector puede observar una mezcla de filas nuevas con descriptor/manifiesto antiguos.

## Protocolo propuesto antes de implementar

1. **Congelar mutaciones locales:** bloquear escrituras, altas/bajas de perfiles y recepción/aplicación de inbox durante la migración. Capturar un fingerprint de origen que incluya datos, descriptores, inbox, cursores y relojes.
2. **Crear nueva generación:** generar DEK aleatoria nueva y un `keyGenerationId` aleatorio. Generar claves de perfil nuevas para los perfiles autorizados. No derivar claves nuevas de la DEK antigua.
3. **Preparar staging aislado:** cifrar registros, preferencias, outbox y los metadatos administrativos con las claves nuevas. Validar cada sobre descifrándolo con la clave nueva y verificar AAD, identidad de perfil, conteos y fingerprints.
4. **Resolver causalidad:** autenticar inbox pendiente con claves/época antiguas antes de migrar. Aplicar con política causal o conservar como archivo histórico cifrado. No convertir operaciones remotas antiguas en operaciones nuevas sin una decisión causal autenticada. Reiniciar cursor de transporte en un namespace de la nueva época.
5. **Preparar desbloqueo:** generar un registro de dispositivo nuevo ligado a `keyGenerationId`. No copiar registros antiguos.
6. **Verificación integral:** comprobar que cada registro y preferencia puede abrirse con su nueva clave, que cada outbox está firmado bajo la nueva época, que el inbox nuevo no contiene filas antiguas activables, que los relojes pertenecen a la nueva época y que no faltan IDs.
7. **Activación atómica:** comprobar compare-and-swap del fingerprint de origen dentro de una transacción IndexedDB que cambie descriptor/generación/manifiesto y punteros a los almacenes nuevos.
8. **Post-commit:** bloquear todas las referencias antiguas en memoria, reconstruir runtime y comprobar que credenciales/registros de dispositivo antiguos no abren la nueva generación.
9. **Retención:** no mantener un rollback que vuelva a activar claves antiguas. Si se conserva copia de recuperación, debe estar explícitamente clasificada como respaldo histórico, con acceso separado y sin capacidad de escribir en la generación activa.

## Pruebas obligatorias antes de habilitar

- Crash/reinicio antes, durante y después de cada lote de staging.
- Cambio concurrente del origen/fingerprint durante preparación y antes del commit.
- Ciphertext alterado, truncado, AAD incorrecta, descriptor cruzado y fila omitida.
- Perfil eliminado ausente de todos los descriptores, datos, outbox, inbox activable y manifiesto nuevo.
- Claves antiguas de perfil y DEK antigua incapaces de descifrar cualquier fila de la generación nueva.
- Registro de desbloqueo antiguo rechazado aun si conserva el mismo `createdAt`.
- Cursor de época antigua rechazado por la nueva época; operación remota antigua no bloquea indefinidamente el escaneo nuevo.
- Inbox viejo no se aplica ni reaparece como pendiente tras reinicio.
- Fallo de activación deja intacta la generación activa anterior; fallo post-commit no informa rollback falso.
- Dos pestañas/dispositivos no pueden activar generaciones divergentes.

## Condiciones de seguridad y alcance

- La rotación no puede borrar copias históricas que un dispositivo o una persona ya haya exportado. La garantía real es que esas claves antiguas no abran datos de la nueva generación.
- Los PIN de seis dígitos siguen siendo una puerta de acceso de aplicación, no una clave de cifrado.
- Firestore Rules no autentica HMAC ni puede sustituir la verificación criptográfica del cliente.
- No desplegar reglas, no activar sincronización, no activar billing y no fusionar PR como parte de esta auditoría.

## Archivos revisados

- `vault-crypto.mjs`
- `family-profile-crypto.mjs`
- `family-profile-keyring.mjs`
- `family-vault-backup.mjs`
- `family-vault-cutover.mjs`
- `family-vault-cutover-persistence.mjs`
- `family-vault-runtime.mjs`
- `family-vault-inbox.mjs`
- `family-vault-inbox-authentication.mjs`
- `indexeddb-family-vault-inbox-adapter.mjs`
- `family-vault-remote-transport.mjs`
- `firestore-family-vault-remote-adapter.mjs`
- `family-vault-vector-clock-store.mjs`
- `tests/family-vault-epoch-protocol.mjs`
- `tests/family-vault-inbox.mjs`
