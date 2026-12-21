import assert from "node:assert/strict";
import { compareFamilyVaultVectorClocks, decideFamilyVaultMutation } from "../family-vault-causal-conflict-policy.mjs";

assert.equal(compareFamilyVaultVectorClocks({"device-a-0001":2},{"device-a-0001":1}),"dominates");
assert.equal(compareFamilyVaultVectorClocks({"device-a-0001":1},{"device-a-0001":2}),"dominated");
assert.equal(compareFamilyVaultVectorClocks({"device-a-0001":1},{"device-a-0001":1}),"equal");
assert.equal(compareFamilyVaultVectorClocks({"device-a-0001":2,"device-b-0001":1},{"device-a-0001":1,"device-b-0001":2}),"concurrent");
const current={profileId:"owner",entity:"record",id:"r1",opId:"mutation:current",clock:{"device-a-0001":2}};
const incoming={profileId:"owner",entity:"record",id:"r1",opId:"mutation:incoming",clock:{"device-a-0001":3}};
assert.deepEqual(decideFamilyVaultMutation({current,incoming}),{decision:"incoming-newer",apply:true,terminalStatus:"applied"});
assert.deepEqual(decideFamilyVaultMutation({current,incoming:{...incoming,clock:{"device-a-0001":1}}}),{decision:"incoming-stale",apply:false,terminalStatus:"ignored"});
assert.deepEqual(decideFamilyVaultMutation({current,incoming:{...incoming,clock:current.clock,opId:current.opId}}),{decision:"duplicate",apply:false,terminalStatus:"ignored"});
assert.deepEqual(decideFamilyVaultMutation({current,incoming:{...incoming,clock:{"device-a-0001":1,"device-b-0001":1}}}),{decision:"concurrent-conflict",apply:false,terminalStatus:"conflict"});
assert.throws(()=>decideFamilyVaultMutation({current,incoming:{...incoming,profileId:"paty"}}),/perfiles o entidades diferentes/);
assert.throws(()=>compareFamilyVaultVectorClocks({"bad":1},{"device-a-0001":1}),/Contador vectorial inválido/);

const currentUpsert={...current,action:"upsert"};
const incomingDelete={...incoming,action:"delete",clock:{"device-a-0001":1,"device-b-0001":1}};
assert.deepEqual(decideFamilyVaultMutation({current:currentUpsert,incoming:incomingDelete}),
  {decision:"concurrent-conflict",apply:false,terminalStatus:"conflict"});
const currentDelete={...current,action:"delete"};
const incomingUpsert={...incoming,action:"upsert",clock:{"device-a-0001":1,"device-b-0001":1}};
assert.deepEqual(decideFamilyVaultMutation({current:currentDelete,incoming:incomingUpsert}),
  {decision:"concurrent-conflict",apply:false,terminalStatus:"conflict"});
const newerDelete={...incomingDelete,clock:{"device-a-0001":3,"device-b-0001":1}};
assert.deepEqual(decideFamilyVaultMutation({current:currentUpsert,incoming:newerDelete}),
  {decision:"incoming-newer",apply:true,terminalStatus:"applied"});
const newerUpsert={...incomingUpsert,clock:{"device-a-0001":3}};
assert.deepEqual(decideFamilyVaultMutation({current:currentDelete,incoming:newerUpsert}),
  {decision:"incoming-newer",apply:true,terminalStatus:"applied"});

console.log("NIÚMI family vault causal conflict policy: PASS");
