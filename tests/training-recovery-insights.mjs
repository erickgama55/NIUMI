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
