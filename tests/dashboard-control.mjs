import assert from "node:assert/strict";
import {buildDashboardControlModel} from "../dashboard-control.mjs";
const full=buildDashboardControlModel({
 snapshot:{
  calories:{consumed:1200,target:2000,complete:true,remaining:800},
  protein:{consumed:75,target:150,complete:true,remaining:75},
  water:{consumed:1000,target:2000,complete:true,remaining:1000},
  sleep:{hours:7.5}
 },
 training:{week:{sessions:3,volume:4250}},
 recovery:{status:"repeated_signals",repeatedSignals:["fatigue","soreness"],message:"Revisa tu recuperación.",recovery:{latest:{fatigue:8,soreness:7,stress:6,recovery:2},latestSleep:{quality:3}}}
});
assert.equal(full.calories.percent,60);
assert.equal(full.protein.percent,50);
assert.equal(full.water.percent,50);
assert.equal(full.training.sessions7d,3);
assert.equal(full.training.volume7d,4250);
assert.equal(full.recovery.label,"Señales repetidas");
assert.equal(full.recovery.fatigue,8);
assert.equal(full.recovery.soreness,7);
assert.equal(full.recovery.quality,2);
assert.equal(full.sleep.hours,7.5);
assert.equal(full.sleep.quality,3);
const incomplete=buildDashboardControlModel({
 snapshot:{
  calories:{consumed:900,target:1800,complete:false,remaining:null},
  protein:{consumed:null,target:120,complete:false,remaining:null},
  water:{consumed:500,target:null,complete:true,remaining:null},
  sleep:{hours:null}
 },
 training:{week:{sessions:0,volume:null}},
 recovery:{status:"no_recovery_data",repeatedSignals:[],message:"Sin registros."}
});
assert.equal(incomplete.calories.percent,null,"Incomplete food records must not produce a misleading percentage.");
assert.equal(incomplete.protein.percent,null,"Unknown protein totals must remain unknown.");
assert.equal(incomplete.water.percent,null,"No personal water target means no completion percentage.");
assert.equal(incomplete.sleep.hours,null);
assert.equal(incomplete.training.volume7d,null);
assert.equal(incomplete.recovery.fatigue,null);
assert.equal(incomplete.recovery.label,"Faltan registros");
console.log("NIÚMI Home control center model: PASS");
