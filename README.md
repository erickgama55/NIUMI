# NIÚMI 0.5 — Nutrición funcional

NIÚMI es una PWA de bienestar personal en desarrollo. Esta versión agrega una primera herramienta funcional de nutrición.

## Novedades 0.5
- Calculadora orientativa de metabolismo basal y gasto energético para adultos mediante Mifflin–St Jeor.
- Ajuste de referencia por actividad y objetivo (pérdida gradual, mantenimiento, recomposición o ganancia gradual).
- Distribución estimada de proteína, grasas y carbohidratos.
- Registro opcional de kcal y macronutrientes por comida.
- Resumen del consumo registrado durante el día.
- Los objetivos y registros permanecen en IndexedDB en este dispositivo.

## Publicación
Conserva la estructura del repositorio. Reemplaza la carpeta `public` completa por la incluida aquí. Conserva `wrangler.jsonc` y `.gitignore` existentes. Sube los cambios a la rama `main`; Cloudflare Workers Builds debe desplegar automáticamente.

## Límites importantes
- Los cálculos son estimaciones, no mediciones ni prescripciones. La calculadora está limitada a adultos y no debe usarse como guía clínica en embarazo, lactancia, trastornos de la conducta alimentaria o condiciones complejas sin apoyo profesional.
- Los nutrientes de cada comida los introduce el usuario. No hay todavía catálogo nutricional verificado, lector de etiquetas ni análisis de fotografías.
- No hay autenticación, cifrado adicional, sincronización, IA ni permisos familiares reales. IndexedDB no cifra automáticamente los datos. No guardes expedientes médicos ni información sensible.
- No requiere facturación ni servicios externos.


## Versión 0.5.1 — corrección visual móvil
- Se corrigió el contenedor de resultados de la calculadora nutricional: ya no conserva la altura fija ni la alineación flex del estado vacío.
- Los indicadores nutricionales ahora se distribuyen en tres columnas en escritorio, dos en tablet y una en móviles estrechos.
- Se añadieron reglas para evitar desbordamientos de texto y tarjetas.
- Se actualizó el nombre de caché del Service Worker para solicitar los archivos nuevos.

Esta actualización conserva los datos locales y las funciones de la versión 0.5.
