import assert from "node:assert/strict";
import { createFoodCatalogMemory, resolveFoodCatalogMemory, saveFoodCatalogMemory } from "../food-catalog-memory.mjs";

const egg = { id:"food-egg-cooked", kind:"alimentos", profileId:"profile-a", data:{ food:"Huevo", brand:"", state:"Cocido", portion:"100 g", calories:143, protein:12.6, carbs:0.7, fat:9.5, source:"Etiqueta verificada", sourceType:"label" } };
const identity = { foodId:"egg", foodName:"Huevo", preparation:"cooked", brand:"" };
const created = createFoodCatalogMemory({ profileId:"profile-a", foodIdentity:identity, catalogEntry:egg, confirmedAt:"2026-12-22T10:00:00.000Z" });
assert.equal(created.ok,true);
const memory = { id:"memory-a", kind:"equivalenciasAlimentos", profileId:"profile-a", data:created.value };

assert.equal(resolveFoodCatalogMemory({ profileId:"profile-a", foodIdentity:identity, memories:[memory], catalog:[egg] }).status,"confirmed");
assert.equal(resolveFoodCatalogMemory({ profileId:"profile-b", foodIdentity:identity, memories:[memory], catalog:[egg] }).status,"not_confirmed", "Perfil B no debe ver ni aplicar la memoria del perfil A.");
assert.equal(createFoodCatalogMemory({ profileId:"profile-a", foodIdentity:{...identity,preparation:"unspecified"}, catalogEntry:egg }).code,"IDENTITY_PREPARATION_UNRESOLVED");
const sausage = { id:"sausage-no-brand", data:{food:"Salchicha",state:"Cocido",portion:"100 g",calories:200,protein:10,carbs:2,fat:15,source:"Etiqueta",sourceType:"label"} };
assert.equal(createFoodCatalogMemory({ profileId:"profile-a", foodIdentity:{foodId:"sausage",foodName:"Salchicha",preparation:"cooked"}, catalogEntry:sausage }).code,"IDENTITY_BRAND_UNRESOLVED");

const edited = { ...egg, data:{ ...egg.data, calories:999 } };
assert.equal(resolveFoodCatalogMemory({ profileId:"profile-a", foodIdentity:identity, memories:[memory], catalog:[edited] }).status,"invalidated", "Editar nutrientes invalida el snapshot anterior.");
assert.equal(resolveFoodCatalogMemory({ profileId:"profile-a", foodIdentity:identity, memories:[memory], catalog:[{ ...egg, data:{ ...egg.data, notes:"Ficha editada" } }] }).status,"invalidated", "Cualquier edición de la ficha invalida la memoria.");
assert.equal(resolveFoodCatalogMemory({ profileId:"profile-a", foodIdentity:identity, memories:[memory], catalog:[] }).status,"invalidated", "Borrar la ficha invalida la memoria.");
const changedPreparation = { ...egg, data:{ ...egg.data, state:"Crudo" } };
assert.equal(resolveFoodCatalogMemory({ profileId:"profile-a", foodIdentity:identity, memories:[memory], catalog:[changedPreparation] }).status,"invalidated");

let activeProfileId="profile-a", stored=[];
const saved = await saveFoodCatalogMemory({ profileId:"profile-a", getActiveProfileId:()=>activeProfileId, allRecords:async id=>id===activeProfileId?[egg,...stored]:[], saveRecord:async (record,id)=>{assert.equal(id,"profile-a");stored.push(record);}, foodIdentity:identity, catalogFoodId:egg.id, now:()=>"2026-12-22T10:00:00.000Z", createId:()=>"memory-saved" });
assert.equal(saved.ok,true);
assert.equal(stored[0].profileId,"profile-a");
assert.equal(resolveFoodCatalogMemory({ profileId:"profile-a", foodIdentity:identity, memories:stored, catalog:[egg] }).status,"confirmed");
assert.deepEqual(stored[0].data.catalogSnapshot,created.value.catalogSnapshot, "Se conserva el snapshot original de nutrientes.");

activeProfileId="profile-a";
let releaseRead;
const delayedRead=new Promise(resolve=>{releaseRead=resolve;});
const aborted=saveFoodCatalogMemory({ profileId:"profile-a", getActiveProfileId:()=>activeProfileId, allRecords:async()=>{await delayedRead;return [egg];}, saveRecord:async()=>{throw new Error("No debe guardar tras cambiar el perfil");}, foodIdentity:identity, catalogFoodId:egg.id, createId:()=>"must-not-save" });
activeProfileId="profile-b";
releaseRead();
assert.equal((await aborted).code,"PROFILE_CHANGED");
console.log("NIÚMI per-profile food catalog memory: PASS");
