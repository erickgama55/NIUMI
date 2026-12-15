# NIÚMI 3.0.3 — Aislamiento de Fito y datos locales

## Corrección
- La configuración de Fito IA ya no depende de que los datos locales estén vinculados a la cuenta actual.
- El endpoint de Fito y la memoria privada de Fito se guardan en Firestore bajo `users/{uid}/preferences/`, con documentos `profile:owner:_fitoEndpoint` y `profile:owner:fitoMemory`.
- El consentimiento sigue siendo individual, explícito y revocable en `users/{uid}/consents/fitoIA`.
- Fito IA consulta únicamente el contexto remoto de Firestore correspondiente al UID autenticado mediante el Worker. No lee ni envía registros locales bloqueados.
- El bloqueo de datos locales continúa protegiendo registros, preferencias heredadas, bóveda, exportación, migración y sincronización.
- Se actualizó la caché del service worker para forzar la descarga de esta versión.

## No cambia
- Reglas de Firestore.
- Worker de Cloudflare.
- Estructura de registros y perfiles.
- Datos existentes de IndexedDB o Firestore.

## Validación
Las pruebas locales incluidas pasan. La conexión real a Firebase/Cloudflare y el flujo en Safari deben probarse después del despliegue.
