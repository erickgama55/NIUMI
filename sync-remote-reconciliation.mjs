import { compareUpdatedAt } from "./sync-core.mjs";

export function shouldApplyRemoteRecord(remote, local, hasPendingLocalOperation = false) {
  if (!remote || typeof remote.id !== "string" || !remote.id) return false;
  if (hasPendingLocalOperation) return false;
  if (!local) return true;
  // Tombstones are versions too: an older deletion must never erase a newer edit.
  return compareUpdatedAt(remote, local) >= 0;
}

export function shouldApplyRemoteRemoval(local, hasPendingLocalOperation = false) {
  return !hasPendingLocalOperation && !!local;
}
