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

Pendiente (limitación real, no cerrada por esta auditoría):

- **No hay rotación de la DEK.** Rotar la clave de recuperación o cambiar la
  contraseña solo re-envuelve la misma DEK. Quien haya copiado la credencial
  anterior junto con una copia anterior del descriptor recupera la DEK y
  descifra también los datos escritos después de la rotación (reproducido en
  la auditoría). Lo mismo aplica al desbloqueo de dispositivo de 30 días:
  sobrevive a la rotación porque sigue envolviendo la misma DEK.
- **No hay rotación de claves de datos por perfil**
  (`family-profile-crypto.mjs` crea, desbloquea, exporta e importa material,
  pero no rota). Una clave de perfil filtrada no se puede revocar hoy.
- Rotación verdadera = DEK/clave de perfil nuevas + re-cifrar atómicamente
  registros, preferencias, outbox, inbox, descriptores de perfil y registro
  de desbloqueo de dispositivo, con staging verificable y rollback. Es una
  migración, no un cambio mínimo; queda como trabajo explícito posterior.
  Mientras tanto, la UI ya no afirma que la clave anterior «dejó de ser
  válida» sin matiz.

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

Falta para activar:
1. Validar la etapa de aplicación con pruebas de emulador de dos dispositivos,
   reintentos, escrituras concurrentes y cambio de perfil durante la operación.
2. Cableado en `app.js`: importar el coordinador y la etapa de aplicación
   tras un flag apagado, desestructurar `query/orderBy/startAfter/limit/documentId`
   del SDK, disparadores (desbloqueo/online/manual), estado en UI y precache
   en `sw.js` de los módulos nuevos.
3. Ida y vuelta real entre dos dispositivos/perfiles con emulador y luego
   decisión explícita de Erick para desplegar reglas y encender el flag.
   Nada de esto activa facturación.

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
   runtime/outbox con pruebas de ida y vuelta; el punto 13 muestra que la
   etapa de aplicación del inbox aún no está cableada, aunque la frontera
   causal (#196+#199) ya está en main.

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
