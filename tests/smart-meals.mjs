import assert from "node:assert/strict";
import { SMART_MEALS, rankMealOptions, remainingTargets } from "../smart-meals.mjs";

for (const meal of ["Desayuno","Comida","Cena"]) {
  const all=SMART_MEALS.filter(x=>x.meal===meal);
  assert.equal(all.length,5,`Debe haber cinco opciones de ${meal.toLowerCase()}.`);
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
const remaining=remainingTargets({calories:2000,protein:120,carbs:200,fat:60},{calories:900,protein:50,carbs:null,fat:20});
assert.equal(remaining.calories,1100);
assert.equal(remaining.protein,70);
assert.equal(remaining.carbs,null,"Un macro desconocido no debe tratarse como cero.");
assert.equal(remaining.fat,40);
assert.equal(remainingTargets({},{}).calories,null);
console.log("Smart meals: 15 opciones, cinco por tiempo de comida, filtros, presupuesto, precios editables y macros desconocidos verificados.");
