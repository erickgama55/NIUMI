// NIÚMI · Memoria de fichas elegidas, siempre dentro del perfil activo.
// Se guarda como equivalenciasAlimentos confirmadas para reutilizar allRecords/saveRecord.
import { foodIdentityMatches, findCompatibleFoodCatalogEntries } from "./food-identity.mjs";

const SNAPSHOT_FIELDS = ["food","name","brand","state","preparation","portion","calories","protein","carbs","fat","fiber","sodium","source","nutritionSource","sourceType","sourceReference","sourceReferenceUrl","nutritionBasis"];
const stableStringify = value => value && typeof value === "object" ? (Array.isArray(value) ? "["+value.map(stableStringify).join(",")+"]" : "{"+Object.keys(value).sort().map(key=>JSON.stringify(key)+":"+stableStringify(value[key])).join(",")+"}") : JSON.stringify(value);
const snapshotCatalogFood = data => JSON.parse(JSON.stringify(data || {}));
const sameSnapshot = (a,b) => stableStringify(a) === stableStringify(snapshotCatalogFood(b));

export function createFoodCatalogMemory({ profileId, foodIdentity, catalogEntry, confirmedAt = new Date().toISOString() } = {}) {
  if (!profileId || !foodIdentity?.foodId || !foodIdentity?.foodName || !catalogEntry?.id || !catalogEntry?.data) return { ok:false, code:"MEMORY_INPUT_INVALID" };
  const preparation = String(foodIdentity.preparation || "unspecified");
  if (preparation === "unspecified") return { ok:false, code:"IDENTITY_PREPARATION_UNRESOLVED" };
  const brand = String(catalogEntry.data.brand || foodIdentity.brand || "").trim();
  if (foodIdentity.foodId === "sausage" && !brand) return { ok:false, code:"IDENTITY_BRAND_UNRESOLVED" };
  const identity = { foodId:String(foodIdentity.foodId), foodName:String(foodIdentity.foodName), brand, preparation };
  if (!foodIdentityMatches(identity, catalogEntry.data)) return { ok:false, code:"IDENTITY_INCOMPATIBLE" };
  return { ok:true, value:{ memoryType:"foodCatalogIdentity", confirmed:true, profileId, catalogFoodId:String(catalogEntry.id), identity, confirmedAt, catalogSnapshot:snapshotCatalogFood(catalogEntry.data) } };
}

export function resolveFoodCatalogMemory({ profileId, foodIdentity, memories = [], catalog = [] } = {}) {
  if (!profileId || !foodIdentity?.foodId || !Array.isArray(memories) || !Array.isArray(catalog)) return { status:"not_confirmed", entry:null, memory:null };
  const matching = memories.filter(record => record?.kind === "equivalenciasAlimentos" && record.data?.memoryType === "foodCatalogIdentity" && record.data?.confirmed === true && record.profileId === profileId && record.data?.profileId === profileId && record.data?.identity?.foodId === foodIdentity.foodId && record.data?.identity?.foodName === foodIdentity.foodName && record.data?.identity?.preparation === foodIdentity.preparation && String(record.data?.identity?.brand || "") === String(foodIdentity.brand || ""));
  for (const memory of matching) {
    const entry = catalog.find(item => String(item?.id || "") === String(memory.data.catalogFoodId));
    if (!entry || !sameSnapshot(memory.data.catalogSnapshot, entry.data)) return { status:"invalidated", entry:null, memory };
    const identity = memory.data.identity;
    const compatible = findCompatibleFoodCatalogEntries({ foodId:identity.foodId, foodName:identity.foodName, preparation:identity.preparation }, catalog).some(item => String(item.id) === String(entry.id)) && foodIdentityMatches(identity, entry.data);
    if (!compatible) return { status:"invalidated", entry:null, memory };
    return { status:"confirmed", entry, memory };
  }
  return { status:"not_confirmed", entry:null, memory:null };
}

export async function saveFoodCatalogMemory({ profileId, getActiveProfileId, allRecords, saveRecord, foodIdentity, catalogFoodId, now = () => new Date().toISOString(), createId = () => crypto.randomUUID() } = {}) {
  if (!profileId || typeof getActiveProfileId !== "function" || typeof allRecords !== "function" || typeof saveRecord !== "function") return { ok:false, code:"MEMORY_CONTEXT_INVALID" };
  if (getActiveProfileId() !== profileId) return { ok:false, code:"PROFILE_CHANGED" };
  const records = await allRecords(profileId);
  if (getActiveProfileId() !== profileId) return { ok:false, code:"PROFILE_CHANGED" };
  const catalog = records.filter(record => record.kind === "alimentos");
  const entry = catalog.find(record => String(record.id) === String(catalogFoodId));
  if (!entry) return { ok:false, code:"CATALOG_FOOD_NOT_FOUND" };
  const created = createFoodCatalogMemory({ profileId, foodIdentity, catalogEntry:entry, confirmedAt:now() });
  if (!created.ok) return created;
  const existing = records.find(record => record.kind === "equivalenciasAlimentos" && record.data?.memoryType === "foodCatalogIdentity" && record.data?.profileId === profileId && record.data?.identity?.foodId === foodIdentity.foodId && record.data?.identity?.foodName === foodIdentity.foodName && record.data?.identity?.preparation === foodIdentity.preparation && String(record.data?.identity?.brand || "") === String(created.value.identity.brand || ""));
  if (getActiveProfileId() !== profileId) return { ok:false, code:"PROFILE_CHANGED" };
  const timestamp = now();
  const record = { id:existing?.id || createId(), kind:"equivalenciasAlimentos", profileId, data:created.value, createdAt:existing?.createdAt || timestamp, updatedAt:timestamp, source:"food-catalog-memory" };
  await saveRecord(record, profileId);
  if (getActiveProfileId() !== profileId) return { ok:false, code:"PROFILE_CHANGED" };
  return { ok:true, record };
}
