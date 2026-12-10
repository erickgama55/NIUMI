# NIÚMI — versión 0.2 Mega UI

Esta entrega amplía la interfaz con módulos de nutrición, alimentos, recetas, ejercicio, hidratación, sueño, hábitos, salud digestiva, suplementos, medicamentos, laboratorios, cardiovascular, bienestar emocional, rendimiento, lesiones, sustancias, compras, finanzas, familia, profesionales, dispositivos, Fito, ciencia, reportes, privacidad y ajustes.

## Funciones locales implementadas
- Navegación entre módulos.
- Formularios de registro por módulo.
- Persistencia local en IndexedDB.
- Historial de registros.
- Dashboard con resumen de registros del día.
- Exportación JSON y CSV.
- Conversación de prueba de Fito sin IA externa.
- PWA y caché de recursos estáticos.

## Límites de esta versión
No incluye autenticación, cuentas reales, sincronización, permisos familiares de servidor, cifrado local/fin a fin, IA, integración con Apple Health/Health Connect, OCR, notificaciones push ni interpretación clínica automática. No introducir datos médicos reales o información de terceros.

## Publicar
Mantener `wrangler.jsonc` en la raíz y publicar el directorio `public` con `npx wrangler deploy`. Subir los archivos modificados a la rama `main` de GitHub para activar el flujo configurado en Cloudflare.
