# NIÚMI 1.4 — Tu nuevo yo

Actualización integral construida sobre NIÚMI 1.3.2.

## Incluye
- Navegación y módulos existentes de NIÚMI 1.3.2.
- Vista semanal del planificador de comidas, organizada por día.
- Lista de compras interactiva: marcar productos como comprados o pendientes, con persistencia en IndexedDB y sincronización mediante el flujo existente de registros.
- Panel de objetivos con estado y acción para marcar objetivos completados.
- Resumen descriptivo de las últimas revisiones diarias.
- Accesos directos desde el dashboard a planificación, objetivos y revisión diaria.
- Caché PWA versionada para forzar la actualización de recursos.

## Publicación
1. Reemplazar `public/` completa en el repositorio GitHub.
2. Reemplazar `README.md`.
3. Conservar `wrangler.jsonc` y `.gitignore`.
4. Hacer commit en `main`; Cloudflare Workers Builds realiza el despliegue.

## Datos y limitaciones
- Los registros se guardan primero en IndexedDB. Con sesión iniciada y conexión, el flujo actual intenta sincronizarlos con Firestore.
- La lista de compras y objetivos utilizan registros estándar y sus acciones se guardan como actualizaciones de esos registros.
- El resumen de revisiones es descriptivo; no es una evaluación clínica.
- No hay cifrado de extremo a extremo, permisos familiares ni integración automática con Apple Health/Health Connect.
- No guardar expedientes clínicos sensibles hasta completar una revisión de seguridad y sincronización.

## Validación
Se debe validar en Safari real: navegación, alta/edición/eliminación, lista de compras, objetivos, revisión diaria, autenticación y sincronización entre dos dispositivos.
