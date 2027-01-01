import assert from "node:assert/strict";
import { buildTrainingSession, getExercise } from "../training-catalog.mjs";
import { trainingSessionMarkup } from "../training-ui.mjs";

const exercise=getExercise("press-pecho-mancuernas");
assert.ok(exercise,"test exercise must exist");
const base=buildTrainingSession({setup:{preset:"gimnasio"},focus:"cuerpo_completo",goal:"hipertrofia",level:"intermedio",records:[],profileId:"owner"});
const prescription={sets:2,reps:[8,12],rir:[1,3],restSeconds:90};
const item={exercise,prescription,suggestion:{loadKg:18,targetReps:10,message:"test"},substitutions:[],plannedData:{status:"completed"},savedSets:[{load:22,reps:9,rir:1},{load:20,reps:8,rir:2}]}
const session={...base,items:[item]};
const html=trainingSessionMarkup(session,String);
assert.match(html,/Completado/);
assert.match(html,/data-training-done checked/);
assert.match(html,/data-training-load value="22"/);
assert.match(html,/data-training-reps[\s\S]*?value="9"/);
assert.match(html,/data-training-rir[\s\S]*?value="1"/);
console.log("training-session-restore: OK");