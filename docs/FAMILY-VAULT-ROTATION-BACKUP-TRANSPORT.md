# Bóveda familiar: rotación, respaldo, transporte y PR #154

Estado auditado sobre `main` (412219b, con #202+#203) el 2026-12-22.
Reglas de esta auditoría: sin servicios de pago, sin activar sincronización
de producción y sin activar reglas Firestore de producción.

## 11. Rotación de claves y recuperación

Hecho en main:

- `createVault` genera una DEK aleatoria de 32 bytes; la contraseña
  (PBKDF2-SHA256, 310 000 iteraciones) y la clave de recuperación de 32 bytes
  solo envuelven la DEK (`vault-crypto.mjs`).
- `rotateVaultRecoveryKey(vault, password)` exige la contraseña actual,
  genera una clave de recuperación nueva y re-envuelve la DEK. La clave
  anterior ya no abre el descriptor nuevo y la nueva sí (probado en
  `tests/vault-integrity.mjs` y `tests/vault-rotation-backup-transport-audit.mjs`).
  En la app, la rotación solo se persiste tras confirmar «GUARDADA».
- `unlockVaultWithRecovery` rechaza claves incorrectas o con formato inválido.
- `changeVaultPassword` exige la contraseña actual; la anterior deja de abrir
  el descriptor nuevo. No está cableado en la UI.
- PIN de perfil: verificador PBKDF2 con bloqueo progresivo; PIN incorrecto no
  desbloquea la clave del perfil, PIN correcto desbloquea solo ese perfil, y
  `resetFamilyProfilePin` exige el PIN maestro correcto. El PIN es una puerta
  de acceso local, no una clave de cifrado (una clave derivada de 6 dígitos
  sería forzable fuera de línea).

Añadido en la rama de trabajo PR #253 (todavía borrador, no fusionado):

- `rotateVaultDataEncryptionKey(vault, password)` genera una DEK y una
  clave de recuperación nuevas; no reutiliza la DEK anterior.
- `rewrapFamilyProfileDataKeyDescriptor` vuelve a envolver cada DEK de
  perfil con la nueva DEK familiar. Las DEK individuales de perfil se
  conservan; por tanto, esta operación revoca la DEK familiar anterior,
  pero no rota una DEK de perfil que se hubiera filtrado.
- `EncryptedVaultRepository.rotateAll` descifra y vuelve a cifrar cada fila
  de records, preferences y outbox; comprueba la identidad y el snapshot.
  El adaptador valida que la sustitución cubra exactamente todas las filas
  y reemplaza los stores, el descriptor y elimina el desbloqueo de dispositivo
  dentro de una única transacción IndexedDB.
- `FamilyVaultRuntime.rotateDataEncryptionKey` coordina el reenvoltorio de
  todos los descriptores de perfil y el reemplazo atómico. Se corrigió además
  la restauración para que, tras promover el staging, el runtime vuelva a
  abrir el namespace activo y no conserve un repositorio enlazado al staging.
- La rotación familiar está conectada en `app.js` mediante una acción
  explícita en Privacidad, disponible solo con el perfil principal
  desbloqueado. La interfaz exige confirmar la nueva contraseña y escribir
  `GUARDADA` antes de persistir el cambio; el runtime vuelve a validar la
  sesión y reemplaza filas, descriptor y desbloqueo recordado en una
  transacción IndexedDB. El flujo no se ejecuta automáticamente ni habilita
  sincronización remota. CI del commit `3135485` pasó las pruebas automatizadas
  y las reglas Firestore en emulador. La clave de perfil filtrada aún requiere
  un protocolo separado de rotación de DEK individual.

Limitaciones restantes:

- Rotar la clave de recuperación o cambiar la contraseña por sí solos siguen
  re-envolviendo la misma DEK. Quien conserve el descriptor anterior y la
  credencial anterior conserva acceso a esa DEK; esos cambios no sustituyen
  una rotación real de DEK.
- La rotación de la DEK familiar ya está disponible como acción manual en
  Privacidad en esta rama, pero el cambio permanece dentro del PR #253 en
  borrador y no está en `main`. No se ha ejecutado sobre datos reales ni
  habilitado sincronización o despliegue de producción.

## 12. Cifrado de respaldos por perfil

Hecho en main:

- Cada perfil tiene una clave AES-256-GCM independiente, envuelta por la DEK
  familiar; registros, preferencias y outbox se cifran por perfil con AAD
  ligada a perfil/almacén/registro. La clave de un perfil no descifra los
  paquetes de otro y los descriptores no se pueden intercambiar entre perfiles.
- Respaldo familiar portable (`family-vault-backup.mjs`): valida que cada
  fila esté cifrada por su perfil antes de crear el sobre, rechaza filas en
  claro, incluye el material de claves solo dentro del sobre cifrado con
  contraseña independiente (PBKDF2-SHA256 310 000 + AES-256-GCM), y la
  restauración es preflight sin escrituras que re-envuelve las claves bajo la
  DEK de destino. Contraseña incorrecta, sobre alterado y claves de perfil
  intercambiadas dentro del payload se rechazan (tests de auditoría).
- Respaldo personal cifrado y migración legacy por PIN usan el mismo sobre
  cifrado; la exportación familiar completa exige PIN maestro.
- Corregido en esta auditoría: Reportes (`exportJSON`/`exportCSV`)
  descargaba JSON/CSV en claro sin la guarda que sí tenía Privacidad. Con la
  bóveda configurada (o datos de otra cuenta) ambas rutas ahora se niegan y
  los botones se deshabilitan. Sin bóveda, la exportación en claro sigue
  existiendo como decisión explícita del usuario local.

## 13. Transporte remoto cifrado

Existe en main (módulos con tests, sin activar):

- Códec de sobres opacos (`family-vault-remote-transport.mjs`,
  `networkEnabled: false`), adaptador Firestore inmutable
  create-if-absent con paginación por cursor
  (`firestore-family-vault-remote-adapter.mjs`, ruta
  `users/{uid}/familyVaultProfiles/{profileId}/operations/{documentId}`),
  motor de una pasada (`family-vault-sync-engine.mjs`,
  `appIntegrationEnabled: false`), adaptador local outbox/inbox atómico con
  cursor, inbox IndexedDB, autenticación de filas del inbox y
  `FamilyVaultRuntime.getInboxAdapter()/authenticateInboxRows()` con
  commit atómico aplicado/ignorado/conflicto.
- Reglas del transporte en `firebase/firestore.rules` (solo sobres opacos,
  UID propio + membresía activa verificada, update/delete denegados) con test
  de emulador en CI (`rank-emulator.yml`). Que estén en el repo no significa
  que estén desplegadas: publicar reglas es un paso manual aparte
  (`firebase/README.md`) y no se hizo en esta auditoría.
- Política fail-closed: con bóveda configurada, el sync legacy en claro se
  bloquea (`family-vault-sync-policy.mjs`); la bóveda pausa la nube en vez
  de filtrar texto claro.

Añadido por esta auditoría, desactivado:

- `family-vault-sync-coordinator.mjs`: cableado concreto
  runtime → adaptador local → motor → adaptador Firestore, con
  `enabled: false` por defecto. Desactivado no toca runtime, SDK ni red
  (probado con colaboradores hostiles). Activado solo en tests transporta
  sobres opacos al inbox y no aplica nada (`transported-not-applied`).
  `app.js` no lo importa: producción sigue sin sync cifrado.

Añadido en la rama de trabajo posterior:
- `family-vault-inbox-apply.mjs` autentica el lote pendiente completo antes
  de cualquier escritura y después envía cada mutación al límite atómico del
  runtime. La lectura de pendientes excluye filas terminales para evitar que
  el historial procesado bloquee operaciones nuevas.
- El runtime deriva dentro de IndexedDB el resultado aplicado, ignorado o
  conflicto; el helper solo propone la operación autenticada. No está
  importado desde `app.js` y no activa sincronización.
- La autenticación rechaza también preferencias de otro perfil y claves
  reservadas de administración/consentimiento, aunque el sobre se haya
  cifrado correctamente con la clave del perfil activo.

Validado en la rama PR #253 (sin integración de producción):
1. `tests/family-vault-two-device-apply.mjs` cubre ida y vuelta A→B→A,
   aplicación autenticada, reentrega idempotente y edición concurrente que
   conserva el valor local y registra el conflicto remoto.
2. `tests/family-vault-inbox-recovery.mjs` inyecta una interrupción tras
   confirmar la primera operación de un lote; una instancia nueva reintenta
   solo las pendientes y conserva los estados terminales y la frontera causal.
3. CI #1632 ejecutó la suite automatizada y Firestore Emulator con resultado
   success para el commit anterior a las últimas correcciones documentales y
   de guardia de sesión. Estas pruebas usan harnesses locales/falsos para el
   flujo de dos dispositivos; no son una prueba en dos teléfonos ni habilitan
   red real.
4. El coordinador ahora comprueba la misma generación de sesión y perfil en
   cada frontera local de transporte. Si la sesión cambia mientras Firestore
   está en curso, no confirma la eliminación de la operación local ni acepta
   una página descargada con el cursor anterior. La operación remota inmutable
   que ya alcanzó Firestore puede quedar publicada, pero el outbox local se
   conserva para reintentar idempotentemente.

Falta para activar:
1. Cableado controlado en `app.js`: importar coordinador y etapa de aplicación
   detrás de un flag apagado, inyectar las funciones Firestore necesarias,
   definir disparadores (desbloqueo/online/manual), estado visible y precache
   en `sw.js`.
2. Probar el recorrido integrado con el emulador Firestore y dos instancias
   de runtime, incluidos cambio de perfil durante transporte/aplicación.
3. Revisión explícita de reglas mínimas y decisión de Erick antes de publicar
   reglas o encender sync. Nada de esto requiere activar facturación.

## 14. PR #154 (reglas Firestore estrictas, borrador)

Qué contiene: workflow de emulador, test `firebase-emulator-vault.mjs` y
reglas que solo permiten crear/actualizar `users/{uid}/records|preferences`
si son sobres familiares cifrados, más reglas RANK de su época.

Qué lo bloquea exactamente hoy:

1. **Base vieja y conflicto**: su base quedó 144 commits atrás de main y
   `git merge-tree` confirma conflicto de contenido en
   `firebase/firestore.rules`. Sus reglas RANK ya fueron superadas por las
   de main (alias + `privateOwners`); fusionarlo tal cual regresaría eso.
2. **Diseño desalineado con el transporte actual**: #154 espera sobres en
   `users/{uid}/records|preferences`, pero el transporte cifrado de main
   escribe operaciones opacas en
   `users/{uid}/familyVaultProfiles/{profileId}/operations`. Las reglas
   estrictas de #154 no son el requisito del transporte; son el cierre del
   sync legacy en claro.
3. **Rompería el sync legacy vigente**: sin bóveda, `flushOutbox()` y
   `syncPreferences()` escriben registros/preferencias/tombstones en claro
   en esas colecciones, y los Workers de Fito/RANK leen de ahí. Publicar
   esas reglas hoy dejaría a los usuarios sin bóveda sin sincronizar.
4. Su propio cuerpo lo declara bloqueado hasta integrar el sobre cifrado en
   runtime/outbox con pruebas de ida y vuelta. La etapa de aplicación ya está
   implementada y probada en PR #253, pero sigue sin estar cableada en app.js
   ni habilitada en producción.

Cómo desbloquearlo sin activar reglas de producción:

1. Recrear el PR sobre main actual (no rebasar el viejo): conservar solo la
   parte de registros/preferencias estrictos y su test de emulador adaptado,
   descartando el workflow duplicado (ya existe `rank-emulator.yml`) y las
   reglas RANK superadas.
2. Mantenerlo en borrador hasta que: (a) el transporte cifrado aplique con
   frontera causal (#196/#199) y pase ida y vuelta en emulador, (b) el sync
   legacy en claro se retire o se migre (incluidos lectores Fito/RANK), y
   (c) exista plan de migración para documentos en claro ya en Firestore.
3. Fusionar el archivo de reglas a main no las despliega; el despliegue
   (`firebase deploy --only firestore:rules` o consola) es un paso manual
   posterior y separado que requiere decisión explícita. Hasta ese paso,
   producción sigue con las reglas que tenga publicadas hoy.

## 15. Épocas remotas: auditoría y bloqueo de handoff

La rama PR #253 añade un ancla autenticada y manifiestos inmutables, y el
transporte ahora pagina solo documentos cuyo `epoch` coincide con el ancla
activa. Las operaciones de épocas anteriores permanecen en Firestore y no
entran en el inbox vigente. El motor vuelve a validar el epoch de cada
documento, por lo que una respuesta remota manipulada no puede introducir
una operación obsoleta.

Esto resuelve el bloqueo del escaneo por documentos históricos, pero **no**
implementa migración ni handoff de historial entre épocas.

Hallazgos que impiden declarar completa la rotación remota:

1. `FamilyVaultRuntime.rotateDataEncryptionKey()` rota localmente la DEK
   familiar y re-cifra los stores IndexedDB, pero no actualiza el ancla
   remota, no crea un manifiesto remoto y no vuelve a cifrar operaciones
   históricas almacenadas en Firestore. La rotación local y la época remota
   todavía no forman una única operación coordinada.
2. Corregido posteriormente en PR #253: `readEpochAnchor()` recupera los
   manifiestos históricos, valida sus identidades y ejecuta
   `verifyFamilyVaultEpochChain()` contra el ancla. El adaptador rechaza una
   cadena alterada; la prueba de tampering está en
   `tests/firestore-family-vault-remote-adapter.mjs`. Esto valida la lectura
   del cliente, pero no sustituye las garantías de escritura de las reglas.
3. Las reglas Firestore exigen manifiestos inmutables y avance monotónico del
   ancla, y las operaciones nuevas deben usar la época activa. Sin embargo,
   la regla de creación del ancla no exige la existencia del manifiesto 1;
   la creación de un manifiesto no comprueba que corresponda al estado de
   migración vigente; y el avance del ancla no comprueba con `getAfter()`
   que el manifiesto de destino exista y coincida. La lectura cliente detecta
   parte de esos estados incompletos, pero no sustituye las garantías de
   escritura del servidor.
4. El ancla puede avanzar como máximo una época por actualización, pero la
   regla permite mantener el mismo epoch y cambiar el estado. No existe aún
   una máquina de estados formal que vincule `active → migrating → active`
   con un handoff completado y verificable.

Por tanto, no se debe incrementar el ancla como consecuencia automática de
una rotación local, ni eliminar, re-etiquetar o volver a cifrar documentos
históricos de forma oportunista.

### Protocolo requerido antes de habilitar handoff

- Definir un manifiesto versionado con hash determinista calculado sobre un
  conjunto exacto de campos canónicos; validar el hash con WebCrypto y no
  aceptar cadenas arbitrarias como prueba de integridad.
- Verificar la cadena completa desde el manifiesto inicial hasta la época
  activa, incluyendo continuidad de epoch y enlace de hashes.
- Hacer que las reglas Firestore exijan, mediante `existsAfter()` y
  `getAfter()`, que el manifiesto de destino exista en la misma transacción
  que publica el ancla; restringir los cambios de estado y evitar saltos,
  retrocesos o reactivaciones incompletas.
- Definir un handoff explícito: detener escrituras de la época anterior,
  autenticar y descifrar localmente todo el material que se migrará, re-cifrar
  bajo las claves de destino, publicar manifiesto y ancla de forma atómica,
  y conservar el historial anterior como archivo de solo lectura.
- Probar interrupciones y reintentos en cada fase, dos dispositivos
  concurrentes, dispositivo atrasado, restauración de respaldo y pérdida de
  conectividad. Un dispositivo atrasado debe poder recuperar un snapshot
  autenticado o quedar bloqueado con un diagnóstico claro; nunca debe
  reinterpretar paquetes de una época anterior como actuales.

Hasta que ese protocolo esté implementado y validado, la rotación DEK local
debe considerarse independiente del transporte remoto. La sincronización
continúa desactivada y la restauración con historial causal sigue fallando
cerrada.

### Implementación incremental: verificador canónico aislado

Se añadió `family-vault-epoch-manifest.mjs` con:

- Serialización JSON UTF-8 de campos fijos y orden fijo.
- SHA-256 mediante WebCrypto, sin aceptar campos extra.
- Verificación del hash del manifiesto antes de confiar en sus metadatos.
- Verificación de cadena continua desde `genesis`, sin saltos de época,
  con enlace exacto al hash del manifiesto anterior.
- Comparación final con el ancla activa.

Se añadieron pruebas de hash válido, modificación de contenido, enlace
anterior incorrecto y ancla divergente. La suite completa y el emulador
Firestore pasan en CI #1594.

**Límite deliberado:** el verificador sí está conectado a
`readEpochAnchor()` en la rama PR #253, pero no se ha añadido una migración
ni un protocolo de publicación/handoff. Las reglas Firestore no exigen todavía
la verificación criptográfica de toda la cadena en el servidor. La publicación
de manifiestos, el avance del ancla y el handoff siguen deshabilitados.


## 16. Criterio de alcance para una aplicación familiar

La auditoría anterior enumera controles que serían razonables en un sistema de
alto riesgo, pero no todos son requisitos para NIÚMI. Para esta aplicación
familiar se adopta el siguiente alcance proporcional:

- Mantener el cifrado de datos familiares, la separación por perfil y la
  autenticación de las operaciones antes de aplicarlas.
- Mantener respaldos recuperables y transacciones locales atómicas para evitar
  pérdida o mezcla de datos.
- Mantener las operaciones remotas inmutables y validar que pertenezcan al
  perfil y a la época activa mientras exista el transporte por épocas.
- No implementar por ahora una cadena criptográfica histórica completa,
  snapshots de handoff, una máquina de estados de migración ni re-cifrado
  remoto de todo el historial. Su coste de desarrollo y mantenimiento no se
  justifica mientras la sincronización siga apagada y no exista una necesidad
  familiar concreta que lo requiera.
- No convertir una rotación local de clave en una rotación remota implícita.
  Si en el futuro se necesita cambiar de época, se elegirá una operación
  explícita y sencilla, con copia de seguridad y recuperación probadas; si no
  puede hacerse sin riesgo razonable, se bloqueará esa acción y se explicará
  al usuario.

El verificador canónico de manifiestos queda como experimento aislado, no como
bloqueante del uso local de la bóveda ni como requisito para la primera versión
de sincronización familiar. Antes de habilitar sync real bastará con validar
los escenarios de uso previstos (dos dispositivos, reintento, cambio de perfil,
conflicto y restauración) y revisar las reglas mínimas necesarias. No se
publicarán reglas ni se activará sincronización remota como parte de este PR.

Este criterio sustituye la lista de protocolo exhaustivo de la sección 15
como hoja de ruta inmediata. Los puntos de auditoría permanecen documentados
como riesgos conocidos, no como tareas obligatorias que deban implementarse
ahora.

## 17. Auditoría de seguridad y privacidad, paso 2 (2026-12-24)

Alcance: árbol candidato del PR #253 (main `73d2f908` + su diff), en
borrador, sin fusionar, sin activar sincronización y sin desplegar reglas.
Prueba ejecutable: `tests/family-vault-security-privacy-audit.mjs` (CI la
corre como parte de `tests/*.mjs`). Lo que solo existe en esta rama y no en
main: aplicación autenticada del inbox, rotación de la DEK familiar,
verificador canónico de manifiestos de época y las correcciones de esta
sección. Nada de eso está cableado a `app.js` ni a la interfaz.

Correcciones hechas en la rama:

- **Sesiones:** `FamilyProfileKeyring.dispose()` y
  `EncryptedVaultRepository.dispose()` invalidan terminalmente una sesión.
  Antes, una referencia vieja al llavero conservaba la clave familiar y los
  descriptores y podía volver a desbloquear perfiles tras `runtime.lock()`
  sin PIN; el bloqueo suave (`lock()`) queda solo para la transición
  interna ya autenticada con PIN. El respaldo familiar ya no revive el
  llavero si la bóveda se bloqueó durante la exportación.
- **Inbox:** la autenticación ahora descifra también el paquete interno de
  registro/preferencia. Antes un sobre externo válido con paquete interno
  ilegible o de otro registro se almacenaba y rompía todas las lecturas
  posteriores del perfil.
- **Eliminación de perfil:** las filas nuevas de reloj causal llevan
  `profileId` y la purga elimina también el cursor de inbox. Antes los
  relojes (id con hash, sin perfil) y el cursor sobrevivían a la
  eliminación. Las filas de reloj anteriores sin `profileId` no se pueden
  atribuir con seguridad y permanecen como metadatos hasta una migración.
  La interfaz ahora declara que respaldos descargados y copias de
  migración/restauración no se borran al eliminar un perfil.
- **Activación familiar:** una construcción de `FamilyVaultRuntime` en
  `app.js` no pasaba `deviceId` y la activación desde migración lanzaba
  siempre; corregido y cubierto por prueba.
- **Textos honestos:** rotar la clave de recuperación declara que el
  recuerdo del dispositivo sigue vigente; la cabecera de `vault-crypto`
  ya no afirma que la rotación de DEK no existe, y declara que la rotación
  de DEK por perfil sigue sin existir.

Limitaciones que siguen abiertas (no demostradas o no corregidas aquí):

- PBKDF2-SHA256 con 310 000 iteraciones y contraseña de bóveda mínima de
  8 caracteres (respaldo: 12). Subir a la recomendación actual exige
  migración de descriptores/verificadores; no se hizo en esta auditoría.
- Las copias heredadas en texto claro (`records`/`prefs`/`outbox`) y los
  namespaces de staging de migración/restauración conservan datos tras
  activar la bóveda familiar; la purga en modo familiar sigue bloqueada a
  propósito hasta una revisión específica. «Datos cifrados» no describe
  todo el dispositivo mientras esas copias existan.
- Metadatos en claro locales y remotos: id físico de registro
  (`perfil::id-lógico`), nombre de clave de preferencia por perfil,
  `profileId`/`createdAt`/estado en inbox-outbox, frontera causal
  (entidad, acción, dispositivo, hora) y, si algún día se activa el
  transporte, `profileId`/`epoch`/`createdAt`/tamaño en Firestore.
- El administrador puede, por diseño, desbloquear todas las claves de
  perfil, restablecer PIN, crear el respaldo familiar completo y eliminar
  perfiles. `runtime.base`/`keyring`/`familyVaultKey` son campos públicos:
  la separación admin/perfil es de aplicación y PIN, no una frontera
  contra código del mismo origen.
- Sin rotación de DEK por perfil, sin onboarding real de segundo
  dispositivo, sin resolución de conflictos en interfaz, sin handoff de
  época causal (restaurar con historial causal sigue bloqueado) y sin
  verificación del hash de manifiesto en `readEpochAnchor()`/reglas
  (dependencia del PR #252 y de una migración coordinada).
- El desbloqueo recordado de 30 días envuelve la DEK con una clave no
  extraíble en IndexedDB, no en un llavero del sistema operativo; quien
  controle el perfil del navegador puede usarla hasta que venza, aunque
  la bóveda familiar sigue pidiendo el PIN maestro.

## 18. Matriz de veredicto de seguridad y privacidad (paso 2)

Esta matriz separa garantías probadas en el árbol candidato de #253,
limitaciones conocidas y aspectos que no se deben presentar como protección
absoluta. La ejecución de CI no sustituye una auditoría independiente del
dispositivo, navegador ni código del mismo origen.

| Área | Resultado | Evidencia y límite |
|---|---|---|
| Cifrado de datos | **Parcial: aprobado para el namespace familiar** | AES-256-GCM, DEK aleatoria, AAD ligada a contexto y claves de perfil independientes; pruebas de alteración y cruce de perfil/almacén/registro. No cubre las copias legacy en claro ni todos los namespaces de staging. |
| Aislamiento de perfiles | **Aprobado dentro del modelo de amenazas declarado** | Un perfil no obtiene la clave de otro y los paquetes ligados a otro perfil/registro se rechazan. El administrador sí puede recuperar todos los perfiles por diseño; código JavaScript del mismo origen no queda aislado por los PIN. |
| PIN | **Aprobado como control de acceso local, no como cifrado** | PIN de seis dígitos almacenado como verificador PBKDF2-SHA256 con salt y bloqueo progresivo. No es una defensa contra quien controla el dispositivo o el origen de la aplicación. |
| Sesiones y bloqueo | **Aprobado en pruebas de ciclo de vida** | dispose() invalida llavero/repositorio; generación de sesión invalida capacidades inbox antiguas; referencias previas no pueden reactivar el objeto invalidado. La transición interna autenticada usa lock() suave y no debe exponerse como cierre terminal. |
| Respaldos y restauración | **Aprobado en pruebas locales para staging y activación atómica** | El preflight valida el sobre y no escribe; el staging cifra records, preferences, outbox e historial causal; `activateRestore()` autentica administrador/perfil, vuelve a validar y promueve los seis conjuntos en una transacción IndexedDB. Rechaza staging alterado, sesión bloqueada, PIN incorrecto, perfiles eliminados y destino con historial causal local. No es onboarding remoto ni prueba de continuidad anti-rollback entre épocas. |
| Recuperación y revocación | **Limitación documentada; no equivale a revocación** | Cambiar contraseña o clave de recuperación re-envuelve la misma DEK. La rotación familiar real está en #253 pero no rota DEK individuales de perfil; no afirmar revocación de una clave de perfil filtrada. |
| Inbox y sincronización | **Aprobado en pruebas locales y de emulador; no habilitado** | Autenticación exterior e interior, perfil/identidad, anti-repetición, frontera causal y commit atómico aplicado/ignorado/conflicto; pruebas de reintento/reinicio y roundtrip cifrado con dos clientes autenticados independientes en Firestore Emulator. `app.js` prepara la pasada manual, pero `FAMILY_VAULT_SYNC_ENABLED=false`; no hay onboarding real de segundo dispositivo ni sincronización de producción. |
| Logs y metadatos | **Parcial** | Los módulos criptográficos/runtime auditados no contienen llamadas console.* y los errores no imprimen payloads. IDs, perfil, fechas, estados y parte de la frontera causal permanecen visibles como metadatos; no se ha probado una auditoría de telemetría/errores del navegador o del hosting. |
| Eliminación | **Parcial; no es borrado total** | La purga actual elimina filas/cursor etiquetados del perfil; relojes legacy sin profileId, respaldos descargados y staging/copias legacy pueden permanecer. No prometer borrado criptográfico o físico completo. |
| Permisos | **Aprobado dentro del modelo familiar declarado** | PIN individual no autentica como administrador y PIN maestro no autentica como perfil individual. El administrador conserva capacidades globales; no hay aislamiento contra el propietario del dispositivo o código del mismo origen. |

### Hallazgos que impiden un cierre de privacidad sin reservas

1. **Datos legacy en claro:** después de activar la bóveda familiar pueden seguir existiendo
   registros, preferencias y outbox en stores anteriores, además de staging de
   migración/restauración. La app no debe describir el dispositivo completo como
   cifrado mientras esas copias no se hayan inventariado y eliminado con un
   procedimiento seguro y probado.
2. **Borrado incompleto por diseño:** los relojes causales antiguos sin
   profileId no pueden atribuirse con seguridad y no se purgan automáticamente.
   Los archivos descargados y copias externas no pueden borrarse desde la app.
3. **Modelo de administrador:** la separación por PIN no protege frente al
   administrador, al dueño del dispositivo ni a scripts del mismo origen.
4. **Revocación:** no existe rotación de DEK individual de perfil. La rotación
   familiar de #253 es código de rama, no una función disponible en la interfaz
   ni una garantía de revocación por perfil.
5. **Metadatos:** el cifrado protege el contenido, no todos los identificadores,
   estados, tiempos y relaciones operativas.
6. **Recuperación entre dispositivos:** no hay onboarding/recuperación de un
   segundo dispositivo ni handoff de época causal validado de extremo a extremo.

### Veredicto del paso 2

**Auditoría automatizada de rama: PASS. Cierre integral de seguridad y
privacidad: NO APROBADO todavía.**

No se observan fallos críticos en las pruebas automatizadas actuales del
alcance revisado, pero hay limitaciones de privacidad de impacto alto para
quien espere que activar la bóveda cifre y borre todo rastro local. El uso
local puede considerarse candidato a cierre solo si el usuario acepta
explícitamente el modelo de administrador y la persistencia de copias legacy,
o si se implementa y prueba una purga/migración específica antes de declararlo
cerrado. No se activa sincronización ni se despliegan reglas como parte de
este paso.

## 19. Inventario de copias locales y decisión sobre la purga familiar

La revisión del flujo de migración de `app.js`, la activación de
`FamilyVaultRuntime` y los adaptadores de IndexedDB distingue estos grupos:

| Almacenes IndexedDB | Contenido/función | Decisión |
|---|---|---|
| `records`, `prefs`, `outbox` | Almacenes heredados de la aplicación; pueden contener datos y operaciones en claro anteriores a la bóveda. | **Candidatos a purga**, pero solo tras verificar migración familiar y una copia cifrada recuperable. |
| `vaultRecords`, `vaultPreferences`, `vaultOutbox` | Repositorio de la bóveda anterior; el repositorio exige sobres cifrados. | No clasificarlos como texto claro ni borrarlos en la purga legacy. Requieren política de retención/migración separada. |
| `familyVaultRecords`, `familyVaultPreferences`, `familyVaultOutbox` | Staging de migración familiar; recibe filas cifradas y se conserva para auditoría/cutover. | No purgar junto con los stores legacy. |
| `familyRestoreVaultRecords`, `familyRestoreVaultPreferences`, `familyRestoreVaultOutbox` | Staging de restauración familiar validada, cifrado antes de promoción. | No purgar junto con los stores legacy; su limpieza requiere una política explícita de retención y recuperación. |
| `profileVaultRecords`, `profileVaultPreferences`, `profileVaultOutbox` | Namespace familiar activo; solo admite sobres cifrados y está protegido por marcadores de activación. | Nunca incluir en una purga de copias legacy. |
| `profileVaultInbox`, `profileVaultClocks` | Inbox cifrado y metadatos de frontera causal. | Nunca incluir en una purga de copias legacy. |

### Estado del procedimiento actual

- `purgePlaintextVaultCopies()` en `app.js` borra únicamente
  `records`, `prefs` y `outbox`, y escribe el marcador
  `plaintextPurged` dentro de la transacción. No borra el store de metadatos
  completo ni los namespaces cifrados.
- Ese procedimiento **rechaza explícitamente** la ejecución cuando el runtime
  es `FamilyVaultRuntime`. Por tanto, el botón deshabilitado en modalidad
  familiar es una protección deliberada, no una purga ya disponible.
- La activación familiar comprueba el staging cifrado, las claves y los
  marcadores de conteo antes de cambiar al namespace `profileVault`. No
  constituye por sí sola una prueba de que una copia externa descargada se
  pueda restaurar; esa comprobación debe realizarse aparte.
- El staging cifrado no equivale a texto claro, pero tampoco debe confundirse
  con una copia de seguridad independiente: comparte el mismo dispositivo y
  el mismo contexto de almacenamiento.

### Condiciones mínimas para habilitar una purga en modo familiar

1. Exigir runtime activo y perfil principal desbloqueado; validar en una misma
   lectura que `familyVaultCutover` y `familyVaultActive` están activos,
   coinciden en fingerprint, lista de perfiles y conteos, y que el runtime
   corresponde al namespace activo.
2. Comprobar que cada perfil del manifiesto está presente y que los datos
   cifrados activos pueden leerse con sus claves individuales. Una verificación
   hecha solo con el perfil principal no basta.
3. Exigir un respaldo familiar portable recién exportado y una restauración
   de prueba en staging aislado que valide contraseña, integridad, todos los
   perfiles y conteos. La mera existencia de un archivo o un clic de descarga
   no demuestra que sea recuperable.
4. Antes de borrar, enumerar y mostrar al administrador solo los stores que se
   eliminarán: `records`, `prefs`, `outbox`. No borrar stores de bóveda,
   staging, restore, inbox, relojes ni metadatos.
5. Hacer la purga de esos tres stores y escribir `plaintextPurged=true`
   en una única transacción IndexedDB. Ante cualquier fallo, abortar la
   transacción completa y conservar los datos.
6. Después de la transacción, bloquear y volver a abrir la bóveda familiar;
   comprobar todos los perfiles, registros, preferencias y outbox, y confirmar
   que no se intenta volver a importar desde los stores legacy.
7. Mantener el aviso de que respaldos descargados, exportaciones individuales
   y copias fuera de IndexedDB no se eliminan con esta operación.

### Decisión de esta auditoría

**La purga familiar no se habilita en #253.** La implementación actual carece
de una verificación de restauración portable reciente y de una prueba de
lectura integral de todos los perfiles inmediatamente antes de borrar. Añadir
solo un `clear()` condicionado al estado del runtime sería insuficiente y
podría eliminar la única copia recuperable de un perfil.

Se conserva el bloqueo fail-closed. Los stores legacy pueden seguir ocupando
espacio y contienen potencialmente datos en claro; por ello el cierre local
queda condicionado a que Erick acepte conscientemente esa retención o autorice
un trabajo separado que implemente y pruebe el procedimiento anterior. No se
borró ningún dato local ni se cambió el comportamiento de producción en esta
auditoría.

## 20. Sesión coordinada de transporte y aplicación (paso de integración)

Se añade `family-vault-sync-session.mjs` como frontera de una pasada completa:
1. Ejecuta el coordinador de transporte cifrado.
2. Comprueba que el mismo perfil y generación de sesión siguen activos.
3. Solo ante `transported-not-applied` ejecuta `applyFamilyVaultInbox()`.
4. Comprueba nuevamente la sesión y devuelve los conteos aplicados/ignorados/conflictos.

La sesión:
- Está desactivada por defecto y no inicializa Firebase, no programa tareas,
  no registra listeners y no modifica reglas ni datos remotos.
- Rechaza resultados inesperados del coordinador.
- No aplica el inbox si el runtime se bloquea o cambia de perfil entre la
  respuesta de red y el comienzo de la aplicación.
- Tiene pruebas unitarias para el camino correcto, modo desactivado, resultado
  inesperado y cambio de sesión entre transporte y aplicación.

La integración de `app.js` ya importa el coordinador y la sesión y
prepara una función de pasada manual con las dependencias Firestore requeridas.
La constante `FAMILY_VAULT_SYNC_ENABLED` permanece fijada en `false`; por
tanto, la función retorna `disabled` antes de validar la sesión, inicializar
Firebase o acceder a la red. No existe un listener ni un disparador automático
que pueda iniciar esta ruta. Los módulos de la ruta y sus dependencias quedan
incluidos en el precache del service worker.

Esta integración es solo una preparación controlada: no habilita sync real,
no despliega reglas Firestore, no fusiona el PR ni toca producción. La
rotación individual de DEK ya está implementada, conectada a la interfaz y
cubierta por pruebas de rotación, aislamiento y concurrencia. El roundtrip de transporte cifrado con dos clientes autenticados independientes,
la aplicación del inbox, los conflictos y la recuperación tras reinicio ya
pasan en Firestore Emulator en CI. Siguen abiertos el onboarding real del
segundo dispositivo, el handoff de claves entre épocas y la revisión final de
reglas antes de cualquier activación de transporte. El precache incluye el
grafo de módulos de la ruta Family Vault. La validación general y las pruebas
de privacidad RANK del head actual del PR finalizaron correctamente en CI;
esto no autoriza activar sincronización.

## 15. Restauración causal portable: activación local implementada

El formato portable ya incluye un bloque `causalState` autenticado dentro del
sobre cifrado y versionado de forma independiente:

```text
causalState: {
  version: 1,
  inbox: [opaque encrypted inbox rows, including terminal status],
  clocks: [profile/entity hashed key, profileId, clock, lastApplied, frontier],
  cursors: [{ profileId, value }]
}
```

Implementado y cubierto por pruebas locales:

- El exportador valida identidad de perfil, IDs, sobres cifrados, estados del
  inbox, relojes vectoriales, fronteras causales y cursores.
- El preflight descifra y valida el respaldo sin escribir ni activar datos.
- El staging cifra de nuevo records, preferences, outbox, inbox, clocks y
  cursors en stores separados. Verifica conteos y contenido y termina como
  `verified-not-activated`; los stores activos no se tocan.
- `FamilyVaultRuntime.activateRestore()` exige autorización del administrador
  actual, vuelve a autenticar el administrador y el PIN del perfil destino,
  valida todos los perfiles y sobres, y comprueba que el staging no haya
  cambiado.
- La promoción de los seis conjuntos y los marcadores activos ocurre en una
  única transacción IndexedDB. Si la transacción falla, los stores activos y
  sus marcadores permanecen intactos.
- El runtime rechaza restauraciones con historial causal local previo en el
  destino. No borra inbox, relojes ni cursores para forzar una restauración.
- La restauración conserva el estado terminal del inbox, la frontera causal y
  los cursores del respaldo. El staging se conserva para auditoría.

Pruebas de fallo cubren staging alterado, PIN incorrecto, cambio de sesión,
perfiles eliminados, historial causal local y fallo de la transacción final.
También existe una prueba positiva de restauración con inbox, reloj y cursor
no vacíos.

Límites todavía abiertos:

- Esta activación es una operación local de recuperación/importación; no es
  todavía un flujo guiado de onboarding de un segundo dispositivo.
- No publica una nueva época remota ni completa el handoff de claves/estado
  causal con Firestore. No se debe habilitar sincronización de producción.
- No existe todavía una prueba integral de anti-rollback que compare la época
  autenticada del respaldo con un ancla remota autoritativa.
- El destino con historial causal local se bloquea deliberadamente; no se
  intenta reconciliar dos historiales independientes.

La activación local de un respaldo causal está implementada y probada en la
rama; el onboarding remoto y el handoff entre épocas siguen pendientes. Hasta
validarlos, `FAMILY_VAULT_SYNC_ENABLED=false` permanece obligatorio.

## 21. Rotación individual de DEK de perfil (PR #253)

La rama de trabajo implementa y conecta una rotación explícita para un perfil
individual. El administrador debe estar en el perfil principal desbloqueado;
selecciona el perfil integrante e introduce el PIN maestro. La interfaz pide
confirmación y recomienda disponer de un respaldo familiar reciente antes de
continuar.

El flujo ejecuta `FamilyVaultRuntime.rotateProfileDataEncryptionKey()`:
- Autentica al administrador y desbloquea las claves de perfil necesarias.
- Genera una DEK aleatoria nueva solo para el perfil seleccionado.
- Descifra y vuelve a cifrar sus registros, preferencias, outbox e inbox.
- Actualiza el descriptor de la DEK del perfil y conserva los estados terminales
  del inbox, relojes vectoriales y cursores.
- Usa snapshot/CAS y una única transacción IndexedDB para impedir escrituras
  parciales. Las filas físicas de otros perfiles no se reescriben.
- Si la sesión cambia durante la operación, no reinstala una sesión que ya fue
  bloqueada. Los fallos de autenticación, integridad o snapshot abortan el
  cambio.

La nueva acción aparece en Administración familiar local y está disponible
solo desde el perfil principal con Family Vault desbloqueado. No cambia el PIN
individual, no habilita sincronización y no borra datos. El control es para
perfiles integrantes; la DEK familiar continúa teniendo su propia acción de
rotación en Privacidad.

Validación del commit de interfaz `d2a156e`: NIÚMI validation y RANK alias
privacy tests finalizaron con `success`. La rama permanece en PR #253 como
borrador, sin merge ni despliegue de producción.


## 17. Onboarding de un segundo usuario/dispositivo: límite comprobado

La prueba de dos dispositivos existente no equivale todavía al onboarding
familiar real:

- `tests/family-vault-two-device-firestore-emulator.mjs` crea dos clientes
  Firestore independientes con **el mismo Firebase UID**. También entrega
  directamente la misma `familyVaultKey` a los dos runtimes de prueba.
  Valida transporte cifrado, aplicación, conflictos y recuperación, pero no
  valida una invitación aceptada por otra cuenta ni el intercambio de claves.
- El transporte actual guarda datos bajo
  `users/{uid}/familyVaultProfiles/{profileId}`. Las reglas exigen
  `request.auth.uid == uid`. Por ello, un miembro invitado con otro UID,
  aunque tenga membresía activa en el grupo, no puede leer ni escribir la
  bóveda que pertenece al UID del propietario.
- `FamilyProfileKeyring` envuelve las claves de perfil con la clave familiar
  local. El flujo actual no crea ni consume un sobre de invitación que entregue
  al segundo usuario una clave de perfil de forma autenticada y cifrada.

**Conclusión:** la sincronización entre dos instalaciones de la misma cuenta
está probada en emulador; el onboarding entre cuentas familiares distintas
no está implementado. No debe describirse como una función terminada.

No se debe resolver eliminando la condición `request.auth.uid == uid` ni
concediendo acceso a cualquier `activeMember`: eso ampliaría el acceso a
todas las bóvedas bajo el UID propietario sin una concesión específica por
perfil. El diseño mínimo pendiente es una concesión explícita por perfil,
vinculada a una invitación aceptada y al UID destinatario, más un sobre de
clave de perfil cifrado para ese destinatario. El servidor debe poder validar
la autorización sin recibir claves en claro; la revocación debe impedir nuevas
lecturas/escrituras y el cliente debe fallar cerrado si la concesión no existe.

Hasta implementar y probar ese flujo con dos UIDs distintos en Firestore
Emulator, el segundo dispositivo solo puede considerarse cubierto cuando usa
la misma identidad Firebase y ya dispone de las claves locales por un medio
independiente. No activar reglas ni sincronización de producción para probarlo.
