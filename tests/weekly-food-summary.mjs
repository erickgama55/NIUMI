import test from "node:test";
import assert from "node:assert/strict";
import {buildWeeklyFoodSummary} from "../weekly-food-summary.mjs";
const now=new Date(2026,11,18,20,0,0);
const plan=(id,profileId="owner",extra={})=>({id,kind:"plansemanal",profileId,data:{weekOf:"2026-12-14",day:"Viernes",...extra}});
const food=(id,planId,profileId="owner",createdAt=new Date(2026,11,18,12).toISOString())=>({id,kind:"nutricion",profileId,createdAt,data:{plannedMealId:planId,calories:500,protein:30}});
test("counts only real linked nutrition records from the same profile and week",()=>{
 const records=[
  plan("p1"),plan("p2","owner",{completedAt:new Date(2026,11,18,11).toISOString()}),plan("p3","owner",{nutritionRecordId:"wrong-kind"}),plan("p4","other"),
  food("f1","p1"),food("f-other","p4","other"),{id:"wrong-kind",kind:"plansemanal",profileId:"owner",createdAt:now.toISOString(),data:{plannedMealId:"p3"}}
 ];
 const summary=buildWeeklyFoodSummary({records,weekOf:"2026-12-14",profileId:"owner",now});
 assert.equal(summary.plans.length,3);
 assert.equal(summary.completed.length,1);
 assert.equal(summary.pending,2);
 assert.equal(summary.percent,33);
 assert.equal(summary.completedToday.length,1);
});
test("ignores orphaned, future, out-of-week and cross-profile linked records",()=>{
 const records=[plan("orphan"),plan("future","owner",{nutritionRecordId:"f"}),plan("old","owner",{nutritionRecordId:"o"}),plan("foreign","owner",{nutritionRecordId:"x"}),food("f","future","owner",new Date(2026,11,19,9).toISOString()),food("o","old","owner",new Date(2026,11,13,9).toISOString()),food("x","foreign","other")];
 const summary=buildWeeklyFoodSummary({records,weekOf:"2026-12-14",profileId:"owner",now});
 assert.equal(summary.completed.length,0);
 assert.equal(summary.pending,4);
});
test("returns zero progress for a week with planned meals but no real consumption",()=>{
 const summary=buildWeeklyFoodSummary({records:[plan("p1")],weekOf:"2026-12-14",profileId:"owner",now});
 assert.equal(summary.percent,0);
 assert.equal(summary.completed.length,0);
});
