# NIÚMI 3.0.3 — Informe de validación

## Cambio principal
Se desacopló la configuración de Fito IA del estado de propiedad de los datos locales. El endpoint y la memoria de Fito se guardan en preferencias privadas de Firestore bajo el UID autenticado. El consentimiento permanece en el documento específico `users/{uid}/consents/fitoIA`.

Fito envía al Worker únicamente el mensaje y el ID token. El Worker recupera perfil, preferencias, memoria, historial y registros desde Firestore para el UID autenticado. No se lee ni transmite el almacenamiento local bloqueado.

## Seguridad conservada
- Los datos locales de otra cuenta permanecen bloqueados.
- No se modifica `_accountUid` ni se reclama propiedad local automáticamente.
- No se ejecuta migración, borrado ni sincronización de registros locales.
- El Worker sigue verificando token Firebase, correo verificado, membresía activa y consentimiento vigente.
- El endpoint solo acepta HTTPS de Workers.dev con nombre `niumi-fito` o `niumi-fito` seguido de números.
- Las reglas Firestore no se modificaron.

## Pruebas locales
Se ejecutaron las seis pruebas incluidas:
- `tests/project-integrity.mjs`
- `tests/vault-integrity.mjs`
- `tests/profile-isolation.mjs`
- `tests/fito-endpoint-security.mjs`
- `tests/smoke-family-fito.mjs`
- `tests/fito-worker-runtime.mjs`

También se comprobó la sintaxis de `app.js` y `fito-worker/worker.js`.

## Validación externa pendiente
No se desplegó código ni se accedió a las cuentas externas. Después de publicar, probar en Safari:
1. Iniciar sesión con una membresía activa.
2. Abrir Fito y comprobar que endpoint y memoria se cargan desde Firestore.
3. Guardar URL del Worker y aceptar expresamente el aviso.
4. Probar conexión GET y después una consulta Fito.
5. Confirmar que los datos locales de otra cuenta siguen bloqueados.
6. Revocar el consentimiento y verificar que el Worker rechaza nuevas consultas.

No declarar producción verificada hasta completar estas pruebas reales.
