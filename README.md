# NIÚMI 1.7 — Nutrición y entrenamiento

Actualización basada en la entrega 1.6.

## Novedades
- Constructor de recetas a partir de alimentos guardados en el catálogo.
- Escalado de nutrientes por gramos y cálculo por porción.
- Ingredientes removibles antes de guardar.
- Recetas calculadas guardadas en el historial local y sincronizadas por el mecanismo existente de la cuenta cuando está disponible.
- Conserva módulos, navegación y configuración Cloudflare/Firebase de la base.

## Publicación
Reemplaza `public` completa y `README.md` en GitHub. Conserva `wrangler.jsonc` y `.gitignore`. Commit en `main`; Cloudflare realiza el despliegue configurado.

## Límites
Los cálculos usan exclusivamente datos introducidos en el catálogo. Si falta un nutriente se trata como cero para la suma, por lo que el resultado puede estar incompleto. No sustituye evaluación profesional. Esta versión no añade cifrado de extremo a extremo ni modifica las reglas de Firestore.
