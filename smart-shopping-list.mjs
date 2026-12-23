// NIÚMI · Lista de compras inteligente desde el menú semanal planeado.
//
// Reglas honestas:
// - Solo resta inventario Disponible y no caducado del mismo perfil.
// - Alias conocidos se unifican (quesillo = queso Oaxaca); parecidos no.
// - Cantidades solo se suman/restan en unidades comparables. Piezas, tazas
//   o paquetes nunca se convierten a gramos sin equivalencia confirmada
//   por la persona (receta) o declarada en el propio inventario.
// - Precios: solo los registrados por la persona. Sin precio no hay total.
// - Planear no registra consumo ni descuenta inventario.
import { inventoryAvailability, toComparableQuantity } from "./inventory-units.mjs";
import { resolveFoodQuantityToGrams } from "./food-equivalences.mjs";
import { SEED_FOOD_CATALOG } from "./seed-food-catalog.mjs";

// Número o texto numérico con coma decimal; booleanos/objetos no son cantidades.
const num = value => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(",", ".");
  return text !== "" && Number.isFinite(Number(text)) ? Number(text) : null;
};
export const normalizeShoppingFood = value => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("es-MX").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");

const UNIT_ALIASES = new Map([
  ["g","g"],["gr","g"],["gramo","g"],["gramos","g"],["kg","kg"],["kilogramo","kg"],["kilogramos","kg"],
  ["ml","ml"],["mililitro","ml"],["mililitros","ml"],["l","L"],["lt","L"],["litro","L"],["litros","L"],
  ["pieza","pieza"],["piezas","pieza"],["pza","pieza"],["pzas","pieza"],["unidad","pieza"],["unidades","pieza"],
  ["paquete","paquete"],["paquetes","paquete"],["bolsa","bolsa"],["bolsas","bolsa"],["caja","caja"],["cajas","caja"],
  ["lata","lata"],["latas","lata"],["taza","taza"],["tazas","taza"],["cucharada","cucharada"],["cucharadas","cucharada"],
  ["cucharadita","cucharadita"],["cucharaditas","cucharadita"],["porcion","porcion"],["porciones","porcion"],
  ["rebanada","rebanada"],["rebanadas","rebanada"],["hoja","hoja"],["hojas","hoja"],["diente","diente"],["dientes","diente"]
]);
export const normalizeShoppingUnit = unit => UNIT_ALIASES.get(normalizeShoppingFood(unit)) || null;

// Dimensión comparable: masa en g, volumen en ml, resto en su propia unidad.
function comparable(quantity, unit) {
  const q = num(quantity), u = normalizeShoppingUnit(unit);
  if (q === null || q <= 0 || q > 1e7 || !u) return null;
  if (u === "g") return { quantity: q, unit: "g" };
  if (u === "kg") return { quantity: q * 1000, unit: "g" };
  if (u === "ml") return { quantity: q, unit: "ml" };
  if (u === "L") return { quantity: q * 1000, unit: "ml" };
  return { quantity: q, unit: u };
}

// Mapa de alias: nombre normalizado -> {key, display}. Un alias que apunta
// a dos alimentos distintos (p. ej. «salchicha» de pavo y de cerdo) queda
// ambiguo y NO unifica nada.
function buildAliasMap(catalogRecords = []) {
  const groups = new Map(); // displayKey -> display
  const claims = new Map(); // alias -> Set(displayKey)
  const claim = (alias, display) => {
    const a = normalizeShoppingFood(alias), d = normalizeShoppingFood(display);
    if (!a || !d) return;
    if (!groups.has(d)) groups.set(d, display);
    if (!claims.has(a)) claims.set(a, new Set());
    claims.get(a).add(d);
  };
  for (const entry of SEED_FOOD_CATALOG) {
    const display = String(entry.data.food).split("/")[0].trim();
    claim(entry.data.food, display);
    for (const part of String(entry.data.food).split("/")) claim(part, display);
    for (const alias of entry.data.aliases || []) claim(alias, display);
  }
  for (const record of catalogRecords) {
    const data = record?.data || record || {};
    const display = String(data.food || data.name || "").trim();
    if (!display) continue;
    claim(display, display);
    const aliases = Array.isArray(data.aliases) ? data.aliases : String(data.aliases || "").split(/[,;]/);
    for (const alias of aliases) claim(alias, display);
  }
  const map = new Map();
  for (const [alias, displays] of claims) {
    if (displays.size === 1) {
      const key = [...displays][0];
      map.set(alias, { key, display: groups.get(key) });
    }
  }
  return map;
}

export function canonicalShoppingFood(name, aliasMap = buildAliasMap()) {
  const raw = String(name || "").trim();
  const normalized = normalizeShoppingFood(raw);
  const hit = aliasMap.get(normalized);
  if (hit) return { ...hit, matchedAlias: normalized !== hit.key ? raw : null };
  return { key: normalized, display: raw, matchedAlias: null };
}

const cleanLabel = raw => String(raw || "")
  .replace(/\([^)]*\)/g, " ")
  .replace(/^\s*(?:\d+\/\d+|\d+(?:[.,]\d+)?)\s*(?:g|gr|kg|ml|l|tazas?|cucharadas?|cucharaditas?|piezas?|pzas?|unidades?|porciones?|rebanadas?|hojas?|dientes?|latas?|bolsas?|paquetes?|pizcas?|puñados?|chorritos?|ramitas?|manojos?|trozos?|pedazos?)?\s*/i, "")
  .replace(/^de\s+/i, "").replace(/\s+al gusto$/i, "").replace(/\s+/g, " ").trim();

function parseAmount(token) {
  const value = String(token || "").trim().replace(",", ".");
  if (/^\d+\/\d+$/.test(value)) {
    const [a, b] = value.split("/").map(Number);
    return b > 0 ? a / b : null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

// Ingrediente en texto libre: «200 g de quesillo», «2 huevos»,
// «1/2 taza de frijoles», «quesillo al gusto» (sin cantidad verificable).
function parseTextIngredient(text) {
  const raw = String(text || "").trim().replace(/^[-•*]\s+/, "");
  const gramsMatch = raw.match(/\((\d+(?:[.,]\d+)?)\s*(kg|g|gr)\)/i);
  // «media taza de arroz» = 0.5 taza.
  const media = raw.match(/^media\s+(taza|cucharada|cucharadita|pieza|porcion|rebanada)\s+(?:de\s+)?(.+)$/i);
  const prefix = raw.match(/^\s*(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)\s*(.+)$/);
  let quantity = null, unit = null, name = cleanLabel(raw) || raw;
  if (gramsMatch) {
    quantity = Number(gramsMatch[1].replace(",", ".")) * (/^k/i.test(gramsMatch[2]) ? 1000 : 1);
    unit = "g";
  } else if (media) {
    quantity = 0.5; unit = normalizeShoppingUnit(media[1]);
    name = cleanLabel(media[2]) || media[2].trim();
  } else if (prefix && /\s/.test(prefix[0].slice(prefix[1].length)) || prefix && /^(?:g|gr|kg|ml|l|pzas?|piezas?|unidades?|tazas?|cucharadas?|cucharaditas?|porciones?|rebanadas?|hojas?|dientes?|latas?|bolsas?|paquetes?)\b/i.test(prefix[2].trim())) {
    const amount = prefix[1].includes(" ")
      ? prefix[1].split(/\s+/).reduce((sum, part) => sum + (parseAmount(part) || 0), 0)
      : parseAmount(prefix[1]);
    let rest = prefix[2].trim();
    // «1 taza y media de arroz» = 1.5 tazas.
    const yMedia = rest.match(/^(tazas?|cucharadas?|cucharaditas?|piezas?|porciones?|rebanadas?)\s+y\s+media\s+(?:de\s+)?(.+)$/i);
    if (yMedia && amount !== null) {
      quantity = amount + 0.5; unit = normalizeShoppingUnit(yMedia[1]);
      name = cleanLabel(yMedia[2]) || yMedia[2].trim();
      return { name, quantity, unit, rawText: raw };
    }
    const explicit = rest.match(/^(g|gr|gramos?|kg|kilogramos?|ml|litros?|l|pzas?|piezas?|unidades?|tazas?|cucharadas?|cucharaditas?|porciones?|rebanadas?|hojas?|dientes?|latas?|bolsas?|paquetes?)(?:\s+de)?\s+(.+)$/i);
    if (explicit) {
      quantity = amount; unit = normalizeShoppingUnit(explicit[1]); name = cleanLabel(explicit[2]) || explicit[2].trim();
    } else if (/^(?:pizca|puñado|chorrito|ramita|manojo|trozo|pedazo|chorro)(?:\s|$)/i.test(rest)) {
      quantity = null; unit = null; name = cleanLabel(raw) || raw;
    } else if (!/\bde\b/i.test(rest)) {
      quantity = amount; unit = "pieza"; name = cleanLabel(rest) || rest;
    }
  }
  return { name, quantity, unit, rawText: raw };
}

function recipeIngredientRows(recipe, equivalences, aliasMap) {
  const raw = recipe?.data?.ingredients;
  const structured = Array.isArray(raw) ? raw.filter(item => item && typeof item === "object") : [];
  // La coma decimal («1,5 kg») no separa ingredientes; la de lista sí.
  const texts = typeof raw === "string"
    ? raw.replace(/(\d),(\d)/g, "$1\u0001$2").split(/[\n;,]+/).map(t => t.replace(/\u0001/g, ","))
    : Array.isArray(raw) ? raw.filter(item => typeof item === "string") : [];
  const rows = [];
  for (const item of structured) {
    const name = String(item.name || item.food || "").trim();
    if (!name) continue;
    const grams = num(item.grams);
    let quantity = null, unit = null;
    if (grams !== null && grams > 0) { quantity = grams; unit = "g"; }
    else if (num(item.quantityValue) > 0 && item.quantityUnit) {
      const resolved = resolveFoodQuantityToGrams({
        foodName: name, quantity: item.quantityValue, unit: item.quantityUnit, equivalences
      });
      if (resolved.ok) { quantity = resolved.grams; unit = "g"; }
      else { quantity = num(item.quantityValue); unit = normalizeShoppingUnit(item.quantityUnit); }
    } else if (item.quantityLabel || item.rawText) {
      const parsed = parseTextIngredient(item.quantityLabel || item.rawText);
      quantity = parsed.quantity; unit = parsed.unit;
    }
    rows.push({ name, quantity, unit });
  }
  for (const text of texts) {
    const parsed = parseTextIngredient(text);
    if (parsed.name) rows.push(parsed);
  }
  return rows;
}

const inProfile = (record, profileId) => String(record?.profileId || "owner") === String(profileId || "owner");
const dedupeById = records => {
  const seen = new Set(), out = [];
  for (const record of records) {
    if (record?.id) {
      if (seen.has(record.id)) continue;
      seen.add(record.id);
    }
    out.push(record);
  }
  return out;
};

export function formatShoppingQuantity(quantity, unit) {
  const q = num(quantity);
  if (q === null) return "cantidad por verificar";
  const rounded = unit === "g" || unit === "ml" ? Math.ceil(q) : Math.round(q * 100) / 100;
  if (unit === "g" && rounded >= 1000) return `${Math.round(rounded / 10) / 100} kg (${rounded} g)`;
  if (unit === "ml" && rounded >= 1000) return `${Math.round(rounded / 10) / 100} L (${rounded} ml)`;
  return `${rounded} ${unit}`;
}

/**
 * Construye la lista desde planes del menú semanal de UN perfil.
 * records: todos los registros (se filtran por perfil y tipo aquí dentro).
 */
export function buildSmartShoppingList({ records = [], plans = null, recipes = null, profileId = "owner", weekOf = null, now = new Date() } = {}) {
  const scoped = dedupeById(records.filter(record => inProfile(record, profileId)));
  const catalog = scoped.filter(r => r.kind === "alimentos");
  const aliasMap = buildAliasMap(catalog);
  const equivalences = scoped.filter(r => r.kind === "equivalenciasAlimentos" && r.data?.confirmed === true);
  const recipeRecords = recipes ?? scoped.filter(r => r.kind === "recetas");
  // Biblioteca sin perfil sí; receta de otro perfil nunca, traiga o no kind.
  const recipeMap = new Map(recipeRecords
    .filter(r => !r.profileId || String(r.profileId) === String(profileId || "owner"))
    .map(r => [r.id, r]));
  let planRecords = plans ?? scoped.filter(r => r.kind === "plansemanal");
  planRecords = dedupeById(planRecords.filter(r => inProfile(r, profileId) && (!weekOf || r.data?.weekOf === weekOf)));
  // Mismo hueco + misma receta repetido (doble guardado) no duplica cantidades.
  const slotSeen = new Set();
  planRecords = planRecords.filter(plan => {
    const d = plan.data || {};
    if (!d.weekOf || !d.day || !d.meal || !d.recipeId) return true;
    const key = [d.weekOf, normalizeShoppingFood(d.day), normalizeShoppingFood(d.meal), d.recipeId].join("|");
    if (slotSeen.has(key)) return false;
    slotSeen.add(key);
    return true;
  });

  // Necesidades por alimento canónico + unidad comparable.
  const needs = new Map();
  const unknownNeeds = new Map();
  for (const plan of planRecords) {
    const recipe = plan.data?.recipeSnapshot
      ? { id: plan.data.recipeId, data: plan.data.recipeSnapshot }
      : recipeMap.get(plan.data?.recipeId) || null;
    if (!recipe) continue;
    const baseServings = num(recipe.data?.servings);
    const planServings = num(plan.data?.servings);
    const servingsOk = (baseServings === null || (baseServings > 0 && baseServings <= 1000))
      && (planServings === null || (planServings > 0 && planServings <= 1000));
    // Media porción planeada escala a la mitad; porciones absurdas no
    // inventan cantidades: el renglón queda por verificar.
    const factor = servingsOk ? (planServings ?? 1) / (baseServings ?? 1) : null;
    const mealLabel = [plan.data?.day, plan.data?.meal, plan.data?.dish || recipe.data?.name]
      .map(v => String(v || "").trim()).filter(Boolean).join(" · ") || "Comida planeada";
    for (const row of recipeIngredientRows(recipe, equivalences, aliasMap)) {
      const canonical = canonicalShoppingFood(row.name, aliasMap);
      if (!canonical.key) continue;
      const amount = factor !== null && row.quantity !== null && row.unit ? comparable(row.quantity * factor, row.unit) : null;
      if (!amount) {
        const item = unknownNeeds.get(canonical.key) || {
          key: canonical.key, name: canonical.display, status: "needs_recipe_quantity", meals: []
        };
        if (!item.meals.includes(mealLabel)) item.meals.push(mealLabel);
        unknownNeeds.set(canonical.key, item);
        continue;
      }
      const key = `${canonical.key}|${amount.unit}`;
      const item = needs.get(key) || {
        key, foodKey: canonical.key, name: canonical.display, unit: amount.unit,
        needed: 0, meals: [], aliasesSeen: new Set()
      };
      item.needed += amount.quantity;
      if (!item.meals.includes(mealLabel)) item.meals.push(mealLabel);
      if (canonical.matchedAlias) item.aliasesSeen.add(row.name);
      needs.set(key, item);
    }
  }

  // Inventario disponible no caducado, por alimento + unidad comparable.
  const stock = new Map(); // foodKey|unit -> {quantity, storages:Set}
  const stockOther = new Map(); // foodKey -> [{quantity, unit}]
  const expired = new Map(); // foodKey -> {name, rows}
  const unknownStock = new Set(); // foodKey con existencia no verificable
  const pricePerUnit = new Map(); // foodKey|unit -> {totalCost, totalQuantity, source}
  const addPrice = (foodKey, unit, cost, quantity, source) => {
    // Sin costo registrado no hay precio: null/"" no es $0 y $0 no es precio.
    if (cost === null || !(cost > 0) || !Number.isFinite(cost) || !(quantity > 0) || !Number.isFinite(quantity)) return;
    const key = `${foodKey}|${unit}`;
    const current = pricePerUnit.get(key) || { totalCost: 0, totalQuantity: 0, source };
    current.totalCost += cost; current.totalQuantity += quantity;
    pricePerUnit.set(key, current);
  };
  for (const record of scoped.filter(r => r.kind === "inventario")) {
    const data = record.data || {};
    const canonical = canonicalShoppingFood(data.product, aliasMap);
    if (!canonical.key) continue;
    const availability = inventoryAvailability(record, now);
    if (availability === "expired") {
      const item = expired.get(canonical.key) || { name: canonical.display, rows: 0 };
      item.rows += 1; expired.set(canonical.key, item);
      continue;
    }
    if (availability === "unavailable") continue;
    if (availability === "unknown") { unknownStock.add(canonical.key); continue; }
    const converted = toComparableQuantity({
      quantity: data.quantity, unit: data.unit,
      equivalenceValue: data.equivalenceValue, equivalenceUnit: data.equivalenceUnit
    });
    let amount = converted.quantity !== null ? { quantity: converted.quantity, unit: converted.unit } : null;
    if (amount?.unit === "ml" && num(data.densityGPerMl) > 0 && num(data.densityGPerMl) <= 3) {
      amount = { quantity: amount.quantity * num(data.densityGPerMl), unit: "g" };
    }
    if (amount && amount.quantity === 0) {
      // Cero registrado es existencia conocida: falta todo, sin bloquear.
      const key = `${canonical.key}|${amount.unit}`;
      if (!stock.has(key)) stock.set(key, { quantity: 0, storages: new Set() });
      continue;
    }
    if (!amount || !(amount.quantity > 0) || !Number.isFinite(amount.quantity) || amount.quantity > 1e9) {
      // Piezas/paquetes sin equivalencia: comparables solo contra la misma
      // unidad; contra gramos se declaran aparte, no se restan a ojo.
      const rawQty = num(data.quantity), rawUnit = normalizeShoppingUnit(data.unit);
      if (rawQty > 0 && rawUnit && rawUnit !== "g" && rawUnit !== "kg" && rawUnit !== "ml" && rawUnit !== "L") {
        amount = { quantity: rawQty, unit: rawUnit };
      } else { unknownStock.add(canonical.key); continue; }
    }
    const key = `${canonical.key}|${amount.unit}`;
    const item = stock.get(key) || { quantity: 0, storages: new Set() };
    item.quantity += amount.quantity;
    if (data.storage) item.storages.add(data.storage);
    stock.set(key, item);
    addPrice(canonical.key, amount.unit, num(data.cost), amount.quantity, "inventario");
  }
  // Precios registrados en compras anteriores (cantidad en texto «500 g»).
  for (const record of scoped.filter(r => r.kind === "listaCompras" || r.kind === "compras")) {
    const data = record.data || {};
    const canonical = canonicalShoppingFood(data.item || data.product, aliasMap);
    const cost = num(data.cost ?? data.price);
    const parsed = parseTextIngredient(`${data.quantity || ""} ${data.item || data.product || ""}`.trim());
    const amount = parsed.quantity && parsed.unit ? comparable(parsed.quantity, parsed.unit) : null;
    if (canonical.key && cost !== null && amount) {
      addPrice(canonical.key, amount.unit, cost, amount.quantity, "compras registradas");
    }
  }

  const rows = [], alreadyHave = [], unverified = [];
  for (const need of needs.values()) {
    const available = stock.get(need.key)?.quantity || 0;
    const storages = [...(stock.get(need.key)?.storages || [])];
    const otherUnits = [
      ...(stockOther.get(need.foodKey) || []).filter(entry => entry.unit !== need.unit),
      ...[...stock.entries()]
        .filter(([key]) => key.startsWith(need.foodKey + "|") && key !== need.key)
        .map(([key, entry]) => ({ quantity: entry.quantity, unit: key.split("|")[1] }))
    ].map(entry => ({ ...entry, label: formatShoppingQuantity(entry.quantity, entry.unit) }));
    const missing = Math.max(0, need.needed - available);
    const price = pricePerUnit.get(need.key);
    const estimatedCost = missing > 0 && price && price.totalQuantity > 0
      ? Math.round(missing * price.totalCost / price.totalQuantity * 100) / 100 : null;
    const row = {
      ...need, aliasesSeen: [...need.aliasesSeen],
      neededLabel: formatShoppingQuantity(need.needed, need.unit),
      available, availableLabel: formatShoppingQuantity(available, need.unit),
      missing, missingLabel: formatShoppingQuantity(missing, need.unit),
      storages, otherUnits,
      expiredRows: expired.get(need.foodKey)?.rows || 0,
      estimatedCost,
      priceSource: estimatedCost !== null ? price.source : null
    };
    if (unknownStock.has(need.foodKey) && missing > 0) {
      // Hay existencia sin verificar: el faltante no es seguro, no se compra a ciegas.
      unverified.push({ ...row, status: "needs_verification" });
    } else if (missing > 0) rows.push({ ...row, status: "missing" });
    else alreadyHave.push({ ...row, status: "covered" });
  }
  for (const item of unknownNeeds.values()) {
    unverified.push({ ...item, expiredRows: expired.get(item.key)?.rows || 0 });
  }
  const byName = (a, b) => a.name.localeCompare(b.name, "es") || String(a.unit).localeCompare(String(b.unit));
  rows.sort((a, b) => b.missing - a.missing || byName(a, b));
  alreadyHave.sort(byName); unverified.sort(byName);

  const priced = rows.filter(r => r.estimatedCost !== null);
  const budget = {
    pricedCount: priced.length,
    unpricedCount: rows.length - priced.length,
    knownSubtotal: priced.length ? Math.round(priced.reduce((s, r) => s + r.estimatedCost, 0) * 100) / 100 : null,
    // Total solo si TODOS los renglones tienen precio registrado por la persona.
    estimatedTotal: rows.length && priced.length === rows.length
      ? Math.round(priced.reduce((s, r) => s + r.estimatedCost, 0) * 100) / 100 : null
  };
  return { rows, alreadyHave, unverified, budget, planCount: planRecords.length };
}

/** Candidatos listaCompras desde los faltantes verificados. */
export function smartShoppingCandidates(result) {
  return (result?.rows || []).map(row => ({
    item: row.name,
    category: "Otro",
    quantity: row.missingLabel,
    cost: row.estimatedCost !== null ? String(row.estimatedCost) : "",
    priority: "Media",
    status: "Pendiente",
    store: "",
    notes: `Menú semanal: piden ${row.neededLabel} (${row.meals.join("; ")}); en despensa ${row.availableLabel}; faltan ${row.missingLabel}.` +
      (row.estimatedCost !== null ? ` Costo estimado con precios registrados en ${row.priceSource}.` : " Sin precio registrado: no se estima costo."),
    shoppingKey: row.key,
    originMeals: row.meals,
    neededQuantity: row.neededLabel,
    availableQuantity: row.availableLabel,
    missingQuantity: row.missingLabel
  }));
}

const defaultEsc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function smartShoppingMarkup(result, esc = defaultEsc, { showCreateButton = true } = {}) {
  if (!result || !result.planCount) {
    return '<div class="empty-inline">Planea comidas en el menú semanal y aquí verás qué falta comprar, restando tu despensa vigente.</div>';
  }
  const rowHtml = row => `<li class="smart-shopping-row">
      <div><b>${esc(row.name)}</b> — faltan <strong>${esc(row.missingLabel)}</strong>
      <small>Lo piden: ${esc(row.meals.join("; "))}. Necesitas ${esc(row.neededLabel)}; en despensa ${esc(row.availableLabel)}${row.storages.length ? ` (${esc(row.storages.join(", "))})` : ""}.</small>
      ${row.aliasesSeen.length ? `<small>Alias unificado: ${esc(row.aliasesSeen.join(", "))} = ${esc(row.name)}.</small>` : ""}
      ${row.otherUnits.length ? `<small>También tienes ${esc(row.otherUnits.map(o => o.label).join(", "))} en otra unidad: no se resta sin equivalencia confirmada.</small>` : ""}
      ${row.expiredRows ? `<small>${row.expiredRows} existencia(s) caducada(s) no contaron como disponibles.</small>` : ""}
      <small>${row.estimatedCost !== null ? `≈ $${row.estimatedCost.toFixed(2)} MXN según precios registrados en ${esc(row.priceSource)}.` : "Sin precio registrado: no se estima costo."}</small></div>
    </li>`;
  const budget = result.budget;
  const budgetHtml = !result.rows.length ? ""
    : budget.estimatedTotal !== null
      ? `<p class="notice">Presupuesto estimado: <strong>$${budget.estimatedTotal.toFixed(2)} MXN</strong> con precios que tú registraste.</p>`
      : `<p class="notice">Sin total inventado: ${budget.pricedCount} renglón(es) con precio registrado${budget.knownSubtotal !== null ? ` (subtotal conocido $${budget.knownSubtotal.toFixed(2)} MXN)` : ""} y ${budget.unpricedCount} sin precio.</p>`;
  return `<section class="smart-shopping" aria-label="Lista de compras desde el menú semanal">
    <h4>Por comprar (${result.rows.length})</h4>
    ${result.rows.length ? `<ul class="smart-shopping-list">${result.rows.map(rowHtml).join("")}</ul>` : '<p class="empty-inline">No falta nada verificable: tu despensa cubre el menú planeado.</p>'}
    ${budgetHtml}
    ${showCreateButton && result.rows.length ? '<div class="btn-row"><button class="btn btn-gold" id="createSmartShopping" type="button" style="min-height:44px">Crear o actualizar mi lista de compras</button></div>' : ""}
    ${result.alreadyHave.length ? `<details class="smart-shopping-have"><summary>Ya tienes (${result.alreadyHave.length})</summary><ul>${result.alreadyHave.map(row =>
      `<li><b>${esc(row.name)}</b>: necesitas ${esc(row.neededLabel)}, tienes ${esc(row.availableLabel)}${row.storages.length ? ` (${esc(row.storages.join(", "))})` : ""}. Lo piden: ${esc(row.meals.join("; "))}.</li>`).join("")}</ul></details>` : ""}
    ${result.unverified.length ? `<details class="smart-shopping-unverified"><summary>Por verificar (${result.unverified.length})</summary><ul>${result.unverified.map(row =>
      `<li><b>${esc(row.name)}</b>: ${row.status === "needs_recipe_quantity" ? "la receta no especifica cantidad verificable" : "hay existencias o caducidad sin verificar; el faltante no es seguro"}. Lo piden: ${esc((row.meals || []).join("; "))}.</li>`).join("")}</ul><small>Estos no entran a la lista hasta verificar cantidad o existencias: no se inventan cantidades.</small></details>` : ""}
    <small>Planear no registra consumo ni descuenta inventario.</small>
  </section>`;
}
