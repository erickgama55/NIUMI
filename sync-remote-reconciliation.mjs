import { compareUpdatedAt } from "./sync-core.mjs";

export function shouldApplyRemoteRecord(remote, local, hasPendingLocalOperation = false, activeProfileId = "owner") {
  if (!remote || typeof remote.id !== "string" || !remote.id) return false;
  if (hasPendingLocalOperation) return false;
  const remoteProfileId = remote.profileId || "owner";
  if (remoteProfileId !== activeProfileId) return false;
  if (local) {
    const localProfileId = local.profileId || "owner";
    if (localProfileId !== activeProfileId) return false;
  }
  if (!local) return true;
  // Tombstones are versions too: an older deletion must never erase a newer edit.
  return compareUpdatedAt(remote, local) >= 0;
}

export function shouldApplyRemoteRemoval(local, hasPendingLocalOperation = false) {
  return !hasPendingLocalOperation && !!local;
}
