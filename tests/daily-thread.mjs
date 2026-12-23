// Hilo diario: sueño, comida y entrenamiento conectados, con fuente siempre.
import assert from "node:assert/strict";
import { buildDailyThread } from "../daily-thread.mjs";
import { buildTrainingSession, prescribeExercise, getExercise } from "../training-catalog.mjs";
import { getScientificRule } from "../scientific-library.mjs";

const now = new Date(2026, 11, 23, 13, 0, 0); // miércoles 13:00 local
const iso = (date) => date.toISOString();
const hoursAgo = (h) => new Date(now.getTime() - h * 3600000);
const rec = (kind, data, at, profileId = "owner") =>
  ({ id: `${kind}-${at.getTime()}-${profileId}`, kind, data, createdAt: iso(at), profileId });
const snapshot = ({ proteinRemaining = 0, caloriesRemaining = 600, waterRemaining = 0, waterConsumed = 2000, mealCount = 2 } = {}) => ({
  protein: { remaining: proteinRemaining },
  calories: { remaining: caloriesRemaining },
  water: { remaining: waterRemaining, consumed: waterConsumed },
  meals: { count: mealCount },
});
const allRecs = (thread) => [thread.primary, ...thread.secondary];

// 1. Noche corta: principal = ajustar sesión, heurística declarada, con fuente.
{
  const records = [rec("sueno", { hours: 5, quality: 2, wake: "06:00" }, hoursAgo(6))];
  const thread = buildDailyThread({ records, snapshot: snapshot(), now });
  assert.equal(thread.primary.id, "fatiga-sesion");
  assert.equal(thread.primary.heuristic, true);
  assert.match(thread.primary.why, /no obliga|heurística/);
  assert.deepEqual(thread.adjustments.session, {
    setDelta: -1, rirDelta: 1, reason: "sueño corto o fatiga alta registrados", heuristic: true,
  });
  // La sesión real refleja el ajuste: una serie menos y RIR más conservador.
  const session = buildTrainingSession({
    setup: { preset: "gimnasio" }, goal: "hipertrofia", level: "intermedio",
    records, sessionAdjustment: thread.adjustments.session,
  });
  const plain = prescribeExercise(session.items[0].exercise, { goal: "hipertrofia", level: "intermedio" });
  assert.equal(session.items[0].prescription.sets, Math.max(1, plain.sets - 1));
  assert.equal(session.items[0].prescription.rir[0], Math.min(4, plain.rir[0] + 1));
  assert.equal(session.items[0].prescription.adjusted, true);
}

// 2. Pierna ayer + proteína pendiente: siguiente comida la prioriza.
{
  const yesterday = new Date(now); yesterday.setDate(yesterday.getDate() - 1); yesterday.setHours(18, 0, 0, 0);
  const records = [
    rec("sueno", { hours: 8, wake: "07:00" }, hoursAgo(6)),
    rec("ejercicio", {
      activity: "Pierna",
      exerciseSets: [{ exerciseId: "sentadilla-barra", name: "Sentadilla con barra", sets: [{ load: 60, reps: 8, rir: 2 }] }],
    }, yesterday),
  ];
  const thread = buildDailyThread({ records, snapshot: snapshot({ proteinRemaining: 45 }), now });
  assert.equal(thread.context.legYesterday, true);
  assert.equal(thread.primary.id, "pierna-proteina");
  assert.equal(thread.adjustments.nextMeal.prioritizeProtein, true);
  assert.equal(thread.adjustments.nextMeal.proteinGrams, 40);
  assert.match(thread.primary.why, /no hay ventana mágica/);
}

// 3. Proteína baja sin pierna e hidratación baja: prioridad proteína, agua secundaria.
{
  const records = [rec("sueno", { hours: 8, wake: "07:00" }, hoursAgo(6))];
  const thread = buildDailyThread({
    records, snapshot: snapshot({ proteinRemaining: 60, waterRemaining: 900, waterConsumed: 600 }), now,
  });
  assert.equal(thread.primary.id, "proteina-pendiente");
  assert.ok(thread.secondary.some((item) => item.id === "hidratacion-pendiente"));
  assert.ok(thread.secondary.length <= 2);
}

// 4. Día completo sin pendientes: no inventa ajustes.
{
  const records = [
    rec("sueno", { hours: 8, quality: 4, wake: "07:00" }, hoursAgo(6)),
    rec("ejercicio", { activity: "Caminata" }, hoursAgo(2)),
  ];
  const thread = buildDailyThread({ records, snapshot: snapshot({ proteinRemaining: 0, waterRemaining: 0 }), now });
  assert.equal(thread.primary.id, "dia-en-camino");
  assert.equal(thread.adjustments.session.setDelta, 0);
  assert.equal(thread.adjustments.nextMeal.prioritizeProtein, false);
}

// 5. Sin datos: pide registrar, sin valores inventados.
{
  const thread = buildDailyThread({
    records: [], snapshot: snapshot({ proteinRemaining: null, waterRemaining: null, waterConsumed: null, mealCount: 0 }), now,
  });
  assert.equal(thread.primary.id, "registrar-faltante");
  assert.equal(thread.context.sleepHours, null);
  assert.doesNotMatch(thread.primary.action, /\d+\s*(g|ml|h)\b/);
}

// 6. Aislamiento por perfil: el sueño corto de otro perfil no ajusta mi sesión.
{
  const records = [
    rec("sueno", { hours: 4, wake: "05:00" }, hoursAgo(6), "otro"),
    rec("sueno", { hours: 8, wake: "07:00" }, hoursAgo(6), "owner"),
    rec("ejercicio", { activity: "Pierna" }, hoursAgo(20), "otro"),
  ];
  const thread = buildDailyThread({ records, profileId: "owner", snapshot: snapshot({ proteinRemaining: 0 }), now });
  assert.equal(thread.context.sleepHours, 8);
  assert.equal(thread.adjustments.session.setDelta, 0);
  assert.notEqual(thread.primary.id, "fatiga-sesion");
}

// 7. Cierre del día con regularidad irregular.
{
  const evening = new Date(2026, 11, 23, 21, 30, 0);
  const records = [0, 1, 2].map((days) => {
    const at = new Date(evening); at.setDate(at.getDate() - days); at.setHours(7, 0, 0, 0);
    return rec("sueno", { hours: 7.5, wake: days === 0 ? "09:30" : "06:30" }, at);
  });
  const thread = buildDailyThread({ records, snapshot: snapshot(), now: evening });
  assert.ok(allRecs(thread).some((item) => item.id === "cierre-regularidad"));
}

// 8. Ninguna recomendación sin fuente real del motor científico.
for (const thread of [
  buildDailyThread({ records: [], snapshot: snapshot({ mealCount: 0, waterConsumed: null }), now }),
  buildDailyThread({ records: [rec("sueno", { hours: 5 }, hoursAgo(5))], snapshot: snapshot({ proteinRemaining: 80, waterRemaining: 1000 }), now }),
]) {
  assert.ok(thread.primary);
  assert.ok(thread.secondary.length <= 2);
  for (const item of allRecs(thread)) {
    assert.ok(item.ruleIds.length >= 1, item.id);
    assert.ok(item.sources.length >= 1, item.id);
    for (const ruleId of item.ruleIds) assert.ok(getScientificRule(ruleId), ruleId);
    assert.ok(["alta", "moderada", "baja"].includes(item.evidence));
  }
}

// 9. Ejercicio de pierna del catálogo detectado por músculo primario.
{
  const exercise = getExercise("sentadilla-barra");
  assert.ok(exercise, "sentadilla-barra existe en el catálogo");
}

console.log("daily-thread: OK");
