import assert from "node:assert/strict";
import { normalizeFoodEquivalenceKey, validateFoodEquivalence, resolveFoodQuantityToGrams, resolveRecipeIngredientGrams } from "../food-equivalences.mjs";

assert.equal(normalizeFoodEquivalenceKey("  Manzána Verde "), "manzana verde");
assert.equal(validateFoodEquivalence({foodName:"",unit:"pieza",gramsPerUnit:150,confirmed:true}).code,"FOOD_REQUIRED");
assert.equal(validateFoodEquivalence({foodName:"Huevo",unit:"pieza",gramsPerUnit:50,confirmed:false}).code,"USER_CONFIRMATION_REQUIRED");
assert.equal(validateFoodEquivalence({foodName:"Huevo",unit:"pieza",gramsPerUnit:0,confirmed:true}).code,"GRAMS_INVALID");
const valid=validateFoodEquivalence({foodName:"Huevo",unit:"pieza",gramsPerUnit:50,confirmed:true});
assert.equal(valid.ok,true);
const equivalences=[{id:"eq-egg",kind:"foodEquivalence",data:valid.value}];
assert.deepEqual(resolveFoodQuantityToGrams({foodName:"Huevo",quantity:2,unit:"pieza",equivalences}),{ok:true,grams:100,method:"user-confirmed",equivalenceId:"eq-egg",gramsPerUnit:50});
assert.equal(resolveFoodQuantityToGrams({foodName:"Aguacate",quantity:1,unit:"pieza",equivalences}).code,"EQUIVALENCE_NOT_FOUND");
assert.equal(resolveFoodQuantityToGrams({foodName:"huevos",quantity:2,unit:"pieza",equivalences}).grams,100,
  "Plural recipe names should reuse the confirmed singular food equivalence.");
const frijolEquivalences=[{id:"eq-bean",data:{foodKey:"frijol",unit:"taza",gramsPerUnit:180,confirmed:true}}];
assert.equal(resolveFoodQuantityToGrams({foodName:"frijoles",quantity:0.5,unit:"taza",equivalences:frijolEquivalences}).grams,90);
const appleEquivalences=[{id:"eq-apple",data:{foodKey:"manzana",unit:"pieza",gramsPerUnit:150,confirmed:true}}];
assert.equal(resolveFoodQuantityToGrams({foodName:"manzanas",quantity:1,unit:"pieza",equivalences:appleEquivalences}).grams,150);
assert.equal(resolveFoodQuantityToGrams({foodName:"Huevo",quantity:2,unit:"taza",equivalences}).code,"EQUIVALENCE_NOT_FOUND");
assert.equal(resolveFoodQuantityToGrams({foodName:"Huevo",quantity:100,unit:"g",equivalences}).grams,100);
assert.equal(resolveFoodQuantityToGrams({foodName:"Huevo",quantity:0,unit:"pieza",equivalences}).code,"QUANTITY_INVALID");
console.log("NIÚMI food equivalences: PASS");

const recipeIngredient = { name: "Manzanas", quantityValue: 2, quantityUnit: "pieza", grams: null };
assert.deepEqual(resolveRecipeIngredientGrams(recipeIngredient, appleEquivalences), {
  ok: true, grams: 300, method: "user-confirmed", equivalenceId: "eq-apple", gramsPerUnit: 150
});
assert.equal(resolveRecipeIngredientGrams({ name: "Aguacate", quantityValue: 1, quantityUnit: "pieza" }, []).code, "EQUIVALENCE_NOT_FOUND");
assert.deepEqual(resolveRecipeIngredientGrams({ name: "Arroz", grams: 75, quantityValue: 1, quantityUnit: "taza" }, []), {
  ok: true, grams: 75, method: "saved-mass"
});
