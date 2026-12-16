import assert from "node:assert/strict";
import {scaleFood,compareSubstitution,buildEmergencyMeals,calculateRecipeTotals,auditWeeklyInventory} from "../recipe-engine.mjs";
const food=(id,name,calories,protein,cost)=>({id,data:{food:name,portion:"100 g",calories,protein,carbs:0,fat:0,cost}});
const chicken=food("c","Pollo",165,31,30),egg=food("e","Huevo",143,13,22),beans=food("b","Frijoles cocidos",127,8.7,12);
assert.equal(scaleFood(chicken,150).protein,46.5);
const diff=compareSubstitution({...chicken,grams:150},egg);assert.equal(diff.replacement.protein,19.5);assert.equal(diff.delta.protein,-27);
const emergency=buildEmergencyMeals({foods:[food("e","Huevo",143,13,22),food("t","Tortilla",218,5.7,3),food("f","Frijoles",127,8.7,12),food("j","Jitomate",18,.9,4)],availableIds:["e","t","f","j"]});
assert.ok(emergency.length>=3);assert.equal(buildEmergencyMeals({foods:[chicken],availableIds:["c"]}).length,0);
const total=calculateRecipeTotals([scaleFood(chicken,150),scaleFood(egg,100)],2);assert.equal(total.totals.protein,59.5);assert.equal(total.perServing.protein,29.75);

const plans=[{data:{recipeId:"r",servings:2}}],recipes=[{id:"r",data:{servings:1,ingredients:[{name:"Pollo",grams:150},{name:"Frijoles",grams:80}]}}],inventory=[{data:{product:"Pollo",quantity:0.2,unit:"kg",cost:60,status:"Disponible"}},{data:{product:"Frijoles",quantity:50,unit:"g",cost:5,status:"Disponible"}}];
const gaps=auditWeeklyInventory({plans,recipes,inventory});
assert.equal(gaps.length,1);assert.equal(gaps[0].name,"Frijoles");assert.equal(gaps[0].needed,160);assert.equal(gaps[0].available,50);assert.equal(gaps[0].missing,110);
assert.equal(auditWeeklyInventory({plans,recipes,inventory:[{data:{product:"Pollo",quantity:0.2,unit:"kg",cost:60,status:"Disponible"}},{data:{product:"Frijoles",quantity:200,unit:"g",status:"Agotado"}}]}).length,1);
console.log("NIÚMI recipe engine: PASS");
