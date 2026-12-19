import assert from "node:assert/strict";
import {buildWellbeingTrends} from "../wellbeing-trends.mjs";
import {buildWellbeingRecommendations} from "../wellbeing-trend-guidance.mjs";
const now=new Date("2026-12-18T12:00:00.000Z");
const rows=[];
for(let i=0;i<4;i++){
 rows.push({id:"sleep-current-"+i,profileId:"a",kind:"sueno",createdAt:new Date(Date.parse("2026-12-12T12:00:00Z")+i*86400000).toISOString(),data:{hours:5}});
 rows.push({id:"sleep-before-"+i,profileId:"a",kind:"sueno",createdAt:new Date(Date.parse("2026-12-04T12:00:00Z")+i*86400000).toISOString(),data:{hours:7}});
}
rows.push({id:"activity-current",profileId:"a",kind:"ejercicio",createdAt:"2026-12-17T12:00:00Z",data:{}});
rows.push({id:"activity-before",profileId:"a",kind:"ejercicio",createdAt:"2026-12-08T12:00:00Z",data:{}});
rows.push({id:"foreign",profileId:"b",kind:"sueno",createdAt:"2026-12-17T12:00:00Z",data:{hours:1}});
const trends=buildWellbeingTrends({records:rows,profileId:"a",now,windowDays:7});
const guidance=buildWellbeingRecommendations({trends,profileId:"a",now});
assert.equal(guidance.status,"ready");
assert.ok(guidance.items.some(item=>item.id==="sleep-review"),"A sufficiently sampled measured sleep decrease may prompt a cautious review.");
assert.ok(guidance.items.some(item=>item.id==="recording-coverage"),"Missing areas prompt better coverage, not behavior assumptions.");
assert.ok(guidance.items.every(item=>item.evidence.length>0));
assert.match(guidance.note,/No diagnostica/);
const noSleep=buildWellbeingTrends({records:[],profileId:"a",now,windowDays:7});
const noSleepGuidance=buildWellbeingRecommendations({trends:noSleep,profileId:"a",now});
assert.ok(noSleepGuidance.items.some(item=>item.id==="recording-coverage"));
assert.ok(!noSleepGuidance.items.some(item=>item.id==="sleep-review"));
const sparse=[];
for(let i=0;i<1;i++){
 sparse.push({profileId:"a",kind:"sueno",createdAt:"2026-12-17T12:00:00Z",data:{hours:4}});
 sparse.push({profileId:"a",kind:"sueno",createdAt:"2026-12-10T12:00:00Z",data:{hours:7}});
}
const sparseTrends=buildWellbeingTrends({records:sparse,profileId:"a",now,windowDays:7});
const sparseGuidance=buildWellbeingRecommendations({trends:sparseTrends,profileId:"a",now});
assert.ok(!sparseGuidance.items.some(item=>item.id==="sleep-review"),"One sample per period must not trigger a measured-change recommendation.");
assert.ok(sparseGuidance.items.some(item=>item.id==="sleep-more-data"));
const unavailable=buildWellbeingRecommendations({trends:{status:"invalid_date"},profileId:"a",now});
assert.equal(unavailable.status,"unavailable");
console.log("NIÚMI wellbeing trend guidance: PASS");
