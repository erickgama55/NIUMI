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
assert.equal(byId.beverage.details.volumeMl,250);
assert.equal(byId.beverage.details.sweetening,"sweetened");
assert.equal(byId.beverage.details.sweetenerAmount,null);
assert.equal(byId.beverage.details.nutrition.status,"needs_confirmation");
assert.equal(result.nutrition.status,"not_calculated");
assert.equal(result.safeguards.inventedQuantities,false);
assert.ok(result.questions.some(question=>question.item==="Salchicha"&&question.field==="quantity"));
assert.ok(!result.questions.some(question=>question.field==="volume"));
assert.ok(result.questions.some(question=>question.field==="sweetenerAmount"));

const sweetenedWater = parseNaturalFoodDescription("Tomé 350 ml de agua de jamaica con 18 g de azúcar.");
const waterDetails = sweetenedWater.items.find(item=>item.id==="beverage").details;
assert.equal(waterDetails.volumeMl,350);
assert.equal(waterDetails.sweetenerType,"sugar");
assert.equal(waterDetails.sweetenerAmount,18);
assert.equal(waterDetails.nutrition.calories,72);
assert.equal(waterDetails.nutrition.carbs,18);
assert.equal(sweetenedWater.questions.length,0);

const honeyWater = parseNaturalFoodDescription("Tomé 500 ml de agua de maracuyá con miel.");
const honeyDetails = honeyWater.items.find(item=>item.id==="beverage").details;
assert.equal(honeyDetails.volumeMl,500);
assert.equal(honeyDetails.sweetenerType,"honey");
assert.equal(honeyDetails.nutrition.status,"needs_confirmation");

const literWater = parseNaturalFoodDescription("Bebí 1.5 litros de agua de limón sin azúcar.");
const literDetails = literWater.items.find(item=>item.id==="beverage").details;
assert.equal(literDetails.volumeMl,1500);
assert.equal(literDetails.sweetening,"unsweetened");
assert.equal(literDetails.nutrition.status,"not_applicable");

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
const freshJamaica = parseNaturalFoodDescription("Tomé 400 ml de agua fresca de jamaica sin azúcar.");
const freshJamaicaDetails = freshJamaica.items.find(item=>item.id==="beverage").details;
assert.equal(freshJamaicaDetails.type,"flavored-water");
assert.equal(freshJamaicaDetails.name,"Agua de jamaica");
assert.equal(freshJamaicaDetails.volumeMl,400);
assert.equal(freshJamaicaDetails.sweetening,"unsweetened");
assert.equal(freshJamaicaDetails.nutrition.status,"not_applicable");

const freshHorchata = parseNaturalFoodDescription("Tomé 500 ml de agua fresca de horchata con 20 g de azúcar.");
const freshHorchataDetails = freshHorchata.items.find(item=>item.id==="beverage").details;
assert.equal(freshHorchataDetails.type,"flavored-water");
assert.equal(freshHorchataDetails.name,"Agua de horchata");
assert.equal(freshHorchataDetails.volumeMl,500);
assert.equal(freshHorchataDetails.sweetenerAmount,20);
assert.equal(freshHorchataDetails.nutrition.calories,80);
// Descripción completa de desayuno: frijoles refritos y varios vasos de bebida se separan sin perder cantidad.
const breakfast = parseNaturalFoodDescription("3 huevos revueltos, 2 salchichas, 3 cucharadas de frijoles refritos, dos vasos de agua de jamaica endulzada");
const breakfastById = Object.fromEntries(breakfast.items.map(item => [item.id, item]));
assert.equal(breakfastById.egg.quantity, 3);
assert.equal(breakfastById.sausage.quantity, 2);
assert.equal(breakfastById["refried-beans"].quantity, 3);
assert.equal(breakfastById["refried-beans"].unit, "cucharada");
assert.equal(breakfastById.beverage.details.name, "Agua de jamaica");
assert.equal(breakfastById.beverage.details.glassCount, 2);
assert.equal(breakfastById.beverage.details.volumeMl, 500);
assert.equal(breakfastById.beverage.details.volumeEstimated, true);
assert.equal(parseNaturalFoodDescription("Un vaso de agua natural").items.find(item=>item.id==="beverage").details.volumeMl, 250);
assert.equal(parseNaturalFoodDescription("Un vaso de agua natural").items.find(item=>item.id==="beverage").details.volumeEstimated, true);
assert.equal(parseNaturalFoodDescription("Dos vasos de agua natural").items.find(item=>item.id==="beverage").details.volumeMl, 500);

assert.equal(breakfastById.beverage.details.sweetening, "sweetened");
assert.equal(breakfastById.beverage.details.sweetenerAmount, null);
assert.ok(breakfast.questions.some(question => question.field === "sweetenerAmount"));
assert.equal(breakfast.hasUnrecognized, false);

console.log("NIÚMI conservative natural food parser: PASS");

const commaLiterWater = parseNaturalFoodDescription("Tomé 1,5 litros de agua de limón sin azúcar.");
assert.equal(commaLiterWater.items.find(item=>item.id==="beverage").details.volumeMl,1500);

const explicitPieces = parseNaturalFoodDescription("Preparé un omelette con dos huevos y una salchicha.");
const explicitPiecesById = Object.fromEntries(explicitPieces.items.map(item=>[item.id,item]));
assert.equal(explicitPiecesById.egg.quantity,2);
assert.equal(explicitPiecesById.sausage.quantity,1);
assert.equal(explicitPiecesById.egg.quantityStatus,"explicit");

const plainWater = parseNaturalFoodDescription("Tomé 500 ml de agua natural.");
const plainWaterDetails = plainWater.items.find(item=>item.id==="beverage").details;
assert.equal(plainWaterDetails.type,"plain-water");
assert.equal(plainWaterDetails.volumeMl,500);
assert.equal(plainWaterDetails.sweetening,"unsweetened");
assert.equal(plainWaterDetails.nutrition.status,"not_applicable");

const unsweetenedFlavor = parseNaturalFoodDescription("Tomé 400 ml de agua de sabor sin azúcar.");
const unsweetenedFlavorDetails = unsweetenedFlavor.items.find(item=>item.id==="beverage").details;
assert.equal(unsweetenedFlavorDetails.type,"flavored-water");
assert.equal(unsweetenedFlavorDetails.sweetening,"unsweetened");
assert.equal(unsweetenedFlavorDetails.sweetenerType,"none");
assert.equal(unsweetenedFlavorDetails.nutrition.status,"not_applicable");

const steviaWater = parseNaturalFoodDescription("Tomé 400 ml de agua de jamaica con stevia.");
const steviaDetails = steviaWater.items.find(item=>item.id==="beverage").details;
assert.equal(steviaDetails.sweetening,"sweetened");
assert.equal(steviaDetails.sweetenerType,"non_sugar_sweetener");
assert.equal(steviaDetails.nutrition.status,"needs_confirmation");

const sugarUnknownAmount = parseNaturalFoodDescription("Tomé 350 ml de agua de jamaica endulzada con azúcar.");
const sugarUnknownDetails = sugarUnknownAmount.items.find(item=>item.id==="beverage").details;
assert.equal(sugarUnknownDetails.sweetening,"sweetened");
assert.equal(sugarUnknownDetails.sweetenerType,"sugar");
assert.ok(sugarUnknownAmount.questions.some(question=>question.field==="sweetenerAmount"));

const mineralWater = parseNaturalFoodDescription("Bebí 600 ml de agua mineral.");
const mineralDetails = mineralWater.items.find(item=>item.id==="beverage").details;
assert.equal(mineralDetails.type,"mineral-water");
assert.equal(mineralDetails.sweetening,"unsweetened");
assert.equal(mineralDetails.nutrition.status,"not_applicable");


// Platos compuestos y medidas coloquiales: reconocer sin inventar gramajes.
const pozoleBowl = parseNaturalFoodDescription("Un plato hondo de pozole con dos tostadas y un puño de rábanos.");
const pozoleItems = Object.fromEntries(pozoleBowl.items.map(item => [item.id, item]));
assert.equal(pozoleItems.pozole.quantity, 1);
assert.equal(pozoleItems.pozole.unit, "plato hondo");
assert.equal(pozoleItems.tostada.quantity, 2);
assert.equal(pozoleItems.tostada.unit, "pieza");
assert.equal(pozoleItems.radish.quantity, 1);
assert.equal(pozoleItems.radish.unit, "puño");
assert.equal(pozoleBowl.hasUnrecognized, false);
assert.equal(pozoleBowl.nutrition.status, "not_calculated");

const pozoleExplicit = parseNaturalFoodDescription("Un plato de pozole rojo, dos tostadas horneadas y 30 gramos de rábanos.");
const pozoleExplicitItems = Object.fromEntries(pozoleExplicit.items.map(item => [item.id, item]));
assert.equal(pozoleExplicitItems.pozole.quantity, 1);
assert.equal(pozoleExplicitItems.pozole.unit, "plato");
assert.equal(pozoleExplicitItems.tostada.quantity, 2);
assert.equal(pozoleExplicitItems.radish.quantity, 30);
assert.equal(pozoleExplicitItems.radish.unit, "g");

const pozoleWithoutExtras = parseNaturalFoodDescription("Pozole con tostadas, sin crema ni aguacate.");
const pozoleWithoutIds = new Set(pozoleWithoutExtras.items.map(item => item.id));
assert.ok(pozoleWithoutIds.has("pozole"));
assert.ok(pozoleWithoutIds.has("tostada"));
assert.ok(!pozoleWithoutIds.has("cream"));
assert.ok(!pozoleWithoutIds.has("avocado"));
assert.ok(pozoleWithoutExtras.excluded.some(item => item.id === "cream"));
assert.ok(pozoleWithoutExtras.excluded.some(item => item.id === "avocado"));
assert.equal(pozoleWithoutExtras.hasUnrecognized, false);

const radishOnly = parseNaturalFoodDescription("Comí dos tostadas y un puño de rábanos.");
const radishOnlyItems = Object.fromEntries(radishOnly.items.map(item => [item.id, item]));
assert.equal(radishOnlyItems.tostada.quantity, 2);
assert.equal(radishOnlyItems.radish.quantity, 1);
assert.equal(radishOnlyItems.radish.unit, "puño");

// Bebidas múltiples y volúmenes inválidos: nunca asignar una cantidad por inferencia.
const twoDrinks = parseNaturalFoodDescription("Tomé 300 ml de agua natural y 250 ml de refresco.");
const twoDrinkDetails = twoDrinks.items.find(item=>item.id==="beverage").details;
assert.equal(twoDrinkDetails.multipleBeverages,true);
assert.equal(twoDrinkDetails.volumeMl,null);
assert.equal(twoDrinkDetails.nutrition.status,"needs_confirmation");
assert.ok(twoDrinks.questions.some(question=>question.field==="multipleBeverages"));

const mixedWithoutSecondVolume = parseNaturalFoodDescription("Tomé 300 ml de agua natural y un refresco.");
const mixedDetails = mixedWithoutSecondVolume.items.find(item=>item.id==="beverage").details;
assert.equal(mixedDetails.multipleBeverages,true);
assert.equal(mixedDetails.volumeMl,null);

for (const invalidVolume of ["0 ml", "menos 250 ml", "25000 ml"]) {
  const result = parseNaturalFoodDescription(`Tomé ${invalidVolume} de agua natural.`);
  const details = result.items.find(item=>item.id==="beverage").details;
  assert.equal(details.volumeMl,null,invalidVolume);
  assert.equal(details.volumeInvalid,true,invalidVolume);
  assert.equal(details.needsConfirmation,true,invalidVolume);
  assert.ok(result.questions.some(question=>question.field==="volume"),invalidVolume);
}

const conflictingSugar = parseNaturalFoodDescription("Tomé 350 ml de agua de jamaica sin azúcar pero con 12 g de azúcar.");
const conflictingSugarDetails = conflictingSugar.items.find(item=>item.id==="beverage").details;
assert.equal(conflictingSugarDetails.conflict,true);
assert.equal(conflictingSugarDetails.sweetening,"sweetened");
assert.equal(conflictingSugarDetails.sweetenerAmount,12);
assert.equal(conflictingSugarDetails.nutrition.status,"calculated");
assert.ok(conflictingSugar.questions.some(question=>question.field==="sweeteningConflict"));

const honeyWithoutAmount = parseNaturalFoodDescription("Tomé 400 ml de agua de limón con miel.");
const honeyWithoutAmountDetails = honeyWithoutAmount.items.find(item=>item.id==="beverage").details;
assert.equal(honeyWithoutAmountDetails.sweetenerType,"honey");
assert.equal(honeyWithoutAmountDetails.sweetenerAmount,null);
assert.equal(honeyWithoutAmountDetails.nutrition.status,"needs_confirmation");
assert.ok(honeyWithoutAmount.questions.some(question=>question.field==="sweetenerAmount"));

const repeatedSameDrink = parseNaturalFoodDescription("Tomé 300 ml de agua natural y después otro vaso de agua natural.");
const repeatedSameDrinkDetails = repeatedSameDrink.items.find(item=>item.id==="beverage").details;
assert.equal(repeatedSameDrinkDetails.multipleBeverages,true);
assert.equal(repeatedSameDrinkDetails.volumeMl,null);
assert.ok(repeatedSameDrink.questions.some(question=>question.field==="multipleBeverages"));

const addedSugarContradiction = parseNaturalFoodDescription("Tomé 350 ml de agua de jamaica sin azúcar añadida pero con 10 g de azúcar.");
const addedSugarContradictionDetails = addedSugarContradiction.items.find(item=>item.id==="beverage").details;
assert.equal(addedSugarContradictionDetails.conflict,true);
assert.equal(addedSugarContradictionDetails.sweetenerAmount,10);
assert.ok(addedSugarContradiction.questions.some(question=>question.field==="sweeteningConflict"));

const addedSugarAlone = parseNaturalFoodDescription("Tomé 400 ml de agua fresca de jamaica sin azúcar añadida.");
const addedSugarAloneDetails = addedSugarAlone.items.find(item=>item.id==="beverage").details;
assert.equal(addedSugarAloneDetails.sweetening,"unsweetened");
assert.equal(addedSugarAloneDetails.conflict,false);
assert.equal(addedSugarAloneDetails.nutrition.status,"not_applicable");

const excludedSecondDrink = parseNaturalFoodDescription("Tomé 300 ml de agua natural; no tomé refresco.");
const excludedSecondDrinkDetails = excludedSecondDrink.items.find(item=>item.id==="beverage").details;
assert.equal(excludedSecondDrinkDetails.type,"plain-water");
assert.equal(excludedSecondDrinkDetails.multipleBeverages,false);
assert.equal(excludedSecondDrinkDetails.volumeMl,300);
