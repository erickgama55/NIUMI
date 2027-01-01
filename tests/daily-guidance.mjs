import assert from "node:assert/strict";
import {buildDailySnapshot,chooseNextAction,buildProgressSummary,buildConsistencySummary,buildRoutineDraft,isRecordFresh,buildDailyDecisionContext} from "../daily-guidance.mjs";
const now=new Date("2026-12-15T12:00:00");
const records=[
 {kind:"nutricion",createdAt:"2026-12-15T08:00:00",data:{calories:"800",protein:"45"}},
 {kind:"hidratacion",createdAt:"2026-12-15T09:00:00",data:{amount:"750"}},
 {kind:"ejercicio",createdAt:"2026-12-12T09:00:00",data:{duration:20}},
 {kind:"sueno",createdAt:"2026-12-15T07:00:00",data:{hours:"5.5"}},
 {kind:"progreso",createdAt:"2026-12-01T07:00:00",data:{measure:"Peso (kg)",value:"90"}},
 {kind:"progreso",createdAt:"2026-12-14T07:00:00",data:{measure:"Peso (kg)",value:"89.5"}}
];
const snap=buildDailySnapshot({records,nutritionTargets:{confirmed:true,target:{calories:1800,protein:120}},waterGoal:2000,now});
assert.equal(snap.calories.remaining,1000);assert.equal(snap.protein.remaining,75);assert.equal(snap.water.consumed,750);
assert.equal(snap.meals.count,1);
assert.equal(snap.exercise.sessionsToday,0);
const partial=buildDailySnapshot({records:[
 {kind:"nutricion",createdAt:"2026-12-15T08:00:00",data:{calories:500,protein:25}},
 {kind:"nutricion",createdAt:"2026-12-15T09:00:00",data:{calories:"",protein:15}},
 {kind:"hidratacion",createdAt:"2026-12-15T10:00:00",data:{amount:300}},
 {kind:"hidratacion",createdAt:"2026-12-15T11:00:00",data:{}}
],nutritionTargets:{confirmed:true,target:{calories:1800,protein:120}},waterGoal:2000,now});
assert.equal(partial.calories.consumed,null,"Incomplete meal logs must not be presented as a complete calorie total.");
assert.equal(partial.calories.known,500);
assert.equal(partial.calories.missingEntries,1);
assert.equal(partial.protein.consumed,40,"A nutrient may be complete even if another nutrient is missing.");
assert.equal(partial.water.consumed,null,"Incomplete hydration entries must not be presented as a complete total.");
assert.equal(partial.water.known,300);
assert.equal(partial.calories.remaining,null,"Do not calculate remaining calories from incomplete entries.");
assert.equal(partial.water.remaining,null,"Do not calculate remaining hydration from incomplete entries.");
assert.equal(chooseNextAction(buildDailySnapshot({records:[{kind:"hidratacion",createdAt:"2026-12-15T09:00:00",data:{amount:500}}],waterGoal:2000,now})).type,"hydration","Hydration can be the next action when a personal reference exists.");assert.equal(buildDailySnapshot({records:[],now}).water.consumed,null,"No water records must remain unknown, not zero.");
assert.equal(chooseNextAction(snap).type,"recovery","Recent sleep takes priority over protein and activity.");
assert.equal(isRecordFresh({createdAt:"2026-12-13T00:00:00"},{now, maxAgeHours:36}),false,"Recovery records older than 36 hours expire.");
const staleSleep=buildDailySnapshot({records:records.map(r=>r.kind==="sueno"?{...r,createdAt:"2026-12-12T07:00:00"}:r),now});
assert.equal(staleSleep.sleep.hours,null,"Old sleep records must not influence today's dashboard.");
const goodSleep=buildDailySnapshot({records:records.map(r=>r.kind==="sueno"?{...r,data:{hours:7}}:r),now});
assert.equal(chooseNextAction(goodSleep,{recovery:{fatigue:9,recordedAt:"2026-12-10T07:00:00"}}).type,"activity","Stale recovery check-ins must not override the ordinary next action.");
assert.equal(chooseNextAction(goodSleep,{recovery:{fatigue:9,recordedAt:"2026-12-15T08:00:00"}}).type,"recovery","Recent recovery check-ins remain actionable.");
assert.equal(buildDailySnapshot({records,now}).protein.remaining,null,"No unconfirmed target may be shown as a goal.");
assert.equal(buildProgressSummary(records,{now}).trend,"down");
assert.equal(buildProgressSummary(records.slice(0,4),{now}).status,"insufficient_data");
assert.equal(buildConsistencySummary(records,{now}).activeDays,3);assert.equal(buildConsistencySummary([{kind:"future",createdAt:"2026-12-16T12:00:00"}],{now}).activeDays,0,"Future-dated records must not count as completed days.");
assert.equal(buildRoutineDraft({equipment:"bands",minutes:30}).items.length,4,"A 30-minute routine selects at least four movement patterns when compatible exercises exist.");
assert.equal(buildRoutineDraft({equipment:"bands",minutes:30,experience:"beginner"}).items[0].sets,1);
assert.equal(buildRoutineDraft({equipment:"bands",minutes:30,experience:"intermediate"}).items[0].sets,2);
assert.equal(buildRoutineDraft({equipment:"bands",minutes:30,experience:"advanced"}).items[0].sets,3);
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{sleepHours:5.5},now}).status,"draft","Undated sleep must not affect routine generation.");
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{fatigue:8},now}).status,"draft","Undated fatigue must be ignored.");
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{fatigue:8,recordedAt:"2026-12-15T08:00:00"},now}).status,"recovery");
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{soreness:7,recordedAt:"2026-12-15T08:00:00"},now}).status,"recovery");
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{sleepHours:5.5,sleepRecordedAt:"2026-12-15T07:00:00"},now}).status,"recovery");
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,assessment:{exercise:{status:"review_required"}},now}).status,"review_required");
console.log("NIÚMI daily guidance: PASS");

assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{fatigue:9,recordedAt:"2026-12-13T00:00:00"},now}).status,"draft","Stale recovery data must not reduce a new routine.");

const contextualNow=new Date("2026-12-17T12:00:00");
const emptyDay=buildDailySnapshot({records:[],nutritionTargets:{confirmed:true,target:{calories:1800,protein:120}},waterGoal:2000,now:contextualNow});
const emptyAction=chooseNextAction(emptyDay,{now:contextualNow,preferences:{readiness:"Quiero empezar poco a poco"}});
assert.equal(emptyAction.type,"checkin","An empty day must not be described as failed nutrition or hydration goals.");
assert.match(emptyAction.message,/no significa que hayas incumplido/);
const agenda=[{id:"train-1",profileId:"a",kind:"agenda",createdAt:"2026-12-17T08:00:00",data:{title:"Gimnasio",type:"Entrenamiento",date:"2026-12-17",time:"18:30",status:"Confirmado"}}];
const planned=chooseNextAction(buildDailySnapshot({records:agenda,now:contextualNow}),{records:agenda,preferences:{profileId:"a"},now:contextualNow});
assert.equal(planned.type,"planned_training");
assert.match(planned.message,/18:30/);
const cancelled=agenda.map(r=>({...r,data:{...r.data,status:"Cancelado"}}));
assert.notEqual(chooseNextAction(buildDailySnapshot({records:cancelled,now:contextualNow}),{records:cancelled,preferences:{profileId:"a"},now:contextualNow}).type,"planned_training");
const restricted=chooseNextAction(emptyDay,{assessment:{exercise:{status:"restricted"}},records:agenda,now:contextualNow});
assert.equal(restricted.type,"safety","Safety review must override planned training.");
const withFood=buildDailySnapshot({records:[{kind:"nutricion",createdAt:"2026-12-17T09:00:00",data:{calories:400,protein:20}}],nutritionTargets:{confirmed:true,target:{calories:1800,protein:120}},now:contextualNow});
assert.equal(chooseNextAction(withFood,{now:contextualNow}).type,"nutrition");

const recoveredSleep=buildDailySnapshot({records:[{kind:"sueno",createdAt:"2026-12-15T07:00:00",data:{hours:7}}],now});
assert.equal(chooseNextAction(recoveredSleep,{recovery:{stress:8,recordedAt:"2026-12-15T08:00:00"},now}).type,"recovery","High recent stress should prioritize recovery.");
assert.equal(chooseNextAction(recoveredSleep,{recovery:{recovery:2,recordedAt:"2026-12-15T08:00:00"},now}).type,"recovery","Low perceived recovery should prioritize recovery.");
assert.equal(chooseNextAction(recoveredSleep,{recovery:{stress:9,recordedAt:"2026-12-10T08:00:00"},now}).type,"checkin","Stale stress data must not influence today's recommendation.");
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{stress:8,recordedAt:"2026-12-15T08:00:00"},now}).status,"recovery","High recent stress should reduce routine intensity.");
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{recovery:2,recordedAt:"2026-12-15T08:00:00"},now}).status,"recovery","Low perceived recovery should reduce routine intensity.");

const scheduleNow=new Date("2026-12-17T12:00:00");
const exerciseSnapshot=buildDailySnapshot({records:[{kind:"ejercicio",createdAt:"2026-12-14T08:00:00",data:{duration:30}}],now:scheduleNow});
const weekdayBlocked=chooseNextAction(exerciseSnapshot,{now:scheduleNow,preferences:{availableDays:["Lunes","Martes","Miércoles"]}});
assert.equal(weekdayBlocked.type,"planned_rest","Do not recommend training on a weekday explicitly marked unavailable.");
const targetMet=chooseNextAction(exerciseSnapshot,{now:scheduleNow,records:[{kind:"ejercicio",createdAt:"2026-12-14T08:00:00",data:{duration:30}}],preferences:{exerciseDays:1}});
assert.equal(targetMet.type,"weekly_target_met","Do not recommend extra sessions after the weekly target is already met.");
const targetFromObjective=chooseNextAction(exerciseSnapshot,{now:scheduleNow,records:[{kind:"ejercicio",createdAt:"2026-12-14T08:00:00",data:{duration:30}},{kind:"objetivos",createdAt:"2026-12-01T08:00:00",data:{area:"Actividad",metric:"sesiones por semana",target:"1",status:"En curso"}}]});
assert.equal(targetFromObjective.type,"weekly_target_met","Use an explicit active weekly activity objective.");
const scheduledWeek=[{kind:"ejercicio",createdAt:"2026-12-14T08:00:00",data:{duration:30}},{id:"later",kind:"agenda",createdAt:"2026-12-17T08:00:00",data:{type:"Entrenamiento",date:"2026-12-18",status:"Confirmado"}}];
const scheduledWeekAction=chooseNextAction(exerciseSnapshot,{now:scheduleNow,records:scheduledWeek,preferences:{exerciseDays:1}});
assert.equal(scheduledWeekAction.type,"weekly_target_met","A future confirmed session this week counts toward the weekly plan.");
const doneAgenda=[{kind:"ejercicio",createdAt:"2026-12-14T08:00:00",data:{duration:30}},{id:"done",kind:"agenda",createdAt:"2026-12-17T08:00:00",data:{type:"Entrenamiento",date:"2026-12-16",status:"Realizado"}}];
const doneAgendaAction=chooseNextAction(exerciseSnapshot,{now:scheduleNow,records:doneAgenda,preferences:{exerciseDays:1}});
assert.equal(doneAgendaAction.type,"weekly_target_met","A completed agenda training counts toward the weekly target.");
const otherProfile=[{id:"other",profileId:"b",kind:"agenda",createdAt:"2026-12-17T08:00:00",data:{type:"Entrenamiento",date:"2026-12-18",status:"Confirmado"}}];
const isolatedAction=chooseNextAction(exerciseSnapshot,{now:scheduleNow,records:otherProfile,preferences:{profileId:"a",exerciseDays:1}});
assert.notEqual(isolatedAction.type,"weekly_target_met","Another profile's agenda must not count toward this profile's target.");
const noAvailability=chooseNextAction(exerciseSnapshot,{now:scheduleNow,preferences:{}});
assert.equal(noAvailability.type,"activity","Missing availability must not be interpreted as an unavailable day.");

const invalidWaterTarget=buildDailySnapshot({records:[{kind:"hidratacion",createdAt:"2026-12-15T08:00:00",data:{amount:500}}],waterGoal:0,now});
assert.equal(invalidWaterTarget.water.target,null,"Zero hydration target is not a usable personal reference.");
assert.equal(invalidWaterTarget.water.remaining,null);
const negativeWaterTarget=buildDailySnapshot({records:[],waterGoal:-100,now});
assert.equal(negativeWaterTarget.water.target,null,"Negative hydration target is invalid.");

const decisionSnapshot={protein:{remaining:35},water:{remaining:500},sleep:{hours:5.5},exercise:{daysSince:2}};
const decision=buildDailyDecisionContext(decisionSnapshot,{type:"recovery"},{records:[
 {kind:"sueno",createdAt:"2026-12-15T07:00:00",data:{hours:5.5}},
 {kind:"nutricion",createdAt:"2026-12-15T08:00:00",data:{protein:30}}
],now:new Date("2026-12-15T12:00:00")});
assert.equal(decision.isPersonalized,true);
assert.ok(decision.evidence.some(x=>/menos de 6 horas/.test(x)));
assert.deepEqual(decision.coverage.filter(x=>x.available).map(x=>x.id),["nutrition","sleep"]);
assert.equal(decision.generatedAt,"2026-12-15T12:00:00.000Z");
const noContext=buildDailyDecisionContext({}, {type:"checkin"},{records:[],now});
assert.equal(noContext.isPersonalized,false);
assert.equal(noContext.evidence.length,0);
assert.match(noContext.coverageLabel,/No hay registros/);

const staleRecoveryContext=buildDailyDecisionContext({sleep:{hours:7}},{type:"recovery"},{records:[{kind:"recuperacion",createdAt:"2026-12-10T08:00:00"}],recovery:{fatigue:9,recordedAt:"2026-12-10T08:00:00"},now:new Date("2026-12-15T12:00:00")});
assert.equal(staleRecoveryContext.evidence.some(x=>/recuperación de las últimas/.test(x)),false,"Stale recovery records must not be described as evidence.");
const freshRecoveryContext=buildDailyDecisionContext({sleep:{hours:7}},{type:"recovery"},{recovery:{fatigue:8,recordedAt:"2026-12-15T08:00:00"},now:new Date("2026-12-15T12:00:00")});
assert.equal(freshRecoveryContext.evidence.some(x=>/recuperación de las últimas/.test(x)),true,"Fresh recovery data may explain the recommendation.");
