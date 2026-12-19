import assert from "node:assert/strict";
import { getSyncRetryDelay, shouldScheduleSyncRetry } from "../sync-retry-policy.mjs";

assert.deepEqual([1,2,3,4,5].map(getSyncRetryDelay), [5000,15000,30000,60000,120000]);
for (const invalid of [0,-1,6,1.5,NaN,"1",null]) {
  assert.equal(getSyncRetryDelay(invalid), null, `Invalid retry attempt ${String(invalid)} must not schedule a timer`);
}
assert.equal(shouldScheduleSyncRetry({online:true,authenticated:true,activeMembership:true,attempt:1}), true);
assert.equal(shouldScheduleSyncRetry({online:false,authenticated:true,activeMembership:true,attempt:1}), false);
assert.equal(shouldScheduleSyncRetry({online:true,authenticated:false,activeMembership:true,attempt:1}), false);
assert.equal(shouldScheduleSyncRetry({online:true,authenticated:true,activeMembership:false,attempt:1}), false);
assert.equal(shouldScheduleSyncRetry({online:true,authenticated:true,activeMembership:true,attempt:1,timerPending:true}), false);
assert.equal(shouldScheduleSyncRetry({online:true,authenticated:true,activeMembership:true,attempt:6}), false);

console.log("NIÚMI bounded sync retry policy: PASS");
