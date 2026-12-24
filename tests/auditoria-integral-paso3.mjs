import assert from "node:assert/strict";
import { buildDailyReview } from "../daily-review.mjs";
import { buildWellbeingTrends } from "../wellbeing-trends.mjs";
import { buildDailySnapshot, buildProgressSummary } from "../daily-guidance.mjs";
import { buildHomeExperience } from "../home-experience.mjs";
import { buildProgressTrend } from "../wellbeing-orchestrator.mjs";
import { buildTrainingProgress } from "../training-progress.mjs";
import { buildTrainingRecoveryInsights } from "../training-recovery-insights.mjs";
import { summarizeHydrationRecords } from "../hydration-summary.mjs";
import { selectDailyNutritionRecords } from "../food-flow-engine.mjs";
import { buildMuscleMap } from "../muscle-map.mjs";
import { buildFourWeekComparison } from "../four-week-comparison.mjs";
import { matchMealInventory, remainingTargets, rankMealOptions } from "../smart-meals.mjs";
import { calculateRecipeTotals, auditWeeklyInventory, analyzeRecipeAvailability, scaleFood } from "../recipe-engine.mjs";
import { buildWeeklyFoodSummary } from "../weekly-food-summary.mjs";
import { materializeWeeklyTrainingAgendaDraft } from "../weekly-training-agenda.mjs";
import { attachRoutineToAgendaEntry } from "../agenda-routine-link.mjs";

// Paso 3 (nuevo plan): auditoría integral de datos con contraejemplos
// ejecutables. Cada bloque reproduce un fallo real contra main post-#239 y
// fija el comportamiento corregido. Solo datos ficticios.
const now = new Date(2026, 11, 23, 12, 0, 0);
const R = (id, kind, profileId, data, createdAt = "2026-12-23T08:00:00") =>
  ({ id, kind, profileId, data, createdAt });

// --- Contaminación entre perfiles vía dedupe: el mismo id en otro perfil
// (restauración/importación) no borra el registro propio, en ningún módulo.
const mixedMeal = [
  R("dup", "nutricion", "paty-ficticia", { meal: "Desayuno", calories: 999, protein: 99 }),
  R("dup", "nutricion", "erick-ficticio", { meal: "Desayuno", calories: 500, protein: 30 }),
];
assert.equal(buildDailyReview({ records: mixedMeal, profileId: "erick-ficticio", date: now, now }).nutrition.caloriesKnown, 500);
assert.equal(buildDailyReview({ records: mixedMeal, profileId: "paty-ficticia", date: now, now }).nutrition.caloriesKnown, 999);
assert.equal(buildWellbeingTrends({ records: mixedMeal, profileId: "erick-ficticio", now }).metrics[0].currentCount, 1);
assert.equal(selectDailyNutritionRecords(mixedMeal, { profileId: "erick-ficticio", now }).length, 1);
const mixedWater = [
  R("dup", "hidratacion", "paty-ficticia", { drink: "Agua", amount: 999 }),
  R("dup", "hidratacion", "erick-ficticio", { drink: "Agua", amount: 250 }),
];
assert.equal(summarizeHydrationRecords(mixedWater, { profileId: "erick-ficticio", now }).totalMl, 250);
const mixedSession = [
  R("dup", "ejercicio", "paty-ficticia", { exercises: [{ name: "Sentadilla", sets: 3, reps: "10", load: 40 }], exerciseSets: [{ exerciseId: "sentadilla-barra", name: "Sentadilla con barra", sets: [{ reps: 10 }] }] }),
  R("dup", "ejercicio", "erick-ficticio", { exercises: [{ name: "Sentadilla", sets: 3, reps: "10", load: 60 }], exerciseSets: [{ exerciseId: "sentadilla-barra", name: "Sentadilla con barra", sets: [{ reps: 10 }, { reps: 10 }] }] }),
];
assert.equal(buildMuscleMap({ records: mixedSession, profileId: "erick-ficticio", now }).sessions, 1);
assert.equal(buildFourWeekComparison({ records: mixedSession, profileId: "erick-ficticio", now }).training.sessions.currentN, 1);

// --- Duplicados de sync (mismo id, mismo perfil) cuentan una vez.
const session = R("s1", "ejercicio", "erick-ficticio",
  { exercises: [{ name: "Sentadilla", sets: 3, reps: "10", load: 60 }] });
const training = buildTrainingProgress({ records: [session, session], profileId: "erick-ficticio", now });
assert.equal(training.period.sessions, 1);
assert.equal(training.period.volume, 1800);
const agendaDup = R("ag1", "agenda", "erick-ficticio",
  { type: "Entrenamiento", date: "2026-12-22", status: "Realizado" });
assert.equal(buildTrainingProgress({ records: [agendaDup, agendaDup], profileId: "erick-ficticio", now }).agenda.adherence.dueSessions, 1);
const badRecovery = R("r1", "recuperacion", "erick-ficticio",
  { fatigue: 9, soreness: 9, stress: 9, recovery: 1 });
assert.equal(buildTrainingRecoveryInsights({ records: [badRecovery, badRecovery], profileId: "erick-ficticio", now }).status,
  "single_recent_signal", "un registro duplicado no crea señales repetidas");
const snapshot = buildDailySnapshot({
  records: [R("w1", "hidratacion", "erick-ficticio", { amount: 500 }),
            R("w1", "hidratacion", "erick-ficticio", { amount: 500 }),
            session, session],
  waterGoal: 2000, now,
});
assert.equal(snapshot.water.consumed, 500);
assert.equal(snapshot.exercise.sessionsToday, 1);
const home = buildHomeExperience({ records: [session, session], profileId: "erick-ficticio", now });
assert.equal(home.totalRecords, 1);

// --- Entrenamiento: valores imposibles no son volumen/series.
const impossible = R("s2", "ejercicio", "erick-ficticio", { exercises: [
  { name: "Sentadilla", sets: -3, reps: "10", load: -60 },
  { name: "Press", sets: true, reps: "2.5", load: true },
]});
const impossibleProgress = buildTrainingProgress({ records: [impossible], profileId: "erick-ficticio", now, exerciseName: "Sentadilla" });
assert.equal(impossibleProgress.period.sets, 0);
assert.equal(impossibleProgress.period.volume, null);
assert.equal(impossibleProgress.bestLoad, null);

// --- Peso corporal: «peso muerto» no es peso corporal y lb se convierte,
// con el mismo criterio en Inicio, progreso, tendencias y comparativa.
const weights = [
  R("w1", "progreso", "erick-ficticio", { measure: "Peso corporal (kg)", value: 80 }, "2026-12-20T08:00:00"),
  R("w2", "progreso", "erick-ficticio", { measure: "Peso muerto (kg)", value: 140 }, "2026-12-22T08:00:00"),
];
assert.equal(buildWellbeingTrends({ records: weights, profileId: "erick-ficticio", now }).weight.currentCount, 1);
assert.equal(buildProgressSummary(weights, { now }).status, "insufficient_data");
assert.equal(buildHomeExperience({ records: weights, profileId: "erick-ficticio", now })
  .metrics.find(m => m.id === "weight").value, "80 kg");
const pounds = [R("w3", "progreso", "erick-ficticio", { measure: "Peso (lb)", value: 176 }, "2026-12-22T08:00:00")];
assert.equal(buildHomeExperience({ records: pounds, profileId: "erick-ficticio", now })
  .metrics.find(m => m.id === "weight").value, "79.8 kg");
const trendRows = [0, 7, 14].map((days, i) => R(`tw${i}`, "progreso", "erick-ficticio",
  { measure: "Peso (kg)", value: 82 - i }, `2026-12-${String(23 - days).padStart(2, "0")}T08:00:00`));
trendRows.push(R("twx", "progreso", "erick-ficticio", { measure: "Peso muerto (kg)", value: 160 }, "2026-12-23T09:00:00"));
assert.equal(buildProgressTrend(trendRows, { now }).count, 3);
assert.equal(buildProgressTrend(trendRows, { now }).last.value, 82);

// --- Inventario: cantidad 0 o existencia futura no es ingrediente presente.
assert.equal(matchMealInventory({ ingredients: ["2 huevos"] },
  [{ product: "Huevo", status: "Disponible", quantity: 0, unit: "pieza" }]).matchedCount, 0);
assert.equal(matchMealInventory({ ingredients: ["2 huevos"] },
  [{ createdAt: "2027-06-01T00:00:00", data: { product: "Huevo", status: "Disponible", quantity: 12, expiry: "2027-12-01" } }]).matchedCount, 0);
assert.equal(matchMealInventory({ ingredients: ["2 huevos"] },
  [{ product: "Huevo", status: "Disponible", quantity: 12, unit: "pieza" }]).matchedCount, 1);

// --- Restantes y alergias: consumo negativo no infla; alergia como texto
// (config heredada) bloquea igual que como lista; costo negativo no manda.
assert.equal(remainingTargets({ calories: 2000 }, { calories: -500 }).calories, null);
assert.ok(!rankMealOptions("Cena", { calories: 500, protein: 30 }, Infinity, "", {}, { allergies: "huevo" })
  .some(m => /huevo/i.test(m.name + m.ingredients.join(" "))));
const negativeCost = rankMealOptions("Cena", { calories: 500, protein: 30 }, 10, "", { d01: -100 });
assert.ok(negativeCost.every(m => m.cost >= 0));

// --- Recetas: porciones fraccionarias dividen; negativas no inventan.
assert.equal(calculateRecipeTotals(
  [{ grams: 100, calories: 200, protein: 20, carbs: 10, fat: 5, cost: 10 }], 0.5).perServing.calories, 400);
assert.equal(auditWeeklyInventory({
  plans: [{ data: { recipeId: "r", servings: -2 } }],
  recipes: [{ id: "r", data: { servings: 1, ingredients: [{ name: "Pollo", grams: 100 }] } }],
  inventory: [],
})[0].needed, 100);
const analyzed = analyzeRecipeAvailability({
  recipe: { id: "r", data: { servings: -2, ingredients: [{ name: "Pollo", grams: 100 }] } },
  inventory: [{ data: { product: "Pollo", status: "Disponible", quantity: 500, unit: "g" } }],
  servings: 1,
});
assert.equal(analyzed.baseServings, 1);
assert.equal(analyzed.ingredients[0].required, 100);
assert.equal(scaleFood({ id: "f", data: { food: "X", portion: "100 g", calories: -200, cost: -10 } }, 100).calories, null);

// --- Menú semanal: una comida completa un solo plan; semana imposible no.
const weekPlans = [
  R("p1", "plansemanal", "erick-ficticio", { weekOf: "2026-12-21", day: "lunes", meal: "Comida", recipeId: "r1", nutritionRecordId: "n1" }, "2026-12-21T08:00:00"),
  R("p2", "plansemanal", "erick-ficticio", { weekOf: "2026-12-21", day: "lunes", meal: "Cena", recipeId: "r2", nutritionRecordId: "n1" }, "2026-12-21T08:00:00"),
  R("n1", "nutricion", "erick-ficticio", { meal: "Comida", plannedMealId: "p1", sourcePlanId: "p2", calories: 500 }, "2026-12-22T13:00:00"),
];
const weekSummary = buildWeeklyFoodSummary({ records: weekPlans, weekOf: "2026-12-21", profileId: "erick-ficticio", now });
assert.equal(weekSummary.completed.length, 1);
assert.equal(weekSummary.percent, 50);
assert.equal(buildWeeklyFoodSummary({ records: weekPlans, weekOf: "2026-02-31", profileId: "erick-ficticio", now }).plans.length, 0);

// --- Agenda: borrador duplicado/pasado no se materializa dos veces ni ayer;
// rutina con parámetros negativos se rechaza al asignar.
const draft = { status: "ready", sessions: [
  { title: "A", type: "Entrenamiento", date: "2026-12-24", status: "Pendiente" },
  { title: "B", type: "Entrenamiento", date: "2026-12-24", status: "Pendiente" },
  { title: "C", type: "Entrenamiento", date: "2020-01-01", status: "Pendiente" },
  { title: "D", type: "Entrenamiento", date: "2026-02-31", status: "Pendiente" },
]};
assert.deepEqual(
  materializeWeeklyTrainingAgendaDraft({ draft, records: [], profileId: "erick-ficticio", now }).map(x => x.data.date),
  ["2026-12-24"]);
assert.throws(() => attachRoutineToAgendaEntry({
  entry: R("a", "agenda", "erick-ficticio", { type: "Entrenamiento" }),
  routine: R("rt", "rutinas", "erick-ficticio",
    { name: "R", frequency: 3, exercises: [{ name: "Sentadilla", sets: -3, reps: "10", rest: -60, load: -50 }] }),
  profileId: "erick-ficticio",
}));

console.log("auditoria-integral-paso3 ok");
