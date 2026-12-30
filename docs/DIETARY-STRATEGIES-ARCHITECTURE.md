# NIÚMI · Arquitectura de estrategias alimentarias

## Alcance de la primera entrega técnica

Esta fase incorpora catálogos y motores deterministas para patrones alimentarios reconocidos y estrategias combinables. También amplía Perfil y evaluación con preguntas de preferencias, acceso alimentario y cribado de alergias, y presenta alternativas preliminares en el resultado de evaluación y en la sección Alimentación.

La selección se guarda como borrador asociado al perfil activo. No activa un plan, no cambia objetivos nutricionales ni genera menús.

## Principios

- Los patrones y estrategias son catálogos separados.
- La seguridad es un filtro excluyente, no una puntuación compensable.
- Las recomendaciones son propuestas y requieren elección explícita.
- Cada patrón enlaza fuentes y declara población y limitaciones.
- No se inventan cantidades, objetivos ni eficacia universal.
- Patrones restrictivos como cetogénico y bajo en carbohidratos no se habilitan para recomendación automática.
- Los datos deben asociarse a profileId y versión de evaluación.
- Las recomendaciones no son diagnósticos ni prescripciones clínicas.
- Las alergias e intolerancias se recogen como datos para una futura integración con el filtrado de recetas; esta fase no certifica ingredientes.

## Módulos

- `dietary-patterns.mjs`: catálogo de patrones.
- `nutrition-strategies.mjs`: estrategias combinables.
- `dietary-evidence.mjs`: fuentes iniciales y limitaciones.
- `dietary-safety-engine.mjs`: filtros conservadores.
- `dietary-recommendation-engine.mjs`: alternativas explicables y validación de selección.
- `assessment-ui.mjs`: preguntas de preferencias y seguridad, presentación y borrador de selección.
- `app.js`: integración con Perfil y sección Alimentación.
- `tests/dietary-strategies.mjs` y `tests/assessment-ui.mjs`: pruebas deterministas.

## Fuentes iniciales

Se incluyen guías y documentos de OMS, Secretaría de Salud de México, NHLBI, AHA, Academy of Nutrition and Dietetics y ADA. Las referencias son un punto de partida curado, no una revisión sistemática exhaustiva. Antes de convertir una fuente en umbral clínico, se debe revisar el documento completo, población, fecha y actualizaciones.

## Límites y siguientes etapas

1. La selección queda como borrador y requiere confirmación explícita; todavía no persiste un plan activo.
2. Ampliar revisión científica y validar vigencia, población y limitaciones de cada fuente.
3. Conectar alergias e intolerancias al filtrado de recetas y auditar ingredientes compuestos.
4. Integrar patrones y estrategias con recetas, menú semanal, equivalencias e inventario.
5. Completar pruebas clínicas simuladas, accesibilidad y traducciones en una fase separada.
