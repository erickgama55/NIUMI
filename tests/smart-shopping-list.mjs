import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSmartShoppingList, smartShoppingCandidates, smartShoppingMarkup } from "../smart-shopping-list.mjs";
import { reconcileShoppingItems } from "../shopping-list-dedupe.mjs";
import { prepareShoppingReceipt } from "../shopping-receiving.mjs";

const now = new Date(2026, 11, 23); // 2026-12-23 local
const plan = (id, day, meal, dish, ingredients, servings = 2, profileId = "owner") => ({
  id, kind: "plansemanal", profileId,
  data: { weekOf: "2026-12-21", day, meal, dish, recipeId: id, servings,
    recipeSnapshot: { name: dish, servings: 2, ingredients } }
});
const inv = (id, product, quantity, unit, extra = {}, profileId = "owner") => ({
  id, kind: "inventario", profileId,
  data: { product, quantity, unit, status: "Disponible", storage: "Refrigerador", ...extra }
});

// Menú menos inventario, alias quesillo = queso Oaxaca, origen por comida.
const records = [
  plan("p1", "Lunes", "Comida", "Omelette", [
    { name: "quesillo", grams: 60 }, { name: "Huevo", grams: 100 }, { name: "Jitomate", grams: 100 }
  ]),
  plan("p2", "Martes", "Cena", "Quesadillas", [
    { name: "Queso Oaxaca", grams: 120 }, { name: "Tortilla de maíz", grams: 90 }
  ]),
  // Duplicado exacto del mismo hueco/receta: no duplica cantidades.
  { ...plan("p2bis", "Martes", "Cena", "Quesadillas", [
    { name: "Queso Oaxaca", grams: 120 }, { name: "Tortilla de maíz", grams: 90 }
  ]), data: { ...plan("p2", "Martes", "Cena", "Quesadillas", []).data,
    recipeSnapshot: { name: "Quesadillas", servings: 2, ingredients: [
      { name: "Queso Oaxaca", grams: 120 }, { name: "Tortilla de maíz", grams: 90 }] } } },
  inv("i1", "Queso Oaxaca", 100, "g", { cost: 30 }),       // $0.30/g registrado
  inv("i2", "Huevo", 300, "g"),
  inv("i3", "Jitomate", 1, "kg", { expiry: "2026-12-20" }), // caducado: no cuenta
  inv("i4", "Tortilla de maíz", 200, "g", { storage: "Despensa" }),
  // Otro perfil: su menú e inventario no generan mi lista.
  plan("px", "Lunes", "Comida", "Ajena", [{ name: "Pollo", grams: 500 }], 2, "paty"),
  inv("ix", "Quesillo", 5, "kg", {}, "paty")
];
const result = buildSmartShoppingList({ records, profileId: "owner", weekOf: "2026-12-21", now });
const quesillo = result.rows.find(r => r.name === "Quesillo");
assert.ok(quesillo, "quesillo y queso Oaxaca se unifican en un renglón");
assert.equal(quesillo.needed, 180);
assert.equal(quesillo.available, 100);
assert.equal(quesillo.missing, 80);
assert.equal(quesillo.meals.length, 2, "explica qué comidas lo piden");
assert.ok(quesillo.aliasesSeen.includes("Queso Oaxaca"));
assert.equal(quesillo.estimatedCost, 24, "80 g × $0.30/g registrado en inventario");
const jitomate = result.rows.find(r => r.name === "Jitomate");
assert.equal(jitomate.available, 0, "caducado no cuenta como disponible");
assert.equal(jitomate.missing, 100);
assert.equal(jitomate.expiredRows, 1);
assert.equal(jitomate.estimatedCost, null, "sin precio registrado no se inventa costo");
assert.ok(result.alreadyHave.some(r => r.name === "Huevo"), "lo cubierto va a «ya tienes»");
assert.ok(result.alreadyHave.some(r => r.name === "Tortilla de maíz"));
assert.ok(!result.rows.some(r => r.name === "Pollo"), "menú de otro perfil no genera mi lista");
assert.equal(result.budget.estimatedTotal, null, "sin precio en todos no hay total");
assert.equal(result.budget.knownSubtotal, 24);
assert.equal(result.budget.unpricedCount, 1);

// Candidatos idempotentes: regenerar no duplica; unidades distintas conviven.
const candidates = smartShoppingCandidates(result);
assert.ok(candidates[0].notes.includes("Menú semanal"));
const first = reconcileShoppingItems([], candidates, "weekly-menu:2026-12-21");
assert.equal(first.additions.length, candidates.length);
const existing = first.additions.map((data, i) => ({ id: `s${i}`, kind: "listaCompras", profileId: "owner", data }));
const second = reconcileShoppingItems(existing, candidates, "weekly-menu:2026-12-21");
assert.equal(second.additions.length, 0, "regenerar no duplica renglones");

// Unidades incompatibles separadas, sin convertir a ojo.
const incompatible = buildSmartShoppingList({
  records: [
    plan("u1", "Lunes", "Desayuno", "Huevos", [{ name: "Huevo", quantityValue: 4, quantityUnit: "pieza" }], 2),
    plan("u2", "Martes", "Desayuno", "Leche", [{ name: "Leche entera", quantityValue: 500, quantityUnit: "ml" }], 2),
    inv("ui1", "Huevo", 200, "g"),
    inv("ui2", "Leche", 1, "L", { storage: "Refrigerador" })
  ],
  profileId: "owner", weekOf: "2026-12-21", now
});
const eggPieces = incompatible.rows.find(r => r.name === "Huevo");
assert.equal(eggPieces.unit, "pieza");
assert.equal(eggPieces.missing, 4, "200 g de huevo no restan piezas sin equivalencia");
assert.equal(eggPieces.otherUnits[0].label, "200 g");
assert.ok(incompatible.alreadyHave.some(r => r.unit === "ml" && r.available === 1000),
  "ml y L sí son comparables (leche = leche entera por alias)");

// Equivalencia confirmada por la persona sí convierte.
const withEquivalence = buildSmartShoppingList({
  records: [
    plan("e1", "Lunes", "Desayuno", "Huevos", [{ name: "Huevo", quantityValue: 4, quantityUnit: "pieza" }], 2),
    inv("ei1", "Huevo", 150, "g"),
    { id: "eq1", kind: "equivalenciasAlimentos", profileId: "owner",
      data: { foodName: "Huevo", foodKey: "huevo", unit: "pieza", gramsPerUnit: 50, confirmed: true } }
  ],
  profileId: "owner", weekOf: "2026-12-21", now
});
assert.equal(withEquivalence.rows[0].unit, "g");
assert.equal(withEquivalence.rows[0].missing, 50, "4 piezas × 50 g confirmados − 150 g");

// Cantidad de receta no verificable y existencia sin verificar: no se compra a ciegas.
const unverified = buildSmartShoppingList({
  records: [
    plan("v1", "Lunes", "Comida", "Salsa", ["quesillo al gusto", { name: "Arroz blanco cocido", grams: 200 }], 2),
    inv("vi1", "Arroz", 1, "paquete", { storage: "Despensa" })
  ],
  profileId: "owner", weekOf: "2026-12-21", now
});
assert.ok(unverified.unverified.some(r => r.name === "Quesillo" && r.status === "needs_recipe_quantity"));
const riceRow = unverified.rows.find(r => r.unit === "g");
assert.ok(riceRow && riceRow.otherUnits.some(o => o.unit === "paquete"),
  "paquete sin equivalencia se declara aparte, no se resta contra gramos");

// Presupuesto total solo con todos los precios registrados.
const priced = buildSmartShoppingList({
  records: [
    plan("b1", "Lunes", "Comida", "Arroz", [{ name: "Arroz blanco cocido", grams: 500 }], 2),
    { id: "old-buy", kind: "listaCompras", profileId: "owner",
      data: { item: "Arroz", quantity: "1000 g", cost: "40", status: "Comprado" } }
  ],
  profileId: "owner", weekOf: "2026-12-21", now
});
assert.equal(priced.rows[0].estimatedCost, 20);
assert.equal(priced.budget.estimatedTotal, 20);

// Comprado → inventario solo con cantidad/fecha confirmadas por la persona.
const bought = { id: "buy-1", kind: "listaCompras", profileId: "owner",
  data: { item: "Quesillo", quantity: "80 g", status: "Comprado", originKey: "weekly-menu:2026-12-21" } };
const receipt = prepareShoppingReceipt({
  shoppingRecord: bought, inventoryRecords: [], quantity: 250, unit: "g",
  storage: "Refrigerador", expiry: "2027-01-05", now: "2026-12-23T12:00:00.000Z"
});
assert.equal(receipt.ok, true);
assert.equal(receipt.inventoryRecord.data.quantity, "250", "suma lo confirmado, no lo planeado");
assert.equal(receipt.inventoryRecord.data.expiry, "2027-01-05");
assert.equal(prepareShoppingReceipt({
  shoppingRecord: { ...bought, data: { ...bought.data, status: "Pendiente" } },
  quantity: 250, unit: "g", storage: "Refrigerador"
}).ok, false, "sin marcar comprado no entra a inventario");

// Markup accesible y honesto.
const html = smartShoppingMarkup(result, v => String(v).replace(/</g, "&lt;"));
assert.match(html, /Por comprar \(2\)/);
assert.match(html, /Ya tienes \(2\)/);
assert.match(html, /Lo piden:/);
assert.match(html, /caducada\(s\) no contaron/);
assert.match(html, /Sin total inventado/);
assert.match(html, /min-height:44px/);
assert.match(html, /Planear no registra consumo ni descuenta inventario/);

// Integración en app y precache offline.
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert.match(app, /smart-shopping-list\.mjs/);
assert.match(app, /data-shopping-toggle/);
assert.match(app, /aria-pressed/);
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
assert.match(sw, /\/smart-shopping-list\.mjs/);

console.log("NIÚMI lista de compras inteligente: PASS");
