/**
 * Ownership gate for a vault whose encrypted runtime is not active yet.
 * A pending migration may read legacy stores only after the Firebase UID
 * is confirmed against the local owner marker (or explicitly claims empty data).
 */
export async function resolvePendingVaultOwnership({
  userUid, readOwner, readLegacyData, writeOwner, confirmUnclaimed = () => false
}) {
  if (typeof userUid !== "string" || !userUid.trim()) throw new Error("Se requiere una identidad autenticada.");
  const owner = await readOwner();
  if (owner && owner !== userUid) return { allowed: false, foreign: true, unclaimed: false };
  if (!owner) {
    const data = await readLegacyData();
    const hasData = Array.isArray(data) && data.length > 0;
    if (hasData && !await confirmUnclaimed()) {
      return { allowed: false, foreign: false, unclaimed: true };
    }
    await writeOwner(userUid);
  }
  return { allowed: true, foreign: false, unclaimed: false };
}
