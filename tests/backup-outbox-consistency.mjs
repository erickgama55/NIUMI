import assert from "node:assert/strict";
import { validateBackupOutboxConsistency } from "../backup-outbox-consistency.mjs";

const record={id:"r1",profileId:"owner",kind:"nutricion",data:{food:"avena"},createdAt:"2026-12-18T10:00:00.000Z",updatedAt:"2026-12-18T10:00:00.000Z"};
const preference={key:"profile:owner:settings",value:{units:"metric"},updatedAt:"2026-12-18T10:00:00.000Z"};
const recordUpsert={opId:"record:r1",entity:"record",action:"upsert",id:"r1",profileId:"owner",payload:record};
const preferenceUpsert={opId:"preference:profile:owner:settings",entity:"preference",action:"upsert",id:preference.key,profileId:"owner",payload:preference};
assert.equal(validateBackupOutboxConsistency({records:[record],preferences:[preference],outbox:[recordUpsert,preferenceUpsert]}),true);
assert.equal(validateBackupOutboxConsistency({records:[],preferences:[],outbox:[{opId:"record:gone",entity:"record",action:"delete",id:"gone"}]}),true);
assert.throws(()=>validateBackupOutboxConsistency({records:[record,record],preferences:[],outbox:[]}),/identificadores inválidos o duplicados/);
assert.throws(()=>validateBackupOutboxConsistency({records:[],preferences:[preference,preference],outbox:[]}),/claves inválidas o duplicadas/);
assert.throws(()=>validateBackupOutboxConsistency({records:[],preferences:[],outbox:[{opId:"record:other",entity:"record",action:"delete",id:"gone"}]}),/identificador inconsistente/);
assert.throws(()=>validateBackupOutboxConsistency({records:[],preferences:[],outbox:[{entity:"record",action:"delete",id:"gone"}]}),/identificador inconsistente/);
assert.throws(()=>validateBackupOutboxConsistency({
  records:[record],preferences:[],outbox:[{opId:"record:r1",entity:"record",action:"delete",id:"r1"}]
}),/eliminación pendiente contradice/);
assert.throws(()=>validateBackupOutboxConsistency({
  records:[],preferences:[],outbox:[recordUpsert]
}),/no tiene su registro/);
assert.throws(()=>validateBackupOutboxConsistency({
  records:[{...record,data:{food:"frijol"}}],preferences:[],outbox:[recordUpsert]
}),/no coincide con la copia/);
assert.throws(()=>validateBackupOutboxConsistency({
  records:[record],preferences:[{...preference,value:{units:"imperial"}}],outbox:[preferenceUpsert]
}),/preferencia no coincide/);

// Family-vault exports expose decrypted snapshots but keep outbox payloads encrypted.
const encryptedRecord={id:"r1",logicalId:"r1",profileId:"owner",familyEncrypted:true};
assert.equal(validateBackupOutboxConsistency({
  records:[record],preferences:[],outbox:[{...recordUpsert,payload:encryptedRecord}]
}),true);
const encryptedPreference={key:preference.key,value:{__niumiFamilyEncryptedV1:true,packet:{iv:"x",ciphertext:"y"}},updatedAt:preference.updatedAt};
assert.equal(validateBackupOutboxConsistency({
  records:[],preferences:[preference],outbox:[{...preferenceUpsert,payload:encryptedPreference}]
}),true);

console.log("NIÚMI backup/outbox snapshot consistency: PASS");
