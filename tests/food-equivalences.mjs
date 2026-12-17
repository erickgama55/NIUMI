import assert from "node:assert/strict";
import { normalizeFoodEquivalenceKey, validateFoodEquivalence, resolveFoodQuantityToGrams } from "../food-equivalences.mjs";

assert.equal(normalizeFoodEquivalenceKey("  Manzána Verde "), "manzana verde");
assert.equal(validateFoodEquivalence({foodName:"",unit:"pieza",gramsPerUnit:150,confirmed:true}).code,"FOOD_REQUIRED");
assert.equal(validateFoodEquivalence({foodName:"Huevo",unit:"pieza",gramsPerUnit:50,confirmed:false}).code,"USER_CONFIRMATION_REQUIRED");
assert.equal(validateFoodEquivalence({foodName:"Huevo",unit:"pieza",gramsPerUnit:0,confirmed:true}).code,"GRAMS_INVALID");
const valid=validateFoodEquivalence({foodName:"Huevo",unit:"pieza",gramsPerUnit:50,confirmed:true});
assert.equal(valid.ok,true);
const equivalences=[{id:"eq-egg",kind:"foodEquivalence",data:valid.value}];
assert.deepEqual(resolveFoodQuantityToGrams({foodName:"Huevo",quantity:2,unit:"pieza",equivalences}),{ok:true,grams:100,method:"user-confirmed",equivalenceId:"eq-egg",gramsPerUnit:50});
assert.equal(resolveFoodQuantityToGrams({foodName:"Aguacate",quantity:1,unit:"pieza",equivalences}).code,"EQUIVALENCE_NOT_FOUND");
assert.equal(resolveFoodQuantityToGrams({foodName:"Huevo",quantity:2,unit:"taza",equivalences}).code,"EQUIVALENCE_NOT_FOUND");
assert.equal(resolveFoodQuantityToGrams({foodName:"Huevo",quantity:100,unit:"g",equivalences}).grams,100);
assert.equal(resolveFoodQuantityToGrams({foodName:"Huevo",quantity:0,unit:"pieza",equivalences}).code,"QUANTITY_INVALID");
console.log("NIÚMI food equivalences: PASS");
