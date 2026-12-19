import assert from "node:assert/strict";
import { shouldApplyRemoteRecord, shouldApplyRemoteRemoval } from "../sync-remote-reconciliation.mjs";

const local = { id: "record-1", updatedAt: "2026-12-19T10:00:00.000Z", value: "local" };
const older = { id: "record-1", updatedAt: "2026-12-19T09:59:59.000Z", value: "remote-old" };
const newer = { id: "record-1", updatedAt: "2026-12-19T10:00:01.000Z", value: "remote-new" };
const tie = { id: "record-1", updatedAt: local.updatedAt, value: "remote-tie" };

assert.equal(shouldApplyRemoteRecord(null, local, false), false, "Missing remote records must be ignored");
assert.equal(shouldApplyRemoteRecord({ ...newer, id: "" }, local, false), false, "Remote records without IDs must be ignored");
assert.equal(shouldApplyRemoteRecord(newer, local, true), false, "Pending local edits must win while awaiting sync");
assert.equal(shouldApplyRemoteRecord(newer, local, false), true, "A newer remote record must be applied");
assert.equal(shouldApplyRemoteRecord(older, local, false), false, "An older remote record must not overwrite local data");
assert.equal(shouldApplyRemoteRecord(tie, local, false), true, "Equal timestamps preserve the established remote-wins tie rule");
assert.equal(shouldApplyRemoteRecord({ ...newer, _deleted: true }, local, false), true, "A newer remote tombstone must be applied");
assert.equal(shouldApplyRemoteRecord({ ...older, _deleted: true }, local, false), false, "An older remote tombstone must not erase a newer local edit");
assert.equal(shouldApplyRemoteRecord({ ...tie, _deleted: true }, local, false), true, "An equal-time remote tombstone follows the established remote-wins tie rule");
assert.equal(shouldApplyRemoteRecord({ ...newer, _deleted: true }, local, true), false, "A remote tombstone must not erase a pending local edit");
assert.equal(shouldApplyRemoteRecord(newer, null, false), true, "A valid remote record must populate an empty local store");
assert.equal(shouldApplyRemoteRecord({ ...newer, profileId: "owner" }, { ...local, profileId: "owner" }, false, "owner"), true, "Records belonging to the active profile may reconcile");
assert.equal(shouldApplyRemoteRecord({ ...newer, profileId: "other" }, { ...local, profileId: "owner" }, false, "owner"), false, "A remote record from another profile must be rejected");
assert.equal(shouldApplyRemoteRecord({ ...newer, profileId: "owner" }, { ...local, profileId: "other" }, false, "owner"), false, "A remote record must never overwrite a local record owned by another profile");
assert.equal(shouldApplyRemoteRecord(newer, { ...local, profileId: "other" }, false, "owner"), false, "Legacy owner records cannot overwrite records explicitly assigned to another profile");

assert.equal(shouldApplyRemoteRemoval(local, false), true, "A remote physical removal must remove an existing local record");
assert.equal(shouldApplyRemoteRemoval(local, true), false, "A remote removal must not erase a record with a pending local operation");
assert.equal(shouldApplyRemoteRemoval(null, false), false, "A remote removal must not report a nonexistent local record as removed");

console.log("NIÚMI remote reconciliation policy: PASS");
