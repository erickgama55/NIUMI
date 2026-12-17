import assert from "node:assert/strict";
import {buildIntegratedWellbeing,buildProgressTrend,buildFitoContext,applyRecipeSubstitution,buildExperiencePresentation,buildAdaptiveRoutine} from "../wellbeing-orchestrator.mjs";
const now=new Date("2026-12-17T12:00:00Z");
const records=[
 {id:"m1",profileId:"a",kind:"nutricion",createdAt:"2026-12-17T08:00:00Z",data:{calories:500,protein:30}},
 {id:"w1",profileId:"a",kind:"hidratacion",createdAt:"2026-12-17T09:00:00Z",data:{amount:500}},
 {id:"s1",profileId:"a",kind:"sueno",createdAt:"2026-12-17T07:00:00Z",data:{hours:7}},
 {id:"e1",profileId:"b",kind:"ejercicio",createdAt:"2026-12-17T07:00:00Z",data:{duration:60}}
];
const integrated=buildIntegratedWellbeing({records,profileId:"a",nutritionTargets:{confirmed:true,target:{calories:1800,protein:120}},waterGoal:2000,now});
assert.equal(integrated.snapshot.calories.remaining,1300);
assert.equal(integrated.snapshot.protein.remaining,90);
assert.equal(integrated.snapshot.water.consumed,500);
assert.equal(integrated.consistency.activeDays,1);
assert.equal(integrated.missingInputs.includes("sleep"),false);
assert.equal(buildIntegratedWellbeing({records,profileId:"a",now}).snapshot.protein.remaining,null);
assert.equal(buildIntegratedWellbeing({records,profileId:"b",now}).snapshot.calories.consumed,null,"Profile data must remain isolated.");
const trendRecords=[
 ...[0,7,14].map((d,i)=>({kind:"progreso",createdAt:new Date(now.getTime()-d*86400000).toISOString(),data:{measure:"Peso (kg)",value:[90,89.5,89][2-i]}}))
];
assert.equal(buildProgressTrend(trendRecords,{now}).status,"trend_available");
assert.equal(buildProgressTrend(trendRecords.map(r=>({...r,data:{...r.data,measure:"Peso"}})),{now}).status,"trend_available","Weight labels with or without units should be comparable.");
assert.equal(buildProgressTrend(trendRecords.slice(0,2),{now}).status,"insufficient_data");
const fito=buildFitoContext({records,profileId:"a",role:"analista",now});
assert.equal(fito.summary.exercise,0,"Fito must not read another profile's activity.");
assert.equal(fito.role,"analista");
assert.match(fito.guidance,/registros de la semana/);
const foods=[
 {id:"rice",data:{food:"Arroz",portion:"100 g",calories:130,protein:2.7,carbs:28,fat:0.3,cost:4}},
 {id:"quinoa",data:{food:"Quinoa",portion:"100 g",calories:120,protein:4.4,carbs:21,fat:1.9,cost:12}}
];
const applied=applyRecipeSubstitution({ingredients:[{name:"Arroz",grams:100,calories:130,protein:2.7,carbs:28,fat:0.3,cost:4}],index:0,replacement:foods[1],servings:1});
assert.equal(applied.ingredients[0].name,"Quinoa");
assert.equal(applied.totals.protein,4.4);
assert.equal(applied.totals.cost,12);
assert.equal(applied.inventoryChanged,false);
assert.throws(()=>applyRecipeSubstitution({ingredients:[{name:"manzana",grams:null}],index:0,replacement:foods[1]}),/gramos verificables/);
assert.equal(buildExperiencePresentation("simple").preserveAllModules,true);
assert.equal(buildExperiencePresentation("advanced").showSecondaryMetrics,true);
const draft=buildAdaptiveRoutine({equipment:"bands",minutes:45,experience:"advanced",preferences:{dailyActivity:"sedentary",dislikedActivities:["press de pecho"]}});
assert.ok(draft.items.length>0);
assert.ok(draft.items.every(x=>x.sets===1));
assert.equal(buildAdaptiveRoutine({assessment:{exercise:{status:"review_required"}}}).status,"review_required");
console.log("NIÚMI wellbeing orchestrator: PASS");
