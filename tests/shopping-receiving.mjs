import assert from "node:assert/strict";
import { prepareShoppingReceipt } from "../shopping-receiving.mjs";

const purchased = {
  id: "shopping-1", kind: "listaCompras", profileId: "profile-a",
  data: { item: "Arroz", quantity: "500 g", status: "Comprado", originKey: "recipe:r1" },
  createdAt: "2026-12-18T10:00:00.000Z"
};
const receipt = prepareShoppingReceipt({
  shoppingRecord: purchased, quantity: "0.75", unit: "kg", storage: "Despensa",
  now: "2026-12-18T12:00:00.000Z"
});
assert.equal(receipt.ok, true);
assert.equal(receipt.alreadyReceived, false);
assert.equal(receipt.inventoryRecord.id, "shopping-receipt:shopping-1");
assert.equal(receipt.inventoryRecord.kind, "inventario");
assert.equal(receipt.inventoryRecord.profileId, "profile-a");
assert.equal(receipt.inventoryRecord.data.product, "Arroz");
assert.equal(receipt.inventoryRecord.data.quantity, "0.75");
assert.equal(receipt.inventoryRecord.data.unit, "kg");
assert.equal(receipt.inventoryRecord.data.purchaseOriginKey, "recipe:r1");
assert.equal(receipt.shoppingRecord.data.receiptStatus, "Recibido");
assert.equal(receipt.shoppingRecord.data.inventoryRecordId, receipt.inventoryRecord.id);
assert.equal(purchased.data.receiptStatus, undefined, "Input records must not be mutated.");
assert.equal(receipt.inventoryRecord.data.quantity, "0.75", "Received quantity must come from explicit input, not the planned 500 g.");

assert.equal(prepareShoppingReceipt({ shoppingRecord: { ...purchased, data: { ...purchased.data, status: "Pendiente" } }, quantity: 1, unit: "kg", storage: "Despensa" }).error, "PURCHASE_NOT_CONFIRMED");
assert.equal(prepareShoppingReceipt({ shoppingRecord: purchased, quantity: 0, unit: "kg", storage: "Despensa" }).error, "RECEIVED_QUANTITY_INVALID");
assert.equal(prepareShoppingReceipt({ shoppingRecord: purchased, quantity: 1, unit: "servicio", storage: "Despensa" }).error, "RECEIVED_UNIT_INVALID");
assert.equal(prepareShoppingReceipt({ shoppingRecord: purchased, quantity: 1, unit: "kg", storage: "Otro" }).error, "RECEIVED_STORAGE_INVALID");

const packageReceipt = prepareShoppingReceipt({ shoppingRecord: purchased, quantity: 2, unit: "caja", storage: "Despensa" });
assert.equal(packageReceipt.ok, true, "Supported package aliases such as caja must remain valid.");
assert.equal(packageReceipt.inventoryRecord.data.unit, "paquete");

const recovered = prepareShoppingReceipt({
  shoppingRecord: purchased,
  inventoryRecords: [receipt.inventoryRecord],
  now: "2026-12-18T13:00:00.000Z"
});
assert.equal(recovered.ok, true);
assert.equal(recovered.alreadyReceived, true);
assert.equal(recovered.inventoryRecord.id, receipt.inventoryRecord.id);
assert.equal(recovered.shoppingRecord.data.receiptStatus, "Recibido");

const markedButMissing = { ...purchased, data: { ...purchased.data, receiptStatus: "Recibido", inventoryRecordId: "lost" } };
assert.equal(prepareShoppingReceipt({ shoppingRecord: markedButMissing, quantity: 1, unit: "kg", storage: "Despensa" }).error, "RECEIPT_LINK_ALREADY_EXISTS");
console.log("NIÚMI shopping receipt flow: PASS");
