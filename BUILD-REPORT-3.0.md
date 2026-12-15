# NIÚMI 3.0.2 — Informe de revisión y validación local

## Cambios respecto al paquete 3.0.0 recibido

- Se eliminó el comodín recursivo `/users/{uid}/{document=**}` de las reglas Firestore. Ese comodín se superponía con `users/{uid}/consents/fitoIA` y, por la semántica OR de reglas coincidentes, podía permitir operaciones que la regla específica pretendía prohibir.
- Se añadieron reglas explícitas para `users/{uid}/records/{recordId}`, `preferences/{preferenceId}` y `devices/{deviceId}`. Se conserva la estructura de rutas que usa la aplicación y que consulta Fito.
- El consentimiento `users/{uid}/consents/fitoIA` permanece con reglas independientes: solo el propietario puede leerlo; otorgar/reactivar requiere membresía activa y correo verificado; revocar sigue permitido al propietario aunque su membresía haya sido revocada; borrar el documento está denegado.
- La revocación de miembros e invitaciones exige que `revokedBy` coincida con el UID del administrador y que `revokedAt` sea Timestamp.
- El validador de endpoint acepta `niumi-fito` y nombres numerados como `niumi-fito2` y `niumi-fito3`, conservando HTTPS obligatorio y restricciones contra credenciales, puertos, rutas, query strings y hosts externos.
- Se actualizó la prueba de humo que esperaba una implementación antigua de normalización de preferencias. Ahora prueba la función real `normalizeProfilePreferenceKey()` y verifica las rutas explícitas de Firestore.
- Se agregó `.firebaserc` con proyecto predeterminado `niumioax` y se añadió su verificación a la prueba de integridad.
- Se actualizó la versión visible y el identificador interno a 3.0.2.

## Pruebas locales ejecutadas

Todas las pruebas siguientes pasan en este entorno:

```bash
node tests/fito-endpoint-security.mjs
node tests/fito-worker-runtime.mjs
node tests/profile-isolation.mjs
node tests/project-integrity.mjs
node tests/smoke-family-fito.mjs
node tests/vault-integrity.mjs
node --input-type=module --check < app.js
node --check fito-worker/worker.js
```

La prueba `smoke-family-fito.mjs` fallaba en el paquete recibido porque buscaba una cadena de código que ya no existe en `app.js`; la prueba fue actualizada para verificar la función actual, no se cambió el comportamiento de la aplicación para satisfacer una cadena antigua.

## Validaciones pendientes — no afirmar producción verificada

- No se ejecutó Firebase Emulator Suite ni un compilador oficial de Firestore Rules en este entorno. Las reglas necesitan validación en Emulator antes de publicarse.
- No se desplegaron reglas ni Worker en Firebase o Cloudflare.
- No se realizó una prueba de inicio de sesión/invitación con dos cuentas reales.
- No se probó Safari iOS/iPadOS ni IndexedDB en un dispositivo real.
- No se ejecutó una inferencia real contra Workers AI.
- El patrón de dominio `niumi-fitoN.workers.dev` no prueba que el Worker pertenezca al usuario; debe verificarse manualmente en Cloudflare antes de enviarle un token Firebase.

## Rutas de Firestore previstas

- `groups/niumioax-main/members/{uid}`
- `groups/niumioax-main/invitations/{token}`
- `users/{uid}/records/{recordId}`
- `users/{uid}/preferences/{preferenceId}`
- `users/{uid}/devices/{deviceId}`
- `users/{uid}/consents/fitoIA`

No se deben agregar comodines recursivos sobre `users/{uid}` sin revisar primero que no se superpongan con reglas de consentimiento u otros documentos sensibles.

## Seguridad y operación

- No se modificaron datos locales ni documentos de Firestore.
- No se modificaron secretos, claves de Firebase ni variables de Cloudflare.
- Mantener Firebase en Spark y no activar facturación. No se requiere Firebase Identity Platform para el flujo descrito.
- La bóveda de esta versión cifra datos locales; la sincronización Firestore se pausa mientras la bóveda está activa. Firestore no tiene cifrado de extremo a extremo implementado en esta versión.
- Esta entrega es una candidata corregida para revisión, no una certificación de producción.


## Corrección 3.0.2 — verificación de membresía con bóveda configurada

- La verificación de identidad y membresía Firebase ahora ocurre antes de consultar preferencias locales cifradas.
- Si existe una bóveda configurada pero todavía no hay runtime desbloqueado/activado, se permite comprobar el rol remoto y mostrar el panel de administración, manteniendo bloqueados los datos locales y la sincronización.
- La prueba smoke valida este orden y el comportamiento fail-closed. No se ejecutaron Firebase Emulator ni pruebas contra servicios desplegados.
