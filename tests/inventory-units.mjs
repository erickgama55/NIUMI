import assert from "node:assert/strict";
import { normalizeInventoryUnit, toComparableQuantity, toComparableMass } from "../inventory-units.mjs";
import { auditWeeklyInventory } from "../recipe-engine.mjs";

assert.equal(normalizeInventoryUnit("kilogramos"), "kg");
assert.deepEqual(toComparableQuantity({quantity:1.5,unit:"kg"}), {quantity:1500,unit:"g",reason:null});
assert.deepEqual(toComparableQuantity({quantity:2,unit:"L"}), {quantity:2000,unit:"ml",reason:null});
assert.equal(toComparableMass({quantity:4,unit:"piezas"}).quantity, null, "Piece weights must never be guessed.");
assert.equal(toComparableMass({quantity:2,unit:"paquete"}).quantity, null, "Package contents must never be guessed.");
assert.equal(toComparableMass({quantity:4,unit:"pieza",equivalenceValue:125,equivalenceUnit:"g"}).quantity, 500);
assert.equal(toComparableMass({quantity:3,unit:"paquete",equivalenceValue:0.5,equivalenceUnit:"kg"}).quantity, 1500);
assert.equal(toComparableMass({quantity:250,unit:"ml"}).quantity, null, "Volume is not mass without density.");
assert.equal(toComparableMass({quantity:250,unit:"ml",densityGPerMl:1.04}).quantity, 260);
assert.equal(toComparableMass({quantity:1,unit:"pieza",equivalenceValue:2,equivalenceUnit:"L"}).quantity, null, "A volume equivalence needs density before comparing with grams.");

const plans=[{data:{recipeId:"r",servings:1}}];
const recipes=[{id:"r",data:{servings:1,ingredients:[{name:"Manzana",grams:500},{name:"Arroz",grams:300}]}}];
const inventory=[
 {data:{product:"Manzana",quantity:4,unit:"pieza",equivalenceValue:125,equivalenceUnit:"g",cost:40,status:"Disponible"}},
 {data:{product:"Arroz",quantity:1,unit:"paquete",equivalenceValue:0.5,equivalenceUnit:"kg",cost:30,status:"Disponible"}}
];
const gaps=auditWeeklyInventory({plans,recipes,inventory});
assert.equal(gaps.length,1);
assert.equal(gaps[0].name,"Arroz");
assert.equal(gaps[0].missing,0); // package has 500 g, requirement is 300 g
assert.equal(gaps[0].costEstimate,0);
