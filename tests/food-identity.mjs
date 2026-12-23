import assert from "node:assert/strict";
import { describeFoodIdentity, foodIdentityMatches, findCompatibleFoodCatalogEntries } from "../food-identity.mjs";

assert.equal(describeFoodIdentity("egg","omelette de dos huevos").preparation,"cooked");
assert.equal(describeFoodIdentity("tomato","jitomate crudo").preparation,"raw");
assert.equal(describeFoodIdentity("tomato","salsa de jitomate").preparation,"cooked");
assert.equal(describeFoodIdentity("quesillo","quesillo").preparation,"unspecified");
assert.equal(foodIdentityMatches({foodId:"sausage",foodName:"Salchicha",brand:"FUD"},{food:"Salchicha",brand:"FUD"}),true);
assert.equal(foodIdentityMatches({foodId:"sausage",foodName:"Salchicha",brand:"FUD"},{food:"Salchicha",brand:"Kir"}),false);
assert.equal(foodIdentityMatches({foodId:"sausage",foodName:"Salchicha"},{food:"Salchicha",brand:"FUD"}),false);
assert.equal(foodIdentityMatches({foodId:"tomato",foodName:"Jitomate",preparation:"raw"},{food:"Jitomate",state:"cooked"}),false);
assert.equal(foodIdentityMatches({foodId:"quesillo",foodName:"Quesillo"},{food:"Queso fresco"}),false);

assert.equal(foodIdentityMatches({foodId:"quesillo",foodName:"Quesillo"},{food:"Queso Oaxaca"}),true);
assert.equal(foodIdentityMatches({foodId:"quesillo",foodName:"Quesillo"},{food:"Queso"}),false);
assert.equal(foodIdentityMatches({foodId:"quesillo",foodName:"Quesillo",preparation:"melted"},{food:"Quesillo",state:"Fundido"}),true);
assert.equal(foodIdentityMatches({foodId:"quesillo",foodName:"Quesillo",preparation:"melted"},{food:"Quesillo",state:"Cocido"}),false);
assert.equal(foodIdentityMatches({foodId:"sausage",foodName:"Salchicha",brand:"FUD"},{food:"Salchicha",brand:"fud"}),true);
assert.equal(foodIdentityMatches({foodId:"egg",foodName:"Huevo",preparation:"cooked"},{food:"Huevo",state:"Crudo"}),false);

const compatibleCatalog = [
  { id:"q1", data:{food:"Quesillo",state:"Fundido"} },
  { id:"q2", data:{food:"Queso",state:"Fundido"} },
  { id:"s1", data:{food:"Salchicha",brand:"FUD",state:"Cocido"} },
  { id:"s2", data:{food:"Salchicha",brand:"Kir",state:"Cocido"} },
  { id:"s3", data:{food:"Salchicha",state:"Cocido"} },
  { id:"e1", data:{food:"Huevo",state:"Cocido"} },
  { id:"e2", data:{food:"Huevo",state:"Crudo"} }
];
assert.deepEqual(
  findCompatibleFoodCatalogEntries({foodId:"quesillo",foodName:"Quesillo",preparation:"melted"},compatibleCatalog).map(entry=>entry.id),
  ["q1"]
);
assert.deepEqual(
  findCompatibleFoodCatalogEntries({foodId:"sausage",foodName:"Salchicha",preparation:"cooked"},compatibleCatalog).map(entry=>entry.id),
  ["s1","s2"]
);
assert.deepEqual(
  findCompatibleFoodCatalogEntries({foodId:"egg",foodName:"Huevo",preparation:"cooked"},compatibleCatalog).map(entry=>entry.id),
  ["e1"]
);
console.log("NIÚMI food identity safeguards: PASS");
