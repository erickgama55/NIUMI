import assert from 'node:assert/strict';
import { resolvePendingVaultOwnership } from '../vault-pending-ownership.mjs';

let writes=0;
const same=await resolvePendingVaultOwnership({
  userUid:'uid-admin',readOwner:async()=>'uid-admin',
  readLegacyData:async()=>[{id:'record-1'}],writeOwner:async()=>{writes++}
});
assert.deepEqual(same,{allowed:true,foreign:false,unclaimed:false});
assert.equal(writes,0,'existing owner marker must not be rewritten');

const foreign=await resolvePendingVaultOwnership({
  userUid:'uid-other',readOwner:async()=>'uid-admin',
  readLegacyData:async()=>[],writeOwner:async()=>{writes++}
});
assert.deepEqual(foreign,{allowed:false,foreign:true,unclaimed:false});
assert.equal(writes,0,'foreign data must never be claimed');

const declined=await resolvePendingVaultOwnership({
  userUid:'uid-admin',readOwner:async()=>null,
  readLegacyData:async()=>[{id:'legacy-record'}],writeOwner:async()=>{writes++},
  confirmUnclaimed:async()=>false
});
assert.deepEqual(declined,{allowed:false,foreign:false,unclaimed:true});
assert.equal(writes,0,'unclaimed data requires explicit confirmation');

const claimed=await resolvePendingVaultOwnership({
  userUid:'uid-admin',readOwner:async()=>null,
  readLegacyData:async()=>[],writeOwner:async()=>{writes++}
});
assert.deepEqual(claimed,{allowed:true,foreign:false,unclaimed:false});
assert.equal(writes,1,'empty local storage can be bound to the authenticated UID');

console.log('PASS: pending vault migration distinguishes same-owner, foreign, unclaimed, and empty local data.');
