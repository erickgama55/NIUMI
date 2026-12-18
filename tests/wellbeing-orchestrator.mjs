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

const weeklyBase=[
 {id:"done-log",profileId:"a",kind:"ejercicio",createdAt:"2026-12-14T08:00:00Z",data:{duration:30}},
 {id:"done-agenda",profileId:"a",kind:"agenda",createdAt:"2026-12-14T07:00:00Z",data:{type:"Entrenamiento",date:"2026-12-14",status:"Realizado"}},
 {id:"planned",profileId:"a",kind:"agenda",createdAt:"2026-12-15T07:00:00Z",data:{type:"Entrenamiento",date:"2026-12-18",status:"Confirmado"}},
 {id:"cancelled",profileId:"a",kind:"agenda",createdAt:"2026-12-15T07:00:00Z",data:{type:"Entrenamiento",date:"2026-12-19",status:"Cancelado"}},
 {id:"foreign",profileId:"b",kind:"ejercicio",createdAt:"2026-12-15T08:00:00Z",data:{duration:45}}
];
const weeklyPlan=buildIntegratedWellbeing({records:weeklyBase,profileId:"a",assessment:{exercise:{weeklyTargetDays:3,availableDays:["Lunes","Miércoles","Viernes"]}},now}).weeklyTraining;
assert.equal(weeklyPlan.targetDays,3);
assert.equal(weeklyPlan.completedDays,1,"A completed session and its Agenda record on the same day count once.");
assert.equal(weeklyPlan.plannedDays,1,"Only active Agenda sessions count as planned.");
assert.equal(weeklyPlan.remainingDays,1);
assert.equal(weeklyPlan.status,"availability_needs_review","No unoccupied available day remains in this week.");
assert.deepEqual(weeklyPlan.nextAvailableDays,[],"Do not suggest a day outside the current week.");
const unknownAvailability=buildIntegratedWellbeing({records:weeklyBase,profileId:"a",assessment:{exercise:{weeklyTargetDays:3}},now}).weeklyTraining;
assert.equal(unknownAvailability.status,"availability_unknown","Missing availability remains unknown, not unavailable.");
assert.equal(unknownAvailability.availableDays,null);
const unknownTarget=buildIntegratedWellbeing({records:weeklyBase,profileId:"a",now}).weeklyTraining;
assert.equal(unknownTarget.status,"target_unknown","No weekly target must not be inferred from a random record.");
const objectivePlan=buildIntegratedWellbeing({records:[...weeklyBase,{id:"goal",profileId:"a",kind:"objetivos",createdAt:"2026-12-01T08:00:00Z",data:{area:"Actividad",metric:"sesiones por semana",target:"1",status:"En curso"}}],profileId:"a",now}).weeklyTraining;
assert.equal(objectivePlan.targetDays,1,"An explicit active weekly activity objective supplies the target.");
assert.equal(objectivePlan.status,"target_met");
const routinePlan=buildIntegratedWellbeing({records:[{id:"routine",profileId:"a",kind:"rutinas",createdAt:"2026-12-01T08:00:00Z",data:{frequency:2}}],profileId:"a",now}).weeklyTraining;
assert.equal(routinePlan.targetDays,2,"A saved structured routine can supply frequency only when no explicit target exists.");
const safetyPlan=buildIntegratedWellbeing({records:weeklyBase,profileId:"a",assessment:{flags:["exercise_symptoms"],exercise:{weeklyTargetDays:3}},now}).weeklyTraining;
assert.equal(safetyPlan.status,"review_required","Safety restrictions override weekly planning.");

import {buildWeeklyTrainingAgendaDraft,materializeWeeklyTrainingAgendaDraft} from "../weekly-training-agenda.mjs";
const agendaNow=new Date("2026-12-17T12:00:00Z");
const agendaDraft=buildWeeklyTrainingAgendaDraft({
 records:[],
 profileId:"profile-a",
 assessment:{exercise:{weeklyTargetDays:3,availableDays:["Jueves","Viernes","Sábado","Domingo"]}},
 now:agendaNow
});
assert.equal(agendaDraft.status,"ready");
assert.equal(agendaDraft.sessions.length,3);
assert.ok(agendaDraft.sessions.every(item=>item.type==="Entrenamiento"&&item.status==="Pendiente"&&item.time===""));
assert.equal(agendaDraft.sessions[0].date,"2026-12-17");
assert.equal(agendaDraft.sessions[0].location,"","No location or time is invented.");
const noAvailabilityDraft=buildWeeklyTrainingAgendaDraft({records:[],profileId:"profile-a",assessment:{exercise:{weeklyTargetDays:2}},now:agendaNow});
assert.equal(noAvailabilityDraft.status,"availability_unknown");
assert.equal(noAvailabilityDraft.sessions.length,0);
const noTargetDraft=buildWeeklyTrainingAgendaDraft({records:[],profileId:"profile-a",now:agendaNow});
assert.equal(noTargetDraft.status,"target_unknown");
const unsafeDraft=buildWeeklyTrainingAgendaDraft({records:[],profileId:"profile-a",assessment:{flags:["exercise_symptoms"],exercise:{weeklyTargetDays:2,availableDays:["Jueves"]}},now:agendaNow});
assert.equal(unsafeDraft.status,"review_required");
const recoveryDraft=buildWeeklyTrainingAgendaDraft({
 records:[{id:"fatigue",profileId:"profile-a",kind:"recuperacion",createdAt:"2026-12-17T08:00:00Z",data:{fatigue:8}}],
 profileId:"profile-a",
 assessment:{exercise:{weeklyTargetDays:2,availableDays:["Jueves","Viernes"]}},
 now:agendaNow
});
assert.equal(recoveryDraft.status,"recovery_review");
assert.equal(recoveryDraft.sessions.length,0,"Fresh recovery concerns block new session proposals.");
const occupiedRecords=[
 {id:"same-day-log",profileId:"profile-a",kind:"ejercicio",createdAt:"2026-12-17T07:00:00Z",data:{}},
 {id:"same-day-agenda",profileId:"profile-a",kind:"agenda",createdAt:"2026-12-16T08:00:00Z",data:{type:"Entrenamiento",date:"2026-12-18",status:"Confirmado"}},
 {id:"foreign-log",profileId:"profile-b",kind:"ejercicio",createdAt:"2026-12-17T07:00:00Z",data:{}}
];
const materialized=materializeWeeklyTrainingAgendaDraft({draft:agendaDraft,records:occupiedRecords,profileId:"profile-a",now:agendaNow,idFactory:(()=>{let id=0;return()=>`created-${++id}`;})()});
assert.equal(materialized.length,1,"Existing activity and active Agenda entries prevent duplicate dates.");
assert.equal(materialized[0].data.date,"2026-12-19");
assert.equal(materialized[0].profileId,"profile-a");
assert.equal(materialized[0].kind,"agenda");
assert.equal(materialized[0].data.status,"Pendiente");
assert.equal(materializeWeeklyTrainingAgendaDraft({draft:noAvailabilityDraft,records:[],profileId:"profile-a",now:agendaNow}).length,0,"A draft that was not ready cannot be materialized.");
assert.equal(occupiedRecords.length,3,"Draft generation and materialization never mutate existing records.");
console.log("NIÚMI weekly training Agenda confirmation: PASS");

const blankRecoveryDraft=buildWeeklyTrainingAgendaDraft({
 records:[{id:"blank-recovery",profileId:"profile-a",kind:"recuperacion",createdAt:"2026-12-17T08:00:00Z",data:{fatigue:"",soreness:"",stress:"",recovery:""}}],
 profileId:"profile-a",
 assessment:{exercise:{weeklyTargetDays:1,availableDays:["Jueves","Viernes"]}},
 now:agendaNow
});
assert.equal(blankRecoveryDraft.status,"ready","Blank recovery metrics remain unknown, not a zero score.");

import {attachRoutineToAgendaEntry,readAgendaRoutineSnapshot} from "../agenda-routine-link.mjs";
const savedRoutine={
 id:"routine-profile-a",profileId:"profile-a",kind:"rutinas",createdAt:"2026-12-01T10:00:00Z",updatedAt:"2026-12-10T10:00:00Z",
 data:{name:"Tren inferior A",goal:"Fuerza",frequency:2,exercises:[
  {name:"Sentadilla",sets:3,reps:"8–10",rest:90,load:20},
  {name:"Prensa",sets:3,reps:"10–12",rest:75,load:""}
 ]}
};
const agendaTraining={id:"agenda-session",profileId:"profile-a",kind:"agenda",createdAt:"2026-12-17T10:00:00Z",data:{title:"Entrenamiento · sesión 1",type:"Entrenamiento",date:"2026-12-18",status:"Pendiente"}};
const linkedEntry=attachRoutineToAgendaEntry({entry:agendaTraining,routine:savedRoutine,profileId:"profile-a"});
assert.equal(linkedEntry.data.routineId,savedRoutine.id);
assert.equal(linkedEntry.data.routineName,"Tren inferior A");
assert.equal(linkedEntry.data.routineSnapshot.exercises.length,2);
assert.equal(linkedEntry.data.routineSnapshot.exercises[0].load,20);
assert.equal("load" in linkedEntry.data.routineSnapshot.exercises[1],false,"An unspecified load remains unspecified.");
assert.equal(readAgendaRoutineSnapshot(linkedEntry).exercises[1].name,"Prensa");
assert.equal(agendaTraining.data.routineId,undefined,"Linking never mutates the Agenda source record.");
assert.equal(savedRoutine.data.exercises.length,2,"Linking never changes the saved routine.");
assert.throws(()=>attachRoutineToAgendaEntry({entry:agendaTraining,routine:{...savedRoutine,profileId:"profile-b"},profileId:"profile-a"}),/perfil activo/,"Routines from another family profile cannot be linked.");
assert.throws(()=>attachRoutineToAgendaEntry({entry:agendaTraining,routine:{...savedRoutine,data:{...savedRoutine.data,exercises:[]}},profileId:"profile-a"}),/no contiene ejercicios/);
assert.throws(()=>attachRoutineToAgendaEntry({entry:{...agendaTraining,data:{...agendaTraining.data,type:"Consulta profesional"}},routine:savedRoutine,profileId:"profile-a"}),/solo puedes asignar/i);
console.log("NIÚMI Agenda routine assignment: PASS");
