// Paso 3 NIÚMI: contraejemplos de auditoría de nutrición y entrenamiento.
// Cada bloque reproduce un fallo real encontrado contra main (post #230/#232)
// y fija el comportamiento corregido.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseNaturalFoodDescription } from "../natural-food-parser.mjs";
import { resolveHouseholdQuantity, householdMeasuresFor, createPersonalHouseholdEquivalence } from "../household-measures.mjs";
import { calculateNaturalFoodNutrition } from "../natural-food-nutrition.mjs";
import { createMealNutritionCalculation, isMealNutritionCalculationCurrent } from "../meal-nutrition-integration.mjs";
import { summarizeDailyNutrition } from "../food-flow-engine.mjs";
import { summarizeHydrationRecords } from "../hydration-summary.mjs";
import { SEED_FOOD_CATALOG } from "../seed-food-catalog.mjs";
import {
  createLiveTimer, adjustTimer, pauseTimer, remainingSeconds, parseLiveTimer,
  buildLiveSequence, currentLiveStep
} from "../training-live.mjs";
import {
  getExercise, prescribeExercise, suggestLoad, weeklyMuscleVolume, EXERCISE_CATALOG
} from "../training-catalog.mjs";

const items = text => Object.fromEntries(
  parseNaturalFoodDescription(text).items.filter(i => i.id !== "beverage").map(i => [i.id, i]));
const beverage = text => parseNaturalFoodDescription(text).items.find(i => i.id === "beverage")?.details;

// --- Medidas caseras: la identidad manda, el nombre no la contradice ---
assert.equal(resolveHouseholdQuantity({ foodId: "sausage", foodName: "Huevo", quantity: 2, unit: "pieza" }).grams, 90);
assert.equal(resolveHouseholdQuantity({ seedFoodId: "seed-tortilla-maiz", foodName: "pan blanco", quantity: 2, unit: "rebanada" }).ok, false);
assert.ok(householdMeasuresFor({ foodId: "sausage", foodName: "Huevo" }).every(m => m.foodId === "sausage"));
// Equivalencia sin profileId = perfil principal, no de cualquiera.
const legacyEq = { id: "e1", data: { confirmed: true, foodId: "sausage", foodName: "Salchicha", foodKey: "salchicha", unit: "pieza", gramsPerUnit: 99 } };
assert.equal(resolveHouseholdQuantity({ foodId: "sausage", foodName: "Salchicha", quantity: 1, unit: "pieza", equivalences: [legacyEq], profileId: "perfil-b" }).grams, 45);
assert.equal(resolveHouseholdQuantity({ foodId: "sausage", foodName: "Salchicha", quantity: 1, unit: "pieza", equivalences: [legacyEq], profileId: "owner" }).grams, 99);
// Valores imposibles.
assert.equal(resolveHouseholdQuantity({ foodId: "egg", quantity: 1e308, unit: "kg" }).ok, false);
assert.equal(resolveHouseholdQuantity({ foodId: "egg", quantity: true, unit: "pieza" }).ok, false);
assert.equal(resolveHouseholdQuantity({ foodId: "egg", quantity: 100000, unit: "pieza" }).ok, false);
assert.equal(createPersonalHouseholdEquivalence({ profileId: "a", foodName: "X", unit: "foobar", gramsPerUnit: 10 }).ok, false);
assert.equal(createPersonalHouseholdEquivalence({ profileId: "a", foodName: "X", unit: "g", gramsPerUnit: 10 }).ok, false);

// --- Parser: fracciones mixtas, duplicados, negativos, cero ---
assert.equal(items("1 1/2 rebanadas de jitomate").tomato.quantity, 1.5);
assert.equal(items("dos y media rebanadas de jitomate").tomato.quantity, 2.5);
assert.equal(items("dos y media salchichas").sausage.quantity, 2.5);
assert.equal(items("2 huevos y 3 huevos").egg.quantity, 5);
assert.equal(items("30 g de quesillo y 20 g de quesillo").quesillo.grams, 50);
assert.equal(items("1 salchicha y 45 g de salchicha").sausage.quantity, null);
assert.equal(items("-2 huevos").egg.quantity, null);
assert.equal(items("-500 g de quesillo").quesillo.quantity, null);
assert.equal(items("- 2 huevos").egg.quantity, 2); // guion de lista
assert.equal(items("0 huevos").egg, undefined);
assert.equal(items("999999 huevos").egg.quantity, null);

// --- Bebidas: negadas no existen; múltiples no se atribuyen a una ---
assert.equal(beverage("sin refresco, agua natural 500 ml").type, "plain-water");
assert.equal(beverage("sin refresco, agua natural 500 ml").volumeMl, 500);
assert.equal(beverage("no tomé refresco"), undefined);
assert.equal(beverage("sin jugo ni refresco"), undefined);
const multi = beverage("500 ml de agua natural y 355 ml de refresco");
assert.equal(multi.multipleBeverages, true);
assert.equal(multi.volumeMl, null);
assert.equal(multi.nutrition.status, "needs_confirmation");
assert.equal(beverage("1 litro y medio de agua natural").volumeMl, 1500);
assert.equal(beverage("medio litro de agua natural").volumeMl, 500);
assert.equal(beverage("999999 litros de agua natural").volumeMl, null);
assert.equal(beverage("999999 litros de agua natural").volumeInvalid, true);

// --- Cálculo nutricional: absurdos, duplicados, identidad de la ficha ---
const absurd = [{ id: "x", data: { food: "X", portion: "100 g", calories: 1e308, protein: 1, carbs: 1, fat: 1, source: "s", sourceType: "t" } }];
assert.equal(calculateNaturalFoodNutrition({ catalog: absurd, ingredients: [{ foodId: "x", grams: 100 }] }).status, "needs_confirmation");
const dup = [
  { id: "x", data: { food: "X1", portion: "100 g", calories: 100, protein: 1, carbs: 1, fat: 1, source: "s", sourceType: "t" } },
  { id: "x", data: { food: "X2", portion: "100 g", calories: 999, protein: 1, carbs: 1, fat: 1, source: "s", sourceType: "t" } }
];
assert.equal(calculateNaturalFoodNutrition({ catalog: dup, ingredients: [{ foodId: "x", grams: 100 }] }).status, "needs_confirmation");
const sausageAsEgg = calculateNaturalFoodNutrition({
  catalog: SEED_FOOD_CATALOG,
  ingredients: [{ foodId: "seed-sausage-turkey", identityFoodId: "egg", foodName: "Huevo", quantity: 2, unit: "pieza" }]
});
assert.equal(sausageAsEgg.items[0].grams, 90); // 2 piezas de salchicha, no de huevo

// --- Snapshot: desglose negativo que «suma» por cancelación no persiste ---
const negative = {
  status: "calculated", totals: { calories: 100, protein: 10, carbs: 10, fat: 10 },
  items: [
    { status: "calculated", foodId: "a", foodName: "A", grams: -50, nutrients: { calories: -100, protein: -5, carbs: 0, fat: 0 } },
    { status: "calculated", foodId: "b", foodName: "B", grams: 100, nutrients: { calories: 200, protein: 15, carbs: 10, fat: 10 } }
  ]
};
assert.equal(createMealNutritionCalculation({ profileId: "a", description: "x", nutrition: negative }), null);
assert.equal(isMealNutritionCalculationCurrent({
  status: "calculated", profileId: "a", description: "x",
  totals: negative.totals,
  items: negative.items.map(i => ({ catalogFoodId: i.foodId, grams: i.grams, nutrients: i.nutrients }))
}, { profileId: "a", description: "x" }), false);

// --- Resumen diario e hidratación ---
const now = new Date();
const iso = now.toISOString();
const daily = summarizeDailyNutrition([
  { id: "m1", kind: "nutricion", profileId: "a", createdAt: iso, data: { food: "x", calories: 200, protein: 10, carbs: 10, fat: 5, nutritionCalculation: { approximate: true } } },
  { id: "m1", kind: "nutricion", profileId: "a", createdAt: iso, data: { food: "x", calories: 200, protein: 10, carbs: 10, fat: 5 } },
  { id: "m2", kind: "nutricion", profileId: "a", createdAt: iso, data: { food: "y", calories: -500, protein: -1, carbs: 0, fat: 0 } },
  { id: "h1", kind: "hidratacion", profileId: "a", createdAt: iso, data: { drink: "Agua", amount: 500, sweetening: "Sin endulzar", nutritionEstimate: { status: "calculated", calories: 200, protein: 0, carbs: 50, fat: 0 } } },
  { id: "h2", kind: "hidratacion", profileId: "a", createdAt: iso, data: { drink: "Refresco", amount: 355, sweetening: "Con azúcar", nutritionEstimate: { status: "calculated", calories: 4000, protein: 9999, carbs: 10, fat: 9999 } } },
  { id: "h3", kind: "hidratacion", profileId: "a", createdAt: iso, data: { drink: "Agua de sabor", amount: 350, sweetening: "Con azúcar", nutritionEstimate: { status: "calculated", calories: 72, protein: 0, carbs: 18, fat: 0 } } }
], { profileId: "a", now });
assert.equal(daily.totals.calories.value, 272); // 200 + 72; sin duplicar, sin restar, sin estimaciones incoherentes
assert.equal(daily.totals.calories.estimated, 2); // snapshot aproximado + bebida
assert.equal(daily.totals.calories.missing, 2); // el -500 no es dato conocido y la estimación incoherente queda pendiente
assert.equal(daily.pendingBeverageCount, 1);
const hydration = summarizeHydrationRecords([
  { id: "h1", kind: "hidratacion", profileId: "a", createdAt: iso, data: { drink: "Agua", amount: 500, sweetening: "Sin endulzar", nutritionEstimate: { status: "calculated", calories: 200, protein: 0, carbs: 50, fat: 0 } } },
  { id: "h1", kind: "hidratacion", profileId: "a", createdAt: iso, data: { drink: "Agua", amount: 500, sweetening: "Sin endulzar" } },
  { id: "h9", kind: "hidratacion", profileId: "a", createdAt: iso, data: { drink: "Agua", amount: 1e308, sweetening: "Sin endulzar" } }
], { profileId: "a", now });
assert.equal(hydration.totalMl, 500);
assert.equal(hydration.estimatedCalories, 0);
assert.equal(hydration.invalidAmountCount, 1);

// --- Temporizador en vivo ---
const t0 = 1_000_000;
const timer = createLiveTimer({ kind: "rest", durationSeconds: 90, now: t0 });
assert.equal(remainingSeconds(timer, t0 + 30000), 60); // desde endsAt
assert.equal(remainingSeconds(adjustTimer(timer, 15, t0 + 200000), t0 + 200000), 0); // vencido no resucita
assert.equal(pauseTimer(timer, t0 + 200000).paused, false); // ni se congela en 0
assert.equal(createLiveTimer({ durationSeconds: Infinity, now: t0 }).durationSeconds, 0);
const restored = parseLiveTimer(JSON.stringify({
  kind: "rest", profileId: "a", startedAt: t0, endsAt: t0 + 90000,
  durationSeconds: 90, paused: true, pausedAt: t0, remainingWhenPaused: 999999
}), "a");
assert.equal(remainingSeconds(restored, t0), 90);
assert.ok(parseLiveTimer(JSON.stringify({
  kind: "rest", profileId: 123, startedAt: t0, endsAt: t0 + 90000, durationSeconds: 90
}), "123"));
assert.equal(buildLiveSequence([{ slot: 0, sets: 2 }, { slot: 0, sets: 3 }], []).length, 2);
assert.equal(buildLiveSequence([{ slot: 0, sets: 2.5 }], []).length, 2);
assert.equal(currentLiveStep([{ slot: 0, sets: 1 }], [[0, 9]], []).partnerSlot, null);
// Superserie alterna y descanso solo al cerrar la ronda.
assert.deepEqual(
  buildLiveSequence([{ slot: 0, sets: 2, restSeconds: 90 }, { slot: 1, sets: 2, restSeconds: 120 }], [[0, 1]])
    .map(s => [s.key, s.restAfterSeconds]),
  [["0:0", 0], ["1:0", 120], ["0:1", 0], ["1:1", 0]]);

// --- Prescripción: desconocidos conservadores, ajuste acotado ---
const bench = getExercise("press-banca-barra");
const unknown = prescribeExercise(bench, { goal: "perder_grasa", level: "experto" });
assert.equal(unknown.goal, "salud");
assert.equal(unknown.level, "principiante");
const adjusted = prescribeExercise(bench, {
  goal: "hipertrofia", level: "intermedio", sessionAdjustment: { setDelta: 100, rirDelta: -10 }
});
assert.ok(adjusted.sets <= 3 && adjusted.rir[0] >= 0);
const fractional = prescribeExercise(bench, {
  goal: "hipertrofia", level: "intermedio", sessionAdjustment: { setDelta: 0.5, rirDelta: 0.5 }
});
assert.ok(Number.isInteger(fractional.sets) && fractional.rir.every(Number.isInteger));

// --- Peso sugerido: sin historial no inventa; historial imposible no manda ---
const rx = prescribeExercise(bench, { goal: "hipertrofia", level: "intermedio" });
const record = (sets, extra = {}) => ({
  id: extra.id || `r-${Math.random()}`, kind: "ejercicio", profileId: "a",
  createdAt: extra.at || new Date(Date.now() - 86400000).toISOString(),
  data: { exerciseSets: [{ exerciseId: extra.exerciseId || bench.id, name: bench.name, sets }] }
});
assert.equal(suggestLoad(bench, { records: [], profileId: "a", prescription: rx }).loadKg, null);
// Sesión futura no sugiere.
assert.equal(suggestLoad(bench, {
  records: [record([{ load: 100, reps: 12, rir: 2 }], { at: new Date(Date.now() + 30 * 86400000).toISOString() })],
  profileId: "a", prescription: rx
}).status, "sin_historial");
// Otro ejercicio con el mismo nombre no presta historial.
assert.equal(suggestLoad(bench, {
  records: [record([{ load: 100, reps: 12, rir: 2 }], { exerciseId: "otro" })],
  profileId: "a", prescription: rx
}).status, "sin_historial");
// Serie solo-segundos en ejercicio de reps: sin objetivo NaN.
const secondsOnly = suggestLoad(bench, {
  records: [record([{ load: 20, seconds: 30 }])], profileId: "a", prescription: rx
});
assert.equal(secondsOnly.status, "sin_historial");
// Cargas incompletas: no se sugiere desde el máximo parcial.
assert.equal(suggestLoad(bench, {
  records: [record([{ load: 60, reps: 12, rir: 2 }, { load: null, reps: 12, rir: 2 }])],
  profileId: "a", prescription: rx
}).loadKg, null);
// Bajar carga nunca deja el peso igual o mayor por redondeo al incremento.
const small = EXERCISE_CATALOG.find(e => e.incrementKg >= 2.5 && e.loadType === "externa" && e.measure !== "seconds");
const smallRx = prescribeExercise(small, { goal: "hipertrofia", level: "intermedio" });
const lowered = suggestLoad(small, {
  records: [{
    id: "small", kind: "ejercicio", profileId: "a",
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    data: { exerciseSets: [{ exerciseId: small.id, name: small.name, sets: [{ load: 2, reps: 2, rir: 0 }] }] }
  }],
  profileId: "a", prescription: smallRx
});
assert.equal(lowered.status, "bajar_carga");
assert.ok(lowered.loadKg < 2, `bajar de 2 kg no puede sugerir ${lowered.loadKg}`);
// Legado con series negativas no progresa variante.
assert.equal(suggestLoad(bench, {
  records: [{
    id: "legacy", kind: "ejercicio", profileId: "a", createdAt: iso,
    data: { exercises: [{ name: bench.name, sets: -2, reps: 10, load: 20 }] }
  }],
  profileId: "a", prescription: rx
}).status, "sin_historial");

// --- Volumen semanal: 0.5 indirecto, sin duplicados ni fracciones ---
const volumeRecord = {
  id: "v1", kind: "ejercicio", profileId: "a", createdAt: iso,
  data: { exerciseSets: [{ exerciseId: bench.id, name: bench.name, sets: [{ load: 60, reps: 10, rir: 2 }] }] }
};
const volume = weeklyMuscleVolume({ records: [volumeRecord, volumeRecord], profileId: "a", now });
assert.equal(volume.recorded.pectoral, 1);
assert.equal(volume.recorded["tríceps"], 0.5);
const fractionalVolume = weeklyMuscleVolume({
  records: [{ id: "v2", kind: "ejercicio", profileId: "a", createdAt: iso, data: { exercises: [{ name: bench.name, sets: 2.5 }] } }],
  profileId: "a", now
});
assert.equal(fractionalVolume.recorded.pectoral, undefined);
const futureVolume = weeklyMuscleVolume({
  records: [{ ...volumeRecord, id: "v3", createdAt: new Date(Date.now() + 30 * 86400000).toISOString() }],
  profileId: "a", now: "basura"
});
assert.equal(futureVolume.recorded.pectoral, undefined);

// --- UI: guardar valida valores imposibles ---
const ui = readFileSync(new URL("../training-ui.mjs", import.meta.url), "utf8");
assert.match(ui, /invalidSet/);
assert.match(ui, /Te quedaban \(RIR\)/);

console.log("NIÚMI nutrition/training audit counterexamples: PASS");
