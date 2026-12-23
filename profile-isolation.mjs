export function normalizeProfilePreferenceKey(key, activeProfileId = "owner") {
  const value = String(key ?? "");
  if (!value || value.startsWith("_")) return value;
  const prefix = `profile:${activeProfileId}:`;
  // Acepta claves heredadas con el prefijo repetido, pero devuelve una sola.
  if (value.startsWith(prefix)) {
    let normalized = value;
    while (normalized.startsWith(prefix)) normalized = normalized.slice(prefix.length);
    return `${prefix}${normalized}`;
  }
  // Nunca permite que una clave explícita de otro perfil atraviese la frontera.
  if (value.startsWith("profile:")) {
    throw new Error("Acceso denegado: la preferencia pertenece a otro perfil.");
  }
  return activeProfileId === "owner" ? `${prefix}${value}` : `${prefix}${value}`;
}

export function assertCurrentProfilePreferenceKey(key, activeProfileId = "owner") {
  const value = String(key ?? "");
  if (value.startsWith("profile:") && !value.startsWith(`profile:${activeProfileId}:`)) {
    throw new Error("Acceso denegado: la preferencia pertenece a otro perfil.");
  }
  return key;
}

export function assertCurrentProfileRecord(record, activeProfileId = "owner") {
  const profileId = record?.profileId;
  if (profileId && profileId !== activeProfileId) {
    throw new Error("Acceso denegado: el registro pertenece a otro perfil.");
  }
  return record;
}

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
    // La envoltura y el payload deben ser del mismo perfil: un payload ajeno
    // no entra en la exportación del activo aunque op.profileId coincida.
    const declared = [op.profileId, op.payload?.profileId].filter(Boolean);
    if (declared.length) return declared.every((id) => id === activeProfileId);
    return activeProfileId === "owner" && !hasArchivedProfiles;
  }
  if (op?.entity === "preference") {
    if (!isCurrentProfilePreferenceKey(op.id, activeProfileId)) return false;
    const payloadKey = op.payload?.key;
    return !payloadKey || payloadKey === op.id;
  }
  return false;
}

export function filterCurrentProfilePreferences(items, activeProfileId = "owner") {
  return (items || []).filter(item => isCurrentProfilePreferenceKey(item?.key, activeProfileId));
}

export function filterCurrentProfileRecords(items, activeProfileId = "owner") {
  return (items || []).filter(item => isCurrentProfileRecord(item, activeProfileId));
}
