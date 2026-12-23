// Contraejemplos de Inicio/entrenamiento: conteos semanales unificados,
// metas stale, estimaciones, sueño, peso, XP futuro, RANK y adherencia.
import test from "node:test";
import assert from "node:assert/strict";
import { buildDailySnapshot, chooseNextAction, summarizeWeeklyTraining } from "../daily-guidance.mjs";
import { buildWeeklyTrainingPlan } from "../wellbeing-orchestrator.mjs";
import { buildNextMealGuidance } from "../next-meal-guidance.mjs";
import { buildHomeExperience } from "../home-experience.mjs";
import { buildGamificationSnapshot } from "../gamification.mjs";
import { buildRankLeaderboard, getRankSeason, sanitizeRankAlias } from "../rank-engine.mjs";
import { buildTrainingProgress } from "../training-progress.mjs";

// Miércoles 2026-12-16 12:00 local; semana lunes 14 – domingo 20.
const now = new Date(2026, 11, 16, 12, 0, 0);
const at = (day, hour = 8) => new Date(2026, 11, day, hour, 0, 0).toISOString();
const agenda = (id, date, status, extra = {}) => ({ id, profileId: "owner", kind: "agenda", createdAt: at(14, 7), data: { type: "Entrenamiento", date, status, ...extra } });

test("semana: plan y chooseNextAction cuentan igual (unión, futuro y pendiente pasado fuera)", () => {
  const records = [
    { id: "ex-mon", profileId: "owner", kind: "ejercicio", createdAt: at(14), data: { duration: 30 } },
    agenda("ag-mon", "2026-12-14", "Realizado"),          // mismo día que el ejercicio: cuenta una vez
    agenda("ag-tue", "2026-12-15", "Realizado"),          // completado
    agenda("ag-fri-done", "2026-12-18", "Realizado"),     // futuro: no cuenta
    agenda("ag-tue-pending", "2026-12-15", "Pendiente"),  // pendiente pasado: ni programado ni completado
    agenda("ag-thu", "2026-12-17", "Confirmado"),         // programado
    agenda("ag-sat", "2026-12-19", "Pendiente"),          // programado
    agenda("ag-fri-cancel", "2026-12-18", "Cancelado")    // cancelado: fuera
  ];
  const plan = buildWeeklyTrainingPlan({ records, assessment: { exercise: { weeklyTargetDays: 4 } }, now });
  assert.equal(plan.completedDays, 2);
  assert.equal(plan.plannedDays, 2);
  assert.equal(plan.targetDays, 4);
  assert.equal(plan.targetSource, "assessment");
  assert.equal(plan.status, "target_met");

  const snapshot = buildDailySnapshot({ records, now });
  assert.equal(snapshot.exercise.daysSince, 2);
  const action = chooseNextAction(snapshot, { records, assessment: { exercise: { weeklyTargetDays: 4 } }, now });
  assert.equal(action.type, "weekly_target_met");
  assert.equal(action.weeklyCount, plan.completedDays + plan.plannedDays);
  assert.equal(action.completedDays, plan.completedDays);
  assert.equal(action.plannedDays, plan.plannedDays);
  assert.equal(action.targetSource, plan.targetSource);
});

test("semana: día local, no slice UTC; ejercicio futuro de hoy no completa", () => {
  const lateLocal = new Date(2026, 11, 15, 23, 30, 0); // martes local
  const summary = summarizeWeeklyTraining({
    records: [
      { id: "late", kind: "ejercicio", createdAt: lateLocal.toISOString(), data: {} },
      { id: "future-today", kind: "ejercicio", createdAt: at(16, 18), data: {} }
    ],
    now
  });
  assert.deepEqual(summary.completedDates, ["2026-12-15"]);
  assert.equal(summary.exerciseToday, false);
});

test("scheduledToday solo si hoy no hay ejercicio", () => {
  const plannedToday = [agenda("today", "2026-12-16", "Pendiente", { time: "18:00" })];
  const plan = buildWeeklyTrainingPlan({ records: plannedToday, now });
  assert.equal(plan.scheduledToday, true);
  assert.equal(plan.plannedDays, 1);
  const action = chooseNextAction(buildDailySnapshot({ records: plannedToday, now }), { records: plannedToday, now });
  assert.equal(action.type, "planned_training");

  const doneToday = [...plannedToday, { id: "ex-today", kind: "ejercicio", createdAt: at(16, 7), data: { duration: 20 } }];
  const planDone = buildWeeklyTrainingPlan({ records: doneToday, now });
  assert.equal(planDone.scheduledToday, false);
  assert.equal(planDone.completedDays, 1);
  assert.equal(planDone.plannedDays, 0, "el día completado no también cuenta como programado");
  const actionDone = chooseNextAction(buildDailySnapshot({ records: doneToday, now }), { records: doneToday, now });
  assert.notEqual(actionDone.type, "planned_training");
  assert.equal(actionDone.type, "rest");
});

test("meta solo desde frequency de rutina: ambos la usan con targetSource routine", () => {
  const records = [
    { id: "routine", profileId: "owner", kind: "rutinas", createdAt: at(1), data: { frequency: 2 } },
    { id: "ex-mon", profileId: "owner", kind: "ejercicio", createdAt: at(14), data: {} },
    agenda("ag-tue", "2026-12-15", "Realizado")
  ];
  const plan = buildWeeklyTrainingPlan({ records, now });
  assert.equal(plan.targetDays, 2);
  assert.equal(plan.targetSource, "routine");
  assert.equal(plan.status, "target_met");
  const action = chooseNextAction(buildDailySnapshot({ records, now }), { records, now });
  assert.equal(action.type, "weekly_target_met");
  assert.equal(action.targetDays, 2);
  assert.equal(action.targetSource, "routine");
});

test("next-meal: meta stale o no usable no da ready aunque la fuente sea confirmed", () => {
  const mealNow = new Date(2026, 11, 18, 13, 0, 0);
  const breakfast = { id: "m1", kind: "nutricion", createdAt: new Date(2026, 11, 18, 8).toISOString(), data: { meal: "Desayuno", calories: 500, protein: 40 } };
  const base = { source: "confirmed-assessment", calories: 2000, protein: 150 };
  assert.equal(buildNextMealGuidance({ records: [breakfast], targets: base, now: mealNow }).status, "ready");
  assert.equal(buildNextMealGuidance({ records: [breakfast], targets: { ...base, status: "stale" }, now: mealNow }).status, "targets_unconfirmed");
  assert.equal(buildNextMealGuidance({ records: [breakfast], targets: { ...base, usable: false }, now: mealNow }).status, "targets_unconfirmed");
  assert.equal(buildNextMealGuidance({ records: [breakfast], targets: { ...base, status: "confirmed", usable: true }, now: mealNow }).status, "ready");
});

test("next-meal y snapshot: bebida endulzada estimada no bloquea ni cuenta como comida", () => {
  const mealNow = new Date(2026, 11, 18, 13, 0, 0);
  const records = [
    { id: "m1", kind: "nutricion", createdAt: new Date(2026, 11, 18, 8).toISOString(), data: { meal: "Desayuno", calories: 500, protein: 40 } },
    { id: "drink", kind: "hidratacion", createdAt: new Date(2026, 11, 18, 10).toISOString(), data: { amount: 355, nutritionEstimate: { status: "calculated", calories: 140, protein: 0, carbs: 35, fat: 0 } } }
  ];
  const guidance = buildNextMealGuidance({ records, targets: { source: "confirmed-assessment", calories: 2000, protein: 150 }, now: mealNow });
  assert.equal(guidance.status, "ready");
  assert.equal(guidance.consumed.calories, 640);
  assert.equal(guidance.mealCount, 1, "la proyección de la bebida no es una comida");
  assert.equal(guidance.estimatedEntries, 1);

  const snapshot = buildDailySnapshot({ records, nutritionTargets: { confirmed: true, target: { calories: 2000, protein: 150 } }, now: mealNow });
  assert.equal(snapshot.meals.count, 1);
  assert.equal(snapshot.estimatedEntries, 1);
  assert.equal(snapshot.meals.estimatedEntries, 1);
  assert.equal(snapshot.calories.estimatedEntries, 1);
  assert.equal(snapshot.calories.includesEstimates, true);
  assert.equal(snapshot.calories.consumed, 640);
  assert.equal(snapshot.calories.remaining, 1360);

  // Sin comida real, la bebida sola no personaliza la siguiente comida.
  assert.equal(buildNextMealGuidance({ records: [records[1]], targets: { source: "confirmed-assessment", calories: 2000, protein: 150 }, now: mealNow }).status, "no_meals");
  // Pero un dato realmente faltante sigue bloqueando.
  const missing = [{ ...records[0], data: { meal: "Desayuno", calories: 500, protein: "" } }, records[1]];
  const blocked = buildNextMealGuidance({ records: missing, targets: { source: "confirmed-assessment", calories: 2000, protein: 150 }, now: mealNow });
  assert.equal(blocked.status, "incomplete_data");
  assert.deepEqual(blocked.missing, ["protein"]);
});

test("snapshot: sueño horas+calidad del mismo registro; horas fuera de 0–24 inválidas", () => {
  const records = [
    { id: "s-old", kind: "sueno", createdAt: at(16, 6), data: { hours: 7, quality: 4 } },
    { id: "s-invalid", kind: "sueno", createdAt: at(16, 9), data: { hours: 30, quality: 1 } }
  ];
  const snapshot = buildDailySnapshot({ records, now });
  assert.equal(snapshot.sleep.hours, 7, "30 h no es un registro reciente válido");
  assert.equal(snapshot.sleep.quality, 4, "la calidad viene del mismo registro que las horas");
  assert.equal(snapshot.sleep.recordedAt, at(16, 6));

  const negative = buildDailySnapshot({ records: [{ id: "s", kind: "sueno", createdAt: at(16, 7), data: { hours: -2, quality: 3 } }], now });
  assert.equal(negative.sleep.hours, null);
  assert.equal(negative.sleep.quality, null);

  const noQuality = buildDailySnapshot({ records: [
    { id: "s1", kind: "sueno", createdAt: at(15, 7), data: { hours: 8, quality: 5 } },
    { id: "s2", kind: "sueno", createdAt: at(16, 7), data: { hours: 6.5 } }
  ], now });
  assert.equal(noQuality.sleep.hours, 6.5);
  assert.equal(noQuality.sleep.quality, null, "no se hereda la calidad de un registro anterior");
});

test("home: peso solo measure peso y sin futuros; última sesión sin futuros; proyección fuera del conteo", () => {
  const records = [
    { id: "waist", kind: "progreso", createdAt: at(16, 9), data: { measure: "Cintura (cm)", value: 80 } },
    { id: "weight-future", kind: "progreso", createdAt: at(17, 9), data: { measure: "Peso (kg)", value: 70 } },
    { id: "weight", kind: "progreso", createdAt: at(15, 9), data: { measure: "Peso (kg)", value: 82.5 } },
    { id: "ex-future", kind: "ejercicio", createdAt: at(20, 9), data: { activity: "Futura" } },
    { id: "ex", kind: "ejercicio", createdAt: at(14, 9), data: { activity: "Caminata" } },
    { id: "meal", kind: "nutricion", createdAt: at(16, 8), data: { meal: "Desayuno" } },
    { id: "drink", kind: "hidratacion", createdAt: at(16, 10), data: { amount: 355 } },
    { id: "projection", kind: "nutricion", source: "hydration-sugar-estimate", createdAt: at(16, 10), data: { calories: 140 } }
  ];
  const model = buildHomeExperience({ snapshot: { exercise: { sessionsToday: 0 }, sleep: { hours: 7, quality: 4, recordedAt: at(16, 6) } }, records, focuses: ["weight", "activity", "sleep"], now });
  const weight = model.metrics.find(m => m.id === "weight");
  assert.equal(weight.value, "82.5 kg");
  const activity = model.metrics.find(m => m.id === "activity");
  assert.match(activity.detail, new RegExp(new Date(at(14, 9)).toLocaleDateString("es-MX").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(model.metrics.find(m => m.id === "sleep").detail, /calidad 4\/5/);
  const nutrition = model.categories.find(c => c.id === "nutrition");
  assert.equal(nutrition.count, 2, "comida + hidratación; la proyección no suma");
  assert.equal(nutrition.countLabel, "registros");
});

test("gamification: futuros (>5 min) e inválidos no dan XP; dedupe se conserva", () => {
  const records = [
    { id: "ok", kind: "nutricion", createdAt: at(16, 8) },
    { id: "ok", kind: "nutricion", createdAt: at(16, 8) },
    { id: "skew", kind: "hidratacion", createdAt: new Date(now.getTime() + 4 * 60000).toISOString() },
    { id: "future", kind: "ejercicio", createdAt: at(17, 8) },
    { id: "invalid", kind: "sueno", createdAt: "no-es-fecha" },
    { id: "future-mission", kind: "checkin", createdAt: at(20, 8) }
  ];
  const snapshot = buildGamificationSnapshot(records, { now });
  assert.equal(snapshot.xp, 13, "8 de comida + 5 de hidratación dentro de tolerancia");
  assert.equal(snapshot.awards.length, 2);
  assert.equal(snapshot.missions.find(m => m.id === "move").done, false);
  assert.equal(snapshot.badges.find(b => b.id === "movement").unlocked, false);
  assert.equal(snapshot.weekActiveDays, 1);
});

test("rank: tier desde XP global, temporada pre-época con clamp y alias reservados", () => {
  const entries = [
    { uid: "u1", alias: "ALFA_01", xp: 9500, weeklyXp: 20, seasonXp: 40 },
    { uid: "u2", alias: "BETA_02", xp: 300, weeklyXp: 80, seasonXp: 90 }
  ];
  const weekly = buildRankLeaderboard(entries, { period: "weekly" });
  assert.equal(weekly[0].alias, "BETA_02");
  assert.equal(weekly[0].tier, "Bronze");
  assert.equal(weekly[1].alias, "ALFA_01");
  assert.equal(weekly[1].xp, 20);
  assert.equal(weekly[1].tier, "Legend", "el tier no baja por el XP del periodo");
  assert.equal(buildRankLeaderboard(entries, { period: "season" })[1].tier, "Legend");

  const preEpoch = getRankSeason(new Date("2025-06-01T12:00:00Z"));
  assert.equal(preEpoch.id, "season-1");
  assert.equal(preEpoch.number, 1);
  assert.ok(preEpoch.daysRemaining >= 1 && preEpoch.daysRemaining <= 28);
  assert.equal(getRankSeason(new Date("2026-01-05T12:00:00Z")).id, "season-1");

  for (const alias of ["admin", "Admin", "ADMIN", "a_d_m_i_n", "admin-1", "NIUMI", "soporte", "Soporte_2", "moderador"]) {
    assert.equal(sanitizeRankAlias(alias).valid, false, alias);
    assert.equal(sanitizeRankAlias(alias).reason, "reserved", alias);
  }
  assert.equal(sanitizeRankAlias("administrador_1").valid, true);
  assert.equal(sanitizeRankAlias("ALFA_01").valid, true);
  // Un alias reservado tampoco entra a la tabla.
  assert.equal(buildRankLeaderboard([{ uid: "x", alias: "admin", xp: 9999 }]).length, 0);
});

test("training-progress: mismas series para comparar carga; volumen aparte si caen las series", () => {
  const session = (id, day, sets, reps, load) => ({ id, profileId: "owner", kind: "ejercicio", createdAt: at(day, 10), data: { exercises: [{ name: "Press", sets, reps, load }] } });
  // 4×8 @50 (volumen 1600) → 2×8 @60 (volumen 960): carga +20%, volumen −40%.
  const fewerSets = buildTrainingProgress({ records: [session("a", 1, 4, "8", 50), session("b", 8, 2, "8", 60)], now, exerciseName: "press" });
  assert.equal(fewerSets.comparison.status, "different_sets");
  assert.equal(fewerSets.comparison.change, null);
  assert.equal(fewerSets.comparison.changePercent, null, "nunca «+20%» si el volumen cae");
  assert.equal(fewerSets.comparison.volumeChange, -640);
  assert.equal(fewerSets.comparison.volumeChangePercent, -40);

  const sameSets = buildTrainingProgress({ records: [session("a", 1, 3, "8", 50), session("b", 8, 3, "8", 55)], now, exerciseName: "press" });
  assert.equal(sameSets.comparison.status, "comparable");
  assert.equal(sameSets.comparison.change, 5);
  assert.equal(sameSets.comparison.changePercent, 10);
  assert.equal(sameSets.comparison.volumeChange, 120);
});

test("training-progress: adherencia solo sesiones vencidas, no futuras", () => {
  const records = [
    agenda("done-past", "2026-12-14", "Realizado"),
    agenda("pending-past", "2026-12-15", "Pendiente"),
    agenda("done-today", "2026-12-16", "Realizado"),
    agenda("done-future", "2026-12-18", "Realizado"),
    agenda("pending-future", "2026-12-19", "Confirmado"),
    agenda("cancelled-past", "2026-12-14", "Cancelado")
  ];
  const progress = buildTrainingProgress({ records, now });
  assert.equal(progress.agenda.completed, 2, "el Realizado futuro no cuenta");
  assert.equal(progress.agenda.adherence.dueSessions, 3);
  assert.equal(progress.agenda.adherence.completed, 2);
  assert.equal(progress.agenda.adherence.pending, 1);
  assert.equal(progress.agenda.adherence.rate, 2 / 3);
  assert.equal(progress.agenda.upcomingScheduled, 1);
});
