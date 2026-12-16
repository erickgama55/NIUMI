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
- El cutover termina en verified-not-activated. No cambia lectores, no elimina datos originales y no activa perfiles.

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
2. Integrar el cutover familiar con VaultRuntime, lectores y escritores activos. El cambio del marcador y el enrutamiento deben ocurrir de forma atómica.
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
- La activación atómica, el enrutamiento de lectores/escritores y el rollback de la activación siguen pendientes. No conectar esta fase a la interfaz ni habilitar el selector familiar.
- Las pruebas automatizadas cubren interrupción/reanudación, cifrado exterior, conservación del almacén activo y persistencia de `_familyAccessState`. La validación real de Safari/iOS sigue pendiente.
