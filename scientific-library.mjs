// Biblioteca científica curada de NIÚMI.
//
// Cada regla cita fuentes reales y verificables (DOI o URL estable). No se
// inventan referencias ni umbrales: cuando la evidencia es débil o mixta, la
// regla lo declara en su nivel y en sus cautelas. Nivel de evidencia:
// alta = guía/position stand con síntesis consistente; moderada = meta-análisis
// consistente, cohorte grande o position stand vigente; baja = exploratorio,
// intervalos que cruzan cero o extrapolación práctica declarada.

export const SCIENTIFIC_LIBRARY_VERSION = "2026-12-23";

const source = (id, citation, year, type, population, doi, url, limitations) =>
  Object.freeze({ id, citation, year, type, population, doi, url, limitations });

export const SCIENTIFIC_SOURCES = Object.freeze([
  source("acsm-rt-2026", "Currier et al. ACSM Position Stand: Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults. Med Sci Sports Exerc. 2026;58(4):851-872.", 2026, "Position stand / síntesis de revisiones", "Adultos sanos ≥18 años; 137 revisiones sistemáticas, >30 000 participantes", "10.1249/MSS.0000000000003897", "https://doi.org/10.1249/MSS.0000000000003897", "Mayoría con poca experiencia; búsqueda hasta octubre de 2024; no prescribe un RIR exacto ni un descanso óptimo único."),
  source("pelland-2025", "Pelland et al. The Resistance Training Dose Response: Meta-Regressions Exploring Weekly Volume and Frequency. Sports Medicine. 2025.", 2025, "Revisión sistemática y meta-regresiones", "67 estudios, 2 058 participantes; 79 % hombres, edad media ≈25 años", "10.1007/s40279-025-02344-w", "https://doi.org/10.1007/s40279-025-02344-w", "Muestra joven y mayoritariamente masculina; el resumen no fija un óptimo numérico de series."),
  source("robinson-2024", "Robinson et al. Exploring the Dose-Response Relationship Between Estimated Resistance Training Proximity to Failure, Strength Gain, and Muscle Hypertrophy. Sports Medicine. 2024.", 2024, "Meta-regresiones exploratorias", "Estudios de fuerza e hipertrofia con RIR estimado", "10.1007/s40279-024-02069-2", "https://doi.org/10.1007/s40279-024-02069-2", "Exploratorio; el RIR fue estimado, no medido directamente en todos los estudios."),
  source("grgic-2022", "Grgic et al. Effects of resistance training performed to repetition failure or non-failure on muscular strength and hypertrophy. Journal of Sport and Health Science. 2022.", 2022, "Revisión sistemática y meta-análisis", "15 estudios en adultos jóvenes", "10.1016/j.jshs.2021.01.007", "https://doi.org/10.1016/j.jshs.2021.01.007", "Efectos globales no significativos; posible ventaja pequeña del fallo en entrenados para hipertrofia."),
  source("singer-2024", "Singer et al. Give it a rest: a systematic review and Bayesian meta-analysis on the effect of inter-set rest interval duration on muscle hypertrophy. Frontiers in Sports and Active Living. 2024.", 2024, "Revisión sistemática y meta-análisis bayesiano", "Adultos sanos; 9 estudios, mayoría jóvenes o no entrenados", "10.3389/fspor.2024.1429789", "https://doi.org/10.3389/fspor.2024.1429789", "Intervalos amplios que cruzan cero; sin diferencia clara por encima de ~90 s en esa síntesis."),
  source("wolf-2023", "Wolf et al. Partial Vs Full Range of Motion Resistance Training: A Systematic Review and Meta-Analysis. International Journal of Strength and Conditioning. 2023.", 2023, "Revisión sistemática y meta-análisis", "24 estudios de ROM parcial frente a completo", "10.47206/ijsc.v3i1.182", "https://doi.org/10.47206/ijsc.v3i1.182", "Ventaja trivial del ROM completo; parciales a longitud larga prometedores pero inciertos."),
  source("issn-protein-2017", "Jäger et al. International Society of Sports Nutrition Position Stand: protein and exercise. Journal of the International Society of Sports Nutrition. 2017;14:20.", 2017, "Position stand", "Personas sanas que entrenan", "10.1186/s12970-017-0177-8", "https://doi.org/10.1186/s12970-017-0177-8", "Rangos para población activa sana; contextos clínicos requieren valoración profesional."),
  source("issn-timing-2017", "Kerksick et al. International Society of Sports Nutrition Position Stand: nutrient timing. Journal of the International Society of Sports Nutrition. 2017.", 2017, "Position stand / revisión crítica", "Adultos sanos que entrenan, énfasis en muy entrenados", "10.1186/s12970-017-0189-4", "https://doi.org/10.1186/s12970-017-0189-4", "Varios rangos vienen de contextos de resistencia o alto volumen; no todo aplica a fuerza recreativa."),
  source("and-acsm-nutrition-2016", "Thomas, Erdman & Burke. American College of Sports Medicine Joint Position Statement: Nutrition and Athletic Performance. Med Sci Sports Exerc. 2016.", 2016, "Position stand conjunto", "Atletas y personas activas", "10.1249/MSS.0000000000000852", "https://doi.org/10.1249/MSS.0000000000000852", "Carbohidratos según carga de entrenamiento; en déficit energético puede haber compensaciones."),
  source("schoenfeld-timing-2013", "Schoenfeld, Aragon & Krieger. The effect of protein timing on muscle strength and hypertrophy: a meta-analysis. Journal of the International Society of Sports Nutrition. 2013.", 2013, "Meta-análisis y meta-regresión", "23 estudios de hipertrofia y 20 de fuerza", "10.1186/1550-2783-10-53", "https://doi.org/10.1186/1550-2783-10-53", "Al controlar la proteína total, el timing dejó de ser significativo."),
  source("aasm-sleep-2015", "Watson et al. Recommended Amount of Sleep for a Healthy Adult: A Joint Consensus Statement of the American Academy of Sleep Medicine and Sleep Research Society. Journal of Clinical Sleep Medicine. 2015.", 2015, "Consenso / guía", "Adultos de 18 a 60 años", "10.5664/jcsm.4758", "https://doi.org/10.5664/jcsm.4758", "Mínimo general; necesidades individuales y trastornos del sueño quedan fuera."),
  source("windred-2024", "Windred et al. Sleep regularity is a stronger predictor of mortality risk than sleep duration: a prospective cohort study. Sleep. 2024.", 2024, "Cohorte prospectiva con acelerometría", "UK Biobank, 60 977 participantes, edad media ≈63 años", "10.1093/sleep/zsad253", "https://doi.org/10.1093/sleep/zsad253", "Observacional y en población mayor: asociación, no causalidad ni umbral universal."),
  source("acsm-fluid-2007", "Sawka et al. ACSM Position Stand: Exercise and Fluid Replacement. Med Sci Sports Exerc. 2007.", 2007, "Position stand", "Personas físicamente activas", "10.1249/mss.0b013e31802ca597", "https://doi.org/10.1249/mss.0b013e31802ca597", "Personalizar por tasa de sudor, calor y duración; evitar también sobrebeber."),
  source("efsa-water-2010", "EFSA Panel on Dietetic Products, Nutrition and Allergies. Scientific Opinion on Dietary Reference Values for water. EFSA Journal. 2010.", 2010, "Opinión científica / valores de referencia", "Adultos, temperatura y actividad moderadas", "10.2903/j.efsa.2010.1459", "https://doi.org/10.2903/j.efsa.2010.1459", "Es agua total de bebidas y alimentos, no solo agua bebida."),
  source("who-activity-2020", "Bull et al. World Health Organization 2020 guidelines on physical activity and sedentary behaviour. British Journal of Sports Medicine. 2020.", 2020, "Guía OMS", "Adultos de 18 a 64 años", "10.1136/bjsports-2020-102955", "https://doi.org/10.1136/bjsports-2020-102955", "No fija una meta de pasos ni un umbral cuantificado de sedentarismo."),
  source("paluch-steps-2022", "Paluch et al. Daily steps and all-cause mortality: a meta-analysis of 15 international cohorts. The Lancet Public Health. 2022.", 2022, "Meta-análisis de cohortes", "15 cohortes, 47 471 adultos", "10.1016/S2468-2667(21)00302-9", "https://doi.org/10.1016/S2468-2667(21)00302-9", "Observacional: rango útil y progresivo, no prescripción causal exacta."),
  source("who-fats-carbs-2023", "Organización Mundial de la Salud. WHO updates guidelines on fats and carbohydrates. 2023.", 2023, "Guías OMS", "Adultos y población general según recomendación", null, "https://www.who.int/news/item/17-07-2023-who-updates-guidelines-on-fats-and-carbohydrates", "Población general; no es prescripción fina para deportistas."),
  source("saidi-chrononutrition-2024", "Saidi et al. The association between chrononutrition behaviours and sleep: a systematic scoping review. Sleep Medicine Reviews. 2024.", 2024, "Revisión sistemática de alcance", "Estudios humanos de crononutrición y sueño", "10.1016/j.smrv.2024.101953", "https://doi.org/10.1016/j.smrv.2024.101953", "Evidencia preliminar; no establece una hora de corte universal comida-sueño."),
]);

const rule = (id, domain, title, recommendation, range, evidence, sourceIds, caution) =>
  Object.freeze({ id, domain, title, recommendation, range: Object.freeze(range), evidence, sourceIds: Object.freeze(sourceIds), caution, reviewedAt: SCIENTIFIC_LIBRARY_VERSION });

export const SCIENTIFIC_RULES = Object.freeze([
  rule("training-frequency", "entrenamiento", "Entrena cada grupo muscular al menos 2 días por semana",
    "Reparte el trabajo de los grupos principales en 2 o más días semanales con esfuerzo alto; la adherencia manda sobre la receta exacta.",
    { min: 2, max: null, unit: "días/semana por grupo muscular" }, "alta", ["acsm-rt-2026", "who-activity-2020"],
    "Para hipertrofia, si el volumen semanal es igual, la frecuencia por sí sola aporta poco."),
  rule("training-hypertrophy-volume", "entrenamiento", "Volumen para tamaño muscular",
    "Apunta a 10 o más series efectivas semanales por grupo muscular, contando las series indirectas como media serie; más volumen ayuda con rendimientos decrecientes.",
    { min: 10, max: 20, unit: "series efectivas/semana por músculo" }, "moderada", ["acsm-rt-2026", "pelland-2025"],
    "10 es un piso orientativo, no un óptimo demostrado; el techo práctico lo ponen recuperación, tiempo y articulaciones."),
  rule("training-strength-load", "entrenamiento", "Carga y series para fuerza",
    "Para fuerza máxima, los ejercicios principales rinden más con cargas altas (≥80 % de tu máximo), rango completo y 2–3 series por ejercicio, temprano en la sesión.",
    { min: 80, max: null, unit: "% de 1RM en ejercicios principales" }, "alta", ["acsm-rt-2026"],
    "No todo el entrenamiento debe ser pesado; la técnica y la tolerancia mandan."),
  rule("training-effort-rir", "entrenamiento", "Esfuerzo: cerca del fallo, sin obligación de fallar",
    "Termina la mayoría de series efectivas con unas 1–3 repeticiones en reserva; en compuestos pesados, 2–3. Llegar al fallo no es requisito.",
    { min: 1, max: 3, unit: "repeticiones en reserva (RIR)" }, "moderada", ["robinson-2024", "grgic-2022", "acsm-rt-2026"],
    "El rango exacto es una heurística práctica segura, no un umbral demostrado; ACSM 2026 no prescribe un RIR único."),
  rule("training-rest", "entrenamiento", "Descanso entre series",
    "Evita descansos de 60 segundos o menos por defecto en hipertrofia; 1–3 minutos según ejercicio, y más en compuestos pesados si caen carga o repeticiones.",
    { min: 61, max: 180, unit: "segundos entre series" }, "baja", ["singer-2024", "acsm-rt-2026"],
    "Evidencia limitada: por encima de ~90 s no se detectó ganancia clara en una síntesis, pero sostener rendimiento puede pedir más."),
  rule("training-rom", "entrenamiento", "Rango de movimiento y técnica",
    "Usa un rango completo, cómodo y controlado por defecto; los parciales en estiramiento son una variante, no un sustituto obligatorio.",
    { min: null, max: null, unit: "rango completo cómodo" }, "moderada", ["acsm-rt-2026", "wolf-2023"],
    "Dolor, movilidad y estructura individual pueden justificar rangos menores; no hay una escala validada de «calidad técnica»."),
  rule("training-progression", "entrenamiento", "Progresión gradual",
    "Cuando completes el rango objetivo con el esfuerzo buscado y buena técnica, progresa un poco: carga, repeticiones o series. Sin periodización compleja obligatoria.",
    { min: null, max: null, unit: "progresión pequeña y sostenida" }, "moderada", ["acsm-rt-2026"],
    "El principio está apoyado; ningún algoritmo concreto (+2.5 kg, doble progresión) está validado como único."),
  rule("activity-aerobic", "habitos", "Actividad aeróbica semanal",
    "Acumula 150–300 minutos semanales de actividad moderada o 75–150 de vigorosa, o una combinación equivalente.",
    { min: 150, max: 300, unit: "minutos moderados/semana" }, "alta", ["who-activity-2020"],
    "Cuenta también la actividad cotidiana; adapta la intensidad a tu condición."),
  rule("activity-steps", "habitos", "Pasos diarios progresivos",
    "Si hoy caminas poco, subir hacia 7 000–10 000 pasos diarios se asocia con menor mortalidad; el beneficio ya aparece al subir desde niveles bajos.",
    { min: 7000, max: 10000, unit: "pasos/día" }, "moderada", ["paluch-steps-2022"],
    "Asociación observacional: meta progresiva y tolerada, no «10 000 o fracaso». La OMS no fija meta de pasos."),
  rule("nutrition-protein-daily", "nutricion", "Proteína diaria",
    "Para la mayoría que entrena, 1.4–2.0 g de proteína por kilo de peso al día; en déficit y con experiencia, rangos mayores pueden ayudar a conservar masa magra.",
    { min: 1.4, max: 2.0, unit: "g/kg/día" }, "alta", ["issn-protein-2017"],
    "En déficit en entrenados, la misma fuente contempla 2.3–3.1 g/kg/día con contexto energético y clínico."),
  rule("nutrition-protein-meal", "nutricion", "Proteína por comida",
    "Reparte la proteína en comidas de unos 20–40 g (o ~0.25 g/kg) cada 3–4 horas si encaja con tu día; el total diario manda.",
    { min: 20, max: 40, unit: "g por comida" }, "moderada", ["issn-protein-2017"],
    "La distribución es secundaria frente al total diario y a la adherencia."),
  rule("nutrition-carbs-load", "nutricion", "Carbohidratos según carga de entrenamiento",
    "Ajusta carbohidratos a la carga: ligero 3–5, moderado ~1 h/día 5–7, alto 1–3 h/día 6–10 g/kg/día.",
    { min: 3, max: 10, unit: "g/kg/día según carga" }, "moderada", ["and-acsm-nutrition-2016", "issn-timing-2017"],
    "En déficit energético puede quedar por debajo; se declara la compensación en vez de fingir que todo cabe."),
  rule("nutrition-fiber-fat", "nutricion", "Fibra y grasas de referencia",
    "Fibra natural de al menos 25 g/día, subiendo gradual; grasa total hasta ~30 % de la energía, saturada hasta 10 % y trans hasta 1 % como referencia general.",
    { min: 25, max: null, unit: "g de fibra/día" }, "moderada", ["who-fats-carbs-2023"],
    "Referencia de población general, no prescripción atlética fina."),
  rule("nutrition-timing", "nutricion", "Horario de comidas sin ventana mágica",
    "No hay una hora universal óptima para comer ni una ventana anabólica de minutos: prioriza totales diarios, distribución razonable y una comida normal antes o después de entrenar según tu última comida.",
    { min: null, max: null, unit: "sin hora fija" }, "moderada", ["schoenfeld-timing-2013", "issn-protein-2017"],
    "La hora exacta tiene evidencia débil; hambre, reflujo, trabajo y adherencia pesan más."),
  rule("sleep-duration", "sueno", "Duración del sueño",
    "Duerme al menos 7 horas por noche de forma regular; para la mayoría, 7–9 horas es el rango práctico.",
    { min: 7, max: 9, unit: "horas/noche" }, "alta", ["aasm-sleep-2015"],
    "Dormir más puede ser apropiado con deuda de sueño o enfermedad; ronquido o apneas requieren valoración."),
  rule("sleep-regularity", "sueno", "Regularidad del sueño",
    "Mantén horarios de dormir y despertar consistentes la mayoría de los días; la regularidad se asocia con mejores desenlaces que la duración sola.",
    { min: null, max: null, unit: "horarios consistentes" }, "moderada", ["windred-2024", "aasm-sleep-2015"],
    "Asociación observacional en población mayor; no es castigo por desviarte un día."),
  rule("sleep-meal-timing", "sueno", "Última comida y sueño",
    "No hay un corte universal demostrado entre la última comida y dormir. Si una comida grande cerca de la cama te da reflujo o insomnio, prueba terminarla 2–3 horas antes como experimento personal.",
    { min: null, max: null, unit: "sin corte universal" }, "baja", ["saidi-chrononutrition-2024"],
    "Evidencia preliminar: preferencia y observación personal, no falta científica."),
  rule("hydration-daily", "hidratacion", "Agua total diaria de referencia",
    "Referencia de agua total (bebidas + alimentos) en clima y actividad moderados: unos 2.0 L/día en mujeres y 2.5 L/día en hombres; ajusta por calor, sudor, sed y orina.",
    { min: 2.0, max: 2.5, unit: "L de agua total/día" }, "moderada", ["efsa-water-2010"],
    "No es una meta de agua bebida sola ni una orden de forzar líquidos."),
  rule("hydration-exercise", "hidratacion", "Hidratación al entrenar",
    "Evita perder más del 2 % de tu masa corporal por sudor sin reponer y evita sobrebeber; si necesitas reponer rápido, alrededor de 1.5 L por kilo perdido, con comida y sodio.",
    { min: null, max: 2, unit: "% de masa corporal perdido" }, "moderada", ["acsm-fluid-2007"],
    "Personaliza pesándote antes y después en sesiones largas o con calor."),
]);

export const EVIDENCE_LEVELS = Object.freeze(["alta", "moderada", "baja"]);
export const SCIENTIFIC_DOMAINS = Object.freeze(["entrenamiento", "nutricion", "sueno", "hidratacion", "habitos"]);

export function getScientificSource(id) {
  return SCIENTIFIC_SOURCES.find((item) => item.id === id) || null;
}

export function getScientificRule(id) {
  return SCIENTIFIC_RULES.find((item) => item.id === id) || null;
}

export function rulesForDomain(domain) {
  return SCIENTIFIC_RULES.filter((item) => item.domain === domain);
}

export function explainRule(id) {
  const found = getScientificRule(id);
  if (!found) return null;
  return Object.freeze({
    rule: found,
    sources: Object.freeze(found.sourceIds.map(getScientificSource).filter(Boolean)),
  });
}

const round = (value) => Math.round(value);

// Motor de reglas: dado un contexto devuelve recomendaciones aplicables con
// rangos personalizados cuando hay datos, y siempre con fuente. Sin datos no
// inventa números: devuelve el rango general de la regla.
export function recommendScientificRules(context = {}) {
  const goal = ["fuerza", "hipertrofia", "perdida_grasa", "salud"].includes(context.goal) ? context.goal : "salud";
  const weightKg = Number(context.weightKg) > 0 ? Number(context.weightKg) : null;
  const deficit = context.energyBalance === "deficit" || goal === "perdida_grasa";
  const picks = [];

  const add = (ruleId, personalized) => {
    const explained = explainRule(ruleId);
    if (!explained) return;
    picks.push(Object.freeze({
      ruleId,
      domain: explained.rule.domain,
      title: explained.rule.title,
      recommendation: personalized || explained.rule.recommendation,
      range: explained.rule.range,
      evidence: explained.rule.evidence,
      caution: explained.rule.caution,
      sources: explained.sources,
    }));
  };

  add("training-frequency");
  if (goal === "fuerza") add("training-strength-load");
  if (goal === "hipertrofia" || goal === "salud" || goal === "perdida_grasa") add("training-hypertrophy-volume");
  add("training-effort-rir");
  add("training-rom");

  if (weightKg) {
    const low = deficit ? 2.3 : 1.4;
    const high = deficit ? 3.1 : 2.0;
    add("nutrition-protein-daily",
      `Con ${round(weightKg)} kg, tu rango de proteína es ${round(weightKg * low)}–${round(weightKg * high)} g/día (${low}–${high} g/kg${deficit ? ", rango de déficit en entrenados" : ""}).`);
    add("nutrition-protein-meal",
      `Por comida, unos ${Math.max(20, round(weightKg * 0.25))} g de proteína de alta calidad como referencia, repartida en el día.`);
  } else {
    add("nutrition-protein-daily");
    add("nutrition-protein-meal");
  }
  add("nutrition-timing");
  add("sleep-duration");
  add("sleep-regularity");
  add("hydration-daily");
  add("activity-aerobic");

  return Object.freeze(picks);
}

// Regla principal por superficie de la app: una por pantalla, sin saturar.
export function primaryRuleForSurface(surface, context = {}) {
  const bySurface = {
    entrenamiento: context.goal === "fuerza" ? "training-strength-load" : "training-hypertrophy-volume",
    nutricion: "nutrition-protein-daily",
    sueno: "sleep-duration",
    hidratacion: "hydration-daily",
    hoy: context.sleepHours != null && Number(context.sleepHours) < 7 ? "sleep-duration" : "training-frequency",
  };
  return explainRule(bySurface[surface] || "training-frequency");
}
