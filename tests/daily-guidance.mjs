import assert from "node:assert/strict";
import {buildDailySnapshot,chooseNextAction,buildProgressSummary,buildConsistencySummary,buildRoutineDraft} from "../daily-guidance.mjs";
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
assert.equal(snap.calories.remaining,1000);assert.equal(snap.protein.remaining,75);assert.equal(snap.water.consumed,750);assert.equal(buildDailySnapshot({records:[],now}).water.consumed,null,"No water records must remain unknown, not zero.");
assert.equal(chooseNextAction(snap).type,"recovery","Sleep takes priority over protein and activity.");
assert.equal(buildDailySnapshot({records,now}).protein.remaining,null,"No unconfirmed target may be shown as a goal.");
assert.equal(buildProgressSummary(records,{now}).trend,"down");
assert.equal(buildProgressSummary(records.slice(0,4),{now}).status,"insufficient_data");
assert.equal(buildConsistencySummary(records,{now}).activeDays,3);assert.equal(buildConsistencySummary([{kind:"future",createdAt:"2026-12-16T12:00:00"}],{now}).activeDays,0,"Future-dated records must not count as completed days.");
assert.equal(buildRoutineDraft({equipment:"bands",minutes:30}).items.length,3);
assert.equal(buildRoutineDraft({equipment:"bands",minutes:30,experience:"beginner"}).items[0].sets,1);
assert.equal(buildRoutineDraft({equipment:"bands",minutes:30,experience:"intermediate"}).items[0].sets,2);
assert.equal(buildRoutineDraft({equipment:"bands",minutes:30,experience:"advanced"}).items[0].sets,3);
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{sleepHours:5.5}}).status,"recovery");
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{fatigue:8}}).items.length,3);
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,recovery:{soreness:7}}).status,"recovery");
assert.equal(buildRoutineDraft({equipment:"gym",minutes:45,assessment:{exercise:{status:"review_required"}}}).status,"review_required");
console.log("NIÚMI daily guidance: PASS");
