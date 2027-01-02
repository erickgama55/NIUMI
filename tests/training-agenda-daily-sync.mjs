import assert from "node:assert/strict";
import { buildAgendaDailyExercises } from "../training-agenda-daily-sync.mjs";

const agendaEntry={id:"agenda-42",kind:"agenda",profileId:"owner",data:{date:"2027-01-01",type:"Entrenamiento"}};
const exerciseRecord={id:"exercise-record-42",profileId:"owner",kind:"ejercicio",data:{sourceAgendaId:"agenda-42",exercises:[
 {exerciseId:"bench-press",name:"Press de banca",pattern:"empuje",primaryMuscles:["pecho"],sets:3,reps:"8, 8, 7",load:40},
 {exerciseId:null,name:"Remo sentado",sets:null,reps:null,load:null}
]}};
const rows=buildAgendaDailyExercises({agendaEntry,exerciseRecord,today:"2027-01-01"});
assert.equal(rows.length,2);
assert.equal(rows[0].status,"completed");
assert.equal(rows[0].sourceAgendaId,"agenda-42");
assert.deepEqual(rows[0].sets,[],"aggregate Agenda values must never become fabricated individual sets");
assert.deepEqual(rows[0].actualSummary,{sets:3,reps:"8, 8, 7",seconds:null,load:40,addedLoad:null,resistance:null,loadType:null,loadLabel:null,trainingType:"fuerza"});
assert.equal(rows[1].exerciseId,"agenda:agenda-42:remo-sentado");
assert.deepEqual(rows[1].actualSummary,{sets:null,reps:null,seconds:null,load:null,addedLoad:null,resistance:null,loadType:null,loadLabel:null,trainingType:"fuerza"});
assert.deepEqual(buildAgendaDailyExercises({agendaEntry,exerciseRecord,today:"2027-01-02"}),[],"future or past Agenda entries must not be inserted into today's session");
assert.deepEqual(buildAgendaDailyExercises({agendaEntry:{...agendaEntry,data:{date:"not-a-date"}},exerciseRecord,today:"not-a-date"}),[]);
assert.deepEqual(buildAgendaDailyExercises({agendaEntry,exerciseRecord:{...exerciseRecord,data:{...exerciseRecord.data,sourceAgendaId:"other"}},today:"2027-01-01"}),[],"record must belong to the same Agenda entry");
assert.deepEqual(buildAgendaDailyExercises({agendaEntry,exerciseRecord:{...exerciseRecord,data:{sourceAgendaId:"agenda-42"}},today:"2027-01-01"}),[],"missing exercise payload must not create a session");
const typedRecord={...exerciseRecord,data:{...exerciseRecord.data,exercises:[{exerciseId:"plank",name:"Plancha",sets:3,reps:null,seconds:30,load:null,addedLoad:null,resistance:null,loadType:"peso_corporal",loadLabel:"Carga adicional"}]}};
const typedRows=buildAgendaDailyExercises({agendaEntry,exerciseRecord:typedRecord,today:"2027-01-01"});
assert.equal(typedRows[0].actualSummary.seconds,30);
assert.equal(typedRows[0].actualSummary.loadType,"peso_corporal");
assert.equal(typedRows[0].actualSummary.trainingType,"fuerza");
console.log("training-agenda-daily-sync: OK");
