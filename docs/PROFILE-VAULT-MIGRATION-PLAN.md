# Plan de bóveda familiar y aislamiento por perfil

## Objetivo
NIÚMI utiliza una cuenta familiar principal con perfiles individuales. Cada perfil conserva registros, preferencias, cola de sincronización y contexto de Fito aislados. El administrador puede recuperar el acceso, pero un PIN individual no se considera una clave criptográfica.

## Modelo criptográfico
- La bóveda familiar se desbloquea mediante la credencial principal y conserva una DEK aleatoria AES-256-GCM.
- Cada perfil dispone de una clave de datos AES-256-GCM aleatoria e independiente.
- Las claves individuales se envuelven con la DEK familiar ya desbloqueada. No se derivan de PINs de seis dígitos.
- Los PINs se conservan únicamente como verificadores PBKDF2-SHA256 con salt individual. Funcionan como control de acceso de la aplicación, no como frontera contra el administrador o contra quien controla el dispositivo.
- Los registros, preferencias personales y operaciones outbox se cifran con la clave de su perfil. IndexedDB añade la envoltura exterior de la bóveda familiar.
- El administrador puede recuperar las claves individuales porque controla la bóveda familiar. Esto es parte explícita del modelo de confianza.

## Estado implementado

### Claves y aislamiento
- family-profile-crypto.mjs: creación, envoltura, recuperación y cifrado autenticado de claves y datos individuales.
- family-profile-keyring.mjs: llavero de claves y orquestación de acceso mediante PIN individual o maestro.
- profile-encrypted-storage.mjs: fachada para registros, preferencias y outbox cifrados por perfil.
- family-vault-cutover.mjs: convierte el staging familiar al formato de filas que consume la fachada.
- family-vault-cutover-persistence.mjs: persiste el staging en un namespace separado, reanudable y cifrado; relee y verifica cada fila.
- indexeddb-family-vault-adapter.mjs: usa stores dedicados para el repositorio familiar preparado.
- El cutover termina en verified-not-activated. No elimina datos originales ni activa perfiles durante la preparación.
- `family-vault-runtime.mjs` abre el namespace aislado `profileVault*`, autentica todos los sobres externos con la DEK familiar y valida cada registro, preferencia y outbox con la clave individual de su perfil.
- La activación escribe `familyVaultActive` y cambia `familyVaultCutover` a active dentro de una sola transacción IndexedDB `vaultMeta`. La activación se rechaza si fingerprint, perfiles o conteos no coinciden.
- `FamilyVaultRuntime.rollbackActivation()` revierte el marcador a `rolled-back` y devuelve el cutover a `verified-not-activated` en una sola transacción. Conserva intactos los datos y staging; la aplicación vuelve a exigir activación autenticada y nunca cae automáticamente al almacenamiento legacy.
- Tras activar, `ProfileEncryptedStorage` se monta sobre `VaultStorageService` y `EncryptedVaultRepository` usando exclusivamente `profileVault*`. El runtime exige PIN de perfil; el perfil owner utiliza la credencial maestra porque no tiene PIN individual separado en el esquema actual.
- `app.js` selecciona el runtime familiar cuando existe metadata de cutover; si esa metadata está en un estado intermedio, no cae silenciosamente al runtime legacy. La limpieza irreversible de datos originales permanece deshabilitada para el runtime familiar.

### Escrituras atómicas
La fachada ProfileEncryptedStorage ya agrupa cada cambio de registro o preferencia con su operación outbox en una sola mutación.
- EncryptedVaultRepository.applyBatch() cifra primero todas las filas y delega un lote al adaptador.
- VaultStorageService.applyProfileMutation() restringe las mutaciones a registros, preferencias y outbox cifrado.
- IndexedDbVaultAdapter.applyBatch() ejecuta puts y deletes en una única transacción IndexedDB readwrite multialmacén.
- Si el adaptador no ofrece el contrato atómico, la mutación se rechaza.
- Las pruebas verifican el rechazo de transacciones fallidas y que no quede guardado solo uno de los lados del cambio.

Esta garantía está cubierta por pruebas automatizadas y un adaptador simulado. Aún falta la prueba de comportamiento en Safari/iOS y una prueba de interrupción real del navegador.

### Respaldo familiar portátil
- family-vault-backup.mjs crea un envelope portátil cifrado mediante backup-crypto.mjs (PBKDF2-SHA256 y AES-256-GCM).
- El respaldo conserva el estado familiar, los verificadores PIN, las claves de datos de perfil, los registros cifrados, las preferencias cifradas y la outbox cifrada.
- Para permitir restaurar en otra instalación, el material de cada clave individual se incluye únicamente dentro del payload protegido por la contraseña del respaldo. Nunca debe persistirse ni registrarse fuera de ese envelope.
- La restauración preflight valida perfiles, credenciales, claves, pertenencia de cada fila y autenticidad de cada paquete. Reenvuelve las claves individuales con la nueva DEK familiar de destino.
- La restauración devuelve NIUMI-FAMILY-RESTORE-PLAN-V1 con writesNothing=true y activatesNothing=true. No escribe en IndexedDB ni cambia el perfil activo.
- El respaldo excluye consentimiento IA, UID de cuenta, metadatos locales y borrados pendientes. El consentimiento debe permanecer local al dispositivo.

**Riesgo del respaldo:** quien obtenga el archivo y conozca su contraseña puede intentar ataques offline contra los verificadores PIN de seis dígitos. La contraseña del respaldo debe ser una frase larga y exclusiva; no debe reutilizarse el PIN maestro.

## Pendiente antes de activar perfiles
1. Implementar persistencia atómica del plan familiar restaurado, incluyendo descriptores y _familyAccessState, con staging, verificación, rollback y marcador de activación.
2. Completar pruebas reales de interrupción y reanudación de activación en Safari/iOS y revisar el flujo de bloqueo/recuperación desde la interfaz.
3. Completar el respaldo/restore en la aplicación, sin relajar la validación del respaldo individual existente.
4. Aislar el contexto local de Fito y bloquear cualquier lectura o respuesta con datos de otro perfil.
5. Mantener la sincronización remota sensible bloqueada hasta diseñar y probar cifrado de extremo a extremo real.
6. Habilitar selector de perfil solo al final, después de migración, backup/restore, Fito y aislamiento verificados.
7. Probar migración IndexedDB real, Safari/iOS, funcionamiento offline, reglas Firebase y recuperación ante interrupciones.

## Reglas de liberación
- No fusionar ni desplegar durante el trabajo de esta rama.
- No eliminar datos legacy ni staging en la primera activación.
- No habilitar selector familiar si una lectura o escritura puede caer en la clave global como sustituto.
- No declarar prueba real de Safari/iOS, Firebase o Worker a partir de pruebas unitarias.
- No generar ZIP incremental. La entrega descargable se prepara una sola vez, cuando todo el conjunto integral esté terminado y revisado.

## Restauración familiar portable · staging cifrado

- `family-vault-restore-persistence.mjs` persiste un plan prevalidado en los almacenes aislados `familyRestoreVaultRecords`, `familyRestoreVaultPreferences` y `familyRestoreVaultOutbox`.
- Cada fila se vuelve a cifrar con la DEK familiar de destino mediante `EncryptedVaultRepository`; el adaptador IndexedDB solo acepta sobres cifrados.
- El estado familiar completo, incluidos verificadores PIN y descriptores reenvueltos, se guarda como preferencia interna `_familyAccessState` dentro del repositorio cifrado.
- La persistencia es reanudable ante interrupciones, verifica conteos y contenido tras releer todas las filas y marca `verified-not-activated` únicamente después de validar el staging.
- La restauración no modifica `vaultRecords`, `vaultPreferences` ni `vaultOutbox`, no cambia lectores y no activa perfiles.
- IndexedDB se actualizó a versión 8 para crear tres almacenes separados de restauración familiar.
- La activación familiar del cutover principal y el enrutamiento por perfil están conectados al runtime de aplicación. El staging de restauración portable sigue siendo preflight-only: todavía no se activa directamente; debe convertirse al namespace cutover verificado mediante un procedimiento explícito antes de usarlo.
- El selector PIN de perfiles locales ya está conectado al runtime familiar: el cambio solo se confirma después de autenticar el PIN del destino y el runtime conserva el perfil actual si la autenticación falla. El perfil principal es el único que puede leer metadatos administrativos.
- La interfaz sigue iniciando en owner después de bloquear/reabrir la bóveda; no persiste una selección de perfil activa entre sesiones.
- La creación de perfiles nuevos después de activar la bóveda sigue bloqueada hasta implementar una ampliación autenticada del manifiesto y de sus claves. La restauración familiar portable sigue siendo preflight-only.
- Las pruebas automatizadas cubren interrupción/reanudación, cifrado exterior, conservación del almacén activo y persistencia de `_familyAccessState`. La validación real de Safari/iOS sigue pendiente.


## Activación familiar y fachada de almacenamiento · integración actual

- `FamilyVaultRuntime` lee el estado `familyVaultCutover`, verifica el namespace aislado `profileVault*`, recupera `_familyAccessState` desde la bóveda cifrada y valida todos los datos de cada perfil con su clave independiente antes de activar.
- El marcador `familyVaultActive` y el estado `familyVaultCutover.status=active` se escriben en una sola transacción IndexedDB. Se conserva el staging y no se mueven ni eliminan filas originales.
- La fachada `ProfileEncryptedStorage` se compone sobre `VaultStorageService`; el repositorio exterior conserva cifrado familiar y cada payload mantiene cifrado individual. Las mutaciones de registro/preferencia y outbox usan la transacción multialmacén atómica.
- `app.js` enruta el desbloqueo y recuperación por el runtime familiar cuando existe un cutover. Si el cutover está en estado intermedio, la aplicación falla cerrada en vez de abrir el runtime anterior.
- La restauración portable permanece en `familyRestoreVault*` y no se confunde con el namespace cutover. No se activa ni se mezcla automáticamente.
- Pruebas automatizadas nuevas: activación, rechazo de PIN maestro incorrecto, rechazo de PIN individual incorrecto, aislamiento de lectura por perfil, marcador persistente y conservación del namespace.
- Aún falta validar transacciones y recuperación ante cierre abrupto en Safari/iOS real; las pruebas de GitHub Actions usan IndexedDB simulada.


## Fito y bóveda cifrada · política de contexto

- Mientras exista una bóveda cifrada configurada, Fito responde únicamente con el motor local y los datos que devuelve el almacenamiento cifrado del perfil activo.
- La conexión remota de Fito, la lectura de preferencias remotas de configuración y la escritura de consentimiento remoto quedan pausadas mientras Firestore no implemente cifrado de extremo a extremo compatible con la bóveda.
- La interfaz informa que Fito está en modo local y deshabilita los controles de conexión/consentimiento remoto; la memoria local y el historial siguen guardándose mediante el almacenamiento cifrado del perfil.
- El Worker Cloudflare continúa aceptando únicamente `profileId=owner` y rechaza perfiles familiares locales antes de consultar Firestore o ejecutar inferencia. No se amplía ese permiso por compartir un UID de Firebase.
- Pruebas automatizadas: `tests/smoke-family-fito.mjs` comprueba el bloqueo de Fito remoto en modo bóveda; `tests/fito-worker-runtime.mjs` comprueba que el Worker no lee ni infiere para perfiles familiares no autorizados.


## Selector familiar con PIN · integración inicial

- `FamilyVaultRuntime.listProfiles()` expone únicamente IDs y nombres, nunca PIN verifiers ni claves envueltas.
- La pantalla Familia muestra perfiles disponibles y permite cambiar al perfil seleccionado introduciendo su PIN. La variable de perfil activo solo cambia después de que el runtime haya autenticado y desbloqueado la clave independiente del destino.
- Un PIN incorrecto no bloquea ni cierra la sesión del perfil que ya estaba abierto. El cambio se prepara aparte y solo reemplaza el runtime activo después de autenticar el destino.
- La preferencia interna `_familyAccessState` solo puede leerse desde owner; otros perfiles no reciben acceso a PIN verifiers ni a metadatos administrativos.
- La selección no se recuerda entre sesiones: al volver a abrir la bóveda se inicia en owner. La creación de perfiles tras activar la bóveda permanece bloqueada hasta contar con una ampliación segura del manifiesto.
- Las pruebas cubren lista pública mínima de perfiles, autenticación correcta/incorrecta, preservación del perfil anterior ante error, separación de registros y bloqueo de preferencias administrativas.
