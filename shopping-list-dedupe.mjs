export const normalizeShoppingItemKey = value => String(value || "")
  .normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
  .trim().toLocaleLowerCase("es-MX").replace(/\\s+/g, " ");

export function filterNewShoppingItems(existingRecords = [], candidates = [], originKey) {
  const origin = String(originKey || "").trim();
  if (!origin) throw new Error("SHOPPING_ORIGIN_REQUIRED");
  const seen = new Set(existingRecords
    .filter(record => record?.kind === "listaCompras" && record.data?.originKey === origin)
    .map(record => normalizeShoppingItemKey(record.data?.item)).filter(Boolean));
  return candidates.filter(candidate => {
    const key = normalizeShoppingItemKey(candidate?.item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(candidate => ({ ...candidate, originKey: origin }));
}
