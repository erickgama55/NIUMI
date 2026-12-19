import assert from "node:assert/strict";
import {buildWellbeingTrends} from "../wellbeing-trends.mjs";
const now=new Date("2026-12-18T12:00:00.000Z");
const rows=[
 {id:"n1",profileId:"a",kind:"nutricion",createdAt:"2026-12-17T12:00:00Z",data:{}},
 {id:"n2",profileId:"a",kind:"nutricion",createdAt:"2026-12-10T12:00:00Z",data:{}},
 {id:"w1",profileId:"a",kind:"hidratacion",createdAt:"2026-12-16T12:00:00Z",data:{amount:500}},
 {id:"e1",profileId:"a",kind:"ejercicio",createdAt:"2026-12-15T12:00:00Z",data:{}},
 {id:"s1",profileId:"a",kind:"sueno",createdAt:"2026-12-17T12:00:00Z",data:{hours:7}},
 {id:"s2",profileId:"a",kind:"sueno",createdAt:"2026-12-10T12:00:00Z",data:{hours:6}},
 {id:"r1",profileId:"a",kind:"recuperacion",createdAt:"2026-12-17T12:00:00Z",data:{fatigue:4}},
 {id:"p1",profileId:"a",kind:"progreso",createdAt:"2026-12-16T12:00:00Z",data:{measure:"Peso",value:90}},
 {id:"p2",profileId:"a",kind:"progreso",createdAt:"2026-12-17T12:00:00Z",data:{measure:"Peso",value:89.5}},
 {id:"other",profileId:"b",kind:"ejercicio",createdAt:"2026-12-17T12:00:00Z",data:{}},
 {id:"future",profileId:"a",kind:"ejercicio",createdAt:"2026-12-20T12:00:00Z",data:{}},
 {id:"old",profileId:"a",kind:"ejercicio",createdAt:"2026-09-01T12:00:00Z",data:{}}
];
const result=buildWellbeingTrends({records:rows,profileId:"a",now,windowDays:7});
assert.equal(result.status,"ready");
assert.equal(result.metrics.find(x=>x.id==="nutrition").currentCount,1);
assert.equal(result.metrics.find(x=>x.id==="nutrition").previousCount,1);
assert.equal(result.metrics.find(x=>x.id==="hydration").currentCount,1);
assert.equal(result.metrics.find(x=>x.id==="activity").currentCount,1,"Only the active profile current-period exercise record is counted.");
const sleep=result.metrics.find(x=>x.id==="sleep");
assert.equal(sleep.currentAverageHours,7);
assert.equal(sleep.previousAverageHours,6);
assert.equal(sleep.averageDeltaHours,1);
assert.equal(result.weight.change,-0.5);
assert.equal(result.weight.currentCount,2);
assert.equal(result.recordCoverage.currentDays,3);
assert.match(result.note,/no demuestra mejoría/);
const noData=buildWellbeingTrends({records:[],profileId:"missing",now,windowDays:90});
assert.equal(noData.metrics.every(x=>x.currentCount===0&&x.previousCount===0&&x.direction==="no_data"),true);
assert.equal(noData.weight.change,null);
const invalid=buildWellbeingTrends({records:[],now:"invalid"});
assert.equal(invalid.status,"invalid_date");
const defaultWindow=buildWellbeingTrends({records:rows,profileId:"a",now,windowDays:14});
assert.equal(defaultWindow.windowDays,28,"Unsupported windows must fall back to the standard 28 days.");
console.log("NIÚMI longitudinal wellbeing trends: PASS");
