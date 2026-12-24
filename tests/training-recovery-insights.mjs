import assert from "node:assert/strict";
import {buildTrainingRecoveryInsights,buildTrainingRecoveryGuidance} from "../training-recovery-insights.mjs";
const now=new Date("2026-12-18T12:00:00.000Z");
const recent=[
 {id:"exercise-a",profileId:"a",kind:"ejercicio",createdAt:"2026-12-18T02:00:00.000Z",data:{duration:35}},
 {id:"sleep-a",profileId:"a",kind:"sueno",createdAt:"2026-12-18T07:00:00.000Z",data:{hours:5.5}},
 {id:"recovery-a",profileId:"a",kind:"recuperacion",createdAt:"2026-12-18T08:00:00.000Z",data:{fatigue:8,soreness:7}}
];
const insight=buildTrainingRecoveryInsights({records:recent,profileId:"a",now});
assert.equal(insight.training.sessions7d,1);
assert.equal(insight.training.lastSessionAt,"2026-12-18T02:00:00.000Z");
assert.equal(insight.training.hoursSinceLastSession,10);
assert.equal(insight.status,"single_recent_signal");
const guidance=buildTrainingRecoveryGuidance(insight);
assert.equal(guidance.status,"review_before_next_session");
assert.match(guidance.message,/coincidencia temporal no demuestra causalidad/);
const noRecovery=buildTrainingRecoveryInsights({records:[recent[0]],profileId:"a",now});
assert.equal(noRecovery.status,"no_recovery_data");
assert.equal(buildTrainingRecoveryGuidance(noRecovery).status,"training_without_recovery");
assert.match(buildTrainingRecoveryGuidance(noRecovery).message,/no hay registros suficientes/);
const noTraining=buildTrainingRecoveryInsights({records:recent.slice(1),profileId:"a",now});
assert.equal(noTraining.training.lastSessionAt,null);
const foreign=buildTrainingRecoveryInsights({records:recent.map(row=>({...row,profileId:"b"})),profileId:"a",now});
assert.equal(foreign.training.sessions7d,0);
assert.equal(foreign.recovery.entries28d,0);
const repeated=buildTrainingRecoveryInsights({records:[
 ...recent,
 {id:"recovery-b",profileId:"a",kind:"recuperacion",createdAt:"2026-12-17T08:00:00.000Z",data:{fatigue:8,soreness:8}}
],profileId:"a",now});
assert.equal(repeated.status,"repeated_signals");
assert.equal(buildTrainingRecoveryGuidance(repeated).status,"review_before_next_session");
const incomplete=buildTrainingRecoveryInsights({records:[
 {id:"blank",profileId:"a",kind:"recuperacion",createdAt:"2026-12-18T08:00:00.000Z",data:{fatigue:"",soreness:null,stress:"",recovery:""}}
],profileId:"a",now});
assert.equal(incomplete.status,"no_repeated_signal","Blank values are not interpreted as zero or adverse signals.");
assert.equal(buildTrainingRecoveryGuidance(incomplete).status,"no_repeated_signals");
console.log("NIÚMI training and recovery context: PASS");

const staleOnly=buildTrainingRecoveryInsights({records:[{id:"old-sleep",profileId:"a",kind:"sueno",createdAt:"2026-12-01T08:00:00.000Z",data:{hours:8}}],profileId:"a",now});
assert.equal(staleOnly.status,"no_recovery_data","Older records must not be described as recent recovery context.");
assert.equal(buildTrainingRecoveryGuidance(staleOnly).status,"recovery_unrecorded");


const trendRows=[];
for(let day=13;day>=0;day--){const date=new Date(now.getTime()-day*86400000).toISOString();trendRows.push({id:"trend-"+day,profileId:"a",kind:"recuperacion",createdAt:date,data:{fatigue:day<7?8:5,soreness:day<7?7:4,stress:6,recovery:day<7?2:4}});trendRows.push({id:"sleep-trend-"+day,profileId:"a",kind:"sueno",createdAt:date,data:{hours:day<7?5:7,quality:day<7?2:4}});}
const trends=buildTrainingRecoveryInsights({records:trendRows,profileId:"a",now}).weeklyTrends;
assert.equal(trends.fatigue.direction,"unfavorable");assert.equal(trends.soreness.direction,"unfavorable");assert.equal(trends.recovery.direction,"unfavorable");assert.equal(trends.sleepHours.direction,"unfavorable");assert.equal(trends.stress.direction,"stable");assert.equal(trends.sleepQuality.direction,"unfavorable");assert.equal(trends.fatigue.currentCount,8);
const insufficientTrend=buildTrainingRecoveryInsights({records:[trendRows[0]],profileId:"a",now}).weeklyTrends;assert.equal(insufficientTrend.fatigue.direction,"insufficient");assert.equal(insufficientTrend.fatigue.comparable,false);
const otherProfileTrend=buildTrainingRecoveryInsights({records:trendRows.map(row=>({...row,profileId:"b"})),profileId:"a",now}).weeklyTrends;assert.equal(otherProfileTrend.fatigue.currentCount,0);assert.equal(otherProfileTrend.sleepHours.currentCount,0);


const historyInsight=buildTrainingRecoveryInsights({records:trendRows,profileId:"a",now});
assert.equal(historyInsight.weeklyHistory.fatigue.length,4);
assert.equal(historyInsight.weeklyHistory.fatigue[0].count,0);
assert.equal(historyInsight.weeklyHistory.fatigue[3].count,7);
assert.equal(historyInsight.weeklyHistory.sleepHours[3].average,5.3);
const sparseHistory=buildTrainingRecoveryInsights({records:[trendRows[0]],profileId:"a",now}).weeklyHistory.fatigue;
assert.equal(sparseHistory.length,4);
assert.equal(sparseHistory.reduce((sum,period)=>sum+period.count,0),1);


const historyWindows=buildTrainingRecoveryInsights({records:trendRows,profileId:"a",now,windowDays:90}).historyByWindow;
assert.equal(historyWindows[7].fatigue.length,7,"Seven-day view uses daily buckets.");
assert.equal(historyWindows[28].fatigue.length,4,"Twenty-eight-day view uses four weekly buckets.");
assert.equal(historyWindows[90].fatigue.length,13,"Ninety-day view uses thirteen weekly buckets, including a partial bucket.");
assert.equal(historyWindows[7].fatigue.reduce((sum,period)=>sum+period.count,0),7,"Daily buckets preserve only actual observations in range.");
assert.equal(historyWindows[28].fatigue.reduce((sum,period)=>sum+period.count,0),13,"Twenty-eight-day buckets cover exactly four weeks.");
assert.equal(historyWindows[90].fatigue.reduce((sum,period)=>sum+period.count,0),13,"Ninety-day view does not duplicate or fabricate observations.");
assert.ok(Date.parse(historyWindows[90].fatigue.at(-1).to)>Date.parse(historyWindows[90].fatigue.at(-1).from),"Final partial interval has a positive duration.");
const emptyWindow=buildTrainingRecoveryInsights({records:[],profileId:"a",now,windowDays:90}).historyByWindow;
assert.ok(emptyWindow[7].fatigue.every(period=>period.average===null&&period.count===0),"Empty daily periods remain gaps.");
assert.ok(emptyWindow[90].sleepHours.every(period=>period.average===null&&period.count===0),"Empty long-range periods remain gaps.");
const wrongProfileWindow=buildTrainingRecoveryInsights({records:trendRows.map(row=>({...row,profileId:"other"})),profileId:"a",now,windowDays:90}).historyByWindow;
assert.equal(wrongProfileWindow[90].fatigue.reduce((sum,period)=>sum+period.count,0),0,"All time windows remain profile-isolated.");


// Robustez: duplicados, fechas futuras, rangos inválidos y límites de frescura.
const duplicateConcern = {id:"same-concern",profileId:"a",kind:"recuperacion",createdAt:"2026-12-18T09:00:00.000Z",data:{fatigue:9}};
const dedupedConcern = buildTrainingRecoveryInsights({records:[duplicateConcern,{...duplicateConcern}],profileId:"a",now});
assert.equal(dedupedConcern.recovery.entries28d,1,"A synchronized duplicate must count once.");
assert.equal(dedupedConcern.status,"single_recent_signal","A duplicate must not become a repeated signal.");

const futureAndInvalid = buildTrainingRecoveryInsights({records:[
 {id:"future-sleep",profileId:"a",kind:"sueno",createdAt:"2026-12-19T08:00:00.000Z",data:{hours:3}},
 {id:"invalid-sleep",profileId:"a",kind:"sueno",createdAt:"2026-12-18T08:00:00.000Z",data:{hours:25,quality:8}},
 {id:"invalid-recovery",profileId:"a",kind:"recuperacion",createdAt:"2026-12-18T09:00:00.000Z",data:{fatigue:11,soreness:0,stress:12,recovery:6}}
],profileId:"a",now});
assert.equal(futureAndInvalid.recovery.sleepEntries28d,1,"Future records are excluded; an in-range record with invalid values remains a record.");
assert.equal(futureAndInvalid.status,"no_repeated_signal","Out-of-range values must not create adverse signals.");
assert.equal(futureAndInvalid.recovery.latestSleep.hours,null,"Invalid hours must remain unknown.");
assert.equal(futureAndInvalid.recovery.latest.fatigue,null,"Invalid fatigue must remain unknown.");

const exactlySixHours = buildTrainingRecoveryInsights({records:[
 {id:"six-hours",profileId:"a",kind:"sueno",createdAt:"2026-12-18T08:00:00.000Z",data:{hours:6}}
],profileId:"a",now});
assert.equal(exactlySixHours.status,"no_repeated_signal","Exactly six hours is not below the configured short-sleep threshold.");

const staleConcern = buildTrainingRecoveryInsights({records:[
 {id:"stale-concern",profileId:"a",kind:"recuperacion",createdAt:"2026-12-16T23:59:59.999Z",data:{fatigue:9}}
],profileId:"a",now});
assert.equal(staleConcern.status,"no_repeated_signal","A concern older than 36 hours is not presented as a fresh warning.");

const sevenDayBoundary = buildTrainingRecoveryInsights({records:[
 {id:"outside-window",profileId:"a",kind:"recuperacion",createdAt:"2026-12-11T11:59:59.999Z",data:{fatigue:9}},
 {id:"inside-window",profileId:"a",kind:"recuperacion",createdAt:"2026-12-11T12:00:00.000Z",data:{fatigue:8}}
],profileId:"a",now,windowDays:7});
assert.equal(sevenDayBoundary.recovery.entries28d,1,"The selected window excludes observations before its exact lower boundary.");
assert.equal(sevenDayBoundary.recovery.signals7d.fatigue,1);
