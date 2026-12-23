// Equivalencias de inventario NIÚMI.
// No se infiere peso de piezas, paquetes ni densidad: el usuario debe configurarlos.
// Solo números o texto numérico (coma decimal mexicana incluida): un
// booleano/array/objeto corrupto no es una cantidad (true no es 1 kg).
const number = value => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(",", ".");
  return text !== "" && Number.isFinite(Number(text)) ? Number(text) : null;
};
const unitKey = value => String(value || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const MASS = new Set(["g","gr","gramo","gramos","kg","kilogramo","kilogramos"]);
const VOLUME = new Set(["ml","mililitro","mililitros","l","lt","litro","litros"]);
const PIECE = new Set(["pieza","piezas","pza","pzas","unidad","unidades"]);
const PACKAGE = new Set(["paquete","paquetes","pack","packs","bolsa","bolsas","caja","cajas"]);

export function normalizeInventoryUnit(unit) {
  const key = unitKey(unit);
  if (MASS.has(key)) return key.startsWith("k") ? "kg" : "g";
  if (VOLUME.has(key)) return key === "l" || key === "lt" || key.startsWith("litro") ? "L" : "ml";
  if (PIECE.has(key)) return "pieza";
  if (PACKAGE.has(key)) return "paquete";
  return null;
}

export function toComparableQuantity({ quantity, unit, equivalenceValue = null, equivalenceUnit = null, densityGPerMl = null } = {}) {
  const q = number(quantity), normalized = normalizeInventoryUnit(unit);
  if (q === null || q < 0 || q > 1e7 || !normalized) return { quantity: null, unit: null, reason: "invalid_quantity_or_unit" };
  if (normalized === "g") return { quantity: q, unit: "g", reason: null };
  if (normalized === "kg") return { quantity: q * 1000, unit: "g", reason: null };
  if (normalized === "ml") return { quantity: q, unit: "ml", reason: null };
  if (normalized === "L") return { quantity: q * 1000, unit: "ml", reason: null };

  const perItem = number(equivalenceValue), baseUnit = normalizeInventoryUnit(equivalenceUnit);
  if ((normalized === "pieza" || normalized === "paquete") && perItem !== null && perItem > 0 && perItem <= 1e6 && (baseUnit === "g" || baseUnit === "kg" || baseUnit === "ml" || baseUnit === "L")) {
    const factor = baseUnit === "kg" ? 1000 : baseUnit === "L" ? 1000 : 1;
    const targetUnit = baseUnit === "g" || baseUnit === "kg" ? "g" : "ml";
    const total = q * perItem * factor;
    if (!Number.isFinite(total) || total > 1e9) return { quantity: null, unit: null, reason: "invalid_quantity_or_unit" };
    return { quantity: total, unit: targetUnit, reason: null, equivalence: { quantity: perItem, unit: baseUnit } };
  }
  return { quantity: null, unit: null, reason: "explicit_equivalence_required" };
}

export function toComparableMass({ quantity, unit, equivalenceValue = null, equivalenceUnit = null, densityGPerMl = null } = {}) {
  const comparable = toComparableQuantity({ quantity, unit, equivalenceValue, equivalenceUnit });
  if (comparable.unit === "g") return comparable;
  if (comparable.unit === "ml") {
    const density = number(densityGPerMl);
    // Densidad de alimento plausible; 1e308 no convierte un vaso en infinito.
    if (density !== null && density > 0 && density <= 3) return { quantity: comparable.quantity * density, unit: "g", reason: null, densityGPerMl: density };
    return { quantity: null, unit: null, reason: "density_required_for_volume_to_mass" };
  }
  return { quantity: null, unit: null, reason: comparable.reason || "mass_equivalence_required" };
}


/** Inventory status including expiry; unknown dates are never treated as usable stock. */
export function inventoryAvailability(row, now = new Date()) {
  const data = row?.data || {};
  const status = String(data.status || "").trim().toLocaleLowerCase("es-MX");
  if (status !== "disponible") return "unavailable";
  // Existencia fechada en el futuro (reloj/sync): aún no es stock de hoy.
  const currentMs = (now instanceof Date ? now : new Date(now)).getTime();
  for (const stamp of [row?.createdAt, data.receivedAt]) {
    const at = Date.parse(stamp || "");
    if (Number.isFinite(at) && Number.isFinite(currentMs) && at > currentMs) return "unknown";
  }
  const expiry = String(data.expiry || "").trim();
  if (!expiry) return "available";
  const match = expiry.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "unknown";
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const expiryDate = new Date(year, month - 1, day);
  if (expiryDate.getFullYear() !== year || expiryDate.getMonth() !== month - 1 || expiryDate.getDate() !== day) return "unknown";
  const current = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(current.getTime())) return "unknown";
  const today = [current.getFullYear(), String(current.getMonth() + 1).padStart(2, "0"), String(current.getDate()).padStart(2, "0")].join("-");
  return expiry < today ? "expired" : "available";
}
