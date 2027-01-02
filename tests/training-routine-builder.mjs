import assert from "node:assert/strict";
import { EXERCISE_CATALOG, getExercise } from "../training-catalog.mjs";
import { buildCatalogRoutine } from "../training-routine-builder.mjs";

const beginner=buildCatalogRoutine({equipment:"gym",minutes:90,experience:"principiante",goal:"general",catalog:EXERCISE_CATALOG});
assert.equal(beginner.experience,"beginner");
assert.ok(beginner.items.length<=6,"beginner routines cap exercise count at six");
assert.ok(beginner.items.every(item=>item.difficulty===1),"beginner routines only contain basic or assisted variants");
assert.ok(!beginner.items.some(item=>["flexiones-pike","dominadas","burpee","flexiones-diamante"].includes(item.exerciseId)));
assert.ok(beginner.items.every(item=>item.sets===2&&item.rir==="3–4"));
assert.ok(beginner.items.every(item=>item.reps==="10–12"&&item.rest==="90–120 s"));

const intermediate=buildCatalogRoutine({equipment:"gym",minutes:90,experience:"intermedio",goal:"strength",catalog:EXERCISE_CATALOG});
assert.equal(intermediate.items.length,9);
assert.ok(intermediate.items.every(item=>item.difficulty<=2));
assert.ok(intermediate.items.every(item=>item.sets===3&&item.rir==="2–3"&&item.reps==="6–8"));
assert.ok(intermediate.items.some(item=>item.difficulty===2));

const advanced=buildCatalogRoutine({equipment:"gym",minutes:90,experience:"avanzado",goal:"strength",catalog:EXERCISE_CATALOG});
assert.equal(advanced.items.length,9);
assert.ok(advanced.items.every(item=>item.difficulty<=3));
assert.ok(advanced.items.some(item=>item.difficulty===3));
assert.ok(advanced.items.every(item=>item.sets===4&&item.rir==="1–3"&&item.reps==="5–8"));

const homeBeginner=buildCatalogRoutine({equipment:"none",minutes:90,experience:"principiante",catalog:EXERCISE_CATALOG.filter(item=>["sentadilla-peso-corporal","flexiones-inclinadas"].includes(item.id))});
assert.ok(homeBeginner.items.every(item=>item.equipment.includes("peso_corporal")));
assert.ok(homeBeginner.items.every(item=>item.difficulty===1));
assert.ok(homeBeginner.items.length<homeBeginner.targetCount,"do not fill a beginner routine with harder exercises when suitable options are missing");
assert.match(homeBeginner.message,/no se añadieron variantes más difíciles/);

const timed=buildCatalogRoutine({equipment:"gym",minutes:120,experience:"intermediate",goal:"endurance",catalog:EXERCISE_CATALOG});
assert.ok(timed.items.some(item=>item.seconds===40));
assert.ok(timed.items.every(item=>item.seconds===null||item.reps.endsWith(" s")));
assert.equal(buildCatalogRoutine({equipment:"none",minutes:10,catalog:[]}).items.length,0);
assert.equal(buildCatalogRoutine({equipment:"gym",minutes:180,experience:"advanced",catalog:EXERCISE_CATALOG}).duration,120);
assert.equal(getExercise("flexiones-pike").difficulty,3);
assert.equal(getExercise("flexiones-inclinadas").difficulty,1);
console.log("training-routine-builder: OK");
