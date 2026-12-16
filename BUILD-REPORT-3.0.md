# NIÚMI 3.2.5 — Informe de validación

## Alcance
Se integró la calculadora de objetivos nutricionales con la evaluación personal guardada y confirmada. La energía procede de Mifflin–St Jeor y del nivel de actividad evaluado; se eliminó el mínimo fijo de 1,200 kcal. La proteína usa peso de referencia ajustado cuando corresponde, la grasa se calcula al 30% de la energía y los carbohidratos completan la distribución. Si la evaluación está incompleta, requiere revisión profesional o contiene indicadores de seguridad, no se genera una propuesta automática.

Las respuestas de evaluación guardadas invalidan la confirmación previa, por lo que cualquier cambio debe revisarse y confirmarse de nuevo. Las metas nutricionales anteriores se archivan íntegramente en `nutritionTargetHistory` dentro del perfil activo.

Fito IA ahora envía un `profileId` explícito. El Worker remoto solo autoriza `owner` en esta versión; un perfil familiar local recibe HTTP 409 antes de leer contexto o ejecutar el modelo. La cuenta Firebase autentica la sesión, pero no se convierte automáticamente en identidad de perfil. Para perfiles familiares, la memoria de Fito permanece local y aislada por perfil.

## Pruebas
**GitHub Actions run 163**, commit `86fd78e22611bb0f0eec7f346ed206f40028238e`, completó correctamente:
- Comprobación de sintaxis de `app.js`, todos los módulos ES y el Worker.
- Todas las pruebas automatizadas: importación Apple Salud y reintento, evaluación personal, seguridad del Worker Fito, calculadora nutricional, privacidad, aislamiento de perfiles, integridad del proyecto, planificador de comidas, consistencia de UI y bóveda cifrada.
- Nueva prueba `tests/nutrition-engine.mjs`: requiere evaluación confirmada, respeta banderas de seguridad y calcula macros con peso de referencia ajustado.
- `tests/fito-worker-runtime.mjs`: verifica perfil explícito, rechazo de perfiles familiares no autorizados sin lectura de datos ni inferencia, consentimiento, membresía, tokens y límites del Worker.
- Manifiesto SHA-256 actualizado y módulo de nutrición añadido al caché del Service Worker.

## Límites pendientes
- El Worker actualizado todavía no se ha desplegado en Cloudflare; las pruebas usan un entorno simulado.
- No se ha habilitado autorización remota independiente para subperfiles familiares; Fito IA remoto sigue limitado al perfil propietario.
- No se ha validado el flujo completo en Safari iOS ni en un iPhone físico.
- La propuesta nutricional es orientativa y no sustituye evaluación clínica ni una prescripción individual.

---

# NIÚMI 3.0.7 — Informe de validación

## Alcance de esta corrección
Se corrigió el reintento de importación de Apple Salud. Si la escritura de un registro falla después de haber guardado registros anteriores, el lote pendiente se conserva y el control de importación vuelve a habilitarse. Un nuevo intento consulta los IDs deterministas existentes antes de guardar, evitando duplicar los registros que sí llegaron a persistirse.

## Pruebas de esta revisión
Se agregó `tests/apple-health-ui-integration.mjs` para verificar la presencia de los controles, el registro de eventos y la lógica de reintento. La prueba debe ejecutarse junto con el resto de la suite antes de aprobar la publicación.

## Pendiente
No se declara validación completa hasta ejecutar las pruebas locales, revisar el manifiesto SHA-256, comprobar la actualización del Service Worker y probar una exportación real en Safari iOS. También falta verificar si los datos diarios procedentes de varias fuentes Apple Salud se solapan.

---

# NIÚMI 3.0.6 — Informe de validación

## Correcciones de Apple Salud
El importador ahora reconoce el formato de fecha usado en export.xml, convierte unidades conocidas, ignora unidades desconocidas, asigna los datos a los campos usados por los módulos NIÚMI y agrega las etapas de sueño por fecha de despertar. Los identificadores deterministas permiten omitir registros ya importados.

## Seguridad y conservación
- El archivo se procesa en el navegador.
- Los registros se guardan mediante `saveRecord()` en el perfil activo.
- Se respeta `localDataBlocked` y el almacenamiento cifrado existente cuando hay una bóveda activa.
- No se modifica Firestore Rules ni el Worker de Fito.
- No se realiza migración de datos ni se reclaman datos locales de otra cuenta.

## Pruebas
Se incluyen pruebas automatizadas con XML sintético para pasos, distancia, energía, frecuencia cardiaca, frecuencia cardiaca en reposo, peso, grasa corporal, estatura, sueño, entrenamientos, unidades, IDs estables y rechazo de XML inválido. También se ejecutan las pruebas de bóveda, ciclo de vida, perfiles, Fito e integridad.

## Límites de validación
No se ha ejecutado la app en un iPhone físico ni se ha probado una exportación privada real del usuario. La importación manual no equivale a integración automática de HealthKit.


## NIÚMI 3.2.4 — Menús inteligentes y presupuesto

Se incorporó una biblioteca local de 15 comidas cotidianas (cinco desayunos, cinco comidas y cinco cenas), con ingredientes y pasos sencillos. Las opciones se ordenan según los objetivos nutricionales disponibles y los registros completos del día. Los datos nutricionales faltantes se mantienen como desconocidos y no se convierten en cero.

El planificador permite guardar un presupuesto semanal, usar accesos equivalentes a $50, $100 o $150 diarios, editar el costo orientativo por porción, registrar una comida consumida, añadirla al plan semanal o generar una lista de compras. Muestra el avance de hidratación y propone una toma pequeña y gradual; no recomienda recuperar grandes cantidades de líquido de golpe.

**Limitaciones explícitas:** las cifras de nutrientes y costos de las 15 recetas son estimaciones orientativas por porción, no análisis de laboratorio ni precios en tiempo real. Deben ajustarse a marcas, cantidades, preparación y precios locales. La versión actual no crea automáticamente un plan clínico ni sustituye orientación nutricional individual.

**Validación:** GitHub Actions run 85, commit `79bca5ccb703f76adf671b80ac74620d08dd3ae6`, completó correctamente las comprobaciones de sintaxis y todas las pruebas automatizadas, incluida `tests/smart-meals.mjs`.
