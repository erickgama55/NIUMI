import assert from "node:assert/strict";
import { compareFamilyVaultVectorClocks, decideFamilyVaultMutation } from "../family-vault-causal-conflict-policy.mjs";
const current={profileId:"owner",entity:"record",id:"r1",opId:"mutation:current",clock:{"device-a-0001":2}};
const sameClockDifferentOperation={...current,opId:"mutation:other"};
assert.equal(compareFamilyVaultVectorClocks(current.clock,sameClockDifferentOperation.clock),"equal");
assert.deepEqual(decideFamilyVaultMutation({current,incoming:sameClockDifferentOperation}),{decision:"concurrent-conflict",apply:false,terminalStatus:"conflict"});
assert.deepEqual(decideFamilyVaultMutation({current,incoming:{...current}}),{decision:"duplicate",apply:false,terminalStatus:"ignored"});
console.log("NIÚMI equal-clock distinct-operation conflict: PASS");
