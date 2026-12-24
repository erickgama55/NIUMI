import assert from "node:assert/strict";
import { parseNaturalFoodDescription } from "../natural-food-parser.mjs";
import { calculateNaturalFoodNutrition } from "../natural-food-nutrition.mjs";
import { SEED_FOOD_CATALOG } from "../seed-food-catalog.mjs";
import { buildDailyReview } from "../daily-review.mjs";
import { summarizeHydrationRecords } from "../hydration-summary.mjs";
import { buildDailySnapshot } from "../daily-guidance.mjs";
import { buildHomeExperience } from "../home-experience.mjs";
import { buildTrainingProgress } from "../training-progress.mjs";
import { buildMuscleMap } from "../muscle-map.mjs";
import { buildOneTapToday } from "../one-tap-habits.mjs";
import { buildSmartShoppingList } from "../smart-shopping-list.mjs";
import { buildWeeklyFoodSummary } from "../weekly-food-summary.mjs";
import { buildNextMealGuidance } from "../next-meal-guidance.mjs";
import { buildFourWeekComparison } from "../four-week-comparison.mjs";
import { buildGamificationSnapshot } from "../gamification.mjs";
import { buildRankSnapshot } from "../rank-engine.mjs";

// Paso 6: aceptación con uso real simulado. SOLO datos ficticios: tres
// perfiles familiares (Erick, Paty y un familiar) con un día típico completo
// —comida, agua, entrenamiento, hábitos, compras/inventario, evolución y
// RANK— mezclados en un solo arreglo, con duplicados de sincronización y un
// id repetido entre perfiles. Nada de un perfil puede aparecer en otro.
const now = new Date(2026, 11, 23, 19, 0, 0); // miércoles 2026-12-23 19:00 local
const ERICK = "erick-ficticio", PATY = "paty-ficticia", FAMILIAR = "familiar-ficticio";
const R = (id, kind, profileId, data, createdAt) => ({ id, kind, profileId, data, createdAt });
const at = (hour, day = 23) => `2026-12-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00`;

// Desayuno de Erick en medidas caseras, sin pedir gramos (flujo real).
const parsed = parseNaturalFoodDescription(
  "omelette de dos huevos, una salchicha, 30 g de quesillo y 2 rebanadas de jitomate");
const breakfastItems = parsed.items.filter(item => item.id !== "beverage");
const breakfastNutrition = calculateNaturalFoodNutrition({
  catalog: SEED_FOOD_CATALOG,
  ingredients: breakfastItems.map((item, index) => ({
    foodId: ["seed-egg-cooked", "seed-sausage-turkey", "seed-quesillo", "seed-tomato-raw"][index],
    identityFoodId: item.id, foodName: item.name,
    quantity: item.quantity, unit: item.unit, grams: item.grams,
  })),
});
assert.equal(breakfastNutrition.status, "calculated");
assert.equal(breakfastNutrition.approximate, true);

const erickDay = [
  R("e-sueno", "sueno", ERICK, { hours: 7.5, quality: 4 }, at(7)),
  R("e-desayuno", "nutricion", ERICK,
    { meal: "Desayuno", food: "Omelette casero", calories: Math.round(breakfastNutrition.totals.calories),
      protein: Math.round(breakfastNutrition.totals.protein) }, at(8)),
  R("e-agua-1", "hidratacion", ERICK, { drink: "Agua", amount: 500 }, at(9)),
  R("e-habito", "habitos", ERICK,
    { habit: "Caminar", completed: "Sí", oneTap: true, definitionId: "habitos:caminar", date: "2026-12-23" }, at(10)),
  R("e-comida", "nutricion", ERICK,
    { meal: "Comida", food: "Pollo con arroz", calories: 650, protein: 45, plannedMealId: "e-plan-comida" }, at(14)),
  R("e-agua-2", "hidratacion", ERICK, { drink: "Agua", amount: 750 }, at(16)),
  R("e-entreno", "ejercicio", ERICK, {
    activity: "Sentadilla con barra",
    exercises: [{ name: "Sentadilla con barra", sets: 3, reps: "10", load: 60 }],
    exerciseSets: [{ exerciseId: "sentadilla-barra", name: "Sentadilla con barra",
      sets: [{ load: 60, reps: 10, rir: 2 }, { load: 60, reps: 10, rir: 2 }, { load: 60, reps: 9, rir: 1 }] }],
  }, at(18)),
  R("e-peso", "progreso", ERICK, { measure: "Peso (kg)", value: 80 }, at(7)),
  R("e-plan-comida", "plansemanal", ERICK,
    { weekOf: "2026-12-21", day: "Miércoles", meal: "Comida", dish: "Pollo con arroz",
      recipeId: "receta-pollo", servings: 2,
      recipeSnapshot: { name: "Pollo con arroz", servings: 2,
        ingredients: [{ name: "Pollo", grams: 300 }, { name: "Arroz", grams: 160 }, { name: "Jitomate", grams: 100 }] } },
    at(8, 21)),
  R("e-inv-pollo", "inventario", ERICK,
    { product: "Pollo", quantity: 200, unit: "g", status: "Disponible", expiry: "2026-12-27" }, at(9, 21)),
  R("e-inv-arroz", "inventario", ERICK,
    { product: "Arroz", quantity: 1, unit: "kg", status: "Disponible" }, at(9, 21)),
  R("e-inv-jitomate", "inventario", ERICK,
    { product: "Jitomate", quantity: 500, unit: "g", status: "Disponible", expiry: "2026-12-20" }, at(9, 21)),
];
// Historial ficticio de evolución: peso y sesiones en ambas ventanas de 4 sem.
for (const [day, value] of [[2, 82], [9, 81.5], [30, 80.5]]) {
  erickDay.push(R(`e-peso-11-${day}`, "progreso", ERICK, { measure: "Peso (kg)", value },
    `2026-11-${String(day).padStart(2, "0")}T07:00:00`));
}
erickDay.push(R("e-peso-12-16", "progreso", ERICK, { measure: "Peso (kg)", value: 80.2 }, at(7, 16)));
for (const [id, createdAt] of [["e-sesion-nov", "2026-11-10T18:00:00"], ["e-sesion-dic", at(18, 16)]]) {
  erickDay.push(R(id, "ejercicio", ERICK,
    { exercises: [{ name: "Sentadilla con barra", sets: 3, reps: "10", load: 55 }] }, createdAt));
}

const patyDay = [
  R("p-sueno", "sueno", PATY, { hours: 6.5, quality: 3 }, at(7)),
  R("p-desayuno", "nutricion", PATY, { meal: "Desayuno", food: "Avena", calories: 390, protein: 20 }, at(8)),
  R("p-agua", "hidratacion", PATY, { drink: "Agua", amount: 350 }, at(10)),
  // Mismo id que el desayuno de Erick: no debe borrarlo ni mezclarse.
  R("e-desayuno", "nutricion", PATY, { meal: "Comida", food: "Ensalada", calories: 420, protein: 28 }, at(14)),
  R("p-entreno", "ejercicio", PATY,
    { exercises: [{ name: "Sentadilla goblet", sets: 2, reps: "12", load: 12 }] }, at(17)),
  R("p-peso", "progreso", PATY, { measure: "Peso (kg)", value: 62 }, at(7)),
  R("p-inv-pollo", "inventario", PATY,
    { product: "Pollo", quantity: 5, unit: "kg", status: "Disponible" }, at(9, 21)),
];

const familiarDay = [
  R("f-agua", "hidratacion", FAMILIAR, { drink: "Agua", amount: 250 }, at(11)),
  R("f-habito", "habitos", FAMILIAR,
    { habit: "Caminar", completed: "Sí", oneTap: true, definitionId: "habitos:caminar", date: "2026-12-23" }, at(12)),
];

// Todo mezclado + duplicados exactos de sincronización de Erick y Paty.
const all = [...patyDay, ...familiarDay, ...erickDay,
  erickDay.find(r => r.id === "e-entreno"), erickDay.find(r => r.id === "e-agua-1"),
  patyDay.find(r => r.id === "p-desayuno")];

// --- Día de Erick: totales propios, sin lo de Paty ni duplicados.
const erickReview = buildDailyReview({ records: all, profileId: ERICK, date: now, now });
assert.equal(erickReview.nutrition.meals, 2);
assert.equal(erickReview.nutrition.caloriesKnown, Math.round(breakfastNutrition.totals.calories) + 650);
assert.equal(erickReview.hydration.ml, 1250);
assert.equal(erickReview.movement.sessions, 1);
assert.equal(erickReview.sleep.hours, 7.5);
assert.equal(summarizeHydrationRecords(all, { profileId: ERICK, now }).totalMl, 1250);
const erickSnapshot = buildDailySnapshot({
  records: all.filter(r => r.profileId === ERICK), waterGoal: 2000, now });
assert.equal(erickSnapshot.water.consumed, 1250);
assert.equal(erickSnapshot.exercise.sessionsToday, 1);
assert.equal(buildHomeExperience({ records: all, profileId: ERICK, now })
  .metrics.find(m => m.id === "weight").value, "80 kg");

// --- Día de Paty: su comida con id repetido cuenta; la de Erick no entra.
const patyReview = buildDailyReview({ records: all, profileId: PATY, date: now, now });
assert.equal(patyReview.nutrition.meals, 2);
assert.equal(patyReview.nutrition.caloriesKnown, 810);
assert.equal(patyReview.hydration.ml, 350);
assert.equal(buildHomeExperience({ records: all, profileId: PATY, now })
  .metrics.find(m => m.id === "weight").value, "62 kg");

// --- Familiar: sin comidas registradas se dice «sin datos», no cero inventado.
const familiarReview = buildDailyReview({ records: all, profileId: FAMILIAR, date: now, now });
assert.equal(familiarReview.nutrition.meals, 0);
assert.equal(familiarReview.nutrition.caloriesKnown, null);
assert.equal(familiarReview.hydration.ml, 250);

// --- Entrenamiento y mapa muscular por perfil.
assert.equal(buildTrainingProgress({ records: all, profileId: ERICK, now }).period.sessions, 3,
  "hoy + 16 dic + 10 nov en ventana de 90 días; el duplicado no suma");
assert.equal(buildTrainingProgress({ records: all, profileId: PATY, now }).period.volume, 288);
assert.equal(buildMuscleMap({ records: all, profileId: ERICK, now }).sessions, 1);
assert.equal(buildMuscleMap({ records: all, profileId: FAMILIAR, now }).sessions, 0);

// --- Hábitos un toque: la marca del familiar no marca a Erick ni al revés.
const caminar = [{ id: "habitos:caminar", kind: "habitos", name: "Caminar",
  moment: "tarde", days: [0, 1, 2, 3, 4, 5, 6], since: "2026-12-20" }];
assert.equal(buildOneTapToday({ definitions: caminar, records: all, profileId: ERICK, now }).items[0].done, true);
assert.equal(buildOneTapToday({ definitions: caminar, records: all, profileId: PATY, now }).items[0].done, false);
assert.equal(buildOneTapToday({ definitions: caminar, records: all, profileId: FAMILIAR, now }).items[0].done, true);

// --- Compras/inventario: falta pollo de Erick (el de Paty no cubre) y el
// jitomate caducado no cuenta; el arroz sí alcanza.
const shopping = buildSmartShoppingList({ records: all, profileId: ERICK, weekOf: "2026-12-21", now });
const pollo = shopping.rows.find(r => /pollo/i.test(r.name));
assert.equal(pollo.missing, 100);
const jitomate = shopping.rows.find(r => /jitomate/i.test(r.name));
assert.equal(jitomate.available, 0);
assert.ok(shopping.alreadyHave.some(r => /arroz/i.test(r.name)));
const weekFood = buildWeeklyFoodSummary({ records: all, weekOf: "2026-12-21", profileId: ERICK, now });
assert.equal(weekFood.completed.length, 1);
assert.equal(weekFood.percent, 100);

// --- Próxima comida con metas confirmadas y alergia declarada.
const nextMeal = buildNextMealGuidance({
  records: all, profileId: ERICK,
  targets: { source: "confirmed-assessment", calories: 2200, protein: 160 },
  assessment: { confirmed: true, evaluation: { hardConstraints: { allergies: ["cacahuate"] } } },
  now,
});
assert.equal(nextMeal.status, "ready");
assert.equal(nextMeal.mealType, "Cena");
assert.ok(nextMeal.options.every(option =>
  !/cacahuate/i.test(option.name + (option.ingredients || []).join(" "))));

// --- Evolución 4 semanas y RANK/XP por perfil, duplicados sin efecto.
const comparison = buildFourWeekComparison({ records: all, profileId: ERICK, goal: "fat_loss", now });
assert.equal(comparison.weight.status, "comparable");
assert.ok(comparison.weight.delta < 0);
assert.equal(buildFourWeekComparison({ records: all, profileId: PATY, now }).weight.status,
  "sin_datos_suficientes");
const erickGame = buildGamificationSnapshot(all, { now, profileId: ERICK });
const erickRank = buildRankSnapshot(all, { now, profileId: ERICK });
assert.equal(erickGame.xp, erickRank.xp, "XP local y RANK cuentan lo mismo el mismo día");
assert.ok(erickRank.xp > 0 && erickRank.xp <= 60 * 4, "tope diario aplicado por día");
const patyRank = buildRankSnapshot(all, { now, profileId: PATY });
assert.ok(patyRank.xp > 0 && patyRank.xp !== erickRank.xp);
assert.equal(buildRankSnapshot(all, { now, profileId: FAMILIAR }).xp, 13,
  "agua 5 + hábito 8, sin heredar XP de Erick/Paty");

console.log("aceptacion-paso6 ok");
