// Importación local y segura de alimentos desde CSV/TSV. No realiza llamadas de red.
import { normalizeFoodCatalogName } from "./food-catalog-quality.mjs";

const HEADER_ALIASES = {
  food: ["alimento", "nombre", "nombre del alimento", "producto", "food", "name", "product"],
  brand: ["marca", "brand"],
  state: ["preparacion", "preparación", "estado", "preparation", "state"],
  portion: ["porcion", "porción", "tamano de porcion", "tamaño de porción", "serving", "serving size", "portion"],
  calories: ["kcal", "calorias", "calorías", "energia kcal", "energía kcal", "calories", "energy kcal"],
  energyKj: ["kj", "kilojoules", "energia kj", "energía kj", "energy kj"],
  protein: ["proteina", "proteína", "protein"],
  carbs: ["carbohidratos", "hidratos de carbono", "carbs", "carbohydrates"],
  fat: ["grasa", "grasas", "lípidos", "lipidos", "fat", "total fat"],
  fiber: ["fibra", "fiber"],
  sodium: ["sodio", "sodium"],
  sodiumUnit: ["unidad sodio", "sodium unit"],
  source: ["fuente", "source", "referencia de fuente"],
  sourceReference: ["url", "referencia", "identificador", "source reference", "source url"],
  sourceDate: ["fecha fuente", "fecha de consulta", "fecha", "source date"]
};

const normalizeHeader = value => String(value ?? "").replace(/^\uFEFF/, "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es-MX").replace(/[_-]+/g, " ").replace(/\s+/g, " ");

function detectDelimiter(text) {
  const first = String(text).replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] || "";
  const candidates = [",", ";", "\t"];
  return candidates.map(delimiter => {
    let quoted = false, count = 0;
    for (let i = 0; i < first.length; i++) {
      if (first[i] === '"') {
        if (quoted && first[i + 1] === '"') i++;
        else quoted = !quoted;
      } else if (!quoted && first[i] === delimiter) count++;
    }
    return { delimiter, count };
  }).sort((a, b) => b.count - a.count)[0].delimiter;
}

export function parseDelimitedFoodText(input, delimiter = null) {
  const text = String(input ?? "").replace(/^\uFEFF/, "");
  const sep = delimiter || detectDelimiter(text);
  if (![",", ";", "\t"].includes(sep)) throw new Error("Separador no compatible.");
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && ch === sep) { row.push(cell); cell = ""; }
    else if (!quoted && (ch === "\n" || ch === "\r")) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some(value => value.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (quoted) throw new Error("El archivo contiene comillas sin cerrar.");
  row.push(cell);
  if (row.some(value => value.trim() !== "")) rows.push(row);
  return rows;
}

function numberValue(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") return null;
  const normalized = String(raw).trim().replace(/\s/g, "").replace(",", ".");
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) return NaN;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : NaN;
}

function resolveHeaders(headers) {
  const normalized = headers.map(normalizeHeader);
  const map = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const index = normalized.findIndex(header => aliases.includes(header));
    if (index >= 0) map[field] = index;
  }
  return map;
}

export function normalizeImportedFoodRows(input, options = {}) {
  const matrix = Array.isArray(input) ? input : parseDelimitedFoodText(input);
  if (matrix.length < 2) return { rows: [], errors: ["El archivo debe incluir encabezados y al menos una fila."] };
  const headers = matrix[0];
  const columns = resolveHeaders(headers);
  if (columns.food === undefined) return { rows: [], errors: ["Falta una columna de alimento: nombre, alimento o producto."] };
  const rows = matrix.slice(1).map((cells, index) => {
    const get = key => columns[key] === undefined ? "" : String(cells[columns[key]] ?? "").trim();
    const issues = [];
    const food = get("food");
    const portion = get("portion");
    const rawCalories = get("calories");
    const rawKj = get("energyKj");
    let calories = rawCalories ? numberValue(rawCalories) : rawKj ? numberValue(rawKj) / 4.184 : null;
    if (!food) issues.push("Nombre de alimento obligatorio.");
    if (!portion) issues.push("Porción de referencia obligatoria.");
    if (rawCalories && rawKj) issues.push("Usa kcal o kJ, no ambas columnas.");
    if (calories !== null && (!Number.isFinite(calories) || calories < 0)) issues.push("Energía inválida o negativa.");
    const nutrients = {};
    for (const field of ["protein", "carbs", "fat", "fiber", "sodium"]) {
      const raw = get(field);
      const value = numberValue(raw);
      nutrients[field] = raw === "" ? null : value;
      if (raw !== "" && (!Number.isFinite(value) || value < 0)) issues.push(field + " inválido o negativo.");
    }
    const sodiumUnit = normalizeHeader(get("sodiumUnit") || options.sodiumUnit || "mg");
    if (nutrients.sodium !== null && ["g", "gramo", "gramos"].includes(sodiumUnit)) nutrients.sodium = Number((nutrients.sodium * 1000).toFixed(3));
    else if (nutrients.sodium !== null && !["mg", "miligramo", "miligramos"].includes(sodiumUnit)) issues.push("Unidad de sodio no reconocida; usa mg o g.");
    const source = get("source") || "Importación CSV del usuario";
    const sourceReference = get("sourceReference");
    const sourceDate = get("sourceDate");
    if (sourceDate && !/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)) issues.push("Fecha de fuente inválida; usa AAAA-MM-DD.");
    const data = {
      food, brand: get("brand"), state: get("state"), portion,
      calories: calories === null ? "" : Number(calories.toFixed(3)),
      protein: nutrients.protein === null ? "" : nutrients.protein,
      carbs: nutrients.carbs === null ? "" : nutrients.carbs,
      fat: nutrients.fat === null ? "" : nutrients.fat,
      fiber: nutrients.fiber === null ? "" : nutrients.fiber,
      sodium: nutrients.sodium === null ? "" : nutrients.sodium,
      source, sourceType: "import", sourceReference, sourceDate,
      notes: "Importado desde archivo local. Verificar contra la etiqueta o fuente original."
    };
    return { rowNumber: index + 2, data, valid: issues.length === 0, issues, duplicate: false };
  });
  return { rows, errors: [] };
}

export function markImportedFoodDuplicates(rows, existingRecords = []) {
  const keys = new Set(existingRecords.filter(record => record?.kind === "alimentos").map(record => {
    const data = record.data || {};
    return [normalizeFoodCatalogName(data.food), normalizeFoodCatalogName(data.brand), normalizeFoodCatalogName(data.state)].join("|");
  }));
  const seen = new Set();
  return rows.map(row => {
    if (!row?.data) return row;
    const key = [normalizeFoodCatalogName(row.data.food), normalizeFoodCatalogName(row.data.brand), normalizeFoodCatalogName(row.data.state)].join("|");
    const duplicate = Boolean(row.data.food && (keys.has(key) || seen.has(key)));
    if (row.data.food) seen.add(key);
    return { ...row, duplicate };
  });
}
