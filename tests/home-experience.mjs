import assert from "node:assert/strict";
import {buildHomeExperience,normalizeHomeFocuses} from "../home-experience.mjs";
assert.deepEqual(normalizeHomeFocuses(["protein","sleep","protein","invalid"]),["protein","sleep"]);
assert.deepEqual(normalizeHomeFocuses([]),[],"Ocultar todos los indicadores es un estado intencional válido");
assert.deepEqual(normalizeHomeFocuses(null),["protein","calories","water","activity","sleep","weight"],"Sin preferencia guardada se usan los enfoques por defecto");
const model=buildHomeExperience({snapshot:{protein:{consumed:80,remaining:40},calories:{consumed:null,remaining:null},water:{consumed:900,target:2000,remaining:1100},sleep:{hours:7,recordedAt:"2026-12-18T07:00:00Z"},exercise:{sessionsToday:1}},focuses:["protein","calories","water","sleep"],records:[
 {id:"w",kind:"progreso",createdAt:"2026-12-18T08:00:00Z",data:{measure:"Peso",value:98}},
 {id:"m",kind:"nutricion",createdAt:"2026-12-18T09:00:00Z",data:{name:"Desayuno"}}
]});
assert.equal(model.metrics.length,4);
assert.equal(model.metrics[0].value,"80 g");
assert.equal(model.metrics[1].value,"—","Unknown intake must remain unknown.");
assert.equal(model.metrics[2].detail,"1,100 ml restantes");
assert.equal(model.categories.find(x=>x.id==="body").count,1);
assert.equal(model.chronological[0].label,"Alimentación");
assert.equal(model.totalRecords,2);
console.log("NIÚMI intelligent Home experience: PASS");
