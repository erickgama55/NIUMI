# NIÚMI — Tu nuevo yo

Versión 1.0 · Aplicación web progresiva local-first.

## Publicación

El proyecto utiliza Cloudflare Workers Static Assets. Los archivos web se encuentran en `public/`; `wrangler.jsonc` apunta a esa carpeta. Mantén el despliegue automático conectado al repositorio GitHub y a la rama `main`.

## Funciones disponibles en 1.0

- Dashboard diario con agua, comidas, sesiones de ejercicio y último registro de sueño.
- Perfil personal local y calculadora energética orientativa para adultos basada en Mifflin–St Jeor.
- Objetivos estimados de energía y macronutrientes.
- Registro de comidas con energía y macronutrientes introducidos por el usuario.
- Catálogo personal de alimentos, porciones, preparación, marca, fuente y macros; permite precargar datos en el formulario de comidas.
- Recetas con ingredientes, porciones, tiempo, costo y nutrientes totales; muestra estimación por porción.
- Registro de ejercicio y resumen de sesiones.
- Hidratación con meta diaria configurable y resumen del consumo.
- Mediciones y tendencias locales para peso, cintura, cadera y frecuencia cardiaca en reposo.
- Historial con búsqueda, filtro por fecha, edición y eliminación.
- Exportación JSON/CSV e importación de respaldos JSON.
- PWA con caché versionada para actualizaciones.

## Datos y limitaciones

Los datos se almacenan en IndexedDB del navegador/dispositivo. No hay autenticación, cifrado adicional, sincronización entre dispositivos, permisos multiusuario, IA conectada, integración con Apple Health/Health Connect ni conexión a dispositivos. Fito es una interfaz de demostración sin IA. Los alimentos y valores nutricionales son aportados por el usuario y deben verificarse en etiquetas o fuentes confiables. Las estimaciones no son diagnóstico ni prescripción. La calculadora metabólica está destinada a adultos y no debe utilizarse como pauta clínica en embarazo, lactancia, trastornos de la conducta alimentaria o condiciones complejas sin acompañamiento profesional.

## Tecnologías

HTML, CSS y JavaScript sin framework; IndexedDB; PWA/Service Worker; Cloudflare Workers Static Assets.

## Actualización

Reemplaza la carpeta `public` completa y el README cuando recibas una nueva versión. Conserva `wrangler.jsonc` y `.gitignore` salvo que las instrucciones de una entrega indiquen lo contrario.
