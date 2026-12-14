export function isCurrentProfilePreferenceKey(key, activeProfileId = "owner") {
  const value = String(key || "");
  if (value === "fitoCloudConsent" || value.endsWith(":fitoCloudConsent")) return false;
  return value.startsWith(`profile:${activeProfileId}:`)
    || (activeProfileId === "owner" && !value.startsWith("profile:") && !value.startsWith("_"));
}

export function isCurrentProfileRecord(record, activeProfileId = "owner") {
  return (record?.profileId || "owner") === activeProfileId;
}

export function isCurrentProfileOutbox(op, activeProfileId = "owner", hasArchivedProfiles = false) {
  if (op?.entity === "record") {
    const profileId = op.profileId || op.payload?.profileId;
    return profileId
      ? profileId === activeProfileId
      : (activeProfileId === "owner" && !hasArchivedProfiles);
  }
  if (op?.entity === "preference") return isCurrentProfilePreferenceKey(op.id, activeProfileId);
  return false;
}

export function filterCurrentProfilePreferences(items, activeProfileId = "owner") {
  return (items || []).filter(item => isCurrentProfilePreferenceKey(item?.key, activeProfileId));
}

export function filterCurrentProfileRecords(items, activeProfileId = "owner") {
  return (items || []).filter(item => isCurrentProfileRecord(item, activeProfileId));
}
