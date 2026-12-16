# NIÚMI — Plan de migración a bóveda cifrada por perfil

Estado: motor de staging y adaptador IndexedDB implementados en la rama; aún no conectados al runtime ni activados.

## Decisión de seguridad

La migración actual `migrateLocalDataToVault` cifra registros, preferencias y outbox con la clave global de la bóveda. Su estado `verified-not-activated` y la activación de `VaultRuntime` solo demuestran cifrado de bóveda, no cifrado independiente por perfil. No debe usarse como criterio para habilitar el selector familiar.

## Hallazgos que bloquean la activación familiar

1. `stageLocalVaultMigration` activa la bóveda global inmediatamente después de la verificación.
2. Los almacenes actuales `vaultRecords`, `vaultPreferences` y `vaultOutbox` son los mismos que consume el runtime global; no permiten preparar un segundo formato en paralelo sin riesgo de sobrescribir el conjunto activo.
3. La fachada `ProfileEncryptedStorage` ahora usa IDs físicos namespaced por perfil y conserva el ID lógico dentro del sobre cifrado. Esta corrección tiene pruebas de colisión entre perfiles; todavía requiere validación CI.
4. La migración heredada usa valores por defecto como `profileId || "owner"`. Eso no es aceptable cuando existen perfiles familiares: un registro sin propietario verificable debe quedar en cuarentena hasta que se resuelva explícitamente.
5. La cola outbox heredada puede contener borrados sin `profileId` y operaciones cuyo perfil no se puede deducir con certeza. No se deben reasignar silenciosamente.
6. Las preferencias internas administrativas (`_`) pertenecen a la bóveda familiar global; las preferencias personales deben tener namespace y cifrado de perfil. `pendingDeletes` requiere tratamiento explícito, no debe pasar como preferencia ordinaria.
7. La exportación heredada de cada perfil es un respaldo individual, no una migración integrada al espacio familiar ni prueba de que los datos ya estén cifrados con su clave individual.

## Arquitectura requerida

- Mantener los almacenes actuales como origen inmutable durante la migración.
- Crear almacenes paralelos versionados para el nuevo formato; nunca limpiar ni reutilizar los almacenes activos como staging.
- Registrar un manifiesto de migración con versión de esquema, ID de bóveda, perfiles incluidos, conteos por almacén, progreso por lote, checksum/identificadores y estado.
- La migración debe ser reanudable: cada lote se escribe de forma idempotente; un reinicio vuelve a verificar lo escrito y continúa, sin borrar staging válido.
- Cada registro se asigna por `profileId` explícito o por una resolución humana registrada. El fallback a owner solo se permite si el origen demuestra que nunca hubo más de un perfil y el usuario confirma la propiedad de esos datos.
- Cada perfil usa su propia clave aleatoria AES-256-GCM. El PIN solo autoriza el desbloqueo en la aplicación; no deriva la clave de datos.
- Las claves de perfil se envuelven con la clave de la bóveda familiar. El administrador puede recuperar todas las claves al desbloquear la bóveda principal.
- El ID físico de registros y operaciones debe estar namespaced por perfil para evitar colisiones; el ID lógico se conserva dentro del sobre cifrado.
- Las preferencias personales se normalizan a `profile:<id>:<clave>` antes de cifrarse. Las preferencias internas administrativas siguen bajo la clave global.
- Las operaciones outbox se reconstruyen o migran con payloads cifrados por perfil. Borrados sin perfil y operaciones desconocidas bloquean la activación hasta resolución.
- El cambio de lectores/escritores se realiza mediante un único marcador de activación escrito después de verificar descifrado, conteos, aislamiento y consistencia de outbox en todos los perfiles.
- Si falla cualquier comprobación, la aplicación permanece en el formato anterior y los datos originales continúan disponibles.
- La sincronización Firebase/Firestore y el contexto remoto de Fito permanecen deshabilitados para datos sensibles hasta contar con un diseño E2EE completo y reglas verificadas.

## Fases de implementación

1. Ampliar IndexedDB con stores de staging versionados y claves físicas namespaced.
2. Corregir la fachada de almacenamiento para usar IDs físicos por perfil.
3. Implementar planificador de migración con resoluciones explícitas, manifiesto, lotes idempotentes y verificación criptográfica de lectura posterior.
4. Añadir migración de registros, preferencias, outbox y metadatos familiares; poner en cuarentena lo ambiguo.
5. Adaptar respaldo/restauración para conservar descriptores de claves y sobres de todos los perfiles sin exportar texto claro.
6. Integrar el keyring al runtime y solo entonces habilitar PIN individual, selector y acceso administrativo.
7. Ejecutar pruebas de reinicio a mitad de lote, cuota/espacio insuficiente, corrupción, clave incorrecta, colisión de IDs, borrados ambiguos, restauración, offline y aislamiento cruzado.

## Criterios de aceptación

- Ningún dato fuente se elimina ni modifica durante preparación o verificación.
- No se activa el nuevo formato si hay registros sin perfil resuelto, outbox ambiguo o payloads en claro.
- Cada perfil puede descifrar sus propios datos y no puede descifrar los de otro.
- El administrador puede recuperar los datos de todos los perfiles mediante la bóveda principal.
- El reset del PIN no altera la clave ni los datos del perfil.
- Una restauración en una instalación limpia recupera perfiles, descriptores, registros, preferencias y outbox.
- El cambio de formato es atómico y reversible antes de la limpieza explícita de los datos originales.
- La limpieza de copias en claro es una operación posterior, separada, opcional y con respaldo verificado.

## Implementación añadida en la rama

- `family-vault-migration.mjs`: motor de staging paralelo, con huella SHA-256 del origen, lotes idempotentes, manifiesto de progreso, reanudación tras interrupción, validación de pertenencia, cifrado independiente y lectura/descifrado de verificación.
- `indexeddb-family-vault-adapter.mjs`: adaptador que lee los almacenes heredados y escribe exclusivamente en los nuevos almacenes `familyVaultRecords`, `familyVaultPreferences` y `familyVaultOutbox`.
- `app.js` eleva IndexedDB de versión 5 a 6 y crea los tres almacenes paralelos. No cambia los lectores/escritores activos.
- `profile-encrypted-storage.mjs` namespacia IDs físicos por perfil para impedir colisiones de IDs lógicos y descifra usando el ID lógico autenticado.
- `vault-storage.mjs` incluye `profileId` explícito en upserts de outbox.
- `tests/family-vault-migration.mjs` cubre filas ambiguas, borrados sin perfil, interrupción y reanudación, colisiones de IDs y cambio de origen.

### Límites actuales de esta implementación

- El motor todavía no se invoca desde `app.js` ni desde `VaultRuntime`; el selector familiar sigue deshabilitado.
- No se ha integrado aún la restauración, exportación, sincronización E2EE ni los contextos de Fito con este formato.
- El permiso `allowLegacyOwner` solo debe usarse cuando exista un único perfil propietario y la confirmación de propiedad esté explícita; nunca resuelve ambigüedad con varios perfiles.
- Las preferencias `pendingDeletes`, los borrados sin `profileId` y las operaciones outbox desconocidas bloquean la migración hasta crear una resolución específica.
- Los stores paralelos contienen datos cifrados de staging, no datos activos. No borrar el origen ni marcar el manifiesto como `active` desde esta fase.
- GitHub Actions ejecutó correctamente la comprobación de sintaxis y todas las pruebas automatizadas en el commit `776b2d5` (run `49743621996`). La validación en navegador/iOS y la integración real con IndexedDB de Safari siguen pendientes.

## Persistencia cifrada aislada del plan de cutover

- La versión de IndexedDB sube a 7 y crea `profileVaultRecords`, `profileVaultPreferences` y `profileVaultOutbox`. Son destinos nuevos; los almacenes legacy, `vaultRecords` y el staging anterior permanecen separados.
- `family-vault-cutover-persistence.mjs` permite persistir el plan convertido en esos destinos usando la DEK familiar como segunda capa de cifrado exterior. El repositorio solo escribe sobres cifrados.
- La persistencia usa manifiesto `familyVaultCutover`, fingerprint de origen, IDs de perfiles, conteos y lotes reanudables. Si se interrumpe, puede repetir los lotes sin limpiar lo ya escrito. Si cambia el fingerprint o los perfiles, se detiene.
- Al terminar, vuelve a leer y descifra cada fila, compara contenido y marca `verified-not-activated`. Nunca marca `active`, nunca cambia los lectores y nunca borra datos originales.
- El adaptador IndexedDB tiene pruebas para exigir sobres cifrados y limitar las escrituras a los tres destinos dedicados.

## Conversor de formato para el cutover (preparación, no activación)

Se añadió `family-vault-cutover.mjs` con `buildFamilyVaultCutoverPlan()`. Lee exclusivamente el staging ya verificado, comprueba el manifiesto y los conteos, descifra cada fila con su clave correspondiente y vuelve a emitir las filas en el contrato exacto de `ProfileEncryptedStorage`:

- Registros: ID físico namespaced, `logicalId`, `profileId`, `familyEncrypted`, `kind` y paquete bajo `data.__niumiFamilyEncryptedV1`.
- Preferencias personales: clave canónica `profile:<id>:<clave>` y valor bajo `value.__niumiFamilyEncryptedV1`.
- Preferencias administrativas: filas internas `_` recuperadas dentro de la bóveda familiar.
- Outbox: IDs y operaciones namespaced por perfil; upserts de registros y preferencias vuelven a cifrarse en el formato que valida la fachada.

La función realiza una segunda verificación autenticada de los registros y preferencias convertidos y devuelve un plan en memoria. No escribe IndexedDB, no modifica el staging, no activa el repositorio y no toca los almacenes legacy. El test `tests/family-vault-cutover.mjs` valida el round-trip del plan mediante `ProfileEncryptedStorage`, incluyendo IDs lógicos repetidos entre perfiles, preferencias, upserts y borrados.

**Pendiente antes del cutover real:** persistencia en almacenes destino nuevos y separados, cifrado exterior por la DEK familiar, transacción/marker atómico, recuperación tras interrupción, respaldo y restauración de descriptores, y sincronización E2EE. El outbox activo conserva metadatos operativos bajo el cifrado exterior de la bóveda; todavía no se ha completado una envoltura adicional de todo el objeto outbox por clave de perfil. Por eso esta conversión no autoriza selector ni cambio de perfil.

## Integración de llavero en la administración familiar

- El primer alta de familia ahora crea el descriptor de clave de datos independiente del perfil propietario, envuelto por la clave de la bóveda familiar.
- Cada nuevo perfil creado desde la UI recibe su propio descriptor AES-256-GCM.
- Los estados familiares anteriores pueden recibir los descriptores que faltan después de autenticar el PIN maestro. Los PIN y sus verificadores se conservan.
- Los descriptores se guardan dentro de `_familyAccessState`, una preferencia interna de la bóveda, y son recuperables al volver a desbloquear la bóveda.
- Restablecer un PIN conserva el descriptor de clave de datos; no se vuelve a cifrar ni se pierde el historial.
- El llavero se bloquea al terminar el alta de perfiles. No queda ninguna clave de perfil desbloqueada por el simple hecho de crearla.
- Esta integración solo prepara claves: no migra registros, no activa un perfil y no habilita selector/cambio de perfil. La UI sigue indicando que los perfiles están inactivos hasta que almacenamiento, preferencias, outbox, respaldos y Fito estén conectados.

## Estado de la rama

El runtime actual y la migración global siguen siendo útiles para la bóveda individual, pero no satisfacen por sí solos los requisitos de aislamiento familiar. No habilitar cambio de perfil ni presentar la privacidad familiar como terminada hasta completar las fases y criterios anteriores.
