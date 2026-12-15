import assert from "node:assert/strict";
import {evaluateAssessment,filterMealByAssessment,canRecommendExercise,buildPersonalizationContext} from "../personalization-engine.mjs";

const base={age:33,physiologicalSex:"male",heightCm:170,weightKg:99,activityLevel:"sedentary",primaryGoal:"fat_loss",experience:"none",dailyActivity:"sedentary"};
const result=evaluateAssessment(base);
assert.equal(result.energy.status,"estimated");
assert.ok(result.energy.value>0);
assert.equal(result.requiresUserConfirmation,true);
assert.equal(result.hydration.status,"pending");
assert.equal(result.protein.status,"pending");
assert.equal(result.exercise.level,"beginner");
assert.equal(result.exercise.impact,"low");

const unknown=evaluateAssessment({...base,age:null});
assert.equal(unknown.energy.status,"pending");
const underage=evaluateAssessment({...base,age:16});
assert.equal(underage.energy.status,"restricted");
const unknownSex=evaluateAssessment({...base,physiologicalSex:"unknown"});
assert.equal(unknownSex.energy.status,"pending");
const clinical=evaluateAssessment({...base,health:{conditions:["kidney_disease"]}});
assert.equal(clinical.energy.status,"restricted");
assert.equal(clinical.hydration.status,"restricted");
assert.equal(clinical.status,"professional_review_required");
const alarm=evaluateAssessment({...base,health:{exerciseSymptoms:["chest_pain"]}});
assert.equal(alarm.exercise.status,"review_required");
assert.equal(canRecommendExercise(alarm),false);
assert.equal(canRecommendExercise(result),true);

const meal={name:"Tazón de cacahuate",ingredients:["cacahuate","avena"],minutes:10,cost:20,tags:["vegano"]};
assert.equal(filterMealByAssessment(meal,{allergies:["cacahuate"]}),false);
assert.equal(filterMealByAssessment(meal,{maxCookingMinutes:5}),false);
assert.equal(filterMealByAssessment(meal,{foodPattern:"vegan"}),true);
assert.equal(filterMealByAssessment(meal,{foodPattern:"vegetarian"}),false);
assert.equal(filterMealByAssessment(meal,{budgetMXN:15}),false);
const context=buildPersonalizationContext(result,{profileId:"p1",confirmed:false,remoteFitoConsent:false});
assert.deepEqual(context.goals,{});
assert.equal(context.remoteFitoConsent,false);
assert.throws(()=>buildPersonalizationContext(result,{}),/profileId/);
console.log("NIÚMI personalization engine: OK");
