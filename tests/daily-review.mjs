import assert from "node:assert/strict";
import {buildDailyReview,buildDailyReviewDashboard,dailyReviewRecordId} from "../daily-review.mjs";
const now=new Date("2026-12-18T18:00:00");
const records=[
 {id:"meal-a",profileId:"p1",kind:"nutricion",createdAt:"2026-12-18T09:00:00",data:{calories:600,protein:30}},
 {id:"meal-b",profileId:"p1",kind:"nutricion",createdAt:"2026-12-18T14:00:00",data:{calories:500}},
 {id:"water",profileId:"p1",kind:"hidratacion",createdAt:"2026-12-18T10:00:00",data:{amount:750}},
 {id:"exercise",profileId:"p1",kind:"ejercicio",createdAt:"2026-12-18T07:00:00",data:{duration:35}},
 {id:"sleep",profileId:"p1",kind:"sueno",createdAt:"2026-12-17T23:00:00",data:{hours:7}},
 {id:"recovery",profileId:"p1",kind:"recuperacion",createdAt:"2026-12-18T08:00:00",data:{fatigue:4,recovery:4}},
 {id:"readiness",profileId:"p1",kind:"mental",createdAt:"2026-12-18T17:00:00",data:{trainingReadinessDate:"2026-12-18",trainingReadiness:"Con ganas",trainingReadinessNotes:"Buen día"}},
 {id:"foreign",profileId:"p2",kind:"nutricion",createdAt:"2026-12-18T11:00:00",data:{calories:200,protein:10}}
];
const result=buildDailyReview({records,profileId:"p1",date:"2026-12-18",now});
assert.deepEqual(result.counts,{registered:5,pending:1,noData:0});
assert.equal(result.nutrition.meals,2);
assert.equal(result.nutrition.caloriesKnown,1100);
assert.equal(result.nutrition.caloriesComplete,true);
assert.equal(result.nutrition.proteinComplete,false);
assert.equal(result.hydration.ml,750);
assert.equal(result.movement.sessions,1);
assert.equal(result.sleep.hours,7);
assert.equal(result.sleep.source,"recent_36h");
assert.equal(result.personal.trainingReadiness,"Con ganas");
const empty=buildDailyReview({records,profileId:"p2",date:"2026-12-18",now});
assert.equal(empty.nutrition.meals,1);
assert.equal(empty.areas.find(x=>x.id==="movement").status,"no_data");
const old=buildDailyReview({records:[{profileId:"p1",kind:"sueno",createdAt:"2026-12-15T08:00:00",data:{hours:5}}],profileId:"p1",date:"2026-12-18",now});
assert.equal(old.sleep,null,"Stale sleep records must not be treated as current.");
assert.equal(dailyReviewRecordId("p1","2026-12-18"),dailyReviewRecordId("p1","2026-12-18"));
assert.notEqual(dailyReviewRecordId("p1","2026-12-18"),dailyReviewRecordId("p2","2026-12-18"));
console.log("NIÚMI daily review: PASS");

const home=buildDailyReviewDashboard({records:records.filter(r=>!["ejercicio","mental"].includes(r.kind)),profileId:"p1",now});
assert.equal(home.total,6);
assert.equal(home.done,3);
assert.equal(home.percent,50);
assert.equal(home.complete,false);
assert.ok(home.actions.some(item=>item.id==="nutrition"&&item.page==="nutricion"));
assert.ok(home.actions.some(item=>item.id==="wellbeing"&&item.page==="inicio"));
assert.ok(home.actions.some(item=>item.id==="movement"&&item.action.includes("No se asume")));
const completeRecords=[
 ...records.filter(r=>!["mental","nutricion","hidratacion","sueno","recuperacion"].includes(r.kind)),
 {id:"meal-b-full",profileId:"p1",kind:"nutricion",createdAt:"2026-12-18T14:00:00",data:{calories:400,protein:20}},
 {id:"water-full",profileId:"p1",kind:"hidratacion",createdAt:"2026-12-18T12:00:00",data:{amount:500}},
 {id:"sleep-today",profileId:"p1",kind:"sueno",createdAt:"2026-12-18T06:00:00",data:{hours:7}},
 {id:"recovery-today",profileId:"p1",kind:"recuperacion",createdAt:"2026-12-18T08:00:00",data:{fatigue:3}},
 {id:"readiness-today",profileId:"p1",kind:"mental",createdAt:"2026-12-18T17:00:00",data:{trainingReadinessDate:"2026-12-18",trainingReadiness:"Con ganas"}}
];
const completeHome=buildDailyReviewDashboard({records:completeRecords,profileId:"p1",now});
assert.equal(completeHome.complete,true);
assert.equal(completeHome.actions.length,0);
console.log("NIÚMI daily review Home checklist: PASS");

const estimatedReview=buildDailyReview({records:[{id:"estimate",profileId:"p1",kind:"nutricion",source:"smart-meals",createdAt:"2026-12-18T09:00:00",data:{calories:420,protein:22,notes:"Estimación de receta NIÚMI"}}],profileId:"p1",date:"2026-12-18",now});
assert.equal(estimatedReview.areas.find(x=>x.id==="nutrition").status,"pending");
assert.match(estimatedReview.areas.find(x=>x.id==="nutrition").detail,/estimados por confirmar/);
assert.equal(estimatedReview.nutrition.estimatedEntries,1);
assert.equal(estimatedReview.nutrition.caloriesComplete,false);
console.log("NIÚMI estimated nutrition provenance: PASS");


// Robustez: revisión diaria excluye futuros, deduplica sync y no suma valores inválidos.
const boundaryRecords = [
 {id:"meal-duplicate",profileId:"p1",kind:"nutricion",createdAt:"2026-12-18T08:00:00",data:{calories:400,protein:25}},
 {id:"meal-duplicate",profileId:"p1",kind:"nutricion",createdAt:"2026-12-18T08:00:00",data:{calories:400,protein:25}},
 {id:"meal-future",profileId:"p1",kind:"nutricion",createdAt:"2026-12-18T19:00:00",data:{calories:900,protein:60}},
 {id:"meal-other-profile",profileId:"p2",kind:"nutricion",createdAt:"2026-12-18T11:00:00",data:{calories:700,protein:40}},
 {id:"water-negative",profileId:"p1",kind:"hidratacion",createdAt:"2026-12-18T09:00:00",data:{amount:-500}},
 {id:"water-valid",profileId:"p1",kind:"hidratacion",createdAt:"2026-12-18T10:00:00",data:{amount:600}},
 {id:"sleep-valid",profileId:"p1",kind:"sueno",createdAt:"2026-12-18T06:00:00",data:{hours:7,quality:4}},
 {id:"sleep-invalid-newer",profileId:"p1",kind:"sueno",createdAt:"2026-12-18T07:00:00",data:{hours:30,quality:1}},
 {id:"recovery-future",profileId:"p1",kind:"recuperacion",createdAt:"2026-12-18T19:30:00",data:{fatigue:9}},
];
const boundaryReview=buildDailyReview({records:boundaryRecords,profileId:"p1",date:"2026-12-18",now});
assert.equal(boundaryReview.nutrition.meals,1,"Future and foreign-profile meals are excluded; sync duplicate counts once.");
assert.equal(boundaryReview.nutrition.caloriesKnown,400);
assert.equal(boundaryReview.hydration.entries,2,"Invalid amount remains visible as an entry requiring correction.");
assert.equal(boundaryReview.hydration.ml,600,"Negative hydration is never added to the daily total.");
assert.equal(boundaryReview.hydration.missingEntries,1);
assert.equal(boundaryReview.sleep.hours,7,"Newest invalid sleep must not hide an earlier valid same-day record.");
assert.equal(boundaryReview.sleep.source,"same_day");
assert.equal(boundaryReview.recovery,null,"Future recovery is not used in the daily review.");

const futureOnly=buildDailyReview({records:[
 {id:"future-only",profileId:"p1",kind:"nutricion",createdAt:"2026-12-18T19:00:00",data:{calories:500,protein:20}},
 {id:"future-water",profileId:"p1",kind:"hidratacion",createdAt:"2026-12-18T19:01:00",data:{amount:500}}
],profileId:"p1",date:"2026-12-18",now});
assert.equal(futureOnly.nutrition.meals,0);
assert.equal(futureOnly.hydration.entries,0);
assert.equal(futureOnly.nutrition.caloriesKnown,null);
assert.equal(futureOnly.hydration.ml,null);
console.log("NIÚMI daily review boundaries and invalid values: PASS");


// Daily review reads the single home readiness answer and never requires a second check-in.
const noReadiness = buildDailyReview({records:[{id:"old-checkin",profileId:"p1",kind:"checkin",createdAt:"2026-12-18T17:00:00",data:{date:"2026-12-18",mood:"Bien"}}],profileId:"p1",date:"2026-12-18",now});
assert.equal(noReadiness.personal,null,"Legacy check-ins do not create a second perception workflow.");
assert.equal(noReadiness.areas.find(x=>x.id==="wellbeing").label,"Disposición para entrenar");
console.log("NIÚMI daily review reuses Home readiness without duplicate check-in: PASS");
