# NIÚMI 3.0 — Informe de validación

## Alcance incorporado

- Acceso por invitación con Firebase Authentication individual, correo verificado, invitaciones de un solo uso y caducidad, revocación de invitaciones y revocación de membresías.
- Reglas Firestore con aislamiento por UID. El rol administrador permite gestionar membresías e invitaciones, no leer los registros privados de otros integrantes.
- Fito Worker valida el ID token Firebase, la membresía activa y el consentimiento guardado en Firestore. Recupera memoria, perfil, preferencias, historial y registros desde la ruta del UID autenticado; filtra además registros al perfil `owner` y no acepta contexto privado enviado por el cliente.
- Bóveda local AES-256-GCM, credencial de recuperación, migración verificable, restauración con reemplazo transaccional y conservación de metadatos locales/consentimiento vigente.
- Exportación cifrada individual para perfiles heredados. La eliminación de copias originales en texto claro exige desbloquear la bóveda, exportar perfiles heredados y confirmar respaldo y clave de recuperación.
- El borrado total local elimina almacenes heredados, cifrados y temporales; conserva la configuración de la bóveda vacía. No elimina documentos de Firestore.
- Protección de identidad fail-closed: los datos locales se mantienen ocultos hasta resolver Firebase Auth y comprobar la pertenencia de la cuenta.

## Revisión adicional de reglas de consentimiento

Durante la revisión se detectó y corrigió una condición que impedía guardar `enabled=true` en `users/{uid}/consents/fitoIA`. Ahora una cuenta verificada con membresía activa puede otorgar o actualizar el consentimiento; el propietario puede revocarlo con `enabled=false` incluso después de perder la membresía. Las reglas mantienen bloqueada la reactivación para miembros revocados. Se actualizó `firebase/RULES-TEST-MATRIX.md` y la prueba estática correspondiente.

## Pruebas ejecutadas

Comandos ejecutados desde la raíz del proyecto:

```bash
node --input-type=module --check < app.js
node --check fito-worker/worker.js
node tests/fito-endpoint-security.mjs
node tests/fito-worker-runtime.mjs
node tests/profile-isolation.mjs
node tests/project-integrity.mjs
node tests/smoke-family-fito.mjs
node tests/vault-integrity.mjs
```

Resultado: todas las comprobaciones anteriores pasan después de la corrección de las reglas de consentimiento. Incluyen pruebas locales de aislamiento por perfil, cifrado, migración, restauración, verificación simulada de JWT RS256, membresía, consentimiento, CORS, límites de solicitud y limitación de frecuencia.

## Validaciones externas pendientes

Estas pruebas locales no sustituyen una validación de despliegue. Antes de usar datos reales:

1. Desplegar `firebase/firestore.rules` al proyecto Firebase correcto y ejecutar la matriz de `firebase/RULES-TEST-MATRIX.md` con Firebase Emulator o cuentas de prueba.
2. Crear el documento inicial del administrador según `firebase/README.md`. No convertir el primer registro libre en administrador.
3. Desplegar `fito-worker/worker.js` en Cloudflare Workers, configurar el binding `AI`, `FIREBASE_PROJECT_ID` y `ALLOWED_ORIGINS` con el origen exacto de la aplicación.
4. Probar inicio de sesión, invitación, aceptación, revocación, cambio de cuenta, exportación, restauración y recuperación en el proyecto Firebase real.
5. Probar el comportamiento de IndexedDB, bóveda y service worker en Safari de iOS/iPadOS y en los navegadores de escritorio que se vayan a utilizar.
6. Hacer una consulta real a Workers AI y verificar el modelo disponible, cuotas gratuitas vigentes y comportamiento al agotar cuota.

## Límites conocidos

- No se ejecutó Firebase Emulator porque Firebase CLI y `@firebase/rules-unit-testing` no están instalados en este entorno.
- No se desplegaron reglas ni Worker en cuentas externas; no se usaron credenciales reales.
- Las pruebas del Worker simulan Firebase, Firestore y Workers AI; no representan una llamada real al servicio.
- El limitador de 20 solicitudes por UID es best-effort por instancia de Worker, no un contador global distribuido.
- La bóveda cifra datos locales. La sincronización Firestore se pausa mientras la bóveda está activa; Firestore no dispone de cifrado extremo a extremo implementado en esta versión.
- La eliminación de copias originales es irreversible. Mantén una copia cifrada externa y la clave de recuperación en un lugar seguro.
- Firebase Spark y Cloudflare Free tienen cuotas y condiciones que pueden cambiar. No actives facturación, no cambies a Firebase Blaze ni contrates Workers Paid para esta instalación.

Este paquete es la entrega de código y configuración de NIÚMI 3.0. No se declara producción verificada hasta completar las validaciones externas anteriores.
