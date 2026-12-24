import test from "node:test";
import assert from "node:assert/strict";
import { buildNextMealGuidance } from "../next-meal-guidance.mjs";
import { summarizeDailyNutrition } from "../food-flow-engine.mjs";
import { matchMealInventory } from "../smart-meals.mjs";
const now=new Date(2026,11,18,13,0,0),targets={source:"confirmed-assessment",calories:2000,protein:150};
const breakfast={id:"meal-1",kind:"nutricion",createdAt:new Date(2026,11,18,8,0,0).toISOString(),data:{meal:"Desayuno",calories:"500",protein:"40"}};
test("no recomienda si las metas no están confirmadas",()=>assert.equal(buildNextMealGuidance({records:[breakfast],targets:{calories:2000,protein:150},now}).status,"targets_unconfirmed"));
test("pide un registro real antes de personalizar la siguiente comida",()=>assert.equal(buildNextMealGuidance({records:[],targets,now}).status,"no_meals"));
test("no completa nutrientes faltantes con estimaciones",()=>{const result=buildNextMealGuidance({records:[{...breakfast,data:{meal:"Desayuno",calories:"500",protein:""}}],targets,now});assert.equal(result.status,"incomplete_data");assert.deepEqual(result.missing,["protein"]);});
test("elige comida según hora, consumo real y existencias disponibles",()=>{const stock={id:"stock-1",kind:"inventario",createdAt:now.toISOString(),data:{product:"pechuga de pollo",status:"Disponible"}};const before=structuredClone(targets);const result=buildNextMealGuidance({records:[breakfast,stock],targets,now});assert.equal(result.status,"ready");assert.equal(result.mealType,"Comida");assert.equal(result.consumed.calories,500);assert.equal(result.consumed.protein,40);assert.equal(result.remaining.calories,1500);assert.equal(result.remaining.protein,110);assert.ok(result.options.length>0);assert.ok(result.options.every(option=>option.meal==="Comida"));assert.deepEqual(targets,before);});
test("no vuelve a sugerir una comida principal ya registrada",()=>{const records=[breakfast,{id:"meal-2",kind:"nutricion",createdAt:new Date(2026,11,18,12,0,0).toISOString(),data:{meal:"Comida",calories:"600",protein:"45"}},{id:"meal-3",kind:"nutricion",createdAt:new Date(2026,11,18,19,0,0).toISOString(),data:{meal:"Cena",calories:"400",protein:"30"}}];assert.equal(buildNextMealGuidance({records,targets,now:new Date(2026,11,18,20,0,0)}).status,"all_meals_logged");});
test("ignora registros de otros días y posteriores a la hora actual",()=>{const future={id:"future",kind:"nutricion",createdAt:new Date(2026,11,18,15,0,0).toISOString(),data:{meal:"Comida",calories:"700",protein:"50"}};const yesterday={id:"yesterday",kind:"nutricion",createdAt:new Date(2026,11,17,20,0,0).toISOString(),data:{meal:"Cena",calories:"600",protein:"40"}};const result=buildNextMealGuidance({records:[breakfast,future,yesterday],targets,now});assert.equal(result.status,"ready");assert.equal(result.mealType,"Comida");assert.equal(result.mealCount,1);});

const personalRecipe={id:"personal-1",kind:"recetas",profileId:"owner",data:{name:"Pollo casero con arroz",servings:2,calories:900,protein:80,cost:60,ingredients:[{name:"Pechuga de pollo"},{name:"Mole artesanal especial"}]}};
test("incluye recetas personales con macros completos y calcula valores por porción",()=>{const stock={id:"stock-personal",kind:"inventario",profileId:"owner",createdAt:now.toISOString(),data:{product:"Mole artesanal especial",status:"Disponible"}};const chicken={id:"stock-chicken",kind:"inventario",profileId:"owner",createdAt:now.toISOString(),data:{product:"Pechuga de pollo",status:"Disponible"}};const result=buildNextMealGuidance({records:[breakfast,personalRecipe,stock,chicken],targets,now});const option=result.options.find(item=>item.id==="personal-1");assert.ok(option);assert.equal(option.origin,"personal");assert.equal(option.kcal,450);assert.equal(option.protein,40);assert.equal(option.cost,30);});
test("omite recetas personales con calorías o proteína incompletas",()=>{const incomplete={...personalRecipe,id:"incomplete",data:{...personalRecipe.data,protein:null}};const result=buildNextMealGuidance({records:[breakfast,incomplete],targets,now});assert.ok(!result.options.some(item=>item.id==="incomplete"));});
test("no mezcla recetas de otro perfil en la recomendación",()=>{const foreign={...personalRecipe,id:"paty-recipe",profileId:"paty"};const result=buildNextMealGuidance({records:[breakfast,foreign],profileId:"owner",targets,now});assert.ok(!result.options.some(item=>item.id==="paty-recipe"));});
test("respeta alergias confirmadas al evaluar recetas personales",()=>{const eggRecipe={...personalRecipe,id:"egg-recipe",data:{...personalRecipe.data,name:"Tortilla de huevo",ingredients:[{name:"Huevo"},{name:"Arroz"}]}};const assessment={confirmed:true,evaluation:{hardConstraints:{allergies:["huevo"]}}};const result=buildNextMealGuidance({records:[breakfast,eggRecipe],targets,assessment,now});assert.ok(!result.options.some(item=>item.id==="egg-recipe"));});

test("next meal guidance uses exactly the same deduplicated daily intake as the dashboard",()=>{
 const plan={id:"plan-1",kind:"plansemanal",profileId:"owner",createdAt:new Date(2026,11,18,7).toISOString(),data:{calories:"900",protein:"90"}};
 const actual={id:"planned-meal:plan-1",kind:"nutricion",profileId:"owner",createdAt:new Date(2026,11,18,8).toISOString(),data:{plannedMealId:"plan-1",meal:"Desayuno",calories:"500",protein:"40"}};
 const duplicate={id:"duplicate",kind:"nutricion",profileId:"owner",createdAt:new Date(2026,11,18,8,1).toISOString(),data:{plannedMealId:"plan-1",meal:"Desayuno",calories:"500",protein:"40"}};
 const rows=[plan,actual,duplicate];
 const dashboard=summarizeDailyNutrition(rows,{profileId:"owner",now});
 const guidance=buildNextMealGuidance({records:rows,profileId:"owner",targets,now});
 assert.equal(dashboard.totals.calories.value,500);
 assert.equal(dashboard.totals.protein.value,40);
 assert.equal(guidance.status,"ready");
 assert.equal(guidance.consumed.calories,dashboard.totals.calories.value);
 assert.equal(guidance.consumed.protein,dashboard.totals.protein.value);
});
test("next meal guidance excludes future records and records from other profiles",()=>{
 const other={...breakfast,id:"other",profileId:"paty"};
 const future={...breakfast,id:"future",createdAt:new Date(2026,11,18,14).toISOString()};
 const actual={...breakfast,id:"valid",profileId:"owner"};
 const result=buildNextMealGuidance({records:[other,future,actual],profileId:"owner",targets,now});
 assert.equal(result.status,"ready");
 assert.equal(result.consumed.calories,500);
 assert.equal(result.consumed.protein,40);
});


test("inventory match never counts expired, unavailable, zero or invalid stock",()=>{
 const recipe={...personalRecipe,id:"inventory-edge",data:{...personalRecipe.data,ingredients:[{name:"Pechuga de pollo"},{name:"Mole artesanal especial"},{name:"Arroz"}]}};
 const records=[
  breakfast,recipe,
  {id:"expired",kind:"inventario",profileId:"owner",createdAt:now.toISOString(),data:{product:"Pechuga de pollo",status:"Disponible",expiry:"2020-01-01",quantity:2,unit:"kg"}},
  {id:"zero",kind:"inventario",profileId:"owner",createdAt:now.toISOString(),data:{product:"Mole artesanal especial",status:"Disponible",quantity:0,unit:"kg"}},
  {id:"invalid",kind:"inventario",profileId:"owner",createdAt:now.toISOString(),data:{product:"Arroz",status:"Disponible",quantity:"no sé",unit:"kg"}}
 ];
 const result=buildNextMealGuidance({records,targets,now});
 const match=matchMealInventory({ingredients:recipe.data.ingredients},records.filter(row=>row.kind==="inventario"));
 assert.equal(match.matchedCount,0,"Expired, zero and invalid quantities never count as available ingredients.");
 assert.equal(match.coverage,0);
 assert.equal(result.status,"ready","Inventory availability must not invalidate a recipe or block guidance.");
});

test("next-meal guidance deduplicates repeated record ids and preserves profile isolation",()=>{
 const duplicate={...breakfast,id:"same-meal"};
 const repeated={...duplicate,data:{...duplicate.data,calories:900,protein:90}};
 const foreign={...breakfast,id:"foreign-meal",profileId:"paty",data:{meal:"Comida",calories:700,protein:60}};
 const result=buildNextMealGuidance({records:[duplicate,repeated,foreign],profileId:"owner",targets,now});
 assert.equal(result.status,"ready");
 assert.equal(result.mealCount,1);
 assert.equal(result.consumed.calories,500);
 assert.equal(result.consumed.protein,40);
});

test("inventoryAvailable uses the same expiry, status and quantity rules as stock matching",()=>{
 const stock=(id,data)=>({id,kind:"inventario",profileId:"owner",createdAt:now.toISOString(),data:{product:"Pechuga de pollo",...data}});
 const run=extra=>buildNextMealGuidance({records:[breakfast,...extra],targets,now});
 assert.equal(run([stock("expired",{status:"Disponible",expiry:"2020-01-01",quantity:1})]).inventoryAvailable,false);
 assert.equal(run([stock("unavailable",{status:"Agotado",quantity:1})]).inventoryAvailable,false);
 assert.equal(run([stock("zero",{status:"Disponible",quantity:0})]).inventoryAvailable,false);
 assert.equal(run([stock("invalid",{status:"Disponible",quantity:"no sé"})]).inventoryAvailable,false);
 assert.equal(run([stock("valid",{status:"Disponible",quantity:1})]).inventoryAvailable,true);
});
