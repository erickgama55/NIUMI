# NIÚMI · Arquitectura de estrategias alimentarias

## Alcance de la primera entrega técnica

Esta fase incorpora el catálogo y los motores deterministas de base para patrones alimentarios reconocidos y estrategias personalizadas. No modifica todavía pantallas ni persistencia del usuario.

## Principios

- Los patrones y estrategias son catálogos separados.
- La seguridad es un filtro excluyente, no una puntuación compensable.
- Las recomendaciones son propuestas y requieren elección explícita.
- Cada patrón enlaza fuentes y declara población y limitaciones.
- No se inventan cantidades, objetivos ni eficacia universal.
- Patrones restrictivos como cetogénico y bajo en carbohidratos no se habilitan para recomendación automática en esta fase.
- Los datos deben asociarse a profileId y versión de evaluación.
- Las recomendaciones no son diagnósticos ni prescripciones clínicas.

## Módulos

- dietary-patterns.mjs: patrones alimentarios.
- nutrition-strategies.mjs: estrategias combinables.
- dietary-evidence.mjs: fuentes iniciales y limitaciones.
- dietary-safety-engine.mjs: filtros conservadores.
- dietary-recommendation-engine.mjs: alternativas explicables y validación de selección.
- tests/dietary-strategies.mjs: pruebas deterministas.

## Fuentes iniciales

Se incluyen guías y documentos de OMS, Secretaría de Salud de México, NHLBI, AHA, Academy of Nutrition and Dietetics y ADA. Las referencias son un punto de partida curado, no una revisión sistemática exhaustiva. Antes de convertir una fuente en umbral clínico, se debe revisar el documento completo, población, fecha y actualizaciones.

## Siguientes etapas

1. Ampliar Perfil y evaluación con preferencias, contexto y seguridad alimentaria.
2. Conectar el motor a una UI de comparación y selección.
3. Persistir recomendaciones y planes con aislamiento por perfil.
4. Integrar recetas, menú semanal, equivalencias e inventario.
5. Ampliar pruebas clínicas simuladas, accesibilidad y traducciones en una fase separada.
