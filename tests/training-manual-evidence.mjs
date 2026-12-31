import assert from "node:assert/strict";
import { manualRoutineMarkup } from "../training-manual.mjs";
import { buildTrainingEvidenceContext } from "../training-evidence.mjs";

const markup=manualRoutineMarkup();
for(const text of ["Equipo disponible","Sesión","Ejercicio","Series","Repeticiones por serie","Peso (kg","Temporizador de descanso","Guardar rutina realizada"])assert.ok(markup.includes(text),`manual form includes ${text}`);
assert.ok(!markup.includes("Objetivo</label>"),"manual routine must not ask for a goal");
assert.ok(!markup.includes("Nivel</label>"),"manual routine must not ask for a level");

const assessment={age:33,experience:"intermediate",primaryGoal:"Ganar masa muscular",conditions:["Ninguna"],exerciseSymptoms:["Ninguno"],availableDays:["Lunes","Miércoles"],limitations:"",professionalRestrictions:""};
const records=[{id:"a1",profileId:"profile-a",kind:"ejercicio",createdAt:"2026-12-30T12:00:00.000Z"}];
const contextual=buildTrainingEvidenceContext({assessment,confirmed:true,records,profileId:"profile-a",now:new Date("2026-12-31T12:00:00.000Z")});
assert.equal(contextual.applicability,"adult_reference_contextualized");
assert.equal(contextual.sessions28d,1);
assert.equal(contextual.safetyFlags.length,0);
assert.ok(contextual.sources.length>=5,"context should carry cited evidence rules");
const unconfirmed=buildTrainingEvidenceContext({assessment,confirmed:false,records,profileId:"profile-a",now:new Date("2026-12-31T12:00:00.000Z")});
assert.equal(unconfirmed.applicability,"population_reference_only");
assert.ok(unconfirmed.reasons.some(reason=>reason.includes("no está confirmada")));
const redFlag=buildTrainingEvidenceContext({assessment:{...assessment,exerciseSymptoms:["chest_pain"]},confirmed:true,profileId:"profile-a"});
assert.equal(redFlag.applicability,"population_reference_only");
assert.equal(redFlag.safetyFlags.length,1);
const minor=buildTrainingEvidenceContext({assessment:{...assessment,age:16},confirmed:true,profileId:"profile-a"});
assert.equal(minor.adultEvidence,false);
const isolated=buildTrainingEvidenceContext({assessment,confirmed:true,records,profileId:"profile-b",now:new Date("2026-12-31T12:00:00.000Z")});
assert.equal(isolated.sessions28d,0,"training history must remain profile-scoped");
console.log("training-manual and profile-aware evidence: PASS");
