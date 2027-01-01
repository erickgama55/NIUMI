import assert from "node:assert/strict";
import fs from "node:fs";
import {
  EXERCISE_CATALOG, MUSCLE_FILTER_GROUPS, EQUIPMENT, EQUIPMENT_PRESETS, TRAINING_PATTERNS,
  getExercise, matchesJoint, matchesMuscleGroup, filterCatalog, substitutionsFor, prescribeExercise,
  buildTrainingSession, suggestLoad, weeklyMuscleVolume, SESSION_FOCUSES,
} from "../training-catalog.mjs";
import { trainingTodayMarkup, trainingSessionMarkup, TRAINING_EXERCISE_IMAGES } from "../training-ui.mjs";
import { buildCatalogRoutine } from "../training-routine-builder.mjs";

// Integridad del catálogo: decenas de ejercicios, todos completos.
assert.equal(getExercise("elevacion-piernas")?.id, "elevacion-piernas-suelo", "legacy leg-raise IDs remain resolvable");
assert.equal(getExercise("elevacion-piernas-suelo")?.difficulty, 2, "floor leg raises remain intermediate");
assert.equal(getExercise("elevacion-piernas-colgado")?.difficulty, 3, "hanging leg raises require advanced control");
assert.ok(getExercise("elevacion-piernas-suelo")?.substitutions.includes("elevacion-piernas-colgado"), "same-pattern variants remain discoverable; level filters must enforce difficulty");
assert.ok(EXERCISE_CATALOG.length >= 40 && EXERCISE_CATALOG.length <= 200,
  "catalog must be dozens of exercises, not hundreds");
const ids = EXERCISE_CATALOG.map((item) => item.id);
assert.equal(new Set(ids).size, ids.length, "exercise ids must be unique");
for (const item of EXERCISE_CATALOG) {
  assert.ok(item.name && TRAINING_PATTERNS[item.pattern], `${item.id} needs name and valid pattern`);
  assert.ok(item.primaryMuscles.length >= 1, `${item.id} needs primary muscles`);
  assert.ok(item.equipment.length >= 1 && item.equipment.every((eq) => EQUIPMENT[eq]),
    `${item.id} equipment must be declared and known`);
  assert.ok(["gimnasio", "casa_o_gimnasio"].includes(item.environment), `${item.id} environment`);
  assert.ok(item.technique.length >= 3, `${item.id} needs biomechanical cues`);
  assert.ok(item.commonMistakes.length >= 1, `${item.id} needs common mistakes`);
  assert.ok(item.rangeOfMotion.length > 10, `${item.id} needs range of motion`);
  assert.ok(item.substitutions.length >= 1, `${item.id} needs substitutions`);
  for (const subId of item.substitutions) {
    const sub = getExercise(subId);
    assert.ok(sub && sub.pattern === item.pattern, `${item.id} substitution ${subId} must share pattern`);
  }
}
for (const pattern of Object.keys(TRAINING_PATTERNS)) {
  assert.ok(EXERCISE_CATALOG.some((item) => item.pattern === pattern), `pattern ${pattern} must be covered`);
}

// Filtro por aparatos: casa sin equipo no ve barra/máquina/polea.
const bodyweight = filterCatalog({ setup: { preset: "peso_corporal" } });
assert.ok(bodyweight.length >= 10, "bodyweight preset must still offer a real catalog");
assert.ok(bodyweight.every((item) => item.equipment.includes("peso_corporal")),
  "bodyweight filter must not leak gym equipment");
const dumbbells = filterCatalog({ setup: { preset: "casa_mancuernas" } });
assert.ok(dumbbells.some((item) => item.id === "press-pecho-mancuernas"));
assert.ok(!dumbbells.some((item) => item.id === "press-banca-barra"));
const gym = filterCatalog({ setup: { preset: "gimnasio" } });
assert.equal(gym.length, EXERCISE_CATALOG.length, "full gym sees the whole catalog");

// Cobertura de aparatos de la guía SET FOR SET: se agregan variantes
// específicas cuando el catálogo solo tenía el patrón general.
const planetFitnessMachineIds = [
  "press-inclinado-maquina", "pec-deck-maquina", "curl-biceps-maquina",
  "extension-triceps-maquina", "elevacion-lateral-maquina",
  "extension-lumbar-maquina", "patada-gluteo-maquina",
  "abduccion-cadera-maquina", "aduccion-cadera-maquina",
  "abduccion-cadera-polea", "aduccion-cadera-polea",
  "crunch-abdominal-maquina", "curl-femoral-sentado-maquina",
  "sentadilla-smith", "press-banca-smith",
];
for (const id of planetFitnessMachineIds) {
  const item = getExercise(id);
  assert.ok(item, `Planet Fitness machine exercise missing: ${id}`);
  assert.ok(item.equipment.some((equipment) => gym.length && EQUIPMENT[equipment]),
    `${id} must declare known equipment`);
  assert.ok(item.substitutions.length >= 1,
    `${id} must have a same-pattern alternative`);
}
assert.equal(EQUIPMENT.smith, "Máquina Smith");
assert.ok(EQUIPMENT_PRESETS.gimnasio.equipment.includes("smith"),
  "full gym preset must include the Smith machine");
assert.ok(filterCatalog({ setup: { preset: "gimnasio" } })
  .some((item) => item.id === "sentadilla-smith"));

// Cobertura adicional de máquinas observadas en el archivo de Planet Fitness.
const extraPlanetFitnessMachines = [
  "prensa-45-grados-maquina", "remo-sentado-maquina", "jalon-frontal-maquina",
  "dominadas-asistidas-maquina", "fondos-asistidos-maquina",
  "elevacion-rodillas-maquina", "elevacion-pantorrilla-sentado-maquina",
  "glute-drive-maquina", "rotacion-torso-maquina",
];
for (const id of extraPlanetFitnessMachines) {
  const item = getExercise(id);
  assert.ok(item, `Planet Fitness archive exercise missing: ${id}`);
  assert.ok(item.equipment.includes("maquina"));
}

const archiveVariantIds = [
  "curl-predicador-maquina", "press-pecho-plate-loaded-inclinado",
  "curl-femoral-tumbado-maquina", "elevacion-pantorrilla-de-pie-maquina",
  "remo-inclinado-mancuernas", "peso-muerto-kettlebell", "sentadilla-bulgara",
  "woodchopper-polea", "aperturas-mancuernas-banco", "pajaro-mancuerna-reversa",
  "press-triceps-asistido-maquina", "crunch-balon-estabilidad",
  "curl-femoral-balon", "sentadilla-bosu", "remo-trx", "press-pecho-trx",
  "sentadilla-trx", "plancha-bosu", "ondas-cuerda-batalla", "subida-step",
  "trx-v-sit", "v-sit-suelo", "v-sit-modificado", "v-up", "velocista-alterno-trx",
  "plancha-trx", "pullover-maquina", "apertura-inversa-pec-deck", "plataforma-alternante",
  "crunch-trx", "curl-biceps-trx", "extension-triceps-trx", "pike-trx", "curl-femoral-trx", "apertura-inversa-trx", "zancada-lateral",
  "rotacion-torso-trx", "crunch-inverso-trx", "elevacion-piernas-trx", "extension-triceps-tumbado-mancuernas",
  "clean-kettlebell", "remo-renegado", "burpee", "giro-ruso-balon", "pull-through-banda", "extension-triceps-polea-cuerda", "press-pecho-polea",
  "escaladores-montana", "gateo-oso", "apertura-inversa-banda", "apertura-inversa-polea",
  "elevacion-frontal-mancuernas", "flexion-lateral-mancuerna", "curl-martillo-cable",
  "extension-triceps-unilateral-polea", "fondos-triceps-peso-corporal", "jalon-brazos-rectos-polea",
  "remo-kettlebell", "puente-gluteo-bosu", "zancada-lateral-kettlebell",
  "sentadilla-sumo-mancuerna", "sentadilla-salto", "saltos-estrella", "flexion-spiderman",
  "rotacion-externa-mancuerna",
  "patada-gluteo-banda", "patadas-aleteo", "patadas-tijera", "patinador-velocidad",
  "revuelve-olla-balon", "rodillas-altas", "zancada-salto-alterna", "salto-rana",
  "salto-tuck", "sentadilla-cossack", "step-up-plataforma", "superman-suelo",
  "bird-dog", "molino-kettlebell", "sentadilla-pared-balon", "jalon-inverso-polea",
];
for (const id of archiveVariantIds) {
  assert.ok(getExercise(id), `Archive variant missing: ${id}`);
}

// Clasificación por modalidad: el cardio no debe contaminar filtros musculares.
for (const id of ["saltos-estrella","burpee","escaladores-montana","gateo-oso","ondas-cuerda-batalla","patinador-velocidad","rodillas-altas"]) {
  assert.equal(getExercise(id).trainingType, "cardio", `${id} must be conditioning, not strength`);
}
assert.ok(EXERCISE_CATALOG.filter(item => item.trainingType === "cardio").length >= 7);
assert.equal(getExercise("saltos-estrella").primaryCapacity, "cardio");
assert.equal(getExercise("salto-vertical").primaryCapacity, "potencia",
  "vertical jump is power, not automatically cardio");
assert.equal(getExercise("sentadilla-salto").primaryCapacity, "potencia");
assert.equal(getExercise("sentadilla-isometrica-pared").primaryCapacity, "resistencia_muscular");
assert.equal(getExercise("plancha").primaryCapacity, "estabilidad");
assert.equal(getExercise("bird-dog").primaryCapacity, "control_motor");
assert.equal(getExercise("sentadilla-cossack").primaryCapacity, "movilidad");
assert.ok(getExercise("plancha").secondaryCapacities.includes("fuerza"));
assert.ok(getExercise("step-up-plataforma").secondaryCapacities.includes("equilibrio"));
// Cobertura mínima de grupos que aparecían con muy pocas opciones en el selector.
const exercisesForMuscle = (muscle) => EXERCISE_CATALOG.filter(item => [...item.primaryMuscles, ...item.secondaryMuscles].includes(muscle));
assert.ok(exercisesForMuscle("braquial").length >= 3, "brachialis needs multiple direct exercise options");
assert.ok(exercisesForMuscle("espalda baja").length >= 8, "lower-back filter must expose direct and secondary options");
assert.ok(exercisesForMuscle("abdomen").length >= 4, "abdominal filter needs more than the initial three options");
assert.ok(exercisesForMuscle("glúteo medio").length >= 4, "gluteus medius needs more than machine and cable abductions");
assert.ok(exercisesForMuscle("hombro lateral").length >= 5, "lateral deltoid needs more than four options");
const backGroup = EXERCISE_CATALOG.filter(item => matchesMuscleGroup(item, "espalda"));
assert.ok(backGroup.length >= 30, "the broad back filter must expose dorsal, mid-back, lumbar and trapezius exercises");
assert.ok(backGroup.some(item => item.id === "remo-barra"), "back filter must include rows");
assert.ok(backGroup.some(item => item.id === "jalon-polea"), "back filter must include vertical pulls");
assert.ok(backGroup.some(item => item.id === "extension-lumbar-maquina"), "back filter must include lumbar extension");
const jointMatches = (joint, id) => matchesJoint(getExercise(id), joint);
assert.ok(jointMatches("hombro", "elevaciones-laterales-mancuernas"), "shoulder filter includes lateral raises");
assert.ok(jointMatches("hombro", "press-militar-barra"), "shoulder filter includes overhead press");
assert.ok(!jointMatches("hombro", "crunch-bicicleta"), "shoulder filter excludes unrelated core work");
assert.ok(jointMatches("codo", "curl-martillo-mancuernas"), "elbow filter includes elbow flexion");
assert.ok(jointMatches("codo", "extension-triceps-polea"), "elbow filter includes elbow extension");
assert.ok(!jointMatches("codo", "crunch-bicicleta"), "elbow filter excludes unrelated core work");
assert.ok(jointMatches("muñeca", "curl-inverso-barra"), "wrist filter includes forearm/wrist loading");
assert.ok(!jointMatches("muñeca", "sentadilla-barra"), "wrist filter excludes unrelated lower-body work");
assert.ok(jointMatches("columna", "extension-lumbar-maquina"), "spine filter includes lumbar extension");
assert.ok(jointMatches("columna", "remo-barra"), "spine filter includes loaded rows");
assert.ok(!jointMatches("columna", "bird-dog"), "spine filter excludes generic core-only bird dog");
assert.ok(jointMatches("cadera", "abduccion-cadera-decubito"), "hip filter includes hip abduction");
assert.ok(jointMatches("cadera", "peso-muerto-rumano-barra"), "hip filter includes hip hinge");
assert.ok(!jointMatches("cadera", "curl-martillo-mancuernas"), "hip filter excludes arm curls");
assert.ok(jointMatches("rodilla", "hack-squat"), "knee filter includes squats");
assert.ok(jointMatches("rodilla", "curl-femoral-tumbado-maquina"), "knee filter includes knee flexion");
assert.ok(!jointMatches("rodilla", "peso-muerto-rumano-barra"), "knee filter excludes hip-dominant Romanian deadlift");
assert.ok(jointMatches("tobillo", "elevacion-talones-maquina"), "ankle filter includes calf raises");

assert.ok(jointMatches("rodilla", "glute-ham-raise"), "knee filter includes glute-ham raise");
assert.ok(jointMatches("rodilla", "reverse-nordic"), "knee filter includes reverse Nordic");
assert.ok(jointMatches("tobillo", "donkey-calf-raise"), "ankle filter includes donkey calf raise");
assert.ok(jointMatches("hombro", "arnold-press"), "shoulder filter includes Arnold press");
assert.ok(jointMatches("hombro", "y-raise"), "shoulder filter includes Y raise");
for (const id of ["wrist-curl", "reverse-wrist-curl", "seated-pronation", "seated-supination"]) {
  assert.equal(getExercise(id).pattern, "antebrazo", `${id} uses the dedicated forearm pattern`);
  assert.ok(jointMatches("muñeca", id), `${id} appears in wrist joint filter`);
  assert.ok(matchesMuscleGroup(getExercise(id), "brazo"), `${id} appears in broad arm filter`);
}
assert.equal(getExercise("glute-ham-raise").difficulty, 3, "glute-ham raise is advanced");
assert.equal(getExercise("reverse-nordic").difficulty, 3, "reverse Nordic is advanced");
assert.equal(getExercise("wrist-curl").difficulty, 1, "wrist curl is beginner-compatible");
assert.equal(getExercise("arnold-press").pattern, "empuje_vertical");
assert.equal(getExercise("y-raise").pattern, "hombro_posterior");
assert.equal(getExercise("donkey-calf-raise").pattern, "pantorrilla");

const forearmRoutine = buildCatalogRoutine({
  equipment: "gym", minutes: 120, experience: "intermediate", catalog: EXERCISE_CATALOG,
});
assert.ok(forearmRoutine.items.some(item => item.pattern === "antebrazo"),
  "routine generator should include forearm pattern when time and equipment allow");
assert.ok(forearmRoutine.items.every(item => item.difficulty <= 2),
  "intermediate routine must not include advanced exercises");


assert.ok(!jointMatches("tobillo", "curl-martillo-mancuernas"), "ankle filter excludes arm curls");
assert.ok(!backGroup.some(item => item.id === "bird-dog"), "generic core stability must not appear as a back strength exercise");
const groupedCount = (name) => EXERCISE_CATALOG.filter(item => matchesMuscleGroup(item, name)).length;
assert.ok(groupedCount("pecho") >= 20, "chest group includes pectoral and upper-pectoral variants");
assert.ok(groupedCount("hombro") >= 25, "shoulder group includes deltoid regions and rotator cuff");
assert.ok(groupedCount("brazo") >= 35, "arm group includes biceps, triceps, brachialis and forearm");
assert.ok(groupedCount("glúteos") >= 50, "glute group includes gluteal subdivisions");
assert.ok(groupedCount("abdomen") >= 10, "abdominal group includes rectus and obliques");
assert.ok(groupedCount("pierna") >= 80, "leg group includes major lower-limb muscle groups");
assert.ok(Object.keys(MUSCLE_FILTER_GROUPS).every(name => groupedCount(name) > 0), "all broad muscle groups must return exercises");
// El selector manual debe incluir ejercicios donde el músculo es secundario,
// no solo los que lo declaran como músculo primario.
assert.ok(EXERCISE_CATALOG.filter(item => [...item.primaryMuscles, ...item.secondaryMuscles].includes("espalda baja")).length > EXERCISE_CATALOG.filter(item => item.primaryMuscles.includes("espalda baja")).length,
  "manual muscle picker must include secondary-muscle exercises");
assert.ok(EXERCISE_CATALOG.filter(item => [...item.primaryMuscles, ...item.secondaryMuscles].includes("tríceps")).length >= 25,
  "manual triceps picker must include secondary contributions from pressing exercises");
for (const item of EXERCISE_CATALOG) {
  assert.ok(["fuerza","cardio","potencia","resistencia_muscular","estabilidad","control_motor","movilidad"].includes(item.primaryCapacity),
    `${item.id} needs a valid primary capacity`);
  assert.ok(Array.isArray(item.secondaryCapacities), `${item.id} needs secondary capacity tags`);
  assert.equal(item.trainingType === "cardio", item.primaryCapacity === "cardio",
    `${item.id} cardio compatibility field must match primary capacity`);
  assert.ok(item.loadType, `${item.id} must retain an independent load type`);
}

assert.equal(EQUIPMENT.trx, "Suspensión TRX");
assert.equal(EQUIPMENT.bosu, "BOSU");
assert.equal(EQUIPMENT.cuerda, "Cuerda de batalla");
assert.equal(EQUIPMENT.step, "Step");
assert.equal(EQUIPMENT.balon_estabilidad, "Balón de estabilidad");
assert.ok(getExercise("crunch-balon-estabilidad").equipment.includes("balon_estabilidad"));
assert.ok(getExercise("curl-femoral-balon").equipment.includes("balon_estabilidad"));
assert.equal(getExercise("elevacion-frontal-mancuernas").pattern, "hombro_anterior");
assert.ok(getExercise("extension-cuadriceps").substitutions.includes("extension-cuadriceps-unilateral-maquina"));
assert.ok(getExercise("elevacion-frontal-mancuernas").substitutions.includes("elevacion-frontal-polea"));
assert.ok(getExercise("rotacion-externa-mancuerna").substitutions.includes("rotacion-externa-polea"));
assert.equal(getExercise("rotacion-externa-mancuerna").pattern, "rotacion_externa_hombro");
assert.equal(getExercise("extension-lumbar-maquina").pattern, "extension_columna");
assert.equal(getExercise("patada-gluteo-maquina").pattern, "bisagra");
assert.equal(getExercise("superman-suelo").pattern, "extension_columna");
assert.equal(getExercise("sentadilla-espanola-banda").pattern, "sentadilla");
assert.equal(getExercise("sentadilla-isometrica-pared").pattern, "sentadilla");
assert.deepEqual(getExercise("sentadilla-barra").secondaryMuscles, ["core"]);
assert.deepEqual(getExercise("prensa-piernas").secondaryMuscles, []);
assert.deepEqual(getExercise("sentadilla-smith").secondaryMuscles, ["core"]);
assert.deepEqual(getExercise("zancada-mancuernas").secondaryMuscles, ["core"]);
assert.deepEqual(getExercise("patadas-aleteo").primaryMuscles, ["abdomen", "flexores de cadera"]);
assert.deepEqual(getExercise("patadas-tijera").primaryMuscles, ["abdomen", "flexores de cadera"]);
assert.equal(getExercise("revuelve-olla-balon").loadType, "peso_corporal");
assert.equal(getExercise("sentadilla-pared-balon").loadType, "peso_corporal");
assert.equal(getExercise("step-up-plataforma").loadType, "peso_corporal");
for (const id of [
  "press-inclinado-maquina", "pec-deck-maquina", "curl-biceps-maquina",
  "extension-triceps-maquina", "extension-lumbar-maquina",
  "patada-gluteo-maquina", "abduccion-cadera-maquina",
  "aduccion-cadera-maquina", "crunch-abdominal-maquina",
  "curl-femoral-sentado-maquina", "sentadilla-smith", "press-banca-smith",
  "prensa-piernas", "remo-maquina", "jalon-polea",
  "dominadas-asistidas-maquina", "elevacion-talones-maquina",
]) {
  assert.ok(TRAINING_EXERCISE_IMAGES[id], `Missing source exercise image: ${id}`);
}


for (const preset of Object.values(EQUIPMENT_PRESETS)) {
  const session = buildTrainingSession({ setup: { preset: preset.id }, focus: "cuerpo_completo" });
  assert.ok(session.items.length >= 5, `${preset.id} full-body session must be buildable`);
  for (const item of session.items) {
    assert.ok(item.exercise.equipment.some((eq) => preset.equipment.includes(eq)),
      `${preset.id} session leaked ${item.exercise.id}`);
    assert.ok(item.substitutions.every((id) => getExercise(id).pattern === item.exercise.pattern));
  }
}
assert.ok(substitutionsFor("press-banca-barra", { preset: "peso_corporal" })
  .every((item) => item.equipment.includes("peso_corporal")));

// Prescripción por objetivo coherente con las reglas citadas.
const bench = getExercise("press-banca-barra");
const strength = prescribeExercise(bench, { goal: "fuerza", level: "intermedio" });
assert.ok(strength.sets >= 2 && strength.sets <= 3 && strength.reps[1] <= 6, "strength: 2-3 heavy sets");
assert.ok(strength.ruleIds.includes("training-strength-load"));
const hypertrophy = prescribeExercise(bench, { goal: "hipertrofia", level: "intermedio" });
assert.equal(hypertrophy.sets, 3);
assert.deepEqual([...hypertrophy.reps], [6, 12]);
assert.ok(hypertrophy.rir[0] >= 1 && hypertrophy.rir[1] <= 3);
const beginner = prescribeExercise(bench, { goal: "hipertrofia", level: "principiante" });
assert.equal(beginner.sets, 2, "beginners start with less volume");
const power = prescribeExercise(getExercise("salto-vertical"), { goal: "potencia" });
assert.ok(power.reps[1] <= 5 && power.restSeconds >= 120, "power: few fast reps, full rest");
for (const rx of [strength, hypertrophy, beginner, power]) {
  assert.ok(rx.rules.length === rx.ruleIds.length && rx.rules.every((item) => item.sources.length >= 1),
    "every prescription must carry cited rules");
}

// Peso sugerido: sin historial no se inventa; con historial, doble progresión.
const noHistory = suggestLoad(bench, { records: [], prescription: hypertrophy });
assert.equal(noHistory.loadKg, null);
assert.match(noHistory.message, /No inventamos un peso inicial/);
const record = (sets, profileId = "owner", daysAgo = 2) => ({
  id: `r-${Math.random()}`, kind: "ejercicio", profileId,
  createdAt: new Date(Date.now() - daysAgo * 86400000).toISOString(),
  data: { exerciseSets: [{ exerciseId: bench.id, name: bench.name, sets }] },
});
const topped = suggestLoad(bench, {
  records: [record([{ load: 60, reps: 12, rir: 1 }, { load: 60, reps: 12, rir: 2 }, { load: 60, reps: 12, rir: 1 }])],
  prescription: hypertrophy,
});
assert.equal(topped.status, "subir_carga");
assert.equal(topped.loadKg, 62.5, "minimum increment after topping the rep range");
assert.equal(topped.targetReps, 6);
const mid = suggestLoad(bench, {
  records: [record([{ load: 60, reps: 9, rir: 2 }, { load: 60, reps: 8, rir: 1 }])],
  prescription: hypertrophy,
});
assert.equal(mid.status, "mantener_carga");
assert.equal(mid.loadKg, 60);
assert.equal(mid.targetReps, 10);
const failed = suggestLoad(bench, {
  records: [record([{ load: 60, reps: 4, rir: 0 }])],
  prescription: hypertrophy,
});
assert.equal(failed.status, "bajar_carga");
assert.ok(failed.loadKg < 60);
// Aislamiento: el historial de otro perfil no sugiere peso.
const foreign = suggestLoad(bench, {
  records: [record([{ load: 100, reps: 12, rir: 2 }], "otro-perfil")],
  prescription: hypertrophy, profileId: "owner",
});
assert.equal(foreign.loadKg, null, "another profile's history must not leak");
// Peso corporal: progresa por repeticiones o variante, sin kg inventados.
const pushups = getExercise("flexiones");
const bw = suggestLoad(pushups, {
  records: [{
    id: "bw", kind: "ejercicio", profileId: "owner", createdAt: new Date().toISOString(),
    data: { exerciseSets: [{ exerciseId: "flexiones", name: "Flexiones", sets: [{ load: null, reps: 15, rir: 2 }] }] },
  }],
  prescription: prescribeExercise(pushups, { goal: "salud" }),
});
assert.equal(bw.loadKg, null);
assert.equal(bw.status, "progresar_variante");

// Volumen semanal: directo 1, indirecto 0.5, solo perfil activo y 7 días.
const volume = weeklyMuscleVolume({
  records: [
    record([{ load: 60, reps: 10, rir: 2 }, { load: 60, reps: 10, rir: 2 }, { load: 60, reps: 9, rir: 1 }]),
    record([{ load: 60, reps: 10, rir: 2 }], "otro-perfil"),
    record([{ load: 60, reps: 10, rir: 2 }], "owner", 30),
  ],
  profileId: "owner",
});
assert.equal(volume.recorded.pectoral, 3, "primary muscle counts full sets");
assert.equal(volume.recorded["tríceps"], 1.5, "secondary muscle counts half sets");
assert.ok(volume.ruleIds.includes("training-hypertrophy-volume"));

// Sesión dedicada de Abdomen / CORE: debe estar en el selector y generar
// exclusivamente ejercicios del patrón core con el equipo disponible.
assert.equal(SESSION_FOCUSES.core.label, "Abdomen / CORE");
assert.ok(SESSION_FOCUSES.core.patterns.length >= 3 && SESSION_FOCUSES.core.patterns.every((pattern) => pattern === "core"),
  "core focus must repeat only the core pattern to provide multiple exercises");
const coreSession = buildTrainingSession({
  setup: { preset: "gimnasio" }, focus: "core", goal: "hipertrofia", level: "principiante",
});
assert.ok(coreSession.items.length >= 3, "core session must provide several exercises");
assert.ok(coreSession.items.every((item) => item.exercise.pattern === "core"),
  "core session must not leak exercises from other muscle patterns");

// UI: sesión clara, técnica plegada, por qué con fuente, sin saturar.
const esc = (value) => String(value).replace(/[&<>"']/g, (ch) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
assert.match(trainingTodayMarkup(esc), /Sesión de hoy/);
const todayMarkup = trainingTodayMarkup(esc);
assert.doesNotMatch(todayMarkup, /trainingExerciseSearch/,
  "manual exercise entry is rendered outside the collapsed session accordion");
const appMarkup = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert.match(appMarkup, /Agregar ejercicio manualmente/);
assert.match(appMarkup, /trainingMuscleFilter/);
assert.match(appMarkup, /trainingExercisePicker/);
assert.match(appMarkup, /trainingAddExercise/);
assert.match(appMarkup, /Grupo muscular o articulación/);
const sessionDisclosureAt = appMarkup.indexOf('id="trainingTodayDisclosure"');
const manualPickerAt = appMarkup.indexOf('id="trainingMuscleFilter"');
const routineDisclosureAt = appMarkup.indexOf('id="trainingRoutineBuilder"');
assert.ok(sessionDisclosureAt >= 0 && manualPickerAt > sessionDisclosureAt
  && routineDisclosureAt > manualPickerAt,
  "manual exercise entry with muscle/joint filter must remain visible between the session and routine accordions");
const session = buildTrainingSession({
  setup: { preset: "casa_mancuernas" }, focus: "pierna", goal: "hipertrofia", level: "intermedio",
});
const markup = trainingSessionMarkup(session, esc);
assert.match(markup, /Técnica y errores comunes/);
assert.match(markup, /Por qué/);
assert.match(markup, /data-training-done/);
assert.ok(session.items.every((item) => item.exercise.equipment.some((eq) =>
  EQUIPMENT_PRESETS.casa_mancuernas.equipment.includes(eq))));

console.log(`training-catalog ok: ${EXERCISE_CATALOG.length} ejercicios`);
