export const normalizeShoppingItemKey = value => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .trim().toLocaleLowerCase("es-MX").replace(/\s+/g, " ");

const shoppingRowKey = data => String(data?.shoppingKey || "").trim() || normalizeShoppingItemKey(data?.item);

const inProfile = (record, profileId) => profileId === null || profileId === undefined
  || String(record?.profileId || "owner") === String(profileId);

export function filterNewShoppingItems(existingRecords = [], candidates = [], originKey, profileId = null) {
  const origin = String(originKey || "").trim();
  if (!origin) throw new Error("SHOPPING_ORIGIN_REQUIRED");
  const seen = new Set(existingRecords
    .filter(record => record?.kind === "listaCompras" && record.data?.originKey === origin && inProfile(record, profileId))
    .map(record => shoppingRowKey(record.data)).filter(Boolean));
  return candidates.filter(candidate => {
    const key = shoppingRowKey(candidate);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(candidate => ({ ...candidate, originKey: origin }));
}

/**
 * Reconciles generated items for one origin. Pending generated rows receive updated
 * quantities; purchased/unavailable rows are immutable. Manual rows are never touched.
 */
export function reconcileShoppingItems(existingRecords = [], candidates = [], originKey, profileId = null) {
  const origin = String(originKey || "").trim();
  if (!origin) throw new Error("SHOPPING_ORIGIN_REQUIRED");
  // El originKey (semana) se comparte entre perfiles: sin alcance de perfil
  // se actualizaría la lista de otra persona.
  const scoped = existingRecords.filter(record =>
    record?.kind === "listaCompras" && record.data?.originKey === origin && inProfile(record, profileId)
  );
  const byKey = new Map();
  for (const record of scoped) {
    const key = shoppingRowKey(record.data);
    if (!key) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(record);
  }
  const seenCandidates = new Set(), additions = [], updates = [], preserved = [];
  let unchanged = 0;
  for (const candidate of candidates) {
    const key = shoppingRowKey(candidate);
    if (!key || seenCandidates.has(key)) continue;
    seenCandidates.add(key);
    const existingRows = byKey.get(key);
    if (!existingRows?.length) {
      additions.push({ ...candidate, originKey: origin });
      continue;
    }
    // Duplicados generados previos: todos los pendientes se actualizan, no
    // queda uno viejo con cantidad distinta en la misma lista.
    let handled = false;
    for (const existing of existingRows) {
    const status = String(existing.data?.status || "Pendiente").trim().toLocaleLowerCase("es-MX");
    if (["comprado", "no disponible", "ya no se necesita"].includes(status)) {
      preserved.push(existing);
      handled = true;
      continue;
    }
    const nextData = { ...existing.data, quantity: candidate.quantity, originKey: origin };
    if (candidate.item) nextData.item = candidate.item;
    // La explicación de origen y el costo estimado se refrescan con el menú;
    // filas compradas/no disponibles ya quedaron protegidas arriba.
    for (const field of ["notes", "cost", "shoppingKey", "originMeals", "neededQuantity", "availableQuantity", "missingQuantity"]) {
      if (candidate[field] !== undefined) nextData[field] = candidate[field];
    }
    for (const field of ["quantityResolution", "equivalenceId"]) {
      if (candidate[field] !== undefined) nextData[field] = candidate[field];
      else delete nextData[field];
    }
    const changed = Object.keys(nextData).some(field =>
        JSON.stringify(nextData[field]) !== JSON.stringify(existing.data?.[field])) ||
      Object.keys(existing.data || {}).some(field => !(field in nextData));
    if (changed) updates.push({ id: existing.id, record: existing, data: nextData });
    handled = true;
    }
    if (!handled) additions.push({ ...candidate, originKey: origin });
  }
  unchanged = [...seenCandidates].length - additions.length
    - new Set([...updates.map(u => shoppingRowKey(u.data)), ...preserved.map(r => shoppingRowKey(r.data))]).size;
  return { additions, updates, preserved, unchanged: Math.max(0, unchanged) };
}

/** Preserve generated-item provenance when a user edits visible shopping fields. */
export function mergeShoppingItemEdit(existingData = {}, editedData = {}) {
  const merged = { ...editedData };
  for (const field of ["originKey", "fromRecipe", "quantityResolution", "equivalenceId", "shoppingKey", "originMeals", "neededQuantity", "availableQuantity", "missingQuantity"]) {
    if (existingData[field] !== undefined) merged[field] = existingData[field];
  }
  return merged;
}
