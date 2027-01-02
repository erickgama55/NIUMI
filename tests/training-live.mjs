import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  adjustTimer, buildLiveSequence, createLiveTimer, currentLiveStep,
  elapsedWorkSeconds, formatClock, isTimerFinished, liveTimerStorageKey,
  nextPendingStep, parseLiveTimer, pauseTimer, remainingSeconds,
  restSecondsForPrescription, resumeTimer, serializeLiveTimer,
  supersetPartner, timerProgressFraction, toggleSuperset,
} from "../training-live.mjs";
import {
  getExercise, prescribeExercise, suggestLoad, weeklyMuscleVolume,
  buildTrainingSession, EXERCISE_CATALOG, CAPACITY_LABELS,
} from "../training-catalog.mjs";
import { buildMuscleMap } from "../muscle-map.mjs";
import { rirExplainerMarkup, trainingSessionMarkup, trainingTodayMarkup } from "../training-ui.mjs";

const esc = (value) => String(value).replace(/[&<>"']/g, (ch) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const T0 = Date.parse("2026-12-23T12:00:00.000Z");

// Duración por objetivo desde la prescripción, acotada a la regla citada
// training-rest (61–180 s).
const benchStrength = prescribeExercise(getExercise("press-banca-barra"),
  { goal: "fuerza", level: "intermedio" });
assert.equal(restSecondsForPrescription(benchStrength), 180,
  "strength compound rests 180s");
const curlHypertrophy = prescribeExercise(getExercise("curl-mancuernas"),
  { goal: "hipertrofia", level: "intermedio" });
assert.equal(restSecondsForPrescription(curlHypertrophy), 90,
  "hypertrophy isolation rests 90s");
assert.equal(restSecondsForPrescription({ restSeconds: 30 }), 61, "clamped to rule floor");
assert.equal(restSecondsForPrescription({ restSeconds: 300 }), 180, "clamped to rule ceiling");
assert.equal(restSecondsForPrescription({}), 90, "missing rest falls back to 90s");
assert.equal(formatClock(90), "1:30");
assert.equal(formatClock(5), "0:05");
assert.equal(formatClock(180), "3:00");
assert.equal(formatClock(0), "0:00");

// Recálculo tras segundo plano: sin ticks intermedios, consultar en t+70 s
// da el restante correcto porque se deriva de endsAt.
const rest = createLiveTimer({
  kind: "rest", durationSeconds: 90, now: T0, profileId: "owner",
  label: "Descanso", nextLabel: "Press de banca con barra · serie 2",
  suggestionText: "60 kg totales sugeridos · objetivo 10 reps",
});
assert.equal(remainingSeconds(rest, T0), 90);
assert.equal(remainingSeconds(rest, T0 + 70_000), 20,
  "background recalculation must not depend on ticks");
assert.equal(isTimerFinished(rest, T0 + 89_000), false);
assert.equal(isTimerFinished(rest, T0 + 90_000), true);
assert.equal(remainingSeconds(rest, T0 + 600_000), 0, "never below zero");

// Ajustar ±15 s, sin bajar de 0.
assert.equal(remainingSeconds(adjustTimer(rest, 15, T0), T0), 105);
assert.equal(remainingSeconds(adjustTimer(rest, -15, T0), T0), 75);
assert.equal(remainingSeconds(adjustTimer(rest, -999, T0), T0), 0,
  "adjusting down never goes below zero");

// Pausa/reanuda: el tiempo en pausa no consume el descanso.
const paused = pauseTimer(rest, T0 + 10_000);
assert.equal(remainingSeconds(paused, T0 + 10_000), 80);
assert.equal(remainingSeconds(paused, T0 + 3_600_000), 80,
  "paused timer ignores wall-clock time");
assert.equal(isTimerFinished(paused, T0 + 3_600_000), false);
const resumed = resumeTimer(paused, T0 + 3_600_000);
assert.equal(remainingSeconds(resumed, T0 + 3_600_000 + 30_000), 50);
assert.equal(remainingSeconds(adjustTimer(paused, 15, T0), T0), 95,
  "adjusting while paused moves the stored remainder");

// Trabajo isométrico: segundos reales sin contar pausas, acotados a lo
// planificado (bloquear el teléfono de más no inventa segundos).
const work = createLiveTimer({
  kind: "work", durationSeconds: 30, now: T0, profileId: "owner",
  label: "Trabajo · Plancha · serie 1", sourceKey: "5:0", slot: 5, setIndex: 0,
});
assert.equal(elapsedWorkSeconds(work, T0 + 12_000), 12);
assert.equal(elapsedWorkSeconds(work, T0 + 600_000), 30, "capped at planned seconds");
const workPaused = resumeTimer(pauseTimer(work, T0 + 10_000), T0 + 70_000);
assert.equal(elapsedWorkSeconds(workPaused, T0 + 80_000), 20,
  "paused time does not count as held seconds");

// Superseries: pares disjuntos, reasignación y desagrupar.
assert.deepEqual(toggleSuperset([], 0, 1), [[0, 1]]);
assert.deepEqual(toggleSuperset([[0, 1]], 0, 1), [], "toggling the same pair ungroups");
assert.deepEqual(toggleSuperset([[0, 1]], 1, 2), [[1, 2]],
  "a slot in another pair is reassigned, pairs stay disjoint");
assert.deepEqual(toggleSuperset([[0, 1], [2, 3]], 1, 2), [[1, 2]],
  "reassigning dissolves both previous pairs");
assert.equal(supersetPartner([[0, 1]], 1), 0);
assert.equal(supersetPartner([[0, 1]], 2), null);

// Secuencia viva: A1, B1, descanso, A2, B2… con el descanso mayor del par
// solo al completar la ronda; luego el resto secuencial; último paso sin
// descanso.
const items = [
  { prescription: { sets: 3, restSeconds: 90 } },
  { prescription: { sets: 3, restSeconds: 120 } },
  { prescription: { sets: 2, restSeconds: 90 } },
];
const supersetSequence = buildLiveSequence(items, [[0, 1]]);
assert.deepEqual(supersetSequence.map((step) => step.key),
  ["0:0", "1:0", "0:1", "1:1", "0:2", "1:2", "2:0", "2:1"],
  "superset alternates A/B per round");
assert.deepEqual(supersetSequence.map((step) => step.restAfterSeconds),
  [0, 120, 0, 120, 0, 120, 90, 0],
  "rest only after each round (max of the pair); last step rests 0");
const plainSequence = buildLiveSequence(items, toggleSuperset([[0, 1]], 0, 1));
assert.deepEqual(plainSequence.map((step) => step.key),
  ["0:0", "0:1", "0:2", "1:0", "1:1", "1:2", "2:0", "2:1"],
  "ungrouped sequence is sequential per exercise");
assert.deepEqual(plainSequence.map((step) => step.restAfterSeconds),
  [90, 90, 90, 120, 120, 120, 90, 0]);
assert.equal(nextPendingStep(supersetSequence, new Set(["0:0"])).key, "1:0",
  "next pending inside a superset round is the partner set");
assert.equal(nextPendingStep(supersetSequence,
  supersetSequence.map((step) => step.key)), null, "all done means no next step");

// Serie actual grande: se deriva de la secuencia y en superserie alterna.
const current0 = currentLiveStep(items, [[0, 1]], []);
assert.equal(current0.key, "0:0");
assert.equal(current0.position, 1);
assert.equal(current0.totalSteps, 8);
assert.equal(current0.totalSets, 3);
assert.equal(current0.partnerSlot, 1);
assert.equal(currentLiveStep(items, [[0, 1]], ["0:0"]).key, "1:0",
  "current set inside a superset round is the partner exercise");
assert.equal(currentLiveStep(items, [[0, 1]], ["0:0", "1:0"]).key, "0:1",
  "after the round, current set returns to A set 2");
assert.equal(currentLiveStep(items, [], plainSequence.map((step) => step.key)), null,
  "no pending set means no current set");

// Anillo de descanso: fracción restante desde endsAt, sin ticks.
assert.equal(timerProgressFraction(rest, T0), 1, "ring starts full");
assert.equal(timerProgressFraction(rest, T0 + 45_000), 0.5, "ring is half at half time");
assert.equal(timerProgressFraction(rest, T0 + 90_000), 0, "ring empties at the end");
assert.equal(timerProgressFraction(rest, T0 + 600_000), 0, "ring never goes negative");
assert.equal(timerProgressFraction(paused, T0 + 3_600_000), 80 / 90,
  "paused ring keeps the stored remainder");
assert.equal(timerProgressFraction(null, T0), 0);
assert.equal(timerProgressFraction(createLiveTimer({ durationSeconds: 0, now: T0 }), T0), 0,
  "zero duration ring is empty, never NaN");

// Isométricos en el catálogo: medida, rangos por nivel y ejercicios nuevos.
const plank = getExercise("plancha");

// Capacidades: estabilidad y control motor se distinguen de fuerza dinámica;
// equilibrio es una capacidad secundaria visible y debe tener etiqueta.
assert.equal(CAPACITY_LABELS.equilibrio, "Equilibrio");
for (const [id, capacity] of [
  ["plancha", "estabilidad"],
  ["pallof-banda", "estabilidad"],
  ["v-sit-modificado", "estabilidad"],
  ["dead-bug", "control_motor"],
  ["bird-dog", "control_motor"],
  ["crunch-polea", "fuerza"],
  ["sentadilla-cossack", "movilidad"],
  ["sentadilla-isometrica-pared", "resistencia_muscular"],
]) {
  assert.equal(getExercise(id)?.primaryCapacity, capacity, id+" capacity");
}
assert.ok(!getExercise("crunch-polea")?.secondaryCapacities.includes("estabilidad"),
  "dynamic loaded crunches must not inherit stability as a blanket secondary capacity");
assert.ok(!getExercise("rotacion-torso-maquina")?.secondaryCapacities.includes("estabilidad"),
  "dynamic trunk rotation must not inherit stability as a blanket secondary capacity");
assert.ok(EXERCISE_CATALOG.filter((exercise) => exercise.pattern === "unilateral_pierna")
  .every((exercise) => exercise.secondaryCapacities.includes("equilibrio")),
  "unilateral leg exercises expose balance as a secondary capacity");
assert.equal(plank.measure, "seconds");
assert.equal(getExercise("press-banca-barra").measure, "reps");
for (const id of ["plancha-lateral", "sentadilla-isometrica-pared"]) {
  const exercise = getExercise(id);
  assert.ok(exercise, `${id} must exist`);
  assert.equal(exercise.measure, "seconds", `${id} is isometric`);
  assert.equal(exercise.loadType, "peso_corporal", `${id} is bodyweight`);
  assert.ok(exercise.technique.length >= 3 && exercise.commonMistakes.length >= 1,
    `${id} carries technique and common mistakes`);
}
assert.deepEqual([...prescribeExercise(plank, { goal: "salud", level: "principiante" }).seconds],
  [15, 30]);
assert.deepEqual([...prescribeExercise(plank, { goal: "salud", level: "intermedio" }).seconds],
  [20, 45]);
assert.deepEqual([...prescribeExercise(plank, { goal: "salud", level: "avanzado" }).seconds],
  [30, 60]);
assert.ok(prescribeExercise(plank, { goal: "salud" }).ruleIds.includes("training-rest"));

// Sugerencia isométrica: sin historial piso del rango sin inventar; con
// historial +5 s declarados; en el techo, variante más difícil.
const plankRx = prescribeExercise(plank, { goal: "salud", level: "intermedio" });
const plankRecord = (seconds, profileId = "owner") => ({
  id: `plank-${seconds}-${profileId}`, kind: "ejercicio", profileId,
  createdAt: new Date().toISOString(),
  data: {
    exerciseSets: [{
      exerciseId: "plancha", name: "Plancha",
      sets: seconds.map((value) => ({ load: null, reps: null, seconds: value, rir: 2 })),
    }],
  },
});
const noHistory = suggestLoad(plank, { records: [], prescription: plankRx });
assert.equal(noHistory.targetSeconds, 20, "no history starts at the range floor");
assert.equal(noHistory.targetReps, null);
assert.equal(noHistory.loadKg, null);
const progressed = suggestLoad(plank, {
  records: [plankRecord([30, 28])], prescription: plankRx,
});
assert.equal(progressed.targetSeconds, 35, "saved seconds progress by +5");
assert.equal(progressed.targetReps, null);
assert.match(progressed.message, /Heurística práctica declarada: suma 5 s/);
const topped = suggestLoad(plank, {
  records: [plankRecord([45])], prescription: plankRx,
});
assert.equal(topped.status, "progresar_variante");
assert.equal(topped.targetSeconds, 45);
assert.match(topped.message, /variante más difícil/);
// Aislamiento: los segundos de otro perfil no sugieren nada.
const foreign = suggestLoad(plank, {
  records: [plankRecord([44], "otro-perfil")], prescription: plankRx, profileId: "owner",
});
assert.equal(foreign.status, "sin_historial", "another profile's seconds must not leak");
assert.equal(foreign.targetSeconds, 20);

// La serie isométrica cuenta en volumen semanal y en el mapa muscular.
const volume = weeklyMuscleVolume({ records: [plankRecord([30, 30, 25])], profileId: "owner" });
assert.equal(volume.recorded.core, 3, "isometric sets count in weekly volume");
const map = buildMuscleMap({ records: [plankRecord([30, 30, 25])], profileId: "owner" });
assert.equal(map.groups.find((group) => group.id === "core").sets, 3,
  "isometric sets count in the muscle map");
assert.equal(map.empty, false);

// Persistencia por perfil: la clave lleva el perfil y parse rechaza el
// temporizador de otra persona.
assert.match(liveTimerStorageKey("owner"), /owner/);
assert.notEqual(liveTimerStorageKey("owner"), liveTimerStorageKey("otro-perfil"));
const serialized = serializeLiveTimer(rest);
assert.equal(parseLiveTimer(serialized, "owner").endsAt, rest.endsAt);
assert.equal(parseLiveTimer(serialized, "otro-perfil"), null,
  "another profile's timer is rejected, never shown");
assert.equal(parseLiveTimer("no-json", "owner"), null);
assert.equal(parseLiveTimer(null, "owner"), null);

// Markup accesible y nota honesta de iPhone, sin prometer pantalla bloqueada.
const todayMarkup = trainingTodayMarkup(esc);
assert.match(todayMarkup, /id="trainingLiveHost"[^>]*aria-live="polite"/,
  "live host announces timer changes");
assert.match(todayMarkup, /id="trainingCurrentHost"/,
  "big current set has its own host above the timer");
assert.match(todayMarkup, /en iPhone el aviso suena\/vibra con la app abierta/i);
assert.match(todayMarkup, /no hay aviso en pantalla bloqueada/,
  "the note must not promise a lock-screen alert");
assert.match(todayMarkup, /al volver el tiempo restante estará correcto/);

// RIR explicado en lenguaje llano al inicio de la sección, antes de los
// selectores y de la serie actual: un principiante no conoce la sigla.
const rirAt = todayMarkup.indexOf("training-rir-explainer");
assert.ok(rirAt > -1 && rirAt < todayMarkup.indexOf('id="trainingPreset"'),
  "RIR explainer sits at the start of the section, before the setup");
assert.ok(rirAt < todayMarkup.indexOf('id="trainingCurrentHost"'),
  "RIR explainer comes before the current set");
assert.match(todayMarkup, /RIR = repeticiones que te quedaban en reserva/);
assert.match(todayMarkup, /RIR 3 = podías hacer 3 más con buena técnica/);
assert.match(todayMarkup, /RIR 0 = no salía ni una más/);
assert.match(todayMarkup, /No necesitas llegar al fallo/);
assert.match(todayMarkup, /<summary>¿Qué es RIR\?<\/summary>/,
  "scale and source are folded behind ¿Qué es RIR?");
for (const scaleLine of [/RIR 0<\/b> — al fallo/, /RIR 1<\/b> — muy duro/,
  /RIR 2<\/b> — duro/, /RIR 3<\/b> — moderado/, /RIR 4 o más<\/b> — fácil/]) {
  assert.match(todayMarkup, scaleLine, `RIR scale line ${scaleLine}`);
}
assert.match(todayMarkup, /Esfuerzo: cerca del fallo, sin obligación de fallar/,
  "explainer carries the scientific rule with its source");
assert.match(rirExplainerMarkup(esc), /training-rir-scale/);

const bodyweightSession = buildTrainingSession({
  setup: { preset: "peso_corporal" }, focus: "cuerpo_completo",
  goal: "salud", level: "intermedio",
});
assert.ok(bodyweightSession.items.some((item) => item.exercise.id === "plancha"),
  "bodyweight full-body session includes the plank");
const sessionMarkup = trainingSessionMarkup(bodyweightSession, esc);
assert.match(sessionMarkup, /Segundos <input[^>]*data-training-seconds/,
  "isometric rows ask for seconds, not reps");
assert.match(sessionMarkup, /data-training-live-start[^>]*>Iniciar</,
  "isometric rows can start the work timer");
assert.match(sessionMarkup, /data-training-superset[^>]*>Superserie con el siguiente</,
  "cards offer grouping with the next exercise");
assert.match(sessionMarkup, /data-training-superset-badge[^>]*hidden>Superserie</,
  "superset badge exists and starts hidden");
// Etiquetas comprensibles: ningún RIR a secas sin explicación en filas ni
// tarjetas; la sigla se conserva entre paréntesis para quien la conoce.
assert.match(sessionMarkup, /Te quedaban \(RIR\) <input[^>]*data-training-rir/,
  "set rows label RIR in plain words");
assert.match(sessionMarkup, /aria-label="Repeticiones que te quedaban en reserva \(RIR\)/,
  "RIR input aria-label explains the acronym");
assert.match(sessionMarkup, /deja \d–\d en reserva \(RIR \d–\d\)/,
  "exercise card states effort in plain words");
assert.doesNotMatch(sessionMarkup, /esfuerzo RIR \d/,
  "no unexplained esfuerzo RIR remains on cards");

// El temporizador visible lleva role=timer con segundos en el aria-label, y
// el aviso usa AudioContext + vibración tras gesto; recalcula al volver.
const uiSource = readFileSync(new URL("../training-ui.mjs", import.meta.url), "utf8");
assert.match(uiSource, /role="timer"/);
assert.match(uiSource, /aria-live="off" data-live-clock/,
  "clock does not announce every second");
assert.match(uiSource, /training-live-ring-progress/);
assert.match(uiSource, /data-live-ring/);
assert.match(uiSource, /timerProgressFraction\(liveTimer, Date\.now\(\)\)/,
  "ring fraction derives from the timer, not ticks");
assert.match(uiSource, /Serie actual/);
assert.match(uiSource, /Siguiente serie/);
assert.match(uiSource, /Marcar serie hecha/);
assert.match(uiSource, /deja \$\{esc\(rirValue\)\} en reserva \(RIR \$\{esc\(rirValue\)\}\)/,
  "current set summary says deja N en reserva");
assert.match(uiSource, /stepper\("rir", "Te quedaban \(RIR\)", 1\)/,
  "current set stepper label explains RIR");
assert.match(uiSource, /data-current-adjust/);
assert.match(uiSource, /training-live-finished/,
  "finished state is distinct beyond color");
assert.match(uiSource, /aria-label="Quedan \$\{remaining\} segundos/);
assert.match(uiSource, /visibilitychange/);
assert.match(uiSource, /navigator\.vibrate/);
assert.match(uiSource, /AudioContext/);
assert.match(uiSource, /Sin descanso: sigue con/);
assert.match(uiSource, /supersetWith/);
assert.match(uiSource, /seconds, rir|seconds,rir|\{ load: null, reps: null, seconds, rir \}/,
  "isometric sets save seconds with reps null");

// app.js mapea las series isométricas a "30s" en el string de reps.
const appSource = readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert.match(appSource, /set\.seconds!=null\?set\.seconds\+"s":set\.reps/,
  "app.js writes isometric sets as seconds strings");

// Precache offline incluye el módulo nuevo y la caché subió de versión.
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
assert.match(sw, /\/training-live\.mjs/, "service worker must precache training-live");
assert.doesNotMatch(sw, /niumi-shell-v3\.3\.41-/, "cache version must be bumped");
const polishCss = readFileSync(new URL("../ui-polish.css", import.meta.url), "utf8");
assert.match(polishCss, /\.training-current-name\{[^}]*clamp\(28px/,
  "current exercise name is arm-length readable");
assert.match(polishCss, /\.training-current-done\{[^}]*min-height:64px/,
  "done control is thumb sized");
assert.match(polishCss, /\.training-live-big \.training-live-actions button\{min-height:60px/,
  "timer controls are thumb sized");
assert.match(polishCss, /@media\(prefers-reduced-motion:reduce\)\{[\s\S]*\.training-live-ring-progress\{transition:none\}/,
  "ring respects reduced motion");

// Variantes de alta demanda de estabilidad y control dinámico no deben
// quedar en nivel intermedio por el valor predeterminado del catálogo.
for (const id of ["sentadilla-bosu", "trx-v-sit", "elevacion-piernas-trx"]) {
  assert.equal(getExercise(id)?.difficulty, 3, `${id} requires advanced control/stability`);
}
assert.equal(getExercise("sentadilla-goblet")?.difficulty, 1,
  "goblet squat remains an accessible beginner option");
assert.equal(getExercise("press-pecho-maquina")?.difficulty, 1,
  "supported machine press remains beginner-friendly");

console.log("training-live ok");
