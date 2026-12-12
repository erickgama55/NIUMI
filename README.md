# NIÚMI 1.5 — Tu nuevo yo

Actualización integral basada en 1.4.

## Novedades 1.5
- Calculadora de porciones del catálogo personal: escala kcal y macronutrientes según gramos indicados y permite pasar el resultado al formulario de comida.
- Evolución de cargas por ejercicio: compara registros que compartan el nombre del ejercicio y muestra cargas históricas. Es descriptivo, no prescribe progresiones ni estima 1RM.
- Mejoras visuales para gráficas y resultados en móvil.
- Conserva IndexedDB, autenticación Firebase, Firestore, módulos y navegación existentes.

## Publicación
Reemplaza `public/` completa en GitHub y actualiza este README. Conserva `wrangler.jsonc` y `.gitignore`. Haz commit en `main`; Cloudflare Workers Builds debe desplegar automáticamente.

## Límites importantes
- La calculadora de alimentos solo usa valores introducidos por el usuario; no incluye una base nutricional oficial ni ajusta por cambios de cocción.
- La progresión de cargas es una visualización de registros, no una recomendación de entrenamiento.
- La sincronización Firebase existente requiere conexión y reglas correctas. No es cifrado de extremo a extremo.
- No usar para almacenar expedientes clínicos sensibles hasta completar un diseño y auditoría de seguridad adecuados.
- Mantener Firebase en Spark y no habilitar facturación sin autorización.
