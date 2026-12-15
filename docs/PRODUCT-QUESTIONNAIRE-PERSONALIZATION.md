# NIÚMI — Especificación de producto: evaluación inicial y personalización integral

**Estado:** especificación funcional propuesta  
**Producto:** NIÚMI — Tu nuevo yo  
**Orientación:** integral y sencilla, para principiantes y avanzados  
**Repositorio auditado:** `erickgama55/NIUMI`, rama `main`  
**Base revisada:** NIÚMI 3.2.4

---

## 1. Decisión de producto

La evaluación inicial de Perfil será el punto de partida del sistema de personalización de NIÚMI. No será una encuesta decorativa ni un formulario que únicamente rellene datos antropométricos.

Sus respuestas deberán orientar de manera coherente:

- objetivos nutricionales y estimaciones energéticas;
- proteína, carbohidratos, grasas y fibra cuando proceda;
- hidratación, sin imponer una cantidad universal;
- actividad física, nivel inicial y progresión;
- recetas, menús, compras y presupuesto;
- descanso, recuperación y hábitos;
- panel de Inicio;
- respuestas de Fito.

La evaluación inicial genera una **propuesta de configuración**. El usuario revisa y confirma los objetivos antes de activarlos. Las recomendaciones se actualizan con los registros posteriores, pero los cambios importantes se explican y requieren confirmación.

### Principios no negociables

1. Integral en capacidades, sencilla en la experiencia y progresiva en complejidad.
2. La realidad actual de la persona prevalece sobre el objetivo aspiracional.
3. La seguridad y las restricciones clínicas prevalecen sobre las metas de rendimiento o estética.
4. No convertir respuestas desconocidas o vacías en respuestas negativas.
5. Diferenciar datos declarados, datos importados, estimaciones y objetivos confirmados.
6. No diagnosticar ni presentar estimaciones como mediciones.
7. No recomendar dietas, ejercicios o hábitos que contradigan las respuestas del perfil.
8. Mantener datos y preferencias aislados por perfil familiar.
9. No requerir APIs de pago ni activar facturación.
10. El cuestionario puede guardarse por etapas; no debe bloquear todo NIÚMI por preguntas opcionales.

---

## 2. Auditoría inicial del repositorio actual

La revisión se realizó sobre los archivos actuales de la rama `main`. No se modificó código de la aplicación en esta etapa.

### 2.1 Arquitectura y archivos relevantes

| Archivo | Función observada | Implicación |
|---|---|---|
| `index.html` | Navegación lateral con «Mi perfil y evaluación» y módulos separados para nutrición, ejercicio, hidratación, sueño, salud y organización. | La evaluación debe entrar por Perfil y luego alimentar los módulos existentes. |
| `app.js` | Lógica principal de páginas, formularios, registros, preferencias y navegación. | El punto actual de integración está concentrado en este archivo; conviene extraer lógica nueva a módulos independientes. |
| `profile-isolation.mjs` | Normaliza claves de preferencias por perfil y filtra registros/outbox del perfil activo. | La nueva configuración debe persistirse mediante las funciones existentes de preferencias y respetar el prefijo de perfil. |
| `indexeddb-vault-adapter.mjs` | Adaptador de IndexedDB para almacenamiento local y bóveda cifrada. | No crear almacenamiento paralelo ni escribir directamente en almacenes ajenos al repositorio existente. |
| `sync-core.mjs` | Reglas de comparación de versiones y tombstones para sincronización. | Los cambios de evaluación deben tener versión y fecha de modificación coherentes. |
| `firebase/firestore.rules` | Reglas de acceso privado por UID y membresía activa para preferencias y registros. | No ampliar permisos familiares ni crear rutas que permitan leer perfiles ajenos. |
| `smart-meals.mjs` | Biblioteca local de 15 comidas y ordenamiento por objetivos restantes, presupuesto y exclusiones de texto. | El motor debe pasar filtros reales de alergias, preferencias, tiempo, presupuesto y equipo antes de rankear recetas. |
| `tests/profile-isolation.mjs` | Pruebas de separación de registros, preferencias y cola de sincronización. | Añadir pruebas específicas de aislamiento de evaluación y objetivos. |
| `tests/smart-meals.mjs` | Pruebas de ranking de recetas y datos nutricionales desconocidos. | Ampliar para verificar restricciones y perfiles. |

### 2.2 Situación funcional encontrada

**Perfil actual**
- El módulo Perfil ya contiene nombre/alias, edad, estatura, peso actual, peso objetivo, objetivo principal, sexo biológico opcional, nivel de actividad y notas de salud.
- Es un formulario de campos directos, no un cuestionario guiado por secciones.
- La descripción indica que puede completarse por etapas.
- La nota actual del formulario advierte que ciertos datos del prototipo se guardan localmente sin cifrado; debe revisarse para reflejar con exactitud el estado real del almacenamiento y la bóveda.

**Nutrición actual**
- Existe una calculadora independiente para adultos basada en Mifflin–St Jeor y factor de actividad.
- La persona debe pulsar manualmente «Calcular y guardar objetivos».
- La lógica actual usa un ajuste fijo por objetivo y calcula proteína usando directamente el peso actual.
- Tiene un piso fijo de 1,200 kcal, lo que no constituye una regla clínica universal ni una solución válida para todos los perfiles.
- Los objetivos guardados ya se consumen en el resumen de nutrición y en el planificador de comidas.

**Hidratación actual**
- Existe una meta editable guardada como preferencia `waterGoal`.
- La interfaz usa 2,000 ml como valor predeterminado cuando no existe una meta.
- La nueva evaluación no debe convertir ese valor predeterminado en una prescripción universal. En ausencia de datos suficientes debe mostrarse como referencia configurable o dejar la meta pendiente.

**Ejercicio actual**
- Existe registro de actividad, biblioteca de ejercicios y constructor de rutinas.
- El constructor permite que la persona elija objetivo, frecuencia, ejercicios, series, repeticiones, descanso y carga.
- No se encontró en la lógica revisada un motor completo que determine automáticamente una rutina inicial a partir de condición física, experiencia, síntomas, limitaciones y disponibilidad.

**Recetas y planificador**
- El módulo inteligente actual contiene 15 recetas cotidianas.
- El ranking utiliza objetivos nutricionales disponibles, consumo registrado, presupuesto y exclusiones de texto.
- No se encontró todavía un filtro estructurado y obligatorio de alergias, intolerancias, patrón alimentario, equipo de cocina, transporte o tiempo disponible.

**Fito**
- Existe modo local basado en reglas y registros del perfil activo.
- El README describe un Worker que recupera contexto del UID autenticado y valida membresía y consentimiento antes de utilizar IA remota.
- La evaluación debe incorporarse al contexto de Fito de forma controlada, con consentimiento y sin mezclar perfiles.
- La documentación actual indica que el modo local no utiliza un modelo de IA.

### 2.3 Riesgos de integración que deben resolverse

1. La calculadora nutricional actual puede sobrescribir objetivos sin una revisión central de seguridad. El nuevo flujo debe convertirse en la fuente de configuración y conservar edición manual explícita.
2. El cálculo actual de proteína por peso actual puede producir objetivos poco apropiados en algunos contextos de obesidad o enfermedad. Debe reemplazarse por reglas versionadas y justificadas, con rutas de derivación cuando no proceda calcular automáticamente.
3. El valor predeterminado de hidratación no debe interpretarse como necesidad individual.
4. El motor de recetas todavía no consume todas las restricciones del perfil.
5. La creación de rutinas no está ligada a un filtro de seguridad ni a la progresión individual.
6. Las preferencias deben permanecer vinculadas al perfil activo, tanto con almacenamiento local como con bóveda.
7. La sincronización y el uso de Fito deben preservar el aislamiento por UID y por perfil.
8. El repositorio tiene pruebas automatizadas, pero la documentación de 3.2.4 señala que no se han validado Firebase real, Firebase Emulator Suite, Workers AI real ni Safari iOS. No se debe declarar producción verificada sin esas pruebas.

---

## 3. Experiencia del cuestionario

### 3.1 Entrada y estados

Ubicación: **Perfil → Evaluación personal**.

Estados:
- No iniciada.
- En progreso.
- Pendiente de datos esenciales.
- Lista para revisar.
- Configuración propuesta.
- Confirmada.
- Requiere revisión profesional.
- Reevaluación sugerida.

La persona puede:
- guardar y continuar después;
- saltar preguntas opcionales;
- revisar sus respuestas;
- corregir una respuesta;
- borrar o reiniciar la evaluación;
- actualizarla cuando cambien sus circunstancias;
- consultar cuándo y por qué se modificó su configuración.

### 3.2 Diseño de interacción

- Una pregunta o grupo pequeño por pantalla.
- Indicador de progreso por sección, no una barra engañosa que cuente preguntas opcionales como obligatorias.
- Respuestas de opción única o múltiple cuando corresponda.
- Campos numéricos con unidades y validación.
- «No sé», «No aplica» y «Prefiero no responder» donde tenga sentido.
- Explicaciones cortas para preguntas sensibles.
- No usar lenguaje culpabilizante.
- Las preguntas clínicas sensibles deben incluir motivo, uso y opción de omisión cuando sea legal y funcionalmente posible.
- No pedir dos veces datos que ya existan y estén vigentes; ofrecer confirmarlos.

### 3.3 Secciones y preguntas

#### Sección A — Datos personales y medidas

| Campo | Tipo | Requerido | Uso |
|---|---|---:|---|
| Fecha de nacimiento o edad | Fecha / número | Sí para cálculos adultos | Edad y elegibilidad de ecuaciones |
| Sexo utilizado por la ecuación fisiológica | Opción / no responder | Para cálculo Mifflin | Selección transparente de ecuación |
| Estatura | cm | Sí | Estimaciones y medidas |
| Peso actual | kg | Sí para cálculo energético | Punto de partida |
| Peso objetivo | kg | No | Objetivo sujeto a revisión |
| Cintura | cm | No | Seguimiento, no diagnóstico aislado |
| Composición corporal | No sé / medición / método / fecha | No | Contexto si la medición es válida |
| Cambios recientes de peso | Estable / subió / bajó / fluctuante / no sabe | No | Contextualizar tendencia |
| Fuente del peso/medida | Manual / báscula / dispositivo / profesional | No | Calidad y procedencia del dato |

El sexo requerido por una ecuación no debe confundirse con identidad de género. La interfaz debe explicar por qué se solicita y permitir no responder; si falta el dato necesario, el sistema no debe inventar un promedio como si tuviera precisión individual. Puede ofrecer un rango o dejar el cálculo pendiente.

#### Sección B — Objetivos y prioridades

Permitir múltiples objetivos y elegir uno principal:
- pérdida gradual de grasa/peso;
- conservar o desarrollar masa muscular;
- ganar masa muscular;
- recomposición corporal;
- mejorar fuerza;
- mejorar resistencia;
- mejorar movilidad;
- mejorar salud general;
- mejorar alimentación;
- mejorar sueño y recuperación;
- mantener situación actual;
- otro objetivo.

Preguntas adicionales:
- prioridad principal y secundarias;
- motivo personal, opcional;
- horizonte deseado, sin prometer resultados;
- nivel de disposición al cambio: explorar / comenzar poco a poco / seguir un plan estructurado;
- qué resultado sería significativo para la persona;
- qué no quiere hacer o qué no está dispuesta a cambiar ahora.

Regla: no permitir que una fecha objetivo fuerce una tasa de pérdida o carga de ejercicio insegura. La fecha sirve para contexto, no para forzar el cálculo.

#### Sección C — Salud y seguridad

Preguntar de forma estructurada:
- diagnósticos relevantes declarados;
- presión arterial alta o enfermedad cardiovascular;
- diabetes u otras alteraciones metabólicas;
- enfermedad renal o indicación de restringir líquidos/proteína;
- enfermedad hepática;
- enfermedad respiratoria;
- enfermedad neurológica;
- dolor crónico o limitaciones funcionales;
- lesión actual o reciente;
- cirugía reciente o restricciones posoperatorias;
- embarazo, lactancia o posparto cuando corresponda;
- medicamentos que puedan afectar apetito, peso, glucosa, presión, hidratación o tolerancia al ejercicio;
- alergias alimentarias;
- intolerancias y alimentos que desencadenan síntomas;
- antecedentes de trastorno de la conducta alimentaria o relación difícil con comida/peso;
- síntomas con ejercicio: dolor torácico, desmayo, mareo importante, falta de aire desproporcionada, palpitaciones sintomáticas u otros síntomas de alarma;
- indicación profesional de limitar o evitar actividad;
- indicación profesional de modificar alimentación, proteína, sodio o líquidos.

Para cada condición: «Sí», «No», «No sé», «Prefiero no responder». Si responde «Sí», permitir indicar si está controlada, si tiene seguimiento profesional y qué restricciones concretas le indicaron. No inferir diagnóstico a partir de síntomas.

Las respuestas de seguridad activan reglas de precaución; no generan diagnósticos. Si hay síntomas de alarma actuales, NIÚMI debe detener la recomendación automática y dirigir a atención médica apropiada. Ante antecedentes o condiciones complejas, puede permitir registro y educación general, pero no crear una prescripción personalizada automática.

#### Sección D — Alimentación, gustos y contexto

- patrón alimentario: omnívoro, vegetariano, vegano, pescetariano, otro;
- número habitual de comidas y horarios;
- alimentos favoritos;
- alimentos que no le gustan;
- alimentos que evita por cultura, religión, ética o preferencia (respuesta opcional);
- alergias e intolerancias, diferenciadas de preferencias;
- hambre y saciedad habituales;
- dificultades: tiempo, presupuesto, antojos, planificación, acceso, apetito, cocinar;
- tiempo disponible: menos de 10 min, 10–20, 20–40, más de 40;
- habilidad culinaria: básica, intermedia, avanzada;
- dónde come: casa, trabajo, escuela, calle/restaurante, variable;
- transporte de comida: sí/no;
- refrigerador en destino: sí/no;
- microondas en destino: sí/no;
- equipo disponible: estufa, horno, microondas, licuadora, refrigerador, air fryer, utensilios básicos;
- presupuesto aproximado por día o semana, configurable en MXN;
- acceso a alimentos: compra diaria, semanal, quincenal, despensa variable;
- suplementos actuales, opcional, sin recomendar iniciar ninguno.

No convertir una preferencia en alergia ni una alergia en simple exclusión de texto. Las alergias deben ser filtros duros, con aviso de contaminación cruzada y revisión de etiquetas cuando proceda.

#### Sección E — Actividad física y capacidad actual

- actividad cotidiana: principalmente sentado, de pie, caminando, trabajo físico, variable;
- pasos habituales: rango o dato importado;
- experiencia: ninguna, previa pero interrumpida, menos de 3 meses, 3–12 meses, más de 1 año;
- frecuencia actual de ejercicio;
- duración típica;
- tipo de actividad;
- intensidad percibida habitual;
- días y horarios disponibles;
- lugar: casa, gimnasio, exterior, combinación;
- equipo disponible;
- actividades que disfruta;
- actividades que no quiere realizar;
- barreras: dolor, tiempo, transporte, costo, confianza, cansancio, espacio;
- tolerancia actual a caminar y actividades cotidianas, autodeclarada;
- limitaciones indicadas por profesional;
- necesidad de adaptaciones de bajo impacto o accesibilidad.

La evaluación no debe diagnosticar capacidad física ni sustituir pruebas funcionales. Las rutinas iniciales se seleccionan de una biblioteca revisada y se escalan de forma conservadora según tolerancia y registros.

#### Sección F — Sueño, recuperación y bienestar

- horas habituales de sueño;
- calidad percibida;
- regularidad de horarios;
- turnos nocturnos o trabajo variable;
- fatiga diurna;
- estrés percibido;
- energía habitual;
- tiempo sentado;
- hidratación actual autodeclarada;
- sudoración/actividad en calor, cuando sea relevante;
- obstáculos de recuperación.

Las respuestas pueden modular la carga sugerida y la prioridad de hábitos, pero no diagnosticar trastornos del sueño o salud mental.

#### Sección G — Entorno, recursos y adherencia

- presupuesto disponible;
- tiempo real disponible;
- equipo de cocina;
- equipo deportivo;
- apoyo social o familiar, opcional;
- frecuencia de compra;
- facilidad de acceso a agua potable;
- conectividad y preferencia de uso sin conexión;
- recordatorios deseados: ninguno / discretos / programados;
- principal obstáculo para mantener hábitos;
- estilo de acompañamiento: breve y directo / educativo / motivador / técnico.

#### Sección H — Revisión y consentimiento de configuración

Mostrar:
- respuestas esenciales;
- respuestas pendientes;
- alertas de seguridad o datos que requieren confirmación;
- estimaciones que NIÚMI puede calcular;
- objetivos que no calculará automáticamente por falta de datos o por precaución;
- explicación de cada objetivo;
- controles para editar;
- aceptación de la configuración.

El consentimiento de Fito IA es independiente: completar la evaluación no implica autorizar que datos personales se envíen a un servicio externo.

---

## 4. Motor de personalización

### 4.1 Arquitectura lógica

La evaluación debe producir un objeto de respuestas y pasarlo a un motor determinista y versionado. Los módulos no deben interpretar preguntas por su cuenta.

Flujo:

1. Validar estructura y unidades.
2. Clasificar datos como declarados, importados, medidos o desconocidos.
3. Aplicar reglas de seguridad.
4. Determinar qué cálculos están permitidos.
5. Calcular estimaciones con método y versión explícitos.
6. Construir objetivos sugeridos.
7. Aplicar filtros a alimentos, recetas, rutinas y hábitos.
8. Presentar resumen para aprobación.
9. Guardar configuración confirmada e historial.

La IA no debe ser la autoridad que calcula calorías, macros o filtros de seguridad. Esos resultados deben proceder de código determinista y reglas probables de auditar.

### 4.2 Estado de cada valor

Cada campo calculado debe tener:
- `value`;
- `unit`;
- `status`: `estimated`, `confirmed`, `pending`, `restricted` o `unknown`;
- `method`;
- `inputsUsed`;
- `calculatedAt`;
- `algorithmVersion`;
- `explanation`;
- `requiresReview`.

Nunca sustituir un dato desconocido por cero. Nunca mostrar un número sin su estado y unidad.

### 4.3 Energía

Para adultos elegibles, Mifflin–St Jeor puede utilizarse como estimación de gasto energético en reposo (RMR), no como medición:

- Ecuación masculina publicada: 10 × peso kg + 6.25 × estatura cm − 5 × edad + 5.
- Ecuación femenina publicada: 10 × peso kg + 6.25 × estatura cm − 5 × edad − 161.

El gasto total requiere una estimación de actividad; la selección del factor debe considerar actividad cotidiana y ejercicio, evitando contar dos veces la misma actividad. La interfaz debe comunicar incertidumbre individual.

No usar la ecuación automáticamente en:
- menores de 18 años;
- embarazo o lactancia;
- enfermedad aguda o situaciones clínicas complejas;
- antecedentes activos de trastorno de conducta alimentaria;
- perfiles con datos esenciales contradictorios o faltantes.

No conservar el piso rígido actual de 1,200 kcal como regla universal. No crear déficit agresivo por defecto. En pérdida de peso, la configuración inicial debe ser conservadora, revisable y acorde con contexto; si se necesita una prescripción clínica, derivar a profesional. La tendencia de peso y adherencia se revisan durante varias semanas antes de proponer cambios.

### 4.4 Proteína y macronutrientes

No calcular proteína con una multiplicación universal del peso actual para todos.

La regla debe depender de:
- edad;
- objetivo;
- entrenamiento y volumen;
- composición corporal, solo si hay medición válida;
- condición clínica;
- función renal/hepática u otras restricciones;
- embarazo/lactancia;
- disponibilidad de datos.

En perfiles con enfermedad renal, enfermedad hepática, embarazo, trastorno alimentario, menores de edad u otras condiciones complejas, no activar una meta proteica personalizada sin revisión profesional.

Cuando se permita estimar, documentar qué peso de referencia se utilizó y por qué. El usuario debe poder ver el método y confirmar el objetivo.

Carbohidratos y grasas se distribuyen después de establecer una meta energética y proteína adecuada, respetando preferencias y contexto. Fibra y micronutrientes deben usar referencias por edad/sexo/etapa vital cuando se incorporen; no inventar valores por defecto ni afirmar cobertura si el registro de alimentos está incompleto.

### 4.5 Hidratación

No usar una fórmula única por kilogramo ni fijar 2,000 ml como necesidad universal. El agua total incluye bebidas y agua de los alimentos; la necesidad varía con clima, actividad, sudoración, dieta y estado de salud.

En enfermedad renal, cardíaca, hepática u otra indicación de restricción de líquidos, no calcular meta automática: respetar la indicación clínica o dejarla pendiente. Si no hay datos suficientes, mostrar una referencia configurable y pedir confirmación, sin presionar a consumir cantidades elevadas.

### 4.6 Ejercicio

El motor clasifica el punto de partida según experiencia, actividad habitual, disponibilidad, preferencias, equipo y restricciones.

Reglas:
- Seguridad antes que objetivo.
- No inferir capacidad por peso o IMC.
- No recomendar HIIT, CrossFit, saltos o cargas altas por defecto a una persona sedentaria sin experiencia.
- Priorizar opciones de bajo impacto y sesiones cortas cuando sean compatibles con las respuestas.
- Aumentar una variable a la vez (frecuencia, duración o intensidad) y revisar tolerancia.
- No sugerir progresión si hay dolor nuevo, síntomas de alarma, fatiga marcada o indicación de restricción.
- Si hay lesión o restricción clínica, mostrar adaptación general solo cuando sea segura; no prescribir rehabilitación.
- Ofrecer alternativas equivalentes para casa/gimnasio/exterior.
- Respetar días, tiempo, equipo y actividades rechazadas.

### 4.7 Recetas, comidas y compras

Filtros duros antes del ranking:
1. Alergias alimentarias.
2. Restricciones clínicas confirmadas y documentadas.
3. Patrón alimentario.
4. Intolerancias y exclusiones explícitas.
5. Disponibilidad de equipo y condiciones de transporte/refrigeración cuando afecten seguridad.
6. Tiempo máximo de preparación.
7. Presupuesto.
8. Preferencias.

Después de aplicar filtros, rankear según adecuación nutricional y variedad. Si no hay recetas que cumplan, decirlo claramente y ofrecer ampliar tiempo o presupuesto; nunca relajar una alergia para completar resultados.

### 4.8 Sueño, bienestar y recuperación

Utilizar horarios, duración declarada, fatiga, estrés y actividad para priorizar hábitos y sugerir descanso. No diagnosticar insomnio, apnea, depresión ni otras condiciones. No castigar una noche de mal sueño; explicar incertidumbre y patrones.

### 4.9 Fito

Fito recibirá únicamente un resumen estructurado del perfil activo y los objetivos confirmados que sean necesarios para la consulta. Debe distinguir:
- respuesta declarada;
- dato registrado;
- estimación;
- objetivo confirmado;
- alerta/restricción.

Fito no debe:
- inventar respuestas;
- contradecir alergias o restricciones;
- recomendar cargas o déficit fuera de reglas;
- exponer datos de otro perfil;
- enviar datos a IA remota sin consentimiento independiente.

---

## 5. Matriz de respuesta → comportamiento de NIÚMI

| Respuesta del perfil | Efecto esperado |
|---|---|
| Objetivo: pérdida gradual de grasa | Prioriza adherencia, alimentación sostenible y tendencia; no déficit agresivo automático. |
| Sedentario y sin experiencia | Inicio de baja exigencia, progresión conservadora y educación; no rutina avanzada por defecto. |
| Dolor o lesión actual | Activa precaución; evita ejercicios que la persona identifica como dolorosos y recomienda evaluación cuando proceda. |
| Poco tiempo para cocinar | Prioriza recetas rápidas y preparaciones por lote. |
| Come fuera de casa | Propone comidas transportables o elecciones prácticas; no exige cocinar cada comida. |
| Sin refrigerador en destino | Evita sugerencias que requieran mantener alimentos perecederos sin cadena de frío. |
| Presupuesto bajo | Prioriza ingredientes económicos, reutilización y lista de compras. |
| Alergia declarada | Excluye ingredientes y recetas afectadas; muestra advertencia de revisión de etiquetas/contaminación cruzada. |
| Patrón vegetariano/vegano | Filtra recetas y fuentes de proteína compatibles. |
| Restricción de líquidos indicada | Desactiva objetivo automático de hidratación y pide seguir indicación clínica. |
| Enfermedad renal/hepática u otra condición compleja | No calcula automáticamente proteína, energía o líquidos clínicos; requiere revisión profesional. |
| Sueño insuficiente y fatiga | Evita aumentar carga automáticamente; prioriza recuperación y evaluación de patrones. |
| Avanzado con experiencia y equipo | Habilita parámetros detallados, volumen, progresión y análisis avanzado, sin ignorar seguridad. |
| No sabe / no responde | Mantiene el dato desconocido; no lo convierte en «no». |

---

## 6. Integración con el código actual

### 6.1 Datos y persistencia

No introducir un segundo sistema de perfiles. Mantener el perfil activo y las funciones existentes `getPref`, `setPref`, `allRecords` y `saveRecord` como capa de acceso, respetando bóveda y sincronización.

Propuesta de claves de preferencias por perfil:
- `assessmentDraft`: respuestas parciales.
- `assessmentResponses`: respuestas confirmadas y versión del cuestionario.
- `personalizationConfig`: propuesta calculada y configuración aprobada.
- `personalizationHistory`: historial resumido de cambios.
- `personalizationMode`: sencillo/avanzado.

Cada objeto debe incluir `schemaVersion`, `updatedAt` y `profileId` lógico cuando el repositorio lo requiera. La clave de preferencia debe normalizarse por perfil; no usar una clave global compartida.

No almacenar información clínica sensible en `localStorage` ni en un nuevo almacén paralelo. Utilizar la capa de persistencia actual, y verificar el comportamiento tanto con bóveda activa como inactiva. La sincronización nube seguirá las reglas por UID y membresía ya existentes.

### 6.2 Módulos nuevos sugeridos

Extraer lógica fuera de `app.js`:
- `assessment-schema.mjs`: secciones, preguntas, opciones y validación.
- `personalization-engine.mjs`: reglas deterministas, filtros y estado de cálculo.
- `nutrition-estimates.mjs`: cálculos energéticos/macros permitidos, con métodos versionados.
- `activity-adaptation.mjs`: clasificación de nivel y restricciones de rutina.
- `personalization-context.mjs`: resumen mínimo para Inicio y Fito.

La UI del cuestionario puede permanecer integrada en Perfil al principio, pero la lógica no debe quedar mezclada con el renderizado de páginas.

### 6.3 Integración por módulo

- Perfil: cuestionario, progreso, resumen y revisión.
- Inicio: mostrar objetivos y siguiente acción de acuerdo con configuración confirmada.
- Nutrición: leer objetivos centrales; retirar duplicación de cálculo manual una vez migrada la experiencia.
- Hidratación: usar objetivo aprobado o estado pendiente, no valor universal.
- Ejercicio: usar nivel, disponibilidad, equipo y restricciones.
- Recetas: aplicar filtros duros y preferencias antes del ranking.
- Planificador: adaptar menú a presupuesto, tiempos y objetivos.
- Evolución: comparar datos con objetivos y método, sin sobreinterpretar variaciones.
- Fito: usar contexto del perfil activo con consentimiento.

---

## 7. Privacidad y seguridad familiar

- Cada evaluación pertenece a un perfil lógico y al UID autenticado que corresponde.
- Cambiar de perfil cambia todas las preferencias leídas; no basta con ocultar la interfaz.
- No permitir que el administrador familiar lea respuestas clínicas de otros miembros por defecto.
- Mantener separación de preferencias, registros y cola de sincronización.
- No incluir evaluación en mensajes de error, logs públicos ni telemetría externa.
- Fito IA requiere consentimiento independiente y revocable.
- La exportación y restauración deben incluir la evaluación de ese perfil, nunca la de otros.
- Borrar evaluación debe permitir elegir entre borrar respuestas, conservar historial de objetivos o eliminar ambos, explicando el efecto.
- Cambios de esquema deben migrarse sin sobrescribir datos previos.
- Pruebas de aislamiento: dos perfiles con respuestas incompatibles no pueden compartir metas, alergias, restricciones, rutinas ni contexto de Fito.

---

## 8. Pruebas y criterios de aceptación

### 8.1 Pruebas unitarias del cuestionario
- Todas las secciones tienen IDs estables y opciones válidas.
- Campos requeridos y opcionales se validan correctamente.
- «No sé», «No aplica» y «Prefiero no responder» se conservan como estados distintos.
- Guardar y continuar recupera exactamente el borrador.
- Editar una respuesta invalida solo los cálculos dependientes.
- Versiones antiguas migran sin pérdida.

### 8.2 Pruebas del motor
- Perfil adulto elegible produce estimación reproducible y con método.
- Menor de edad no recibe cálculo adulto.
- Embarazo/lactancia y condiciones complejas bloquean los cálculos que no deben automatizarse.
- Datos faltantes no se convierten en cero.
- Sexo/variable fisiológica desconocida no se sustituye silenciosamente por un promedio presentado como individual.
- Restricción de líquidos bloquea meta automática.
- Alergia excluye recetas con ingrediente afectado.
- Preferencias no se tratan como alergias.
- Sedentarismo y falta de experiencia no generan rutina avanzada.
- Dolor o síntomas de alarma activan la ruta correcta.
- Cambiar objetivo actualiza la propuesta, no sobrescribe silenciosamente una configuración confirmada.

### 8.3 Pruebas de integración
- Perfil A y Perfil B mantienen cuestionarios y objetivos separados.
- Bóveda cifrada y almacenamiento local utilizan las mismas funciones de persistencia.
- Sincronización no cruza perfiles ni UID.
- Inicio, recetas, nutrición, hidratación, ejercicio y Fito leen la misma configuración confirmada.
- Una evaluación parcial no activa metas.
- Fito no envía contexto a Worker si falta consentimiento.
- La exportación/restauración conserva versión, respuestas y configuración.

### 8.4 Pruebas manuales pendientes
- Safari iOS real.
- Modo PWA instalado.
- Cambio de perfil familiar.
- Sin conexión y recuperación de sincronización.
- Bóveda bloqueada/desbloqueada.
- Firestore Emulator Suite y reglas publicadas.
- Worker propio con consentimiento y revocación.

### 8.5 Criterio de entrega
No considerar terminada la función hasta:
- suite automatizada completa en verde;
- revisión de privacidad;
- pruebas de compatibilidad móvil;
- migración y restauración verificadas;
- documentación actualizada;
- manifiesto SHA-256 actualizado y comprobado;
- GitHub Actions aprobado;
- limitaciones externas claramente documentadas.

---

## 9. Fases de implementación propuestas

### Fase 0 — Especificación (este documento)
Cerrar preguntas, opciones, reglas de cálculo, rutas de precaución y matriz de integración.

### Fase 1 — Esquema y motor sin UI
Crear esquema, validación, estados, motor determinista y pruebas unitarias. No modificar objetivos activos todavía.

### Fase 2 — Cuestionario en Perfil
Implementar flujo por secciones, borradores, revisión y confirmación. Probar aislamiento por perfil.

### Fase 3 — Nutrición e hidratación
Integrar cálculos versionados, reemplazar el cálculo duplicado y manejar casos pendientes/restringidos.

### Fase 4 — Ejercicio y recetas
Filtros de seguridad y preferencias; progresión conservadora; compatibilidad con biblioteca y planificador.

### Fase 5 — Inicio y Fito
Mostrar recomendaciones coherentes y contexto mínimo. Verificar consentimiento, privacidad y explicabilidad.

### Fase 6 — Validación integral
Pruebas completas, revisión manual móvil, migraciones, reglas, sincronización y documentación. Entrega agrupada, no incrementos parciales publicados como producto terminado.

---

## 10. Fuentes de referencia para las reglas

Estas fuentes sirven como base técnica para diseñar el motor; no autorizan a convertir una aplicación general en un dispositivo médico ni sustituyen la valoración individual.

1. Mifflin et al. (1990), ecuación predictiva de gasto energético en reposo: https://doi.org/10.1093/ajcn/51.2.241
2. VA/DoD Clinical Practice Guideline for Management of Overweight and Obesity in Adults (2025), discusión de estimación energética, adherencia y decisiones individualizadas: https://healthquality.va.gov/HEALTHQUALITY/guidelines/CD/obesity/OBE-CPG_2025-Guideline_final_20251105.pdf
3. Academy of Nutrition and Dietetics, recomendaciones de estimación de RMR y uso de Mifflin–St Jeor: https://www.andeal.org/topic.cfm?cat=4690&menu=4691
4. National Academies, Dietary Reference Intakes for Water: https://www.nationalacademies.org/read/10925/chapter/6
5. PAR-Q+: cuestionario de preparación para actividad física y derivación cuando corresponda: https://eparmedx.com/

**Nota de evidencia:** la ecuación Mifflin–St Jeor es una predicción poblacional con error individual; debe mostrarse como estimación. Los objetivos de proteína, hidratación y ejercicio requieren reglas específicas por contexto, y no deben implementarse como multiplicadores universales sin respaldo y validación profesional.

---

## 11. Decisión pendiente antes de programar

Esta especificación deja definidos el alcance, la arquitectura y las salvaguardas. Durante la implementación, las reglas numéricas concretas de proteína, fibra, micronutrientes, progresión de ejercicio y metas de hidratación deben cerrarse con referencias actuales y revisión profesional; no deben inventarse para completar una pantalla.

La primera implementación debe comenzar con el esquema y motor determinista, probarse sin activar cambios de objetivos en producción y luego conectarse al cuestionario de Perfil.
