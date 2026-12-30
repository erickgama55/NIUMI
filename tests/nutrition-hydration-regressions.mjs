import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseNaturalFoodDescription } from "../natural-food-parser.mjs";
import { attachHydrationNutritionEstimate } from "../hydration-nutrition-estimate.mjs";
import { summarizeHydrationRecords } from "../hydration-summary.mjs";
import { summarizeDailyNutrition } from "../food-flow-engine.mjs";
import { buildDailySnapshot } from "../daily-guidance.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const byId = result => Object.fromEntries(result.items.map(item => [item.id, item]));
const beverage = result => result.items.find(item => item.id === "beverage")?.details;

// N. El resumen diario expone fibra y sodio sin convertir datos ausentes en cero.
assert.match(app, /\[\["Energía","calories","kcal"\].*\["Fibra","fiber","g"\].*\["Sodio","sodium","mg"\]\]/);

// A. Fracciones y medios: nunca el denominador, nunca truncar «y media».
{
  const items = byId(parseNaturalFoodDescription("1/2 salchicha y 1 1/2 huevos"));
  assert.equal(items.sausage.quantity, 0.5);
  assert.equal(items.egg.quantity, 1.5);
  const halves = byId(parseNaturalFoodDescription("media salchicha y medio huevo"));
  assert.equal(halves.sausage.quantity, 0.5);
  assert.equal(halves.egg.quantity, 0.5);
  assert.equal(byId(parseNaturalFoodDescription("una salchicha y media")).sausage.quantity, 1.5);
}

// B. Sin robo de cantidad entre segmentos.
{
  const items = byId(parseNaturalFoodDescription("huevos: 3, salchichas x2"));
  assert.equal(items.egg.quantity, 3);
  assert.equal(items.sausage.quantity, 2);
}

// C. Negación excluye lo negado y conserva lo positivo.
{
  const result = parseNaturalFoodDescription("omelette sin salchicha ni quesillo, de dos huevos con jitomate");
  const items = byId(result);
  assert.equal(items.sausage, undefined);
  assert.equal(items.quesillo, undefined);
  assert.equal(items.egg.quantity, 2);
  assert.ok(items.tomato);
  assert.deepEqual(result.excluded.map(item => item.id).sort(), ["quesillo", "sausage"]);
}

// D. Gramos explícitos utilizables; número sin unidad pregunta.
{
  assert.equal(byId(parseNaturalFoodDescription("30 g de quesillo")).quesillo.grams, 30);
  assert.equal(byId(parseNaturalFoodDescription("30 g de quesillo")).quesillo.unit, "g");
  assert.equal(byId(parseNaturalFoodDescription("50 g de jitomate")).tomato.grams, 50);
  assert.equal(byId(parseNaturalFoodDescription("100 g de huevo")).egg.grams, 100);
  const sausage = byId(parseNaturalFoodDescription("una salchicha de 45 g")).sausage;
  assert.equal(sausage.quantity, 1);
  assert.equal(sausage.unit, "pieza");
  assert.equal(sausage.grams, 45);
  const ambiguous = parseNaturalFoodDescription("30 quesillo");
  assert.equal(byId(ambiguous).quesillo.quantity, null);
  assert.ok(ambiguous.questions.some(question => question.field === "quantityUnit"));
}

// E. No reconocidos visibles y día parcial, nunca omisión silenciosa.
{
  const result = parseNaturalFoodDescription("omelette de dos huevos, salchicha, quesillo, jitomate, cebolla, champiñones, tortilla y aguacate");
  assert.equal(result.items.filter(item => item.id !== "beverage").length, 5);
  assert.equal(result.hasUnrecognized, true);
  assert.equal(result.completeness, "partial");
  assert.deepEqual(result.unrecognized.map(item => item.text), ["cebolla", "champinones", "tortilla"]);
  assert.ok(result.questions.some(question => question.field === "unrecognized"));
  assert.match(app, /Registro parcial:/);
  assert.match(app, /Cálculo parcial bloqueado/);
}

// F. Preparaciones plural/sinónimos infieren o preguntan.
{
  const prep = text => parseNaturalFoodDescription(text).items[0].identity.preparation;
  assert.equal(prep("huevos revueltos"), "cooked");
  assert.equal(prep("huevos fritos"), "cooked");
  assert.equal(prep("quesillo derretido"), "melted");
  assert.equal(prep("salchicha dorada"), "cooked");
  assert.equal(prep("jitomates crudos"), "raw");
  const picado = parseNaturalFoodDescription("jitomate picado");
  assert.equal(picado.items[0].identity.preparation, "unspecified");
  assert.ok(picado.questions.some(question => question.field === "preparation" && /Picado/.test(question.reason)));
}

// G. Mantequilla de maní no es mantequilla; aceitunas no son aceite.
{
  const result = parseNaturalFoodDescription("aceitunas con mantequilla de maní");
  assert.equal(byId(result).butter, undefined);
  assert.equal(byId(result).oil, undefined);
  assert.equal(result.hasUnrecognized, true);
}

// H. Agua sin calificativo por confirmar; refresco/jugo sin inventar azúcar.
{
  const water = parseNaturalFoodDescription("un vaso de agua");
  assert.equal(beverage(water).type, "water-unspecified");
  assert.equal(beverage(water).sweetening, "unknown");
  assert.equal(beverage(water).nutrition.status, "needs_confirmation");
  assert.ok(water.questions.some(question => question.field === "beverageType"));
  for (const text of ["un refresco", "un jugo de naranja"]) {
    const result = parseNaturalFoodDescription(text);
    assert.ok(beverage(result), text);
    assert.equal(beverage(result).sweetenerAmount, null);
    assert.equal(beverage(result).nutrition.status, "needs_confirmation");
  }
  assert.equal(beverage(parseNaturalFoodDescription("un refresco")).type, "soda");
  assert.equal(beverage(parseNaturalFoodDescription("un jugo")).type, "juice");
}

// I. El endulzante explícito manda sobre natural/mineral/«sin azúcar».
{
  const plain = beverage(parseNaturalFoodDescription("agua natural con 18 g de azúcar"));
  assert.equal(plain.sweetening, "sweetened");
  assert.equal(plain.nutrition.calories, 72);
  const mineral = beverage(parseNaturalFoodDescription("agua mineral con miel"));
  assert.equal(mineral.sweetening, "sweetened");
  assert.equal(mineral.sweetenerType, "honey");
  assert.equal(mineral.nutrition.status, "needs_confirmation");
  const conflict = parseNaturalFoodDescription("agua de jamaica sin azúcar pero con miel");
  assert.equal(beverage(conflict).sweetening, "sweetened");
  assert.equal(beverage(conflict).conflict, true);
  assert.ok(conflict.questions.some(question => question.field === "sweeteningConflict"));
}

// J. Coma decimal en sweetenerGrams.
{
  const result = attachHydrationNutritionEstimate({ sweetening: "Con azúcar", sweetenerGrams: "1,5" });
  assert.equal(result.sweetenerGrams, "1.5");
  assert.equal(result.nutritionEstimate.calories, 6);
  assert.equal(result.nutritionEstimate.carbs, 1.5);
}

// K. Cotas: azúcar 0–1000 g y amount > 0 en hidratación.
{
  const absurd = attachHydrationNutritionEstimate({ sweetening: "Con azúcar", sweetenerGrams: "100000" });
  assert.equal(absurd.nutritionEstimate, undefined);
  assert.match(app, /sweetenerGrams:\[0,1000\]/);
  assert.match(app, /Indica la cantidad de bebida en ml \(mayor que 0\)/);
  const now = new Date("2026-12-22T18:00:00");
  const summary = summarizeHydrationRecords([
    { id: "zero", kind: "hidratacion", profileId: "owner", createdAt: "2026-12-22T08:00:00", data: { drink: "Agua natural", amount: "0", sweetening: "Sin endulzar" } },
    { id: "empty", kind: "hidratacion", profileId: "owner", createdAt: "2026-12-22T09:00:00", data: { drink: "Agua natural", amount: "", sweetening: "Sin endulzar" } }
  ], { profileId: "owner", now });
  assert.equal(summary.totalMl, 0);
  assert.equal(summary.invalidAmountCount, 2);
  const snapshot = buildDailySnapshot({
    records: [{ id: "zero", kind: "hidratacion", profileId: "owner", createdAt: "2026-12-22T08:00:00", data: { amount: 0 } }],
    now
  });
  assert.equal(snapshot.water.complete, false);
  assert.equal(snapshot.water.missingEntries, 1);
}

// L. Bebida endulzada sin estimación = pendiente visible, día no completo.
{
  const now = new Date("2026-12-22T18:00:00");
  const meal = { id: "meal", kind: "nutricion", profileId: "owner", createdAt: "2026-12-22T08:00:00", data: { calories: 100, protein: 10, carbs: 10, fat: 5, fiber: 1, sodium: 100 } };
  for (const sweetening of ["Con azúcar", "Con miel", "Con edulcorante", "No sé / no recuerdo"]) {
    const drink = { id: "drink", kind: "hidratacion", profileId: "owner", createdAt: "2026-12-22T09:00:00", data: { drink: "Agua de sabor", amount: "350", sweetening } };
    const summary = summarizeDailyNutrition([meal, drink], { profileId: "owner", now });
    assert.equal(summary.pendingBeverageCount, 1, sweetening);
    assert.equal(summary.totals.calories.missing, 1, sweetening);
    assert.equal(summary.totals.calories.complete, false, sweetening);
    assert.equal(summary.complete, false, sweetening);
  }
  const unsweetened = { id: "water", kind: "hidratacion", profileId: "owner", createdAt: "2026-12-22T09:00:00", data: { drink: "Agua natural", amount: "350", sweetening: "Sin endulzar" } };
  assert.equal(summarizeDailyNutrition([meal, unsweetened], { profileId: "owner", now }).complete, true);
  const hydration = summarizeHydrationRecords([
    { id: "honey", kind: "hidratacion", profileId: "owner", createdAt: "2026-12-22T09:00:00", data: { drink: "Agua de sabor", amount: "350", sweetening: "Con miel", sweetenerGrams: "20" } }
  ], { profileId: "owner", now });
  assert.equal(hydration.unestimatedCount, 1);
}

// M. Sin 250 ml presupuesto; sin gramos fantasma con «Sin endulzar».
{
  assert.doesNotMatch(app, /namedItem\("amount"\)\)form\.elements\.namedItem\("amount"\)\.value="250"/);
  const ghost = attachHydrationNutritionEstimate({ sweetening: "Sin endulzar", sweetenerGrams: "18", nutritionEstimate: { status: "calculated", calories: 72 } });
  assert.equal(ghost.sweetenerGrams, "");
  assert.equal(ghost.nutritionEstimate, undefined);
}

// N. Borrar refresca los paneles de Hidratación y Nutrición.
{
  const deleteRecord = app.slice(app.indexOf("async function deleteRecord"), app.indexOf("function validateForm"));
  assert.match(deleteRecord, /key==="hidratacion"\)(?:await )?loadHydrationTools\(\)/);
  assert.match(deleteRecord, /key==="nutricion"\)(?:await )?loadNutritionTools\(\)/);
}

console.log("NIÚMI nutrition/hydration regressions A–N: PASS");
