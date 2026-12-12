# NIÚMI 1.8 — Nutrición y entrenamiento

Actualización basada en la entrega 1.7.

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


## Novedades 1.8
- Planificador semanal que permite programar recetas guardadas por día, tiempo de comida y porciones.
- Conversión de ingredientes de una receta a artículos pendientes de la lista de compras, escalados por porciones.
- Biblioteca personal de ejercicios y constructor de rutinas con series, repeticiones, descanso y carga opcional.
- Los datos se guardan en el almacenamiento local y se sincronizan con Firestore cuando hay sesión y conexión.
- Los valores nutricionales dependen de los datos que capture el usuario; no se conecta una base nutricional oficial.
