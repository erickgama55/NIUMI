import { compareUpdatedAt } from "./sync-core.mjs";

export function shouldApplyRemoteRecord(remote, local, hasPendingLocalOperation = false) {
  if (!remote || typeof remote.id !== "string" || !remote.id) return false;
  if (hasPendingLocalOperation) return false;
  if (remote._deleted === true) return true;
  return !local || compareUpdatedAt(remote, local) >= 0;
}

export function shouldApplyRemoteRemoval(local, hasPendingLocalOperation = false) {
  return !hasPendingLocalOperation && !!local;
}
