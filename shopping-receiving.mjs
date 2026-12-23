import { normalizeInventoryUnit } from "./inventory-units.mjs";

const RECEIPT_STORAGE = new Set(["Refrigerador", "Congelador", "Despensa"]);
const numeric = value => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(",", ".");
  return text !== "" && Number.isFinite(Number(text)) ? Number(text) : null;
};

/**
 * Build an idempotent inventory receipt from an explicitly confirmed purchase.
 * The received quantity is supplied by the user; the planned shopping quantity
 * is never copied or converted automatically.
 */
export function prepareShoppingReceipt({
  shoppingRecord,
  inventoryRecords = [],
  quantity,
  unit,
  storage,
  expiry = "",
  now = new Date().toISOString()
} = {}) {
  if (!shoppingRecord || shoppingRecord.kind !== "listaCompras" || !shoppingRecord.id) {
    return { ok: false, error: "SHOPPING_RECORD_REQUIRED" };
  }
  const data = shoppingRecord.data || {};
  if (String(data.status || "").trim() !== "Comprado") {
    return { ok: false, error: "PURCHASE_NOT_CONFIRMED" };
  }

  const receiptId = `shopping-receipt:${shoppingRecord.id}`;
  const ownerId = String(shoppingRecord.profileId || "owner");
  const existing = inventoryRecords.find(record =>
    (record?.id === receiptId || record?.data?.receiptShoppingId === shoppingRecord.id)
    && String(record?.profileId || "owner") === ownerId
  );
  if (existing) {
    return {
      ok: true,
      alreadyReceived: true,
      inventoryRecord: existing,
      shoppingRecord: {
        ...shoppingRecord,
        data: { ...data, receivedAt: data.receivedAt || existing.data?.receivedAt || now, inventoryRecordId: existing.id, receiptStatus: "Recibido" },
        updatedAt: now
      }
    };
  }
  if (data.inventoryRecordId || data.receivedAt || data.receiptStatus === "Recibido") {
    return { ok: false, error: "RECEIPT_LINK_ALREADY_EXISTS" };
  }

  const receivedQuantity = numeric(quantity);
  if (receivedQuantity === null || receivedQuantity <= 0 || receivedQuantity > 100000) return { ok: false, error: "RECEIVED_QUANTITY_INVALID" };
  const normalizedUnit = normalizeInventoryUnit(unit);
  if (!normalizedUnit) return { ok: false, error: "RECEIVED_UNIT_INVALID" };
  if (!RECEIPT_STORAGE.has(storage)) return { ok: false, error: "RECEIVED_STORAGE_INVALID" };
  // Caducidad opcional, solo la que la persona confirma al recibir.
  const expiryText = String(expiry || "").trim();
  if (expiryText) {
    const match = expiryText.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const parsed = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
    const real = parsed && parsed.getFullYear() === Number(match[1])
      && parsed.getMonth() === Number(match[2]) - 1 && parsed.getDate() === Number(match[3]);
    if (!real) return { ok: false, error: "RECEIVED_EXPIRY_INVALID" };
    // Recibir algo ya caducado no entra como disponible en silencio.
    const nowDate = new Date(now);
    if (Number.isFinite(nowDate.getTime())) {
      const today = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, "0")}-${String(nowDate.getDate()).padStart(2, "0")}`;
      if (expiryText < today) return { ok: false, error: "RECEIVED_EXPIRY_PAST" };
    }
  }
  if (!Number.isFinite(Date.parse(now))) return { ok: false, error: "RECEIVED_NOW_INVALID" };

  const inventoryRecord = {
    id: receiptId,
    kind: "inventario",
    profileId: shoppingRecord.profileId,
    data: {
      product: String(data.item || "").trim(),
      quantity: String(receivedQuantity),
      unit: normalizedUnit,
      status: "Disponible",
      storage,
      ...(expiryText ? { expiry: expiryText } : {}),
      receivedAt: now,
      receiptShoppingId: shoppingRecord.id,
      purchaseOriginKey: data.originKey || null,
      source: "shopping-receipt",
      notes: "Existencia registrada al confirmar la recepción de una compra."
    },
    createdAt: now,
    updatedAt: now,
    source: "shopping-receipt"
  };
  if (!inventoryRecord.data.product) return { ok: false, error: "SHOPPING_ITEM_NAME_REQUIRED" };

  return {
    ok: true,
    alreadyReceived: false,
    inventoryRecord,
    shoppingRecord: {
      ...shoppingRecord,
      data: { ...data, receivedAt: now, inventoryRecordId: receiptId, receiptStatus: "Recibido" },
      updatedAt: now
    }
  };
}
