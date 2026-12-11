# NIÚMI 1.2 — Expansión de módulos

Actualización amplia sobre la base 1.1. Mantiene HTML/CSS/JS, IndexedDB, Firebase Authentication, Firestore y Cloudflare Workers Static Assets.

## Nuevos módulos
- Planificador semanal de comidas.
- Biblioteca personal de rutinas.
- Objetivos y metas medibles.
- Recuperación y fatiga percibida.
- Lista de compras con cantidades, prioridades y costos.
- Presupuesto personal de bienestar.
- Agenda de bienestar.
- Revisión diaria (check-in).

Los nuevos módulos utilizan el sistema existente de registros, historial, búsqueda, edición, eliminación y sincronización de registros por UID.

## Mejoras
- Cola local de eliminaciones pendientes: las eliminaciones sin conexión se reintentan al iniciar la sincronización de la cuenta.
- Panel de privacidad actualizado para reflejar el estado real de Firebase y las funciones aún pendientes.
- Navegación ampliada, adaptable a móvil.
- Caché PWA versionada a v1.2.
- Respaldo JSON actualizado con versión 1.2.

## Publicación
Reemplazar `public/` completo y `README.md` en GitHub, conservar `wrangler.jsonc` y `.gitignore`, hacer commit en `main` y esperar el despliegue automático de Cloudflare.

## Limitaciones conocidas
- Sin cifrado extremo a extremo ni cifrado adicional de IndexedDB.
- Preferencias y perfil aún no se sincronizan de forma integral; la sincronización actual cubre registros.
- No hay permisos familiares/profesionales, notificaciones push, integraciones Apple Health/Health Connect ni IA conectada para Fito.
- Los nuevos registros son organizadores personales, no sustituyen sistemas clínicos, bancarios o de agenda con notificaciones.
- Antes de introducir datos clínicos sensibles, se requiere auditoría de seguridad y pruebas de sincronización/conflictos.
