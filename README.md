# NIÚMI 1.6 — Tu nuevo yo

Actualización integral de planificación, seguimiento y calidad de datos, basada en NIÚMI 1.5.

## Novedades 1.6
- Resumen contextual en los módulos con registros: actividad de los últimos 7 días, total acumulado y último registro.
- Indicadores específicos para nutrición, ejercicio, hidratación, lista de compras, objetivos y presupuesto.
- Validación numérica reforzada con rangos razonables en campos frecuentes.
- Identificación de versión 1.6 y caché PWA renovada.
- Conserva catálogo personal, calculadora de porciones, progresión de cargas, módulos, IndexedDB y conexión Firebase existentes.

## Publicación
Reemplaza `public/` completa en GitHub y actualiza este README. Conserva `wrangler.jsonc` y `.gitignore`. Haz commit en `main`; Cloudflare Workers Builds debe desplegar automáticamente.

## Límites y seguridad
- Los resúmenes son descriptivos y dependen de los datos capturados; no son diagnósticos ni recomendaciones clínicas.
- Firebase sincroniza registros según la configuración y reglas existentes; esta actualización no incorpora cifrado extremo a extremo ni permisos familiares.
- Fito sigue siendo local por reglas de palabras clave, no un modelo de IA.
- No hay conexión real con Apple Health/Health Connect ni notificaciones externas.
- Mantener Firebase en Spark y no activar facturación sin autorización.
- No almacenar expedientes clínicos altamente sensibles hasta completar auditoría y controles de seguridad.
