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
assert.equal(incomplete.calories.consumed,900);
assert.equal(incomplete.calories.remaining,null);
assert.equal(incomplete.calories.complete,false);
assert.equal(incomplete.calories.target,1800);
assert.equal(incomplete.protein.percent,null,"Unknown protein totals must remain unknown.");
assert.equal(incomplete.protein.consumed,null);
assert.equal(incomplete.protein.remaining,null);
assert.equal(incomplete.protein.missingEntries,0);
assert.equal(incomplete.water.percent,null,"No personal water target means no completion percentage.");
assert.equal(incomplete.sleep.hours,null);
assert.equal(incomplete.training.volume7d,null);
assert.equal(incomplete.recovery.fatigue,null);
assert.equal(incomplete.recovery.label,"Faltan registros");
console.log("NIÚMI Home control center model: PASS");

const zeroIntake=buildDashboardControlModel({snapshot:{calories:{consumed:0,target:1800,complete:true,remaining:1800},protein:{consumed:0,target:120,complete:true,remaining:120}}});
assert.equal(zeroIntake.calories.percent,0,"A verified zero intake is a legitimate 0%.");
assert.equal(zeroIntake.protein.percent,0,"A verified zero protein intake is a legitimate 0%.");
const overTarget=buildDashboardControlModel({snapshot:{calories:{consumed:2400,target:1800,complete:true,remaining:0},protein:{consumed:150,target:120,complete:true,remaining:0}}});
assert.equal(overTarget.calories.percent,100,"Visual progress is capped at 100%.");
assert.equal(overTarget.protein.percent,100,"Visual progress is capped at 100%.");

const unconfigured=buildDashboardControlModel({snapshot:{calories:{consumed:0,target:null,complete:true,remaining:null},protein:{consumed:25,target:null,complete:true,remaining:null}}});
assert.equal(unconfigured.calories.percent,null,"A missing confirmed target must never produce a percentage.");
assert.equal(unconfigured.protein.percent,null,"A missing confirmed protein target must never produce a percentage.");
assert.equal(unconfigured.calories.remaining,null);
