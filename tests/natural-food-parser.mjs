import assert from "node:assert/strict";
import { parseNaturalFoodDescription } from "../natural-food-parser.mjs";

const result = parseNaturalFoodDescription("Hoy comí un omelette de dos huevos relleno de salchicha quesillo y jitomate. También un vaso de agua de maracuyá endulzada.");
assert.equal(result.status,"needs_review");
const byId = Object.fromEntries(result.items.map(item=>[item.id,item]));
assert.equal(byId.egg.quantity,2);
assert.equal(byId.egg.unit,"pieza");
assert.equal(byId.sausage.quantity,null);
assert.equal(byId.sausage.quantityStatus,"unknown");
assert.equal(byId.quesillo.quantity,null);
assert.equal(byId.tomato.quantity,null);
assert.equal(byId.oil,undefined);
assert.equal(byId.butter,undefined);
assert.equal(byId.beverage.details.volumeMl,null);
assert.equal(byId.beverage.details.sweetening,"sweetened");
assert.equal(byId.beverage.details.sweetenerAmount,null);
assert.equal(result.nutrition.status,"not_calculated");
assert.equal(result.safeguards.inventedQuantities,false);
assert.ok(result.questions.some(question=>question.item==="Salchicha"&&question.field==="quantity"));
assert.ok(result.questions.some(question=>question.field==="volume"));
assert.ok(result.questions.some(question=>question.field==="sweetenerAmount"));

const explicit = parseNaturalFoodDescription("Comí 2 huevos y 1 salchicha.");
const explicitById = Object.fromEntries(explicit.items.map(item=>[item.id,item]));
assert.equal(explicitById.egg.quantity,2);
assert.equal(explicitById.sausage.quantity,1);

const omeletteWithFat = parseNaturalFoodDescription("Omelette de dos huevos con mantequilla y aceite.");
const omeletteIds = new Set(omeletteWithFat.items.map(item=>item.id));
assert.ok(omeletteIds.has("egg"));
assert.ok(omeletteIds.has("butter"));
assert.ok(omeletteIds.has("oil"));

const unknown = parseNaturalFoodDescription("Omelette con quesillo.");
assert.equal(unknown.items[0].quantity,null);
assert.equal(unknown.nutrition.status,"not_calculated");

assert.equal(parseNaturalFoodDescription("").status,"empty");
console.log("NIÚMI conservative natural food parser: PASS");
