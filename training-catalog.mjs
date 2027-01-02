// Catálogo curado de ejercicios y prescripción de Entrenamiento.
//
// Las dosis salen de las reglas ya citadas en scientific-library.mjs
// (ACSM 2026, Pelland 2025, Robinson 2024, Grgic 2022, Singer 2024,
// Wolf 2023). Este módulo no inventa referencias ni promete resultados:
// traduce esas reglas a series, repeticiones, esfuerzo y descanso, y
// declara qué parte es heurística práctica (doble progresión, incrementos).

import { explainRule } from "./scientific-library.mjs";

export const TRAINING_CATALOG_VERSION = "2026-12-23";

export const EQUIPMENT = Object.freeze({
  barra: "Barra",
  mancuernas: "Mancuernas",
  maquina: "Máquina",
  polea: "Polea",
  peso_corporal: "Peso corporal",
  banda: "Banda elástica",
  kettlebell: "Kettlebell",
  balon: "Balón medicinal",
  balon_estabilidad: "Balón de estabilidad",
  smith: "Máquina Smith",
  trx: "Suspensión TRX",
  bosu: "BOSU",
  cuerda: "Cuerda de batalla",
  step: "Step",
});

export const EQUIPMENT_PRESETS = Object.freeze({
  gimnasio: Object.freeze({
    id: "gimnasio", label: "Gimnasio completo",
    equipment: Object.freeze(Object.keys(EQUIPMENT)),
  }),
  casa_mancuernas: Object.freeze({
    id: "casa_mancuernas", label: "Casa con mancuernas",
    equipment: Object.freeze(["mancuernas", "peso_corporal", "banda"]),
  }),
  casa_bandas: Object.freeze({
    id: "casa_bandas", label: "Casa con bandas",
    equipment: Object.freeze(["banda", "peso_corporal"]),
  }),
  peso_corporal: Object.freeze({
    id: "peso_corporal", label: "Solo peso corporal",
    equipment: Object.freeze(["peso_corporal"]),
  }),
});

export const TRAINING_PATTERNS = Object.freeze({
  empuje_horizontal: "Empuje horizontal",
  empuje_vertical: "Empuje vertical",
  jalon_horizontal: "Jalón horizontal",
  jalon_vertical: "Jalón vertical",
  sentadilla: "Sentadilla",
  bisagra: "Bisagra de cadera",
  unilateral_pierna: "Pierna unilateral",
  flexion_rodilla: "Flexión de rodilla",
  extension_rodilla: "Extensión de rodilla",
  pantorrilla: "Pantorrilla",
  core: "Core",
  biceps: "Bíceps",
  triceps: "Tríceps",
  hombro_lateral: "Hombro lateral",
  hombro_anterior: "Hombro anterior",
  hombro_posterior: "Hombro posterior",
  rotacion_externa_hombro: "Rotación externa de hombro",
  extension_columna: "Extensión de columna",
  potencia: "Potencia",
  abduccion_cadera: "Abducción de cadera",
  aduccion_cadera: "Aducción de cadera",
  antebrazo: "Antebrazo y muñeca",
});

// Cues por patrón: recordatorios generales de ejecución, no diagnóstico ni
// una escala validada de «calidad técnica» (ver regla training-rom).
const PATTERN_TECHNIQUE = {
  empuje_horizontal: ["Omóplatos apoyados y estables", "Antebrazos casi verticales al bajar", "Empuja sin despegar la espalda del apoyo"],
  empuje_vertical: ["Costillas abajo, glúteos firmes", "La carga sube cerca de la cara y termina sobre la cabeza", "Sin arquear la zona lumbar para terminar"],
  jalon_horizontal: ["Torso estable, sin balanceo", "Lleva el codo hacia atrás, no solo la mano", "Pausa breve con omóplatos juntos"],
  jalon_vertical: ["Agarre firme, hombros lejos de las orejas al iniciar", "Codos hacia abajo y ligeramente atrás", "Controla la subida hasta estirar sin soltar"],
  sentadilla: ["Pies firmes, presión en todo el pie", "Rodillas en la dirección de los pies", "Baja hasta donde mantengas tronco y talones controlados"],
  bisagra: ["La cadera va hacia atrás, la espalda se mantiene neutra", "La carga viaja pegada a las piernas", "Termina apretando glúteos, sin hiperextender"],
  unilateral_pierna: ["Pelvis nivelada y rodilla alineada con el pie", "Controla la bajada, sin caer", "Empuja con toda la planta del pie delantero"],
  flexion_rodilla: ["Cadera quieta; solo se mueve la rodilla", "Pausa en la contracción", "Vuelve lento hasta casi estirar"],
  extension_rodilla: ["Eje de la máquina alineado con la rodilla", "Extiende sin golpear el tope", "Baja controlado, sin dejar caer la carga"],
  pantorrilla: ["Pausa abajo en estiramiento", "Sube hasta la punta sin rebotar", "Rodilla con el ángulo que pide la variante"],
  core: ["Respira y mantén costillas sobre la pelvis", "Sin tirar del cuello ni arquear la espalda", "Detén la serie cuando pierdas la posición"],
  biceps: ["Codos quietos junto al torso", "Sin balancear el tronco", "Estira casi por completo abajo"],
  triceps: ["Codos apuntando en la dirección del movimiento", "Solo se mueve el antebrazo en extensiones", "Bloquea suave sin golpear la articulación"],
  hombro_lateral: ["Sube liderando con los codos, no con las manos", "Hasta la altura del hombro, sin encoger el cuello", "Baja lento, sin dejar caer"],
  hombro_anterior: ["Torso estable y abdomen activo", "Eleva los brazos al frente sin impulso", "No sobrepases el rango cómodo del hombro"],
  hombro_posterior: ["Torso estable, cuello relajado", "Abre los brazos sin encoger hombros", "Pausa breve atrás"],
  rotacion_externa_hombro: ["Codo flexionado y estable junto al cuerpo o apoyado", "Rota el húmero hacia fuera sin mover el tronco", "Usa una carga ligera y controla el regreso"],
  extension_columna: ["Mueve el tronco desde la columna/cadera según la variante", "Mantén el cuello alineado y evita el impulso", "Detén la extensión al llegar a una posición neutra"],
  potencia: ["Intención máxima de velocidad con técnica limpia", "Aterriza suave y estable", "Descansa completo: la fatiga arruina el objetivo"],
  abduccion_cadera: ["Pelvis estable y espalda apoyada", "Abre desde la cadera sin girar los pies", "Controla el regreso sin juntar de golpe"],
  aduccion_cadera: ["Pelvis estable y espalda apoyada", "Cierra desde la cadera sin impulsarte", "Controla la apertura de regreso"],
  antebrazo: ["Apoya el antebrazo y estabiliza el codo", "Mueve la muñeca o rota el antebrazo sin compensar con el hombro", "Usa una carga ligera y controla ambos sentidos"],
};
const PATTERN_MISTAKES = {
  empuje_horizontal: ["Rebotar la carga en el pecho", "Codos muy abiertos sin control"],
  empuje_vertical: ["Arquear la espalda para terminar", "Empujar la carga hacia adelante"],
  jalon_horizontal: ["Balancear el torso", "Encoger hombros hacia las orejas"],
  jalon_vertical: ["Tirar con balanceo", "Recortar el recorrido arriba"],
  sentadilla: ["Talones que se despegan", "Rodillas que colapsan hacia adentro"],
  bisagra: ["Convertirlo en sentadilla", "Redondear la espalda bajo carga"],
  unilateral_pierna: ["Inclinarse de lado sin control", "Empujar solo con la punta del pie"],
  flexion_rodilla: ["Levantar la cadera del apoyo", "Usar impulso"],
  extension_rodilla: ["Golpear el bloqueo", "Despegar la espalda del respaldo"],
  pantorrilla: ["Rebotar abajo", "Recortar el estiramiento"],
  core: ["Aguantar la respiración todo el set", "Seguir tras perder la posición"],
  biceps: ["Balanceo lumbar", "Mover los codos hacia adelante"],
  triceps: ["Abrir los codos sin control", "Acortar el recorrido"],
  hombro_lateral: ["Subir con impulso", "Encoger trapecios"],
  hombro_anterior: ["Balancear el tronco", "Elevar por encima del rango controlable"],
  hombro_posterior: ["Convertirlo en remo pesado", "Usar demasiado peso"],
  rotacion_externa_hombro: ["Separar el codo del apoyo", "Girar el tronco para mover la carga"],
  extension_columna: ["Hiperextender la zona lumbar", "Lanzar el tronco con impulso"],
  potencia: ["Seguir saltando ya fatigado", "Aterrizar rígido o de rodillas"],
  abduccion_cadera: ["Balancear el tronco", "Usar impulso o un recorrido forzado"],
  aduccion_cadera: ["Golpear las almohadillas al cerrar", "Abrir más allá del rango cómodo"],
  antebrazo: ["Mover el codo o el hombro para ganar recorrido", "Usar una carga que obligue a dar impulso"],
};

const CAPACITY_OVERRIDES = Object.freeze({
  "sentadilla-isometrica-pared": "resistencia_muscular",
  plancha: "estabilidad", "plancha-lateral": "estabilidad", "plancha-bosu": "estabilidad",
  "plancha-trx": "estabilidad", "revuelve-olla-balon": "estabilidad",
  "pallof-banda": "estabilidad", "v-sit-modificado": "estabilidad",
  "dead-bug": "control_motor", "bird-dog": "control_motor", "superman-suelo": "control_motor",
  "patadas-aleteo": "resistencia_muscular", "patadas-tijera": "resistencia_muscular",
  "sentadilla-cossack": "movilidad",
  "ondas-cuerda-batalla": "cardio", burpee: "cardio", "escaladores-montana": "cardio",
  "gateo-oso": "cardio", "saltos-estrella": "cardio", "patinador-velocidad": "cardio",
  "rodillas-altas": "cardio",
});
export const CAPACITY_LABELS = Object.freeze({
  fuerza: "Fuerza", cardio: "Condición cardiovascular", potencia: "Potencia",
  resistencia_muscular: "Resistencia muscular", estabilidad: "Estabilidad",
  control_motor: "Control motor", movilidad: "Movilidad", equilibrio: "Equilibrio",
});
const ex = (id, name, pattern, primary, secondary, equipment, cue, rom, opts = {}) => {
  const primaryCapacity = opts.trainingType === "cardio" ? "cardio"
    : CAPACITY_OVERRIDES[id] || (pattern === "potencia" ? "potencia" : "fuerza");
  const secondaryCapacities = Object.freeze([
    ...(primaryCapacity !== "fuerza" && primaryCapacity !== "cardio" ? ["fuerza"] : []),
    ...(pattern === "unilateral_pierna" ? ["equilibrio"] : []),
    ...(pattern === "potencia" && primaryCapacity === "cardio" ? ["potencia"] : []),
  ]);
  return {
  id, name, pattern,
  trainingType: primaryCapacity === "cardio" ? "cardio" : "fuerza",
  primaryCapacity, secondaryCapacities,
  primaryMuscles: primary, secondaryMuscles: secondary,
  equipment,
  environment: equipment.includes("peso_corporal") || equipment.includes("banda") || equipment.includes("mancuernas")
    ? (equipment.some((item) => ["maquina", "polea", "barra", "smith"].includes(item)) ? "gimnasio" : "casa_o_gimnasio")
    : "gimnasio",
  technique: [...(PATTERN_TECHNIQUE[pattern] || []), cue].filter(Boolean),
  commonMistakes: PATTERN_MISTAKES[pattern] || [],
  rangeOfMotion: rom,
  loadType: opts.loadType || (id.includes("asistid") ? "asistencia" : equipment.includes("banda") && !equipment.some(item => ["maquina","polea","barra","smith","mancuernas","kettlebell"].includes(item)) ? "resistencia" : equipment.includes("peso_corporal") && equipment.length === 1 ? "peso_corporal" : "externa"),
  loadLabel: opts.loadLabel || (id.includes("asistid") ? "nivel de asistencia" : equipment.includes("banda") && !equipment.some(item => ["maquina","polea","barra","smith","mancuernas","kettlebell"].includes(item)) ? "nivel de banda" : equipment.includes("maquina") ? "kg seleccionados en máquina" : equipment.includes("polea") ? "kg indicados en la torre" : equipment.includes("mancuernas") && !equipment.includes("barra") ? "kg por mancuerna" : "kg totales"),
  incrementKg: opts.incrementKg ?? 2.5,
  // Medida de la serie: repeticiones o segundos (isométricos). La UI y el
  // guardado dependen de esto; nunca se mezclan en una misma serie.
  measure: opts.measure === "seconds" ? "seconds" : "reps",
  compound: opts.compound ?? ["empuje_horizontal", "empuje_vertical", "jalon_horizontal", "jalon_vertical", "sentadilla", "bisagra", "unilateral_pierna", "potencia"].includes(pattern),
  powerSuitable: opts.powerSuitable ?? pattern === "potencia",
  imageKey: opts.imageKey || id,
  };
};

const RAW_CATALOG = [
  // Empuje horizontal
  ex("press-banca-barra", "Press de banca con barra", "empuje_horizontal", ["pectoral"], ["tríceps", "hombro anterior"], ["barra"], "La barra toca el pecho con control y sube en línea ligeramente hacia atrás.", "Completo cómodo hasta tocar el pecho sin rebotar.", { incrementKg: 2.5 }),
  ex("press-pecho-mancuernas", "Press de pecho con mancuernas", "empuje_horizontal", ["pectoral"], ["tríceps", "hombro anterior"], ["mancuernas"], "Muñecas firmes sobre los codos.", "Baja hasta estirar el pecho sin dolor de hombro.", { incrementKg: 1 }),
  ex("press-pecho-maquina", "Press de pecho en máquina", "empuje_horizontal", ["pectoral"], ["tríceps", "hombro anterior"], ["maquina"], "Ajusta el asiento para que las asas queden a la altura del pecho.", "Recorrido completo de la máquina sin golpear el tope.", { incrementKg: 2.5 }),
  ex("flexiones", "Flexiones", "empuje_horizontal", ["pectoral"], ["tríceps", "hombro anterior", "core"], ["peso_corporal"], "Cuerpo en línea recta de cabeza a talones.", "Pecho cerca del suelo sin hundir la cadera.", { loadType: "peso_corporal" }),
  ex("flexiones-inclinadas", "Flexiones inclinadas", "empuje_horizontal", ["pectoral"], ["tríceps", "hombro anterior"], ["peso_corporal"], "Manos en una superficie firme; baja la inclinación para progresar.", "Pecho hacia el apoyo con tronco recto.", { loadType: "peso_corporal" }),
  ex("aperturas-polea", "Aperturas en polea", "empuje_horizontal", ["pectoral"], ["hombro anterior"], ["polea"], "Codos con flexión leve y fija, como abrazar un barril.", "Estiramiento cómodo sin tirar del hombro.", { compound: false, incrementKg: 1.25 }),
  // Empuje vertical
  ex("press-militar-barra", "Press militar con barra", "empuje_vertical", ["hombro"], ["tríceps", "core"], ["barra"], "Aprieta glúteos y abdomen antes de empujar.", "Desde la clavícula hasta brazos extendidos sobre la cabeza.", { incrementKg: 2.5 }),
  ex("press-hombro-mancuernas", "Press de hombro con mancuernas", "empuje_vertical", ["hombro"], ["tríceps"], ["mancuernas"], "No dejes que las mancuernas se junten arriba con golpe.", "Desde la altura de las orejas hasta extender.", { incrementKg: 1 }),
  ex("press-hombro-maquina", "Press de hombro en máquina", "empuje_vertical", ["hombro"], ["tríceps"], ["maquina"], "Espalda apoyada durante todo el recorrido.", "Recorrido completo sin encoger el cuello.", { incrementKg: 2.5 }),
  ex("flexiones-pike", "Flexiones pike", "empuje_vertical", ["hombro"], ["tríceps", "pectoral superior"], ["peso_corporal"], "Cadera alta; la cabeza baja entre las manos.", "Hasta donde el hombro lo tolere sin dolor.", { loadType: "peso_corporal" }),
  // Jalón horizontal
  ex("remo-barra", "Remo con barra", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps", "hombro posterior"], ["barra"], "Torso inclinado y quieto; la barra va al abdomen.", "Estira los brazos sin redondear la espalda.", { incrementKg: 2.5 }),
  ex("remo-mancuerna", "Remo con mancuerna a un brazo", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps"], ["mancuernas"], "Apoya la otra mano y no gires el tronco.", "Codo pasa la línea del torso sin encoger el hombro.", { incrementKg: 1 }),
  ex("remo-polea-sentado", "Remo en polea sentado", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps", "hombro posterior"], ["polea"], "Pecho alto; no te inclines hacia atrás para terminar.", "Estira sin perder la postura y junta omóplatos al final.", { incrementKg: 2.5 }),
  ex("remo-maquina", "Remo en máquina", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps"], ["maquina"], "Ajusta el apoyo para que el pecho no se despegue.", "Recorrido completo con pausa atrás.", { incrementKg: 2.5 }),
  ex("remo-invertido", "Remo invertido", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps", "core"], ["peso_corporal"], "Cuerpo recto; pies más adelante para hacerlo más fácil.", "Pecho hacia la barra o mesa firme.", { loadType: "peso_corporal" }),
  ex("remo-banda", "Remo con banda", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps"], ["banda"], "Ancla la banda a la altura del pecho y aléjate para tensarla.", "Codos atrás con pausa; vuelve sin perder tensión.", { incrementKg: 0 }),
  // Jalón vertical
  ex("dominadas", "Dominadas", "jalon_vertical", ["dorsal"], ["bíceps", "espalda media"], ["peso_corporal"], "Empieza colgando con hombros activos.", "Barbilla sobre la barra sin balanceo.", { loadType: "peso_corporal" }),
  ex("jalon-polea", "Jalón al pecho en polea", "jalon_vertical", ["dorsal"], ["bíceps", "espalda media"], ["polea"], "La barra baja a la parte alta del pecho.", "Estira arriba sin soltar los hombros.", { incrementKg: 2.5 }),
  ex("dominada-asistida-banda", "Dominada asistida con banda", "jalon_vertical", ["dorsal"], ["bíceps"], ["banda", "peso_corporal"], "Banda bajo la rodilla o el pie; reduce la ayuda para progresar.", "Recorrido completo controlado.", { loadType: "peso_corporal" }),
  ex("jalon-banda", "Jalón con banda", "jalon_vertical", ["dorsal"], ["bíceps"], ["banda"], "Ancla alto y arrodíllate para ganar recorrido.", "Codos hacia las costillas con pausa.", { incrementKg: 0 }),
  // Sentadilla
  ex("sentadilla-barra", "Sentadilla con barra", "sentadilla", ["cuádriceps", "glúteo"], ["core"], ["barra"], "Respira y crea presión abdominal antes de bajar.", "Profundidad cómoda y repetible, talones apoyados.", { incrementKg: 2.5 }),
  ex("sentadilla-goblet", "Sentadilla goblet", "sentadilla", ["cuádriceps", "glúteo"], ["core"], ["mancuernas"], "Mancuerna pegada al pecho y codos hacia abajo.", "Baja entre las piernas con tronco alto.", { incrementKg: 2, loadLabel: "kg de la mancuerna" }),
  ex("prensa-piernas", "Prensa de piernas", "sentadilla", ["cuádriceps", "glúteo"], [], ["maquina"], "Espalda y cadera pegadas al respaldo.", "Baja sin que la cadera se enrolle al final.", { incrementKg: 5 }),
  ex("hack-squat", "Sentadilla hack en máquina", "sentadilla", ["cuádriceps"], ["glúteo"], ["maquina"], "Pies donde la rodilla viaje cómoda.", "Recorrido amplio sin despegar la espalda del apoyo.", { incrementKg: 5 }),
  ex("sentadilla-peso-corporal", "Sentadilla con peso corporal", "sentadilla", ["cuádriceps", "glúteo"], ["core"], ["peso_corporal"], "Brazos al frente como contrapeso si ayuda.", "Hasta donde controles talones y tronco.", { loadType: "peso_corporal" }),
  // Bisagra
  ex("peso-muerto-rumano-barra", "Peso muerto rumano con barra", "bisagra", ["isquiosurales", "glúteo"], ["espalda baja", "dorsal"], ["barra"], "Empuja la cadera atrás hasta sentir estiramiento posterior.", "Baja hasta donde la cadera deja de ir atrás.", { incrementKg: 2.5 }),
  ex("peso-muerto-rumano-mancuernas", "Peso muerto rumano con mancuernas", "bisagra", ["isquiosurales", "glúteo"], ["espalda baja"], ["mancuernas"], "Mancuernas pegadas a las piernas.", "Estiramiento posterior sin redondear.", { incrementKg: 1 }),
  ex("hip-thrust-barra", "Hip thrust con barra", "bisagra", ["glúteo"], ["isquiosurales"], ["barra"], "Barbilla ligeramente hacia el pecho y costillas abajo.", "Pausa arriba con pelvis neutra, sin hiperextender.", { incrementKg: 5 }),
  ex("puente-gluteo", "Puente de glúteo", "bisagra", ["glúteo"], ["isquiosurales"], ["peso_corporal"], "Empuja con los talones y pausa arriba.", "Cadera arriba sin arquear la espalda.", { loadType: "peso_corporal" }),
  ex("bisagra-banda", "Bisagra con banda", "bisagra", ["glúteo", "isquiosurales"], ["espalda baja"], ["banda"], "Banda bajo los pies y sobre la cadera; empuja la cadera atrás.", "Termina de pie apretando glúteos.", { incrementKg: 0 }),
  // Unilateral
  ex("zancada-mancuernas", "Zancadas con mancuernas", "unilateral_pierna", ["cuádriceps", "glúteo"], ["core"], ["mancuernas"], "Paso largo y tronco controlado.", "Rodilla trasera cerca del suelo sin golpear.", { incrementKg: 1 }),
  ex("sentadilla-dividida", "Sentadilla dividida", "unilateral_pierna", ["cuádriceps", "glúteo"], ["core"], ["peso_corporal", "mancuernas"], "Pies en rieles separados, no en una línea.", "Baja vertical con pelvis nivelada.", { incrementKg: 1 }),
  ex("step-up", "Subida a caja o banco", "unilateral_pierna", ["cuádriceps", "glúteo"], ["pantorrilla", "core"], ["peso_corporal", "mancuernas"], "Empuja con la pierna de arriba, sin impulsarte con la de abajo.", "Altura donde controles la bajada.", { incrementKg: 1 }),
  ex("zancada-inversa", "Zancada inversa", "unilateral_pierna", ["cuádriceps", "glúteo"], ["core"], ["peso_corporal"], "Paso atrás amplio y vuelve empujando el pie delantero.", "Rodilla trasera cerca del suelo.", { loadType: "peso_corporal" }),
  // Rodilla
  ex("curl-femoral-maquina", "Curl femoral en máquina", "flexion_rodilla", ["isquiosurales"], ["pantorrilla"], ["maquina"], "Cadera pegada al apoyo durante todo el recorrido.", "Flexiona completo y vuelve lento.", { compound: false, incrementKg: 2.5 }),
  ex("curl-deslizante", "Curl deslizante en suelo", "flexion_rodilla", ["isquiosurales"], ["glúteo"], ["peso_corporal"], "Talones en toalla o discos deslizantes, cadera alta.", "Estira sin que la cadera caiga.", { compound: false, loadType: "peso_corporal" }),
  ex("curl-femoral-banda", "Curl femoral con banda", "flexion_rodilla", ["isquiosurales"], ["pantorrilla"], ["banda"], "Ancla baja y mantén la cadera quieta.", "Pausa en flexión máxima cómoda.", { compound: false, incrementKg: 0 }),
  ex("extension-cuadriceps", "Extensión de cuádriceps en máquina", "extension_rodilla", ["cuádriceps"], [], ["maquina"], "Rodillo sobre el tobillo y respaldo ajustado.", "Extiende completo sin golpear y baja lento.", { compound: false, incrementKg: 2.5 }),
  ex("extension-cuadriceps-unilateral-maquina", "Extensión unilateral de cuádriceps en máquina", "extension_rodilla", ["cuádriceps"], [], ["maquina"], "Ajusta el rodillo y estabiliza la pelvis; trabaja una pierna cada vez.", "Extiende sin bloquear con golpe y regresa de forma controlada.", { compound: false, incrementKg: 1.25 }),
  ex("sentadilla-espanola-banda", "Sentadilla española con banda", "sentadilla", ["cuádriceps"], ["glúteo"], ["banda"], "Banda detrás de las rodillas; tronco vertical.", "Rodillas viajan adelante con talones apoyados.", { compound: false, incrementKg: 0 }),
  ex("sentadilla-isometrica-pared", "Sentadilla isométrica en pared", "sentadilla", ["cuádriceps"], ["glúteo", "core"], ["peso_corporal"], "Espalda apoyada en la pared y rodillas sobre los talones, sin despegar la espalda.", "Series por tiempo en la posición que controles sin dolor de rodilla.", { compound: false, loadType: "peso_corporal", measure: "seconds" }),
  // Pantorrilla
  ex("elevacion-talones-maquina", "Elevación de talones en máquina", "pantorrilla", ["pantorrilla"], [], ["maquina"], "Pausa abajo y arriba en cada repetición.", "Estiramiento completo sin rebotar.", { compound: false, incrementKg: 5 }),
  ex("elevacion-talones-mancuerna", "Elevación de talones con mancuerna", "pantorrilla", ["pantorrilla"], [], ["mancuernas"], "Apóyate ligero para equilibrarte, no para empujar.", "Sube a la punta y baja al estiramiento.", { compound: false, incrementKg: 2, loadLabel: "kg de la mancuerna" }),
  ex("elevacion-talones-peso-corporal", "Elevación de talones peso corporal", "pantorrilla", ["pantorrilla"], [], ["peso_corporal"], "Un pie a la vez para progresar.", "Pausa en estiramiento y en la punta.", { compound: false, loadType: "peso_corporal" }),
  // Core
  ex("plancha", "Plancha", "core", ["core"], ["hombro", "glúteo"], ["peso_corporal"], "Aprieta glúteos y abdomen como si fueras a recibir un golpe.", "Series por tiempo manteniendo la línea del cuerpo.", { compound: false, loadType: "peso_corporal", measure: "seconds" }),
  ex("plancha-lateral", "Plancha lateral", "core", ["core"], ["hombro", "glúteo"], ["peso_corporal"], "Codo bajo el hombro y cadera alta, sin rodar el tronco.", "Series por tiempo por lado manteniendo la línea del cuerpo.", { compound: false, loadType: "peso_corporal", measure: "seconds" }),
  ex("dead-bug", "Dead bug", "core", ["core"], [], ["peso_corporal"], "Espalda baja pegada al suelo mientras mueves brazo y pierna contrarios.", "Solo hasta donde la espalda no se despegue.", { compound: false, loadType: "peso_corporal" }),
  ex("crunch-polea", "Crunch en polea", "core", ["core"], [], ["polea"], "Flexiona la columna, no solo la cadera.", "Redondea arriba y estira controlado.", { compound: false, incrementKg: 2.5 }),
  ex("elevacion-piernas-suelo", "Elevación de piernas en suelo", "core", ["core"], ["flexores de cadera"], ["peso_corporal"], "Mantén la zona lumbar controlada; flexiona las rodillas si pierdes la posición pélvica.", "Eleva las piernas hasta donde controles la pelvis y baja sin arquear la zona lumbar.", { compound: false, loadType: "peso_corporal" }),
  ex("elevacion-piernas-colgado", "Elevación de piernas colgado", "core", ["core"], ["flexores de cadera"], ["peso_corporal"], "Inicia desde una suspensión activa y evita el balanceo; enrolla la pelvis al elevar.", "Eleva las piernas solo hasta donde controles el tronco y desciende lentamente.", { compound: false, loadType: "peso_corporal" }),
  ex("pallof-banda", "Press Pallof con banda", "core", ["core"], ["hombro"], ["banda"], "Resiste la rotación al extender los brazos.", "Pausa con brazos extendidos sin girar.", { compound: false, incrementKg: 0 }),
  // Brazos y hombro
  ex("curl-barra", "Curl con barra", "biceps", ["bíceps"], ["antebrazo"], ["barra"], "Codos junto al torso todo el set.", "Estira casi completo y sube sin balanceo.", { compound: false, incrementKg: 2.5 }),
  ex("curl-mancuernas", "Curl con mancuernas", "biceps", ["bíceps"], ["antebrazo"], ["mancuernas"], "Gira la muñeca al subir si es cómodo.", "Recorrido completo controlado.", { compound: false, incrementKg: 1 }),
  ex("curl-polea", "Curl en polea", "biceps", ["bíceps"], ["antebrazo"], ["polea"], "Tensión constante: no descanses abajo.", "Pausa arriba sin mover los codos.", { compound: false, incrementKg: 1.25 }),
  ex("curl-banda", "Curl con banda", "biceps", ["bíceps"], ["antebrazo"], ["banda"], "Pisa la banda y ajusta la tensión con la postura.", "Controla la bajada contra la banda.", { compound: false, incrementKg: 0 }),
  ex("extension-triceps-polea", "Extensión de tríceps en polea", "triceps", ["tríceps"], [], ["polea"], "Codos pegados y quietos.", "Extiende completo y vuelve hasta estirar.", { compound: false, incrementKg: 1.25 }),
  ex("press-cerrado-barra", "Press cerrado con barra", "triceps", ["tríceps"], ["pectoral", "hombro anterior"], ["barra"], "Agarre al ancho de hombros, codos cerca del torso.", "Baja al pecho bajo con control.", { incrementKg: 2.5 }),
  ex("extension-triceps-mancuerna", "Extensión de tríceps con mancuerna", "triceps", ["tríceps"], [], ["mancuernas"], "Codo apuntando al frente o arriba, sin abrirse.", "Estiramiento cómodo detrás de la cabeza.", { compound: false, incrementKg: 1, loadLabel: "kg de la mancuerna" }),
  ex("flexiones-diamante", "Flexiones diamante", "triceps", ["tríceps"], ["pectoral", "hombro anterior"], ["peso_corporal"], "Manos juntas bajo el pecho, codos cerca del cuerpo.", "Pecho hacia las manos sin hundir la cadera.", { loadType: "peso_corporal" }),
  ex("elevaciones-laterales-mancuernas", "Elevaciones laterales con mancuernas", "hombro_lateral", ["hombro lateral"], ["trapecio"], ["mancuernas"], "Codos ligeramente flexionados y liderando.", "Hasta la altura del hombro, baja lento.", { compound: false, incrementKg: 1 }),
  ex("elevaciones-laterales-polea", "Elevaciones laterales en polea", "hombro_lateral", ["hombro lateral"], ["trapecio"], ["polea"], "Polea baja cruzada por delante del cuerpo.", "Tensión desde abajo hasta el hombro.", { compound: false, incrementKg: 1.25 }),
  ex("elevaciones-laterales-banda", "Elevaciones laterales con banda", "hombro_lateral", ["hombro lateral"], ["trapecio"], ["banda"], "Pisa la banda y sube sin encoger el cuello.", "Pausa breve arriba.", { compound: false, incrementKg: 0 }),
  ex("pajaros-mancuernas", "Pájaros con mancuernas", "hombro_posterior", ["hombro posterior"], ["espalda media"], ["mancuernas"], "Torso inclinado y cuello relajado.", "Abre hasta la línea del torso sin impulso.", { compound: false, incrementKg: 1 }),
  ex("face-pull-polea", "Face pull en polea", "hombro_posterior", ["hombro posterior"], ["espalda media", "trapecio"], ["polea"], "Cuerda hacia la cara con rotación externa al final.", "Pausa con codos altos.", { compound: false, incrementKg: 1.25 }),
  ex("face-pull-banda", "Face pull con banda", "hombro_posterior", ["hombro posterior"], ["espalda media"], ["banda"], "Ancla a la altura de la cara.", "Termina con manos junto a las orejas.", { compound: false, incrementKg: 0 }),
  // Máquinas específicas de gimnasio (guía SET FOR SET / Planet Fitness).
  ex("press-inclinado-maquina", "Press inclinado en máquina", "empuje_horizontal", ["pectoral superior"], ["tríceps", "hombro anterior"], ["maquina"], "Ajusta el asiento para que las asas queden a la altura de la parte alta del pecho.", "Baja con control hasta un estiramiento cómodo y empuja sin bloquear con golpe.", { incrementKg: 2.5 }),
  ex("pec-deck-maquina", "Aperturas en máquina (Pec Deck)", "empuje_horizontal", ["pectoral"], ["hombro anterior"], ["maquina"], "Alinea los codos o antebrazos con el eje de giro y mantén el pecho apoyado.", "Abre hasta un estiramiento cómodo y junta sin golpear las almohadillas.", { compound: false, incrementKg: 2.5 }),
  ex("curl-biceps-maquina", "Curl de bíceps en máquina", "biceps", ["bíceps"], ["antebrazo"], ["maquina"], "Ajusta el apoyo para que los codos coincidan con el eje de giro.", "Extiende casi por completo y flexiona sin despegar los brazos del apoyo.", { compound: false, incrementKg: 2.5 }),
  ex("extension-triceps-maquina", "Extensión de tríceps en máquina", "triceps", ["tríceps"], [], ["maquina"], "Mantén los brazos apoyados y los codos alineados con el eje.", "Extiende sin golpear el bloqueo y regresa de forma controlada.", { compound: false, incrementKg: 2.5 }),
  ex("elevacion-lateral-maquina", "Elevación lateral en máquina", "hombro_lateral", ["hombro lateral"], ["trapecio"], ["maquina"], "Ajusta los apoyos a la altura de los brazos y mantén el torso quieto.", "Eleva hasta aproximadamente la altura del hombro y baja lentamente.", { compound: false, incrementKg: 2.5 }),
  ex("extension-lumbar-maquina", "Extensión lumbar en máquina", "extension_columna", ["espalda baja"], ["glúteo", "isquiosurales"], ["maquina"], "Alinea el eje de la máquina con la cadera y evita hiperextender la espalda.", "Extiende el tronco hasta quedar alineado, sin llevarlo más allá.", { compound: false, incrementKg: 2.5 }),
  ex("patada-gluteo-maquina", "Patada de glúteo en máquina", "bisagra", ["glúteo"], ["isquiosurales", "core"], ["maquina"], "Mantén la pelvis estable y empuja desde la cadera, no desde la zona lumbar.", "Lleva la pierna atrás hasta donde no rote la pelvis y vuelve lento.", { compound: false, incrementKg: 2.5 }),
  ex("abduccion-cadera-maquina", "Abducción de cadera en máquina", "abduccion_cadera", ["glúteo medio", "glúteo menor"], ["glúteo mayor"], ["maquina"], "Espalda apoyada y pelvis quieta; separa las rodillas sin impulso.", "Abre dentro del rango cómodo y regresa lentamente.", { compound: false, incrementKg: 2.5 }),
  ex("aduccion-cadera-maquina", "Aducción de cadera en máquina", "aduccion_cadera", ["aductores"], [], ["maquina"], "Espalda apoyada y pelvis estable; cierra las piernas de forma controlada.", "Cierra sin golpear y permite una apertura cómoda al regresar.", { compound: false, incrementKg: 2.5 }),
  ex("abduccion-cadera-polea", "Abducción de cadera en polea", "abduccion_cadera", ["glúteo medio", "glúteo menor"], ["glúteo mayor"], ["polea"], "Coloca una tobillera, sujétate y evita inclinar el tronco.", "Lleva la pierna hacia fuera sin rotar la pelvis y regresa lento.", { compound: false, incrementKg: 1.25 }),
  ex("aduccion-cadera-polea", "Aducción de cadera en polea", "aduccion_cadera", ["aductores"], [], ["polea"], "Coloca una tobillera y cruza la pierna hacia dentro sin girar la pelvis.", "Cruza solo hasta el rango cómodo y vuelve con control.", { compound: false, incrementKg: 1.25 }),
  ex("crunch-abdominal-maquina", "Crunch abdominal en máquina", "core", ["core"], [], ["maquina"], "Ajusta el asiento y flexiona el tronco usando el abdomen, sin tirar del cuello.", "Redondea de forma controlada y regresa sin dejar que la carga te arrastre.", { compound: false, incrementKg: 2.5 }),
  ex("curl-femoral-sentado-maquina", "Curl femoral sentado en máquina", "flexion_rodilla", ["isquiosurales"], ["pantorrilla"], ["maquina"], "Alinea la rodilla con el eje y fija el muslo con el soporte.", "Flexiona sin levantar la cadera y regresa lentamente.", { compound: false, incrementKg: 2.5 }),
  ex("sentadilla-smith", "Sentadilla en máquina Smith", "sentadilla", ["cuádriceps", "glúteo"], ["core"], ["smith"], "Coloca los pies donde puedas mantener apoyo completo y rodillas alineadas.", "Desciende hasta un rango cómodo y usa los seguros correctamente.", { incrementKg: 2.5 }),
  ex("press-banca-smith", "Press de banca en máquina Smith", "empuje_horizontal", ["pectoral"], ["tríceps", "hombro anterior"], ["smith"], "Ajusta banco y seguros; baja la barra hacia la zona media-baja del pecho.", "Desciende con control sin forzar el hombro ni rebotar.", { incrementKg: 2.5 }),
  ex("prensa-45-grados-maquina", "Prensa de piernas a 45°", "sentadilla", ["cuádriceps", "glúteo"], ["isquiosurales"], ["maquina"], "Apoya espalda y pelvis; coloca los pies donde las rodillas sigan la dirección de los pies.", "Baja sin despegar la pelvis del respaldo y no bloquees las rodillas al subir.", { incrementKg: 5, imageKey: "prensa-piernas" }),
  ex("remo-sentado-maquina", "Remo sentado en máquina", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps", "hombro posterior"], ["maquina"], "Ajusta el pecho al apoyo y lleva los codos atrás sin balancear el tronco.", "Estira los brazos sin perder la postura y vuelve con control.", { incrementKg: 2.5, imageKey: "remo-maquina" }),
  ex("jalon-frontal-maquina", "Jalón frontal en máquina", "jalon_vertical", ["dorsal"], ["bíceps", "espalda media"], ["maquina"], "Ajusta el asiento y lleva los codos hacia abajo sin inclinarte hacia atrás.", "Baja al frente hasta la parte alta del pecho y controla el retorno.", { incrementKg: 2.5, imageKey: "jalon-polea" }),
  ex("dominadas-asistidas-maquina", "Dominada asistida en máquina", "jalon_vertical", ["dorsal"], ["bíceps", "espalda media"], ["maquina"], "Selecciona una asistencia que permita un recorrido controlado; mantén hombros activos.", "Sube sin balanceo y controla la extensión al bajar.", { incrementKg: 2.5, imageKey: "dominadas-asistidas-maquina" }),
  ex("fondos-asistidos-maquina", "Fondos asistidos en máquina", "triceps", ["tríceps"], ["pectoral", "hombro anterior"], ["maquina"], "Ajusta la asistencia y mantén los hombros estables, sin hundirte al fondo.", "Baja solo hasta el rango cómodo y empuja sin bloquear bruscamente.", { incrementKg: 2.5 }),
  ex("elevacion-rodillas-maquina", "Elevación de rodillas en estación vertical", "core", ["core"], ["flexores de cadera"], ["maquina"], "Apoya antebrazos y espalda; evita balancear el cuerpo.", "Eleva las rodillas enrollando suavemente la pelvis y baja despacio.", { compound: false, loadType: "peso_corporal" }),
  ex("elevacion-pantorrilla-sentado-maquina", "Elevación de pantorrilla sentado en máquina", "pantorrilla", ["pantorrilla"], [], ["maquina"], "Coloca las almohadillas sobre los muslos, cerca de las rodillas, y apoya los metatarsos.", "Baja al estiramiento y eleva los talones sin rebotar.", { compound: false, incrementKg: 2.5 }),
  ex("glute-drive-maquina", "Glute Drive en máquina", "bisagra", ["glúteo"], ["isquiosurales"], ["maquina"], "Ajusta el respaldo y la almohadilla sobre la pelvis; mantén costillas abajo.", "Extiende la cadera hasta alinear tronco y muslos, sin hiperextender la espalda.", { incrementKg: 5 }),
  ex("rotacion-torso-maquina", "Rotación de torso en máquina", "core", ["core"], ["oblicuos"], ["maquina"], "Ajusta el recorrido y mantén la pelvis estable contra el asiento.", "Rota el tronco dentro de un rango cómodo y regresa lentamente.", { compound: false, incrementKg: 2.5 }),
  // Variantes adicionales identificadas en la biblioteca visual del gimnasio.
  ex("curl-predicador-maquina", "Curl predicador en máquina", "biceps", ["bíceps"], ["antebrazo"], ["maquina"], "Ajusta el asiento para apoyar las axilas sin elevar los hombros.", "Flexiona sin despegar los brazos del apoyo y baja con control.", { compound: false, incrementKg: 2.5, imageKey: "curl-biceps-maquina" }),
  ex("press-pecho-plate-loaded-inclinado", "Press inclinado con discos", "empuje_horizontal", ["pectoral superior"], ["tríceps", "hombro anterior"], ["maquina"], "Ajusta el asiento y alinea las asas con la parte alta del pecho.", "Empuja sin bloquear bruscamente y vuelve con control.", { incrementKg: 2.5, imageKey: "press-inclinado-maquina" }),
  ex("curl-femoral-tumbado-maquina", "Curl femoral tumbado en máquina", "flexion_rodilla", ["isquiosurales"], ["pantorrilla"], ["maquina"], "Alinea las rodillas con el eje y mantén la pelvis apoyada.", "Flexiona sin arquear la espalda y baja lentamente.", { compound: false, incrementKg: 2.5, imageKey: "curl-femoral-maquina" }),
  ex("elevacion-pantorrilla-de-pie-maquina", "Elevación de pantorrilla de pie en máquina", "pantorrilla", ["pantorrilla"], [], ["maquina"], "Apoya los hombros bajo las almohadillas y usa todo el recorrido cómodo.", "Baja al estiramiento y sube sin rebotes.", { compound: false, incrementKg: 5, imageKey: "elevacion-talones-maquina" }),
  ex("remo-inclinado-mancuernas", "Remo inclinado con mancuernas", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps", "hombro posterior"], ["mancuernas"], "Bisagra de cadera y tronco estable; lleva los codos hacia atrás.", "Baja las mancuernas sin redondear la espalda.", { incrementKg: 1 }),
  ex("peso-muerto-kettlebell", "Peso muerto con kettlebell", "bisagra", ["glúteo", "isquiosurales"], ["espalda baja", "core"], ["kettlebell"], "Coloca la pesa entre los pies y empuja la cadera hacia atrás.", "Levanta manteniendo la pesa cerca del cuerpo y la espalda estable.", { incrementKg: 2, loadLabel: "kg de la kettlebell" }),
  ex("sentadilla-bulgara", "Sentadilla búlgara", "unilateral_pierna", ["cuádriceps", "glúteo"], ["isquiosurales", "core"], ["peso_corporal", "mancuernas"], "Apoya el empeine trasero en un banco estable y mantén la pelvis nivelada.", "Desciende verticalmente hasta el rango que controles.", { incrementKg: 1 }),
  ex("woodchopper-polea", "Giro diagonal (woodchopper) en polea", "core", ["oblicuos", "core"], ["hombro"], ["polea"], "Gira el tronco de forma controlada sin tirar solo con los brazos.", "Recorre la diagonal manteniendo la pelvis estable.", { compound: false, incrementKg: 1.25 }),
  ex("aperturas-mancuernas-banco", "Aperturas con mancuernas en banco", "empuje_horizontal", ["pectoral"], ["hombro anterior"], ["mancuernas"], "Mantén una flexión suave de codos y omóplatos estables.", "Abre hasta un estiramiento cómodo y junta sin golpear.", { compound: false, incrementKg: 1 }),
  ex("pajaro-mancuerna-reversa", "Apertura inversa con mancuernas", "hombro_posterior", ["hombro posterior"], ["espalda media"], ["mancuernas"], "Inclina el torso con espalda estable y cuello relajado.", "Abre los brazos sin impulso y baja lentamente.", { compound: false, incrementKg: 1 }),
  ex("press-triceps-asistido-maquina", "Press de tríceps en máquina asistida", "triceps", ["tríceps"], ["pectoral"], ["maquina"], "Ajusta la asistencia y mantén los hombros estables.", "Empuja dentro del rango cómodo y controla el retorno.", { incrementKg: 2.5 }),
  ex("crunch-balon-estabilidad", "Crunch sobre balón de estabilidad", "core", ["core"], [], ["balon_estabilidad"], "Apoya la zona media de la espalda y mantén los pies firmes.", "Flexiona el tronco sin tirar del cuello.", { compound: false, loadType: "peso_corporal" }),
  ex("curl-femoral-balon", "Curl femoral con balón de estabilidad", "flexion_rodilla", ["isquiosurales"], ["glúteo", "core"], ["balon_estabilidad"], "Mantén la pelvis elevada y los talones sobre el balón.", "Acerca el balón flexionando las rodillas sin dejar caer la cadera.", { compound: false, loadType: "peso_corporal" }),
  ex("sentadilla-bosu", "Sentadilla sobre BOSU", "sentadilla", ["cuádriceps", "glúteo"], ["core"], ["bosu"], "Usa una superficie estable y evita la variante si no controlas el equilibrio.", "Baja poco y con control; no añadas carga al inicio.", { loadType: "peso_corporal" }),
  ex("remo-trx", "Remo en suspensión (TRX)", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps", "core"], ["trx"], "Mantén el cuerpo alineado y ajusta la dificultad con la inclinación.", "Lleva el pecho hacia las asas sin perder la línea corporal.", { loadType: "peso_corporal" }),
  ex("press-pecho-trx", "Press de pecho en suspensión (TRX)", "empuje_horizontal", ["pectoral"], ["tríceps", "hombro anterior", "core"], ["trx"], "Cuerpo alineado y asas estables; empieza con poca inclinación.", "Flexiona los codos sin dejar caer la pelvis.", { loadType: "peso_corporal" }),
  ex("sentadilla-trx", "Sentadilla asistida con TRX", "sentadilla", ["cuádriceps", "glúteo"], ["core"], ["trx"], "Usa las asas solo como apoyo y mantén los pies firmes.", "Desciende a un rango cómodo sin colgarte de los brazos.", { loadType: "peso_corporal" }),
  ex("plancha-bosu", "Plancha con apoyo en BOSU", "core", ["core"], ["hombro"], ["bosu"], "Coloca el BOSU sobre una base firme y mantén el tronco alineado.", "Sostén solo mientras puedas mantener la postura.", { compound: false, loadType: "peso_corporal", measure: "seconds" }),
  ex("ondas-cuerda-batalla", "Ondas con cuerda de batalla", "potencia", ["hombro", "core"], ["bíceps", "pantorrilla"], ["cuerda"], "Adopta una postura estable y genera ondas alternas sin encoger el cuello.", "Trabaja en intervalos breves manteniendo la técnica.", { loadType: "peso_corporal", measure: "seconds", powerSuitable: true , trainingType: "cardio"}),
  ex("subida-step", "Subida al step", "unilateral_pierna", ["cuádriceps", "glúteo"], ["pantorrilla", "core"], ["step"], "Apoya todo el pie sobre una plataforma antideslizante.", "Sube empujando con la pierna de apoyo y baja con control.", { loadType: "peso_corporal" }),
  ex("trx-v-sit", "V-Sit en TRX", "core", ["core", "flexores de cadera"], ["hombro"], ["trx"], "Sujeta las asas y eleva las piernas manteniendo el tronco estable.", "Acerca las piernas sin balancearte ni tirar del cuello.", { compound: false, loadType: "peso_corporal" }),
  ex("v-sit-suelo", "V-Sit", "core", ["core", "flexores de cadera"], [], ["peso_corporal"], "Equilibra el tronco sobre los isquiones y eleva las piernas.", "Mantén la columna controlada y flexiona las rodillas si lo necesitas.", { compound: false, loadType: "peso_corporal" }),
  ex("v-sit-modificado", "V-Sit modificado", "core", ["core"], [], ["peso_corporal"], "Mantén las rodillas flexionadas y el tronco estable.", "Sostén la posición sin redondear ni forzar la zona lumbar.", { compound: false, loadType: "peso_corporal", measure: "seconds" }),
  ex("v-up", "V-Up", "core", ["core", "flexores de cadera"], [], ["peso_corporal"], "Eleva simultáneamente piernas y tronco con control.", "Junta manos y pies sin impulso ni tirones cervicales.", { compound: false, loadType: "peso_corporal" }),
  ex("velocista-alterno-trx", "Velocista alterno en TRX", "unilateral_pierna", ["cuádriceps", "glúteo"], ["core", "pantorrilla"], ["trx"], "Mantén el tronco firme y alterna la rodilla al frente con apoyo estable.", "Cambia de pierna sin perder el equilibrio ni tirar de las asas.", { loadType: "peso_corporal" }),
  ex("rotacion-torso-trx", "Rotación de torso sentado en TRX", "core", ["oblicuos"], ["core"], ["trx"], "Siéntate con el tronco erguido y sujeta las asas; rota desde el tórax sin tirar de los brazos.", "Gira a cada lado dentro de un rango cómodo y vuelve al centro con control.", { loadType: "peso_corporal", compound: false }),
  ex("crunch-inverso-trx", "Crunch inverso en TRX", "core", ["recto abdominal"], ["oblicuos"], ["trx"], "Con los pies en las asas y el cuerpo en posición estable, acerca las rodillas al pecho elevando ligeramente la pelvis.", "Regresa extendiendo las piernas sin dejar caer la zona lumbar.", { loadType: "peso_corporal", compound: false }),
  ex("elevacion-piernas-trx", "Elevación de piernas en TRX", "core", ["recto abdominal"], ["flexores de cadera"], ["trx"], "Mantén el tronco firme y eleva las piernas desde la cadera sin balancearte.", "Eleva hasta donde controles la pelvis y baja lentamente.", { loadType: "peso_corporal", compound: false }),
  ex("extension-triceps-tumbado-mancuernas", "Extensión de tríceps tumbado con mancuernas", "triceps", ["tríceps"], [], ["mancuernas"], "Mantén los brazos orientados hacia arriba y flexiona los codos sin abrirlos en exceso.", "Baja las mancuernas junto a la cabeza y extiende sin mover los hombros.", { compound: false, incrementKg: 1 }),
  ex("curl-femoral-trx", "Curl femoral en TRX", "flexion_rodilla", ["isquiosurales"], ["glúteo", "core"], ["trx"], "Tumbado boca arriba, coloca los talones en las asas y eleva la pelvis antes de flexionar las rodillas.", "Acerca los talones sin dejar caer la pelvis y extiende despacio.", { loadType: "peso_corporal", compound: false }),
  ex("apertura-inversa-trx", "Apertura inversa en TRX", "hombro_posterior", ["hombro posterior"], ["espalda media", "core"], ["trx"], "Inclina el cuerpo con brazos al frente y abre las manos formando una T sin arquear la espalda.", "Abre hasta alinear los brazos con el torso y regresa con control.", { loadType: "peso_corporal", compound: false }),
  ex("zancada-lateral", "Zancada lateral", "unilateral_pierna", ["cuádriceps", "glúteo"], ["aductores", "core"], ["peso_corporal", "mancuernas"], "Da un paso amplio al lado, lleva la cadera atrás y mantén el otro pie apoyado.", "Flexiona la pierna que recibe el peso y vuelve empujando el suelo.", { incrementKg: 1 }),

  // Variantes adicionales transcritas de las capturas IMG_2043–IMG_2144.
  ex("plancha-trx", "Plancha en TRX", "core", ["core"], ["hombro"], ["trx"], "Ajusta las asas a una altura baja y mantén el cuerpo alineado sin arquear la zona lumbar.", "Sostén la posición mientras conservas pelvis y costillas estables.", { compound: false, loadType: "peso_corporal", measure: "seconds" }),
  ex("pullover-maquina", "Pullover en máquina", "jalon_vertical", ["dorsal"], ["pectoral", "tríceps"], ["maquina"], "Ajusta el asiento y mantén los codos ligeramente flexionados durante el recorrido.", "Lleva los brazos hacia abajo sin despegar la espalda del respaldo y regresa lentamente.", { compound: false, incrementKg: 2.5 }),
  ex("apertura-inversa-pec-deck", "Apertura inversa en máquina (Pec Deck)", "hombro_posterior", ["hombro posterior"], ["espalda media"], ["maquina"], "Coloca el pecho contra el respaldo y alinea las manos con los hombros.", "Abre los brazos sin impulso y regresa sin perder el control.", { compound: false, incrementKg: 2.5 }),
  ex("plataforma-alternante", "Subida alternante a plataforma", "unilateral_pierna", ["cuádriceps", "glúteo"], ["pantorrilla", "core"], ["step"], "Usa una plataforma antideslizante y alterna la pierna que inicia cada repetición.", "Sube con control y baja sin dejarte caer ni impulsarte con la pierna posterior.", { loadType: "peso_corporal" }),

  ex("crunch-trx", "Crunch en TRX", "core", ["core"], ["hombro"], ["trx"], "Desde plancha con los pies en las asas, flexiona cadera y rodillas sin hundir la zona lumbar.", "Acerca las rodillas al pecho y vuelve a la plancha con control.", { compound: false, loadType: "peso_corporal" }),
  ex("curl-biceps-trx", "Curl de bíceps en TRX", "biceps", ["bíceps"], ["antebrazo", "core"], ["trx"], "Inclina el cuerpo con brazos extendidos y mantén los codos elevados y fijos.", "Flexiona los codos llevando las manos hacia la frente sin quebrar la muñeca.", { compound: false, loadType: "peso_corporal" }),
  ex("extension-triceps-trx", "Extensión de tríceps en TRX", "triceps", ["tríceps"], ["core"], ["trx"], "Inclina el cuerpo y coloca los codos al frente, separados al ancho de hombros.", "Flexiona y extiende los codos sin arquear la espalda.", { compound: false, loadType: "peso_corporal" }),
  ex("pike-trx", "Pike en TRX", "core", ["core", "hombro"], ["flexores de cadera"], ["trx"], "Parte de una plancha estable con los pies en las asas y abdomen activo.", "Eleva la pelvis hacia el techo sin balancearte ni perder el control lumbar.", { compound: false, loadType: "peso_corporal" }),


  // Potencia
  ex("salto-vertical", "Salto vertical", "potencia", ["cuádriceps", "glúteo", "pantorrilla"], ["core"], ["peso_corporal"], "Contramovimiento rápido y aterrizaje suave con rodillas alineadas.", "Pocas repeticiones de calidad, descanso completo.", { loadType: "peso_corporal", powerSuitable: true }),
  ex("swing-kettlebell", "Swing con kettlebell", "potencia", ["glúteo", "isquiosurales"], ["dorsal", "core"], ["kettlebell"], "Es bisagra explosiva, no sentadilla: la cadera empuja.", "La pesa flota por la cadera, brazos como cuerdas.", { incrementKg: 4, loadLabel: "kg de la kettlebell", powerSuitable: true }),
  ex("clean-kettlebell", "Cargada con kettlebell", "potencia", ["glúteo", "cuádriceps", "hombro"], ["core", "dorsal"], ["kettlebell"], "Impulsa la pesa desde la cadera y recibe cerca del cuerpo con muñeca neutra; evita golpear el antebrazo.", "Desde entre las piernas hasta la posición de rack, con control en ambas fases.", { incrementKg: 2, loadLabel: "kg de la kettlebell", powerSuitable: true }),
  ex("remo-renegado", "Remo renegado con mancuernas", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps", "core", "pectoral"], ["mancuernas"], "Separa los pies para estabilizar y evita rotar la pelvis al remar.", "Lleva una mancuerna hacia la cadera manteniendo el tronco estable; alterna lados.", { incrementKg: 1, loadLabel: "kg por mancuerna" }),
  ex("burpee", "Burpee", "potencia", ["cuádriceps", "glúteo", "pectoral"], ["hombro", "core", "pantorrilla"], ["peso_corporal"], "Lleva las manos al suelo, extiende las piernas y vuelve a incorporarte; adapta el salto si hace falta.", "Mantén el apoyo firme y aterriza suave; detén la serie si se degrada la técnica.", { loadType: "peso_corporal", powerSuitable: true , trainingType: "cardio"}),
  ex("giro-ruso-balon", "Giro ruso con balón medicinal", "core", ["oblicuos", "core"], ["hombro"], ["balon"], "Siéntate con tronco estable y rota el tórax sin colapsar la zona lumbar.", "Lleva el balón a cada lado dentro de un rango controlado; los pies pueden permanecer apoyados.", { compound: false, incrementKg: 1, loadLabel: "kg del balón" }),
  ex("pull-through-banda", "Pull-through con banda", "bisagra", ["glúteo", "isquiosurales"], ["espalda baja", "core"], ["banda"], "Ancla la banda detrás, pasa entre las piernas y empuja la cadera atrás antes de extenderla.", "Extiende la cadera sin arquear la zona lumbar y controla el regreso.", { compound: false, incrementKg: 0 }),
  ex("extension-triceps-polea-cuerda", "Extensión de tríceps en polea con cuerda", "triceps", ["tríceps"], [], ["polea"], "Mantén los codos junto al torso y separa suavemente los extremos de la cuerda al extender.", "Extiende sin balancear el tronco y regresa hasta flexionar los codos con control.", { compound: false, incrementKg: 1.25 }),
  ex("press-pecho-polea", "Press de pecho en polea", "empuje_horizontal", ["pectoral"], ["tríceps", "hombro anterior"], ["polea"], "Coloca las poleas a la altura del pecho y estabiliza el tronco con una postura escalonada.", "Empuja al frente sin encoger hombros y regresa hasta un estiramiento cómodo.", { incrementKg: 1.25 }),
  ex("lanzamiento-balon", "Lanzamiento de balón medicinal", "potencia", ["pectoral", "hombro", "core"], ["tríceps"], ["balon"], "Lanza contra pared firme o al suelo según variante, con intención máxima.", "Series cortas sin fatiga acumulada.", { incrementKg: 1, loadLabel: "kg del balón", powerSuitable: true }),

  // Variantes adicionales transcritas de las capturas de Planet Fitness.
  ex("escaladores-montana", "Escaladores de montaña", "core", ["core"], ["hombro", "cuádriceps"], ["peso_corporal"], "Manos bajo los hombros; alterna rodillas hacia el pecho sin elevar la cadera.", "Mantén el tronco estable y el recorrido controlado.", { compound: false, loadType: "peso_corporal" , trainingType: "cardio"}),
  ex("gateo-oso", "Gateo de oso", "core", ["core", "hombro"], ["cuádriceps", "glúteo"], ["peso_corporal"], "Rodillas a pocos centímetros del suelo; avanza con mano y pie contrarios.", "Recorre distancias cortas sin balancear la pelvis.", { compound: false, loadType: "peso_corporal" , trainingType: "cardio"}),
  ex("apertura-inversa-banda", "Apertura inversa con banda", "hombro_posterior", ["hombro posterior"], ["espalda media"], ["banda"], "Brazos al frente y codos ligeramente flexionados; separa la banda sin elevar los hombros.", "Abre hasta alinear brazos con el torso y vuelve con control.", { compound: false, incrementKg: 0 }),
  ex("apertura-inversa-polea", "Apertura inversa en polea", "hombro_posterior", ["hombro posterior"], ["espalda media"], ["polea"], "Cruza las poleas al inicio y abre los brazos con el torso estable.", "Termina con brazos a la altura de los hombros, sin llevarlos demasiado atrás.", { compound: false, incrementKg: 1.25 }),
  ex("elevacion-frontal-mancuernas", "Elevación frontal con mancuernas", "hombro_anterior", ["hombro anterior"], ["hombro lateral"], ["mancuernas"], "Eleva las mancuernas al frente sin impulso ni balanceo lumbar.", "Llega como máximo a la altura de los hombros y baja lento.", { compound: false, incrementKg: 1 }),
  ex("elevacion-frontal-polea", "Elevación frontal en polea", "hombro_anterior", ["hombro anterior"], ["hombro lateral"], ["polea"], "Coloca la polea baja y eleva el brazo al frente sin inclinar el tronco.", "Detén el recorrido a la altura del hombro y regresa lentamente.", { compound: false, incrementKg: 1 }),
  ex("flexion-lateral-mancuerna", "Flexión lateral de tronco con mancuerna", "core", ["oblicuos"], ["cuadrado lumbar"], ["mancuernas"], "Sujeta una mancuerna a un lado y desliza la mano por el muslo sin rotar el tronco.", "Usa un recorrido corto y vuelve al centro sin inclinarte al lado contrario.", { compound: false, incrementKg: 1, loadLabel: "kg de la mancuerna" }),
  ex("curl-martillo-cable", "Curl martillo en polea con cuerda", "biceps", ["bíceps", "braquial"], ["braquiorradial"], ["polea"], "Usa cuerda y agarre neutro; mantén los codos cerca del torso.", "Flexiona sin adelantar los codos y baja lentamente.", { compound: false, incrementKg: 1.25 }),
  ex("extension-triceps-unilateral-polea", "Extensión unilateral de tríceps en polea", "triceps", ["tríceps"], [], ["polea"], "Colócate de lado a la polea y fija el codo junto al torso.", "Extiende el codo sin girar el hombro ni inclinar el tronco.", { compound: false, incrementKg: 1.25 }),
  ex("fondos-triceps-peso-corporal", "Fondos de tríceps", "triceps", ["tríceps"], ["pectoral", "hombro anterior"], ["peso_corporal"], "Apoya las manos en barras estables; baja solo hasta un rango cómodo para el hombro.", "Extiende los codos sin rebote y evita hundir los hombros.", { compound: false, loadType: "peso_corporal" }),
  ex("jalon-brazos-rectos-polea", "Jalón de brazos rectos en polea", "jalon_vertical", ["dorsal"], ["tríceps", "core"], ["polea"], "Mantén una flexión leve de codos y lleva la barra hacia los muslos.", "Mueve desde los hombros sin balancear el tronco ni arquear la espalda.", { compound: false, incrementKg: 1.25 }),
  ex("remo-kettlebell", "Remo con kettlebell", "jalon_horizontal", ["dorsal", "espalda media"], ["bíceps"], ["kettlebell"], "Inclina el torso con espalda neutra y lleva el codo hacia la cadera.", "Baja la pesa sin rotar el tronco.", { incrementKg: 1, loadLabel: "kg de la kettlebell" }),
  ex("puente-gluteo-bosu", "Puente de glúteos con apoyo en BOSU", "bisagra", ["glúteo"], ["isquiosurales", "core"], ["bosu", "peso_corporal"], "Apoya los pies o la parte alta de la espalda según la variante y eleva la pelvis sin arquear.", "Pausa arriba con pelvis nivelada y desciende lentamente.", { compound: false, loadType: "peso_corporal" }),
  ex("zancada-lateral-kettlebell", "Zancada lateral con kettlebell", "unilateral_pierna", ["cuádriceps", "glúteo"], ["aductores", "core"], ["kettlebell"], "Lleva la cadera atrás hacia la pierna que flexiona; la otra pierna permanece extendida.", "Mantén el pie completo apoyado y vuelve empujando el suelo.", { incrementKg: 1, loadLabel: "kg de la kettlebell" }),
  ex("sentadilla-sumo-mancuerna", "Sentadilla sumo con mancuerna", "sentadilla", ["cuádriceps", "glúteo", "aductores"], ["core"], ["mancuernas"], "Coloca los pies más abiertos y puntas ligeramente hacia fuera; sujeta la mancuerna entre las piernas.", "Baja entre las caderas manteniendo rodillas alineadas con los pies.", { incrementKg: 2, loadLabel: "kg de la mancuerna" }),
  ex("sentadilla-salto", "Sentadilla con salto", "potencia", ["cuádriceps", "glúteo"], ["pantorrilla", "core"], ["peso_corporal"], "Desciende poco, salta con intención rápida y aterriza amortiguando.", "Reinicia cada repetición; detén la serie si el aterrizaje pierde control.", { compound: true, loadType: "peso_corporal", powerSuitable: true }),
  ex("saltos-estrella", "Saltos de estrella", "potencia", ["cuádriceps", "glúteo", "pantorrilla"], ["hombro", "core"], ["peso_corporal"], "Coordina apertura de piernas y brazos; aterriza suave.", "Usa series cortas y mantén ritmo que permita aterrizajes estables.", { compound: true, loadType: "peso_corporal", powerSuitable: true , trainingType: "cardio"}),
  ex("flexion-spiderman", "Flexión Spiderman", "empuje_horizontal", ["pectoral"], ["tríceps", "hombro", "core"], ["peso_corporal"], "Al bajar, acerca una rodilla al codo del mismo lado sin girar la pelvis.", "Alterna lados y conserva el cuerpo alineado.", { loadType: "peso_corporal" }),
  ex("rotacion-externa-mancuerna", "Rotación externa de hombro con mancuerna", "rotacion_externa_hombro", ["manguito rotador"], ["hombro posterior"], ["mancuernas"], "Codo pegado al costado y flexionado; rota el antebrazo hacia fuera con carga muy ligera.", "Trabaja en rango cómodo sin separar el codo ni forzar el hombro.", { compound: false, incrementKg: 0.5, loadLabel: "kg de la mancuerna" }),
  ex("rotacion-externa-polea", "Rotación externa de hombro en polea", "rotacion_externa_hombro", ["manguito rotador"], ["hombro posterior"], ["polea"], "Ajusta la polea a la altura del codo y rota hacia fuera sin separar el brazo.", "Usa carga ligera y un recorrido cómodo, sin compensar con el tronco.", { compound: false, incrementKg: 0.5 }),

  // Más variantes identificadas en las capturas 2111–2171.
  ex("patada-gluteo-banda", "Patada de glúteo con banda", "bisagra", ["glúteo"], ["isquiosurales", "core"], ["banda"], "Ancla la banda con seguridad y extiende la cadera sin girar la pelvis.", "Pausa al extender y regresa sin perder tensión.", { compound: false, incrementKg: 0 }),
  ex("patadas-aleteo", "Patadas de aleteo", "core", ["abdomen", "flexores de cadera"], [], ["peso_corporal"], "Túmbate boca arriba, fija la zona lumbar y alterna elevaciones cortas de piernas.", "Mantén el abdomen activo; reduce el recorrido si la espalda se arquea.", { compound: false, loadType: "peso_corporal" }),
  ex("patadas-tijera", "Patadas de tijera", "core", ["abdomen", "flexores de cadera"], [], ["peso_corporal"], "Alterna una pierna arriba y otra abajo con la espalda baja estable.", "Haz movimientos controlados y no fuerces la zona lumbar.", { compound: false, loadType: "peso_corporal" }),
  ex("patinador-velocidad", "Patinador de velocidad", "potencia", ["glúteo", "cuádriceps"], ["pantorrilla", "core"], ["peso_corporal"], "Salta lateralmente y aterriza sobre una pierna con la rodilla alineada.", "Estabiliza cada aterrizaje antes de impulsarte al otro lado.", { compound: true, loadType: "peso_corporal", powerSuitable: true , trainingType: "cardio"}),
  ex("revuelve-olla-balon", "Revuelve la olla con balón de estabilidad", "core", ["abdomen"], ["hombro"], ["balon_estabilidad"], "Apoya los antebrazos sobre el balón y dibuja círculos pequeños manteniendo el tronco rígido.", "Evita que la pelvis rote o caiga; cambia el sentido de los círculos.", { compound: false, loadType: "peso_corporal" }),
  ex("rodillas-altas", "Rodillas altas", "potencia", ["flexores de cadera", "cuádriceps"], ["pantorrilla", "core"], ["peso_corporal"], "Corre en el sitio elevando rodillas de forma alternada y mantén el tronco erguido.", "Aterriza ligero y ajusta la velocidad para conservar el control.", { compound: true, loadType: "peso_corporal", powerSuitable: true , trainingType: "cardio"}),
  ex("zancada-salto-alterna", "Zancada con salto alterno", "potencia", ["cuádriceps", "glúteo"], ["pantorrilla", "core"], ["peso_corporal"], "Desde una zancada estable, salta y cambia la posición de las piernas en el aire.", "Aterriza suave; usa zancadas alternas sin salto si pierdes estabilidad.", { compound: true, loadType: "peso_corporal", powerSuitable: true }),
  ex("salto-rana", "Salto de rana", "potencia", ["glúteo", "cuádriceps"], ["pantorrilla", "core"], ["peso_corporal"], "Flexiona caderas y rodillas, impulsa hacia delante y aterriza amortiguando.", "Usa una distancia que permita aterrizar con control y reinicia cada repetición.", { compound: true, loadType: "peso_corporal", powerSuitable: true }),
  ex("salto-tuck", "Salto tuck (rodillas al pecho)", "potencia", ["cuádriceps", "glúteo"], ["core", "pantorrilla"], ["peso_corporal"], "Salta verticalmente y eleva las rodillas sin encorvar el tronco.", "Aterriza con suavidad y descansa lo suficiente entre repeticiones.", { compound: true, loadType: "peso_corporal", powerSuitable: true }),
  ex("sentadilla-cossack", "Sentadilla Cossack", "unilateral_pierna", ["aductores", "cuádriceps", "glúteo"], ["core"], ["peso_corporal"], "Desplaza la cadera hacia un lado flexionando esa rodilla y mantén la otra pierna extendida.", "Conserva el talón apoyado en la pierna flexionada y usa un rango cómodo.", { compound: true, loadType: "peso_corporal" }),
  ex("step-up-plataforma", "Subida a plataforma (step-up)", "unilateral_pierna", ["cuádriceps", "glúteo"], ["pantorrilla", "core"], ["step"], "Apoya todo el pie en la plataforma y sube impulsándote con la pierna elevada.", "Baja despacio sin dejarte caer ni impulsarte excesivamente con el pie inferior.", { compound: true, loadType: "peso_corporal" }),
  ex("superman-suelo", "Superman en el suelo", "extension_columna", ["espalda baja"], ["glúteo", "hombro posterior"], ["peso_corporal"], "Boca abajo, eleva ligeramente brazos y piernas manteniendo el cuello neutro.", "Eleva poco y evita hiperextender la zona lumbar.", { compound: false, loadType: "peso_corporal" }),
  ex("bird-dog", "Bird dog (perro de caza)", "core", ["core"], ["glúteo", "espalda"], ["peso_corporal"], "En cuadrupedia, extiende brazo y pierna contrarios sin rotar la pelvis.", "Pausa con el tronco estable y vuelve lentamente.", { compound: false, loadType: "peso_corporal" }),
  ex("molino-kettlebell", "Molino con kettlebell", "core", ["oblicuos", "hombro"], ["glúteo", "isquiosurales"], ["kettlebell"], "Sostén la pesa arriba y desplaza la cadera mientras inclinas el tronco lateralmente.", "Mantén la vista y el brazo estables; baja solo hasta donde controles la posición.", { compound: false, incrementKg: 1, loadLabel: "kg de la kettlebell" }),
  ex("sentadilla-pared-balon", "Sentadilla contra pared con balón de estabilidad", "sentadilla", ["cuádriceps", "glúteo"], ["core"], ["balon_estabilidad"], "Coloca el balón entre espalda y pared y deslízate hacia abajo manteniendo los pies estables.", "Controla la profundidad y evita que las rodillas colapsen hacia dentro.", { compound: true, loadType: "peso_corporal" }),
  ex("jalon-inverso-polea", "Jalón al pecho con agarre inverso", "jalon_vertical", ["dorsal"], ["bíceps", "espalda media"], ["polea"], "Usa agarre supino y lleva los codos hacia los costados.", "Evita balancearte y no tires la barra detrás de la nuca.", { incrementKg: 1.25 }),
  // Variantes adicionales para cubrir músculos con pocas opciones directas.
  ex("curl-martillo-mancuernas", "Curl martillo con mancuernas", "biceps", ["braquial", "bíceps"], ["braquiorradial"], ["mancuernas"], "Mantén las palmas enfrentadas y los codos junto al torso.", "Flexiona sin balancear el tronco y baja de forma controlada.", { compound: false, incrementKg: 1 }),
  ex("curl-inverso-barra", "Curl inverso con barra", "biceps", ["braquial", "braquiorradial"], ["bíceps", "antebrazo"], ["barra"], "Usa agarre prono y muñecas neutras; evita adelantar los codos.", "Flexiona hasta donde controles las muñecas y desciende lentamente.", { compound: false, incrementKg: 1.25 }),
  ex("extension-lumbar-banco-45", "Extensión de tronco en banco a 45 grados", "extension_columna", ["espalda baja"], ["glúteo", "isquiosurales"], ["maquina"], "Ajusta el apoyo bajo la cadera y mantén la columna neutra; inicia desde la cadera.", "Sube hasta alinear el tronco, sin hiperextender la zona lumbar.", { compound: false, incrementKg: 2.5 }),
  ex("crunch-inverso-suelo", "Crunch inverso en el suelo", "core", ["recto abdominal"], ["oblicuos"], ["peso_corporal"], "Acerca las rodillas y enrolla suavemente la pelvis sin impulso.", "Despega la pelvis poco del suelo y baja de forma controlada.", { compound: false, loadType: "peso_corporal" }),
  ex("crunch-bicicleta", "Crunch bicicleta", "core", ["abdomen", "oblicuos"], ["recto abdominal"], ["peso_corporal"], "Alterna codo y rodilla contrarios sin tirar del cuello.", "Rota el tronco de forma controlada y evita acelerar para completar repeticiones.", { compound: false, loadType: "peso_corporal" }),
  ex("abduccion-cadera-decubito", "Abducción de cadera acostado de lado", "abduccion_cadera", ["glúteo medio", "glúteo menor"], ["glúteo mayor"], ["peso_corporal"], "Mantén la pelvis apilada y la pierna alineada con el tronco.", "Eleva la pierna sin girar la pelvis y baja lentamente.", { compound: false, loadType: "peso_corporal" }),
  ex("caminata-lateral-banda", "Caminata lateral con banda", "abduccion_cadera", ["glúteo medio", "glúteo menor"], ["glúteo mayor"], ["banda"], "Coloca la banda sobre las rodillas o tobillos y conserva una semiflexión cómoda.", "Da pasos laterales cortos sin balancear la pelvis.", { compound: false, incrementKg: 0 }),
  ex("elevacion-lateral-inclinada-mancuerna", "Elevación lateral inclinada con mancuerna", "hombro_lateral", ["hombro lateral"], ["hombro posterior"], ["mancuernas"], "Sujétate con la mano libre e inclina ligeramente el tronco sin rotarlo.", "Eleva el brazo en el plano escapular hasta un rango cómodo y baja lento.", { compound: false, incrementKg: 1 }),
  // Variantes adicionales de ExRx: extensión/flexión de rodilla, pantorrilla y hombro.
  ex("glute-ham-raise", "Glute-ham raise", "flexion_rodilla", ["isquiosurales"], ["glúteo", "pantorrilla"], ["maquina"], "Ajusta los rodillos para fijar tobillos y rodillas; mantén cadera y tronco alineados mientras flexionas las rodillas.", "Desciende solo hasta donde puedas frenar el movimiento y vuelve sin impulso.", { compound: false, incrementKg: 1.25 }),
  ex("reverse-nordic", "Reverse Nordic", "extension_rodilla", ["cuádriceps"], ["core"], ["peso_corporal"], "Arrodíllate con caderas extendidas y tronco alineado; inclínate desde las rodillas manteniendo la pelvis extendida.", "Usa un recorrido corto al inicio y vuelve sin doblar la cadera ni forzar la rodilla.", { compound: false, loadType: "peso_corporal" }),
  ex("donkey-calf-raise", "Elevación de pantorrilla tipo donkey", "pantorrilla", ["pantorrilla"], [], ["maquina"], "Apoya la parte delantera de los pies y flexiona la cadera con la espalda estable; eleva los talones sin rebote.", "Baja hasta un estiramiento cómodo y completa la elevación sin impulso.", { compound: false, incrementKg: 2.5 }),
  ex("arnold-press", "Press Arnold con mancuernas", "empuje_vertical", ["hombro"], ["tríceps"], ["mancuernas"], "Inicia con las palmas hacia ti y rota los brazos durante la subida sin arquear la zona lumbar.", "Desciende con control hasta una posición cómoda; no fuerces la rotación del hombro.", { incrementKg: 1 }),
  ex("y-raise", "Elevación en Y", "hombro_posterior", ["trapecio", "hombro posterior"], ["hombro"], ["mancuernas"], "Eleva los brazos en diagonal formando una Y, con pulgares hacia arriba y cuello relajado.", "Usa carga ligera y detén la elevación antes de encoger los hombros o arquear la espalda.", { compound: false, incrementKg: 0.5 }),
  // Antebrazo: patrón independiente para no mezclarlo con flexión de codo/bíceps.
  ex("wrist-curl", "Flexión de muñeca con barra", "antebrazo", ["antebrazo"], [], ["barra"], "Apoya los antebrazos y mueve la muñeca sin despegar el codo ni balancear la carga.", "Recorre la flexión cómoda y regresa lentamente a neutro.", { compound: false, incrementKg: 0.5 }),
  ex("reverse-wrist-curl", "Extensión de muñeca con barra", "antebrazo", ["antebrazo"], [], ["barra"], "Apoya los antebrazos con palmas hacia abajo y extiende las muñecas sin mover los codos.", "Usa recorrido controlado y evita compensar con los dedos o el hombro.", { compound: false, incrementKg: 0.5 }),
  ex("seated-pronation", "Pronación de antebrazo sentado", "antebrazo", ["antebrazo"], [], ["mancuernas"], "Apoya el antebrazo y rota lentamente la palma hacia abajo sin mover el codo.", "Usa una carga ligera y limita el giro al rango que controles.", { compound: false, incrementKg: 0.25 }),
  ex("seated-supination", "Supinación de antebrazo sentado", "antebrazo", ["antebrazo"], [], ["mancuernas"], "Apoya el antebrazo y rota lentamente la palma hacia arriba sin mover el codo.", "Usa una carga ligera y evita compensar con el hombro.", { compound: false, incrementKg: 0.25 }),

];

// Dificultad de variante, independiente del equipo y del objetivo.
// 1 = básica/estable o asistida; 2 = convencional; 3 = alta demanda técnica/fuerza.
const EXERCISE_DIFFICULTY = Object.freeze({
  // Principiante: variantes estables, asistidas y de baja complejidad.
  "press-pecho-maquina":1,"press-hombro-maquina":1,"remo-maquina":1,"remo-polea-sentado":1,
  "jalon-polea":1,"dominada-asistida-banda":1,"sentadilla-peso-corporal":1,"sentadilla-goblet":1,"flexiones":2,"remo-invertido":2,
  "sentadilla-pared-balon":1,"prensa-piernas":1,"puente-gluteo":1,"hip-thrust-barra":2,
  "curl-femoral-maquina":1,"curl-femoral-sentado-maquina":1,"extension-cuadriceps":1,
  "elevacion-talones-maquina":1,"flexiones-inclinadas":1,"remo-banda":1,"jalon-banda":1,
  "bisagra-banda":1,"zancada-inversa":1,"step-up":1,"elevacion-talones-peso-corporal":1,
  "dead-bug":1,"bird-dog":1,"pallof-banda":1,"curl-banda":1,"face-pull-banda":1,
  "elevacion-lateral-maquina":1,"abduccion-cadera-maquina":1,"aduccion-cadera-maquina":1,
  // Avanzado: alta demanda de fuerza, estabilidad, coordinación o potencia.
  "flexiones-pike":3,"dominadas":3,"fondos-triceps-peso-corporal":3,"flexiones-diamante":3,
  "sentadilla-bosu":3,"trx-v-sit":3,"elevacion-piernas-colgado":3,"elevacion-piernas-trx":3,
  "remo-renegado":3,"curl-deslizante":3,"sentadilla-cossack":3,"sentadilla-salto":3,
  "zancada-salto-alterna":3,"salto-tuck":3,"salto-rana":3,"patinador-velocidad":3,
  "clean-kettlebell":3,"molino-kettlebell":3,"burpee":3,"pike-trx":3,
  "curl-femoral-trx":3,"plancha-trx":3,"gateo-oso":3,"flexion-spiderman":3,
  "glute-ham-raise":3,"reverse-nordic":3,
  "donkey-calf-raise":2,"arnold-press":2,"y-raise":2,
  "wrist-curl":1,"reverse-wrist-curl":1,"seated-pronation":1,"seated-supination":1,
});

export const EXERCISE_CATALOG = Object.freeze(RAW_CATALOG.map((item) => Object.freeze({
  ...item,
  difficulty: EXERCISE_DIFFICULTY[item.id] ?? 2,
  primaryMuscles: Object.freeze(item.primaryMuscles),
  secondaryMuscles: Object.freeze(item.secondaryMuscles),
  equipment: Object.freeze(item.equipment),
  technique: Object.freeze(item.technique),
  commonMistakes: Object.freeze(item.commonMistakes),
  substitutions: Object.freeze(RAW_CATALOG
    .filter((other) => other.pattern === item.pattern && other.id !== item.id)
    .map((other) => other.id)),
})));

// Compatibilidad con rutinas e historiales creados antes de separar la variante.
const LEGACY_EXERCISE_IDS = Object.freeze({
  "elevacion-piernas": "elevacion-piernas-suelo",
});
// Filtros anatómicos amplios para el selector manual. «Espalda» agrupa
// dorsal, espalda media, zona lumbar y trapecio; no incluye ejercicios de
// estabilidad del core solo por una etiqueta secundaria genérica «espalda».
export const MUSCLE_FILTER_GROUPS = Object.freeze({
  espalda: Object.freeze(["dorsal", "espalda media", "espalda baja", "trapecio", "cuadrado lumbar"]),
  pecho: Object.freeze(["pectoral", "pectoral superior"]),
  hombro: Object.freeze(["hombro", "hombro anterior", "hombro posterior", "hombro lateral", "trapecio", "manguito rotador"]),
  brazo: Object.freeze(["bíceps", "tríceps", "braquial", "braquiorradial", "antebrazo"]),
  glúteos: Object.freeze(["glúteo", "glúteo medio", "glúteo menor", "glúteo mayor"]),
  abdomen: Object.freeze(["abdomen", "recto abdominal", "oblicuos"]),
  pierna: Object.freeze(["cuádriceps", "isquiosurales", "glúteo", "glúteo medio", "glúteo menor", "glúteo mayor", "pantorrilla", "aductores", "abductores", "flexores de cadera"]),
});
export function matchesMuscleGroup(exercise, muscle) {
  if (!exercise || !muscle) return false;
  const all = [...(exercise.primaryMuscles || []), ...(exercise.secondaryMuscles || [])]
    .map(name => String(name).toLocaleLowerCase("es"));
  const grouped = MUSCLE_FILTER_GROUPS[String(muscle).toLocaleLowerCase("es")];
  return grouped ? grouped.some(name => all.includes(name)) : all.includes(String(muscle).toLocaleLowerCase("es"));
}

// Filtros articulares explícitos: usar nombres musculares exactos y patrones
// anatómicamente relacionados evita coincidencias por subcadenas (p. ej.
// «pectoral» como hombro o «isquiosurales» como rodilla en una bisagra).
export const JOINT_FILTERS = Object.freeze({
  hombro: { muscles: ["hombro", "hombro anterior", "hombro posterior", "hombro lateral", "trapecio", "manguito rotador"], patterns: ["empuje_horizontal", "empuje_vertical", "jalon_horizontal", "jalon_vertical", "hombro_lateral", "hombro_anterior", "hombro_posterior", "rotacion_externa_hombro"] },
  codo: { muscles: ["bíceps", "tríceps", "braquial", "braquiorradial"], patterns: ["empuje_horizontal", "empuje_vertical", "jalon_horizontal", "jalon_vertical", "biceps", "triceps"] },
  muñeca: { muscles: ["antebrazo", "muñeca"], patterns: ["antebrazo", "flexion_muneca", "extension_muneca"] },
  columna: { muscles: ["espalda baja", "espalda media", "dorsal", "trapecio", "cuadrado lumbar"], patterns: ["extension_columna", "bisagra", "jalon_horizontal", "jalon_vertical"] },
  cadera: { muscles: ["glúteo", "glúteo medio", "glúteo menor", "glúteo mayor", "aductores", "abductores", "flexores de cadera"], patterns: ["sentadilla", "bisagra", "unilateral_pierna", "abduccion_cadera", "aduccion_cadera"] },
  rodilla: { muscles: ["cuádriceps"], patterns: ["sentadilla", "unilateral_pierna", "flexion_rodilla", "extension_rodilla"] },
  tobillo: { muscles: ["pantorrilla", "sóleo", "tibial"], patterns: ["pantorrilla"] },
});
export function matchesJoint(exercise, joint) {
  const target = JOINT_FILTERS[String(joint || "").toLocaleLowerCase("es")];
  if (!exercise || !target) return false;
  const muscles = [...(exercise.primaryMuscles || []), ...(exercise.secondaryMuscles || [])]
    .map(name => String(name).toLocaleLowerCase("es"));
  return target.muscles.some(name => muscles.includes(name)) ||
    target.patterns.includes(String(exercise.pattern || ""));
}

export function getExercise(id) {
  const resolvedId = LEGACY_EXERCISE_IDS[id] || id;
  return EXERCISE_CATALOG.find((item) => item.id === resolvedId) || null;
}

export function equipmentForSetup(setup) {
  if (Array.isArray(setup?.equipment) && setup.equipment.length) {
    return setup.equipment.filter((item) => EQUIPMENT[item]);
  }
  return [...(EQUIPMENT_PRESETS[setup?.preset]?.equipment || EQUIPMENT_PRESETS.peso_corporal.equipment)];
}

export function exerciseFitsEquipment(exercise, availableEquipment) {
  const available = new Set(availableEquipment || []);
  // Basta un aparato utilizable de la lista del ejercicio.
  return exercise.equipment.some((item) => available.has(item));
}

export function filterCatalog({ setup, pattern, muscle } = {}) {
  const available = equipmentForSetup(setup);
  return EXERCISE_CATALOG.filter((item) =>
    exerciseFitsEquipment(item, available) &&
    (!pattern || item.pattern === pattern) &&
    (!muscle || [...item.primaryMuscles, ...item.secondaryMuscles].includes(muscle)));
}

export function substitutionsFor(exerciseId, setup) {
  const exercise = getExercise(exerciseId);
  if (!exercise) return [];
  const available = equipmentForSetup(setup);
  return exercise.substitutions.map(getExercise).filter((item) => item && exerciseFitsEquipment(item, available));
}

// Prescripción por objetivo y nivel, traducida de las reglas citadas.
export function prescribeExercise(exercise, { goal = "salud", level = "principiante", sessionAdjustment = null } = {}) {
  // Objetivo/nivel desconocidos caen a lo conservador (salud/principiante),
  // nunca a intermedio con RIR 1–2 por un valor corrupto o mal escrito.
  if (!["salud", "hipertrofia", "fuerza", "potencia"].includes(goal)) goal = "salud";
  if (!["principiante", "intermedio", "avanzado"].includes(level)) level = "principiante";
  const beginner = level === "principiante";
  const advanced = level === "avanzado";
  let sets, reps, rir, restSeconds, ruleIds;
  if (goal === "fuerza") {
    sets = exercise.compound ? 3 : 2;
    reps = exercise.compound ? [3, 6] : [6, 10];
    rir = [2, 3];
    restSeconds = exercise.compound ? 180 : 120;
    ruleIds = ["training-strength-load", "training-effort-rir", "training-rest"];
  } else if (goal === "potencia") {
    sets = 3;
    reps = [3, 5];
    rir = [3, 4];
    restSeconds = 180;
    ruleIds = ["training-progression", "training-rest", "training-rom"];
  } else if (goal === "hipertrofia") {
    sets = beginner ? 2 : advanced ? 4 : 3;
    reps = exercise.compound ? [6, 12] : [10, 20];
    rir = beginner ? [2, 3] : [1, 2];
    restSeconds = exercise.compound ? 120 : 90;
    ruleIds = ["training-hypertrophy-volume", "training-effort-rir", "training-rest"];
  } else {
    sets = 2;
    reps = [8, 15];
    rir = [2, 3];
    restSeconds = 90;
    ruleIds = ["training-frequency", "training-effort-rir", "training-rom"];
  }
  if (exercise.pattern === "core" && exercise.loadType === "peso_corporal") {
    reps = [8, 15];
  }
  // Isométricos: la dosis es tiempo, no repeticiones. El rango de segundos
  // por nivel es una escala práctica declarada (heurística de progresión,
  // ver suggestLoad), no un umbral validado. reps queda como rango espejo
  // de seconds para no romper consumidores antiguos; la UI usa seconds.
  const measure = exercise.measure === "seconds" ? "seconds" : "reps";
  let seconds = null;
  if (measure === "seconds") {
    seconds = beginner ? [15, 30] : advanced ? [30, 60] : [20, 45];
    reps = [...seconds];
    for (const ruleId of ["training-progression", "training-rest", "training-rom"]) {
      if (!ruleIds.includes(ruleId)) ruleIds = [...ruleIds, ruleId];
    }
  }
  // Ajuste del hilo diario (sueño/fatiga): heurística declarada de gestión de
  // fatiga, no causalidad demostrada. Nunca baja de 1 serie ni sube el RIR
  // por encima de 4; la técnica y el rango se mantienen.
  // El ajuste del hilo solo gestiona fatiga: quita series y sube el RIR,
  // en enteros y acotado. Nunca 102 series ni RIR negativo.
  const clampDelta = (value, min, max) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : 0;
  };
  const setDelta = clampDelta(sessionAdjustment?.setDelta, -2, 0);
  const rirDelta = clampDelta(sessionAdjustment?.rirDelta, 0, 2);
  const adjusted = setDelta !== 0 || rirDelta !== 0;
  if (adjusted) {
    sets = Math.max(1, sets + setDelta);
    rir = rir.map((value) => Math.min(4, Math.max(0, value + rirDelta)));
    if (!ruleIds.includes("sleep-duration")) ruleIds = [...ruleIds, "sleep-duration"];
  }
  return Object.freeze({
    exerciseId: exercise.id, goal, level, sets, measure,
    reps: Object.freeze(reps),
    seconds: seconds ? Object.freeze(seconds) : null,
    rir: Object.freeze(rir), restSeconds,
    adjusted,
    adjustmentReason: adjusted ? (sessionAdjustment.reason || null) : null,
    ruleIds: Object.freeze(ruleIds),
    rules: Object.freeze(ruleIds.map(explainRule).filter(Boolean)),
  });
}

const SESSION_TEMPLATES = Object.freeze({
  cuerpo_completo: Object.freeze({ label: "Cuerpo completo", patterns: ["sentadilla", "empuje_horizontal", "jalon_horizontal", "bisagra", "empuje_vertical", "core"] }),
  empuje: Object.freeze({ label: "Empuje", patterns: ["empuje_horizontal", "empuje_vertical", "hombro_lateral", "triceps", "core"] }),
  jalon: Object.freeze({ label: "Jalón", patterns: ["jalon_vertical", "jalon_horizontal", "hombro_posterior", "biceps", "core"] }),
  pierna: Object.freeze({ label: "Pierna", patterns: ["sentadilla", "bisagra", "unilateral_pierna", "flexion_rodilla", "pantorrilla"] }),
  torso: Object.freeze({ label: "Torso", patterns: ["empuje_horizontal", "jalon_horizontal", "empuje_vertical", "jalon_vertical", "biceps", "triceps"] }),
  brazos_hombro: Object.freeze({ label: "Brazos y hombro", patterns: ["hombro_lateral", "biceps", "triceps", "hombro_posterior", "core"] }),
  core: Object.freeze({ label: "Abdomen / CORE", patterns: ["core", "core", "core", "core"] }),
  potencia: Object.freeze({ label: "Potencia", patterns: ["potencia", "sentadilla", "empuje_horizontal", "jalon_horizontal", "core"] }),
});
export const SESSION_FOCUSES = SESSION_TEMPLATES;

export function buildTrainingSession({ setup = {}, focus = "cuerpo_completo", goal = "salud", level = "principiante", records = [], profileId = "owner", sessionAdjustment = null } = {}) {
  const template = SESSION_TEMPLATES[focus] || SESSION_TEMPLATES.cuerpo_completo;
  const available = equipmentForSetup(setup);
  const used = new Set();
  const items = [];
  for (const pattern of template.patterns) {
    const candidates = EXERCISE_CATALOG.filter((item) =>
      item.pattern === pattern && !used.has(item.id) && exerciseFitsEquipment(item, available) &&
      (goal !== "potencia" || pattern !== "potencia" || item.powerSuitable));
    // En gimnasio se prefieren variantes con carga externa progresable;
    // en casa, las que el equipo declarado sí permite.
    const exercise = candidates.find((item) => item.loadType === "externa") || candidates[0];
    if (!exercise) continue;
    used.add(exercise.id);
    const prescription = prescribeExercise(exercise, { goal, level, sessionAdjustment });
    items.push(Object.freeze({
      exercise, prescription,
      suggestion: suggestLoad(exercise, { records, profileId, prescription }),
      substitutions: Object.freeze(substitutionsFor(exercise.id, setup).map((item) => item.id)),
    }));
  }
  return Object.freeze({
    focus, label: template.label, goal, level,
    equipment: Object.freeze(available),
    items: Object.freeze(items),
    weeklyVolume: weeklyMuscleVolume({ records, profileId }),
  });
}

// Serie histórica utilizable según la medida del ejercicio: reps enteras
// para ejercicios de repeticiones, segundos para isométricos. Una serie
// solo-segundos en un ejercicio de reps (o RIR/carga imposibles) no debe
// producir objetivos NaN ni progresiones inventadas.
const validHistorySet = (exercise, set) => {
  if (!set || typeof set !== "object") return null;
  const loadRaw = set.load == null || set.load === "" ? null : Number(set.load);
  const load = loadRaw !== null && Number.isFinite(loadRaw) && loadRaw > 0 && loadRaw <= 1000 ? loadRaw : null;
  const rirRaw = set.rir == null || set.rir === "" ? null : Number(set.rir);
  const rir = rirRaw !== null && Number.isInteger(rirRaw) && rirRaw >= 0 && rirRaw <= 10 ? rirRaw : null;
  if (exercise.measure === "seconds") {
    const seconds = Number(set.seconds);
    return Number.isFinite(seconds) && seconds > 0 && seconds <= 3600
      ? { load, reps: null, seconds, rir } : null;
  }
  const reps = Number(set.reps);
  return Number.isInteger(reps) && reps > 0 && reps <= 1000
    ? { load, reps, seconds: null, rir } : null;
};

function historySetsFor(exercise, records, profileId, nowMs = Date.now()) {
  const rows = [];
  const seenIds = new Set();
  for (const record of records || []) {
    if (record?.kind !== "ejercicio") continue;
    if (String(record.profileId || "owner") !== String(profileId || "owner")) continue;
    if (record.id) {
      if (seenIds.has(record.id)) continue;
      seenIds.add(record.id);
    }
    const at = Date.parse(record.createdAt);
    // Una sesión futura (reloj/importación) no sugiere el peso de hoy.
    if (!Number.isFinite(at) || at > nowMs) continue;
    const detailed = Array.isArray(record.data?.exerciseSets) ? record.data.exerciseSets : [];
    for (const entry of detailed) {
      if (!entry || typeof entry !== "object") continue;
      // Con exerciseId manda el id: otro ejercicio con el mismo nombre no
      // presta su historial. El nombre solo identifica registros legados.
      if (entry.exerciseId ? entry.exerciseId !== exercise.id : entry.name !== exercise.name) continue;
      const sets = (Array.isArray(entry.sets) ? entry.sets : [])
        .map((set) => validHistorySet(exercise, set)).filter(Boolean);
      if (sets.length) rows.push({ at, date: record.createdAt, sets });
    }
    if (!detailed.length && Array.isArray(record.data?.exercises)) {
      for (const entry of record.data.exercises) {
        if (!entry || typeof entry !== "object" || entry.name !== exercise.name) continue;
        const count = Number(entry.sets);
        if (!Number.isInteger(count) || count < 1 || count > 100) continue;
        // Formato legado isométrico: reps "30s" o "30s,35s" por serie.
        if (exercise.measure === "seconds" && typeof entry.reps === "string" && /s\b/.test(entry.reps)) {
          const parsed = entry.reps.split(",").map((part) => Number.parseFloat(part))
            .filter((value) => Number.isFinite(value) && value > 0 && value <= 3600);
          if (!parsed.length) continue;
          rows.push({
            at, date: record.createdAt,
            sets: parsed.map((seconds) => ({ load: null, reps: null, seconds, rir: null })),
          });
          continue;
        }
        const reps = Number(entry.reps);
        if (!Number.isInteger(reps) || reps <= 0 || reps > 1000) continue;
        const loadRaw = entry.load == null || entry.load === "" ? null : Number(entry.load);
        const load = loadRaw !== null && Number.isFinite(loadRaw) && loadRaw > 0 && loadRaw <= 1000 ? loadRaw : null;
        rows.push({
          at, date: record.createdAt,
          sets: Array.from({ length: count }, () => ({ load, reps, seconds: null, rir: null })),
        });
      }
    }
  }
  return rows.sort((a, b) => a.at - b.at);
}

const roundToIncrement = (value, increment) =>
  increment > 0 ? Math.max(increment, Math.round(value / increment) * increment) : Math.round(value * 2) / 2;

// Peso sugerido por doble progresión declarada como heurística práctica:
// primero repeticiones dentro del rango, después el incremento mínimo.
export function suggestLoad(exercise, { records = [], profileId = "owner", prescription } = {}) {
  const rx = prescription || prescribeExercise(exercise, {});
  const history = historySetsFor(exercise, records, profileId);
  const last = history.at(-1) || null;
  // Isométricos: progresión por segundos. Sin historial se parte del piso
  // del rango prescrito (no se inventa un tiempo); con historial se suman
  // 5 s sobre la mejor serie registrada, heurística práctica declarada,
  // hasta el techo del rango, donde toca variante más difícil.
  if (exercise.measure === "seconds") {
    const range = rx.seconds || (rx.level === "principiante" ? [15, 30]
      : rx.level === "avanzado" ? [30, 60] : [20, 45]);
    const held = (last?.sets || []).map((set) => Number(set.seconds))
      .filter((value) => Number.isFinite(value) && value > 0);
    if (!held.length) {
      return Object.freeze({
        status: "sin_historial", loadKg: null, targetReps: null,
        targetSeconds: range[0],
        message: `Primera vez: busca ${range[0]} segundos con la posición limpia y detén la serie cuando la pierdas. No inventamos un tiempo inicial fuera del rango prescrito.`,
        ruleIds: Object.freeze(["training-progression", "training-rom"]),
      });
    }
    const maxSeconds = Math.max(...held);
    if (maxSeconds >= range[1]) {
      return Object.freeze({
        status: "progresar_variante", loadKg: null, targetReps: null,
        targetSeconds: range[1], lastSeconds: maxSeconds, lastDate: last.date,
        message: `Ya sostienes el techo del rango (${range[1]} s): pasa a una variante más difícil en vez de alargar el tiempo sin fin.`,
        ruleIds: Object.freeze(["training-progression", "training-rom"]),
      });
    }
    const targetSeconds = Math.min(range[1], maxSeconds + 5);
    return Object.freeze({
      status: "sumar_segundos", loadKg: null, targetReps: null,
      targetSeconds, lastSeconds: maxSeconds, lastDate: last.date,
      message: `Heurística práctica declarada: suma 5 s sobre tu mejor serie registrada (${maxSeconds} s) y busca ${targetSeconds} s con la posición limpia.`,
      ruleIds: Object.freeze(["training-progression", "training-rom"]),
    });
  }
  if (!last) {
    return Object.freeze({
      status: "sin_historial", loadKg: null, targetReps: rx.reps[0], targetSeconds: null,
      message: exercise.loadType === "peso_corporal"
        ? "Primera vez: busca el rango con la técnica limpia; si sobran repeticiones, usa una variante más difícil."
        : "Primera vez: haz una serie de prueba ligera y sube hasta que el rango objetivo te deje el esfuerzo buscado. No inventamos un peso inicial.",
      ruleIds: Object.freeze(["training-effort-rir", "training-progression"]),
    });
  }
  const loads = last.sets.map((set) => set.load).filter((value) => value !== null);
  const reps = last.sets.map((set) => set.reps);
  const rirs = last.sets.map((set) => set.rir).filter((value) => value !== null);
  const minReps = Math.min(...reps);
  const maxReps = Math.max(...reps);
  if (exercise.loadType !== "peso_corporal" && loads.length > 0 && loads.length < last.sets.length) {
    return Object.freeze({
      status: "sin_carga_completa", loadKg: null, targetSeconds: null,
      targetReps: Math.min(rx.reps[1], maxReps + 1), lastDate: last.date,
      message: "Falta la carga de alguna serie registrada; no se sugiere un peso desde un historial parcial. Registra la carga de todas las series.",
      ruleIds: Object.freeze(["training-progression", "training-effort-rir"]),
    });
  }
  if (exercise.loadType === "peso_corporal" || !loads.length) {
    const progress = minReps >= rx.reps[1];
    return Object.freeze({
      status: progress ? "progresar_variante" : "sumar_repeticiones",
      loadKg: null, targetSeconds: null,
      targetReps: progress ? rx.reps[0] : Math.min(rx.reps[1], maxReps + 1),
      lastDate: last.date,
      message: progress
        ? "Completaste el techo del rango: pasa a una variante más difícil o añade carga externa si la tienes."
        : "Mantén la variante y suma una repetición por serie si la técnica se conserva.",
      ruleIds: Object.freeze(["training-progression", "training-effort-rir"]),
    });
  }
  const lastLoad = Math.max(...loads);
  const increment = exercise.incrementKg > 0 ? exercise.incrementKg : 2.5;
  const hardestRir = rirs.length ? Math.min(...rirs) : null;
  if (minReps >= rx.reps[1] && (hardestRir === null || hardestRir >= 1)) {
    return Object.freeze({
      status: "subir_carga",
      loadKg: roundToIncrement(lastLoad + increment, increment),
      targetReps: rx.reps[0], targetSeconds: null, lastLoadKg: lastLoad, lastDate: last.date,
      message: `Doble progresión: completaste ${rx.reps[1]} repeticiones en todas las series; sube el incremento mínimo (${increment} kg) y vuelve al piso del rango.`,
      ruleIds: Object.freeze(["training-progression", "training-effort-rir"]),
    });
  }
  if (maxReps < rx.reps[0] || hardestRir === 0) {
    const reduced = roundToIncrement(lastLoad * 0.95, increment);
    return Object.freeze({
      status: "bajar_carga",
      loadKg: reduced < lastLoad ? reduced : Math.max(0.5, Math.round(lastLoad * 50) / 100),
      targetReps: rx.reps[0], targetSeconds: null, lastLoadKg: lastLoad, lastDate: last.date,
      message: "La última sesión quedó bajo el rango o al fallo: baja ~5 % para recuperar repeticiones con técnica.",
      ruleIds: Object.freeze(["training-progression", "training-effort-rir"]),
    });
  }
  return Object.freeze({
    status: "mantener_carga",
    loadKg: lastLoad,
    targetReps: Math.min(rx.reps[1], maxReps + 1), targetSeconds: null,
    lastLoadKg: lastLoad, lastDate: last.date,
    message: "Mantén la carga y busca una repetición más por serie dentro del rango.",
    ruleIds: Object.freeze(["training-progression", "training-effort-rir"]),
  });
}

// Volumen semanal efectivo por músculo: directo 1, indirecto 0.5
// (cuantificación fraccionaria de Pelland 2025).
export function weeklyMuscleVolume({ records = [], profileId = "owner", now = new Date(), plannedItems = [] } = {}) {
  const parsedEnd = now instanceof Date ? now.getTime() : Date.parse(now);
  const end = Number.isFinite(parsedEnd) ? parsedEnd : Date.now();
  const start = end - 7 * 86400000;
  const volume = {};
  const add = (target, exercise, setCount) => {
    if (!exercise || !Number.isInteger(setCount) || setCount < 1 || setCount > 100) return;
    for (const muscle of exercise.primaryMuscles) target[muscle] = (target[muscle] || 0) + setCount;
    for (const muscle of exercise.secondaryMuscles) {
      if (!exercise.primaryMuscles.includes(muscle)) target[muscle] = (target[muscle] || 0) + setCount * 0.5;
    }
  };
  const seenIds = new Set();
  for (const record of records || []) {
    if (record?.kind !== "ejercicio" || String(record.profileId || "owner") !== String(profileId || "owner")) continue;
    if (record.id) {
      if (seenIds.has(record.id)) continue;
      seenIds.add(record.id);
    }
    const at = Date.parse(record.createdAt);
    if (!Number.isFinite(at) || at < start || at > end) continue;
    const detailed = Array.isArray(record.data?.exerciseSets) ? record.data.exerciseSets : [];
    if (detailed.length) {
      for (const entry of detailed) {
        if (!entry || typeof entry !== "object") continue;
        const exercise = entry.exerciseId
          ? getExercise(entry.exerciseId)
          : EXERCISE_CATALOG.find((item) => item.name === entry.name);
        if (!exercise) continue;
        add(volume, exercise, (Array.isArray(entry.sets) ? entry.sets : [])
          .filter((set) => validHistorySet(exercise, set)).length);
      }
    } else if (Array.isArray(record.data?.exercises)) {
      for (const entry of record.data.exercises) {
        if (!entry || typeof entry !== "object") continue;
        add(volume, EXERCISE_CATALOG.find((item) => item.name === entry.name), Number(entry.sets));
      }
    }
  }
  const planned = {};
  for (const item of plannedItems || []) {
    const exercise = item?.exercise || getExercise(item?.exerciseId);
    add(planned, exercise, Number(item?.prescription?.sets ?? item?.sets ?? 0));
  }
  return Object.freeze({
    recorded: Object.freeze(volume),
    planned: Object.freeze(planned),
    note: "Series efectivas de los últimos 7 días; indirectas cuentan 0.5. Referencia hipertrofia: 10+ por músculo y semana, con rendimientos decrecientes.",
    ruleIds: Object.freeze(["training-hypertrophy-volume", "training-frequency"]),
  });
}
