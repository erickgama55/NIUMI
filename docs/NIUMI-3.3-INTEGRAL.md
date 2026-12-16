# NIÚMI 3.3 — Evolución integral

## Principios no negociables
- Todas las funciones deben operar sin APIs de pago ni suscripciones. No activar Firebase Blaze, Workers Paid ni servicios con facturación.
- La IA remota es opcional y limitada a cuota gratuita; la lógica esencial es local y determinista.
- Las metas nutricionales solo se muestran como objetivos cuando la evaluación y la meta están confirmadas. El motor de orientación no cambia metas.
- Datos ausentes se muestran como pendientes, nunca como cero ni como inferencias.
- Perfil, preferencias, registros, retos y memoria permanecen separados por perfil.
- No castigar días sin registros; la constancia se resume como actividad acumulada, no como racha que se pierde.

## Alcance acordado
1. Inicio como centro de control: calorías/proteína restantes solo si hay metas confirmadas; hidratación solo contra referencia personal; sueño, actividad y una acción prioritaria.
2. Adaptación diaria transparente: recomendaciones deterministas basadas en evaluación, registros y recuperación. No reescribir objetivos.
3. Recetas: sustituciones de ingredientes, ajuste de porciones y recálculo de nutrientes/costo únicamente con datos del catálogo y precios del usuario.
4. Menú semanal e inventario: usar existencias, descontar cantidades planeadas, generar faltantes y estimar costo con precios conocidos. Menú de emergencia usa solo existencias disponibles.
5. Fito: cuatro roles (orientador, planificador, analista y acompañante), con contexto del perfil activo y consentimiento. El motor local sigue disponible sin cuota IA.
6. Gamificación adulta: días activos, retos opcionales, logros personales y recuperación de hábitos; sin pérdida de progreso por faltar.
7. Navegación: Inicio, Alimentación, Actividad, Bienestar, Mi evolución, Fito y Más herramientas. No eliminar módulos clínicos ni privacidad; reagruparlos.
8. Entrenador: equipo (gimnasio, casa/sin equipo, mancuernas, bandas), tiempo 10/20/30/45/60 min, experiencia, objetivo y precauciones.
9. Evolución: tendencia de peso y mediciones junto con constancia, sueño y rendimiento; no interpretar una medición aislada como tendencia.
10. Modo sencillo/avanzado: sencillo reduce densidad y prioriza acciones; avanzado expone métricas, periodización e historial.

## Núcleo determinista inicial
`daily-guidance.mjs` implementa snapshot diario, siguiente acción, resumen de tendencia, constancia acumulada y borrador de rutina por equipo/tiempo. No escribe registros ni modifica metas. Los valores nutricionales y costos de sustituciones deben provenir del catálogo personal; no se inventan precios ni composición.

## Criterios para completar la entrega
- UI integrada a Inicio, Recetas, Compras, Ejercicio, Bienestar y Mi evolución.
- Pruebas unitarias de datos ausentes, metas no confirmadas, restricciones, aislamiento y cálculos.
- Pruebas de migración/backup, bóveda y funcionamiento offline.
- Accesibilidad móvil, modo sencillo/avanzado y navegación agrupada.
- Sin despliegue ni ZIP final hasta que el conjunto integral pase pruebas y revisión.
