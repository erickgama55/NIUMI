# NIÚMI 0.4 — Consolidación de navegación y fechas

Esta versión parte de NIÚMI 0.3 y conserva sus módulos y funciones de gestión local.

## Cambios de esta versión
- Navegación delegada: los accesos a módulos siguen funcionando aunque se generen dinámicamente dentro de una pantalla.
- Fechas locales: dashboard e historial usan la fecha del dispositivo para clasificar los registros del día, evitando desfases por UTC.
- Los respaldos JSON identifican la versión 0.4.
- Caché PWA actualizada a `niumi-shell-v4` para solicitar los nuevos archivos.

## Publicación en GitHub y Cloudflare
1. Descomprime el paquete.
2. En el repositorio `erickgama55/NIUMI`, rama `main`, reemplaza el contenido de `public/` por el de esta versión.
3. Reemplaza también `README.md` de la raíz. Conserva `wrangler.jsonc` y `.gitignore` actuales.
4. Confirma los cambios (commit) y espera el despliegue automático de Cloudflare.
5. Abre la aplicación en Safari y recarga. Si conserva la versión anterior, cierra la pestaña y vuelve a abrirla.

## Estado y límites
NIÚMI 0.4 sigue siendo un prototipo local. Los datos se guardan en IndexedDB del navegador y no están cifrados. No hay cuentas, autenticación, sincronización, permisos de servidor, integración con dispositivos ni IA real para Fito. No almacenes información médica sensible ni datos de otras personas.
