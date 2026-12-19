import assert from "node:assert/strict";
import {scaleFood,compareSubstitution,buildEmergencyMeals,calculateRecipeTotals,auditWeeklyInventory,analyzeRecipeAvailability,suggestRecipeSubstitutions} from "../recipe-engine.mjs";
const food=(id,name,calories,protein,cost)=>({id,data:{food:name,portion:"100 g",calories,protein,carbs:0,fat:0,cost}});
const chicken=food("c","Pollo",165,31,30),egg=food("e","Huevo",143,13,22),beans=food("b","Frijoles cocidos",127,8.7,12);
assert.equal(scaleFood(chicken,150).protein,46.5);
const portionKg={id:"rice",data:{food:"Arroz",portion:"0.5 kg",calories:650,protein:12,carbs:140,fat:2}};assert.equal(scaleFood(portionKg,250).calories,325);const portionUnknown={id:"portion",data:{food:"Sopa",portion:"1 porción",calories:120,protein:5,carbs:18,fat:3,cost:10}};assert.equal(scaleFood(portionUnknown,250).calories,null,"Unknown portion units must not create fabricated gram scaling.");
const missingPortion={id:"missing-portion",data:{food:"Alimento sin porción",calories:200,protein:10,carbs:20,fat:5,cost:15}};
assert.equal(scaleFood(missingPortion,100).calories,null,"Missing portion basis must remain unknown instead of assuming 100 g.");
assert.equal(scaleFood(missingPortion,100).cost,null,"Cost cannot be scaled without a verified portion basis.");
assert.throws(()=>compareSubstitution({...chicken,grams:null},egg),/gramos verificables/,"Substitution comparison must not invent a 100 g default.");
const diff=compareSubstitution({...chicken,grams:150},egg);assert.equal(diff.replacement.protein,19.5);assert.equal(diff.delta.protein,-27);
const emergency=buildEmergencyMeals({foods:[food("e","Huevo",143,13,22),food("t","Tortilla",218,5.7,3),food("f","Frijoles",127,8.7,12),food("j","Jitomate",18,.9,4)],availableIds:["e","t","f","j"]});
assert.ok(emergency.length>=3);assert.equal(buildEmergencyMeals({foods:[chicken],availableIds:["c"]}).length,0);
const total=calculateRecipeTotals([scaleFood(chicken,150),scaleFood(egg,100)],2);assert.equal(total.totals.protein,59.5);assert.equal(total.perServing.protein,29.75);

const plans=[{data:{recipeId:"r",servings:2}}],recipes=[{id:"r",data:{servings:1,ingredients:[{name:"Pollo",grams:150},{name:"Frijoles",grams:80}]}}],inventory=[{data:{product:"Pollo",quantity:0.2,unit:"kg",cost:60,status:"Disponible"}},{data:{product:"Frijoles",quantity:50,unit:"g",cost:5,status:"Disponible"}}];
const gaps=auditWeeklyInventory({plans,recipes,inventory});
assert.equal(gaps.length,2);const beanGap=gaps.find(x=>x.name==="Frijoles"),chickenGap=gaps.find(x=>x.name==="Pollo");assert.equal(beanGap.needed,160);assert.equal(beanGap.available,50);assert.equal(beanGap.missing,110);assert.equal(chickenGap.missing,100);assert.equal(chickenGap.costEstimate,30);
const weighted=auditWeeklyInventory({plans,recipes,inventory:[{data:{product:"Pollo",quantity:0.1,unit:"kg",cost:20,status:"Disponible"}},{data:{product:"Pollo",quantity:0.1,unit:"kg",cost:40,status:"Disponible"}}]});assert.equal(weighted.find(x=>x.name==="Pollo").costEstimate,30);
assert.equal(auditWeeklyInventory({plans,recipes,inventory:[{data:{product:"Pollo",quantity:0.2,unit:"kg",cost:60,status:"Disponible"}},{data:{product:"Frijoles",quantity:200,unit:"g",status:"Agotado"}}]}).length,2);

const availabilityRecipe={id:"portion-test",data:{name:"Arroz con pollo",servings:2,ingredients:[{name:"Arroz",grams:300},{name:"Pollo",grams:400},{name:"Aceite",grams:20}]}};
const availabilityStock=[
 {data:{product:"Arroz",quantity:0.5,unit:"kg",status:"Disponible"}},
 {data:{product:"Pollo",quantity:0.3,unit:"kg",status:"Disponible"}},
 {data:{product:"Aceite",quantity:1,unit:"botella",status:"Disponible"}}
];
const availability=analyzeRecipeAvailability({recipe:availabilityRecipe,inventory:availabilityStock,servings:2});
assert.equal(availability.ingredients.find(x=>x.name==="Arroz").status,"sufficient");
assert.equal(availability.ingredients.find(x=>x.name==="Pollo").status,"insufficient");
assert.equal(availability.ingredients.find(x=>x.name==="Pollo").missing,100);
assert.equal(availability.ingredients.find(x=>x.name==="Aceite").status,"unknown","Unconfigured package units must remain unknown.");
assert.equal(availability.canPrepare,false);
const expiredAvailability = analyzeRecipeAvailability({
 recipe: {id:"expired-stock",data:{servings:1,ingredients:[{name:"Arroz",grams:100}]}},
 inventory: [{data:{product:"Arroz",quantity:1,unit:"kg",status:"Disponible",expiry:"2000-01-01"}}]
});
assert.equal(expiredAvailability.ingredients[0].status,"insufficient",
 "Expired stock must not satisfy recipe requirements.");
const unknownExpiryAvailability = analyzeRecipeAvailability({
 recipe: {id:"unknown-expiry",data:{servings:1,ingredients:[{name:"Arroz",grams:100}]}},
 inventory: [{data:{product:"Arroz",quantity:1,unit:"kg",status:"Disponible",expiry:"2026-99-99"}}]
});
assert.equal(unknownExpiryAvailability.ingredients[0].status,"unknown",
 "An invalid expiry date must not be treated as available.");

assert.equal(availability.maxServings,null,"Unknown stock equivalence must prevent a confident maximum-serving estimate.");
const knownAvailability=analyzeRecipeAvailability({recipe:{id:"simple",data:{servings:2,ingredients:[{name:"Arroz",grams:300},{name:"Pollo",grams:400}]}},inventory:availabilityStock,servings:1});
assert.equal(knownAvailability.maxServings,1.5);
assert.equal(knownAvailability.canPrepare,true);
const partialUnknown=analyzeRecipeAvailability({recipe:availabilityRecipe,inventory:[...availabilityStock,{data:{product:"Aceite",quantity:100,unit:"g",status:"Disponible"}}],servings:2});
assert.equal(partialUnknown.maxServings,null,"An unmeasured stock row must prevent a precise maximum-serving claim.");
const incompleteRecipe=analyzeRecipeAvailability({recipe:{id:"incomplete",data:{servings:1,ingredients:[{name:"Arroz",grams:100},{name:"Ingrediente",grams:null}]}},inventory:availabilityStock});
assert.equal(incompleteRecipe.maxServings,null,"Missing recipe quantities must prevent a precise maximum-serving claim.");


const tofu=food("tofu","Tofu",80,10,18),cheese=food("cheese","Queso",300,20,35);
const subStock=[{data:{product:"Tofu",quantity:0.2,unit:"kg",status:"Disponible"}},{data:{product:"Queso",quantity:50,unit:"g",status:"Disponible"}}];
const suggestions=suggestRecipeSubstitutions({original:chicken,foods:[chicken,tofu,cheese],inventory:subStock,grams:100});
assert.deepEqual(suggestions.map(x=>x.foodId),["tofu"]);
assert.equal(suggestions[0].replacement.protein,10);
assert.equal(suggestions[0].delta.protein,-21);
assert.equal(suggestRecipeSubstitutions({original:chicken,foods:[tofu],inventory:[{data:{product:"Tofu",quantity:1,unit:"botella",status:"Disponible"}}],grams:100}).length,0);
assert.equal(suggestRecipeSubstitutions({original:chicken,foods:[tofu],inventory:subStock,grams:250}).length,0);
console.log("NIÚMI recipe engine: PASS");
