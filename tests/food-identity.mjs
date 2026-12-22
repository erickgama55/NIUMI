import assert from "node:assert/strict";
import { describeFoodIdentity, foodIdentityMatches } from "../food-identity.mjs";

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
console.log("NIÚMI food identity safeguards: PASS");
