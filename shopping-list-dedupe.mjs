export const normalizeShoppingItemKey = value => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .trim().toLocaleLowerCase("es-MX").replace(/\s+/g, " ");

const shoppingRowKey = data => String(data?.shoppingKey || "").trim() || normalizeShoppingItemKey(data?.item);

export function filterNewShoppingItems(existingRecords = [], candidates = [], originKey) {
  const origin = String(originKey || "").trim();
  if (!origin) throw new Error("SHOPPING_ORIGIN_REQUIRED");
  const seen = new Set(existingRecords
    .filter(record => record?.kind === "listaCompras" && record.data?.originKey === origin)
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
export function reconcileShoppingItems(existingRecords = [], candidates = [], originKey) {
  const origin = String(originKey || "").trim();
  if (!origin) throw new Error("SHOPPING_ORIGIN_REQUIRED");
  const scoped = existingRecords.filter(record =>
    record?.kind === "listaCompras" && record.data?.originKey === origin
  );
  const byKey = new Map();
  for (const record of scoped) {
    const key = shoppingRowKey(record.data);
    if (key && !byKey.has(key)) byKey.set(key, record);
  }
  const seenCandidates = new Set(), additions = [], updates = [], preserved = [];
  for (const candidate of candidates) {
    const key = shoppingRowKey(candidate);
    if (!key || seenCandidates.has(key)) continue;
    seenCandidates.add(key);
    const existing = byKey.get(key);
    if (!existing) {
      additions.push({ ...candidate, originKey: origin });
      continue;
    }
    const status = String(existing.data?.status || "Pendiente").trim().toLocaleLowerCase("es-MX");
    if (["comprado", "no disponible", "ya no se necesita"].includes(status)) {
      preserved.push(existing);
      continue;
    }
    const nextData = { ...existing.data, quantity: candidate.quantity, originKey: origin };
    // La explicación de origen y el costo estimado se refrescan con el menú;
    // filas compradas/no disponibles ya quedaron protegidas arriba.
    for (const field of ["notes", "cost", "shoppingKey", "originMeals", "neededQuantity", "availableQuantity", "missingQuantity"]) {
      if (candidate[field] !== undefined) nextData[field] = candidate[field];
    }
    for (const field of ["quantityResolution", "equivalenceId"]) {
      if (candidate[field] !== undefined) nextData[field] = candidate[field];
      else delete nextData[field];
    }
    const changed = Object.keys(nextData).some(field => nextData[field] !== existing.data?.[field]) ||
      Object.keys(existing.data || {}).some(field => !(field in nextData));
    if (changed) updates.push({ id: existing.id, record: existing, data: nextData });
  }
  return { additions, updates, preserved, unchanged: seenCandidates.size - additions.length - updates.length - preserved.length };
}

/** Preserve generated-item provenance when a user edits visible shopping fields. */
export function mergeShoppingItemEdit(existingData = {}, editedData = {}) {
  const merged = { ...editedData };
  for (const field of ["originKey", "fromRecipe", "quantityResolution", "equivalenceId", "shoppingKey", "originMeals", "neededQuantity", "availableQuantity", "missingQuantity"]) {
    if (existingData[field] !== undefined) merged[field] = existingData[field];
  }
  return merged;
}
