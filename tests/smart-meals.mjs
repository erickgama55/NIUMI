import assert from "node:assert/strict";
import { SMART_MEALS, rankMealOptions, remainingTargets, matchMealInventory } from "../smart-meals.mjs";

for (const meal of ["Desayuno","Comida","Cena"]) {
  const all=SMART_MEALS.filter(x=>x.meal===meal);
  assert.equal(all.length,6,`Debe haber seis opciones de ${meal.toLowerCase()}.`);
  const ranked=rankMealOptions(meal,{calories:650,protein:45,carbs:60},100);
  assert.equal(ranked.length,5);
  assert.ok(ranked.every(x=>x.kcal>0&&x.protein>0&&x.cost>0));
}
const withoutTuna=rankMealOptions("Desayuno",{},Infinity,"atún");
assert.ok(withoutTuna.every(x=>!x.name.toLowerCase().includes("atún")&&!x.ingredients.join(" ").toLowerCase().includes("atún")));
const override=rankMealOptions("Cena",{},25,"",{d01:12});
assert.equal(override.find(x=>x.id==="d01").cost,12);
const noBudget=rankMealOptions("Cena",{},0);
assert.ok(noBudget.every(x=>!x.withinBudget),"A zero remaining budget must not be treated as unlimited.");
const allergySafe=rankMealOptions("Desayuno",{},Infinity,"",{}, {allergies:["leche"]});
assert.ok(allergySafe.every(m=>!m.ingredients.join(" ").toLowerCase().includes("leche")),"Las alergias deben excluir opciones aunque reduzcan resultados.");
const dairySafe=rankMealOptions("Desayuno",{},Infinity,"",{}, {allergies:["leche"]});
assert.ok(dairySafe.every(m=>!/(leche|yogur|queso|panela|crema)/i.test(m.ingredients.join(" "))),"Una alergia a leche debe excluir fuentes lácteas comunes, no solo el ingrediente escrito literalmente.");
const vegan=rankMealOptions("Comida",{},Infinity,"",{}, {foodPattern:"vegan"});
assert.ok(vegan.length>0&&vegan.every(m=>m.tags.includes("vegano")),"El patrón vegano solo debe mostrar recetas etiquetadas como veganas.");
const vegetarian=rankMealOptions("Comida",{},Infinity,"",{}, {foodPattern:"vegetarian"});
assert.ok(vegetarian.every(m=>m.tags.includes("vegetariano")||m.tags.includes("vegano")));
const shortPrep=rankMealOptions("Comida",{},Infinity,"",{}, {maxCookingMinutes:10});
assert.ok(shortPrep.every(m=>m.minutes<=10));
const remaining=remainingTargets({calories:2000,protein:120,carbs:200,fat:60},{calories:900,protein:50,carbs:null,fat:20});
assert.equal(remaining.calories,1100);
assert.equal(remaining.protein,70);
assert.equal(remaining.carbs,null,"Un macro desconocido no debe tratarse como cero.");
assert.equal(remaining.fat,40);
assert.equal(remainingTargets({},{}).calories,null);
console.log("Smart meals: 18 opciones, seis por tiempo de comida, filtros, presupuesto, precios editables y macros desconocidos verificados.");

const stockMatch=matchMealInventory(SMART_MEALS.find(m=>m.id==="b01"),["Huevo","Frijoles","Tortillas","Jitomate"]);
assert.equal(stockMatch.matchedCount,4,"El inventario debe reconocer coincidencias reales por nombre y plural, incluido Huevo capitalizado; faltan cebolla y chile.");
assert.equal(stockMatch.totalIngredients,6);
assert.equal(stockMatch.coverage,67);
assert.equal(stockMatch.hasInventory,true);
const emptyMatch=matchMealInventory(SMART_MEALS.find(m=>m.id==="b01"),[]);
assert.equal(emptyMatch.matchedCount,0);
assert.equal(emptyMatch.hasInventory,false,"Sin inventario no se deben afirmar coincidencias.");
console.log("Meal inventory matching: PASS");
