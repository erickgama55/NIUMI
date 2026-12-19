import assert from "node:assert/strict";
import { sameOutboxOperation, resolveOutboxSettlement } from "../sync-outbox-settlement.mjs";

const sent = {
  opId: "record:abc",
  entity: "record",
  action: "upsert",
  id: "abc",
  updatedAt: "2026-12-19T10:00:00.000Z",
  profileId: "owner",
  payload: { id: "abc", profileId: "owner", value: "local", updatedAt: "2026-12-19T10:00:00.000Z" }
};
const current = structuredClone(sent);

assert.equal(sameOutboxOperation(current, sent), true, "An unchanged queued operation must match the sent snapshot");
assert.equal(sameOutboxOperation({ ...current, updatedAt: "2026-12-19T10:01:00.000Z" }, sent), false, "A newer queued operation must not be mistaken for the sent snapshot");
assert.equal(sameOutboxOperation({ ...current, payload: { ...current.payload, value: "edited-again" } }, sent), false, "A payload edited during network I/O must remain queued");
assert.equal(sameOutboxOperation({ ...current, profileId: "paty" }, sent), false, "An operation moved to another profile scope must not be settled as the original");

assert.deepEqual(resolveOutboxSettlement(current, sent, { outcome: "local-wins" }), {
  apply: true, removeOutbox: true, recordAction: "preserve"
}, "A successful local write may clear only its exact queued operation");
assert.deepEqual(resolveOutboxSettlement(current, sent, { outcome: "remote-wins", remote: { id: "abc" } }), {
  apply: true, removeOutbox: true, recordAction: "replace"
}, "A remote winner must replace local data and clear the matching operation");
assert.deepEqual(resolveOutboxSettlement(current, sent, { outcome: "remote-deleted", remote: { id: "abc", _deleted: true } }), {
  apply: true, removeOutbox: true, recordAction: "delete"
}, "A remote tombstone winner must delete local data and clear the matching operation");
assert.deepEqual(resolveOutboxSettlement({ ...current, payload: { ...current.payload, value: "newer local edit" } }, sent, { outcome: "remote-wins", remote: { id: "abc" } }), {
  apply: false, removeOutbox: false, recordAction: "preserve"
}, "A response for an old request must never clear a newer local edit");
assert.deepEqual(resolveOutboxSettlement(null, sent, { outcome: "local-wins" }), {
  apply: false, removeOutbox: false, recordAction: "preserve"
}, "A missing queued operation must not be recreated or settled");

console.log("NIÚMI outbox settlement policy: PASS");
