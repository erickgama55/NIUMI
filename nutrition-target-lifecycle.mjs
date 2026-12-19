export function invalidateNutritionTarget(target, { now = new Date().toISOString(), reason = "La evaluación cambió; esta meta requiere una nueva confirmación." } = {}) {
  if (!target || typeof target !== "object") return null;
  return { ...target, status: "stale", invalidatedAt: now, invalidationReason: reason };
}

export function isNutritionTargetUsable(target, { profileId = "owner", personalizationConfig = {} } = {}) {
  if (!target || typeof target !== "object") return false;
  if (personalizationConfig.confirmed !== true || personalizationConfig.status !== "confirmed") return false;
  if (target.status === "stale") return false;
  if (target.profileId && target.profileId !== profileId) return false;
  if (!target.profileId && profileId !== "owner") return false;
  const targetVersion = target.assessmentVersion;
  const currentVersion = personalizationConfig.evaluation?.version;
  if (targetVersion && currentVersion && targetVersion !== currentVersion) return false;
  return true;
}
