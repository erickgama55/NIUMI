// Auditoría local y no destructiva del catálogo nutricional de cada perfil.
const NUTRIENTS = ["calories", "protein", "carbs", "fat"];
const number = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;

export function normalizeFoodCatalogName(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .trim().toLocaleLowerCase("es-MX").replace(/\s+/g, " ");
}

export function parseFoodReferencePortion(value) {
  const text = String(value || "").trim().toLocaleLowerCase("es-MX");
  const match = text.match(/^([0-9]+(?:[.,][0-9]+)?)\s*(kg|g|ml|l|gramos|kilogramos|mililitros|litros)$/i);
  if (!match) return { measurable: false, amount: null, unit: null, reason: text ? "ambiguous_or_unsupported_unit" : "missing_portion" };
  const amount = Number(match[1].replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) return { measurable: false, amount: null, unit: null, reason: "invalid_portion_amount" };
  const rawUnit = match[2].toLowerCase();
  const unit = ["kg", "kilogramos"].includes(rawUnit) ? "kg" : ["g", "gramos"].includes(rawUnit) ? "g" : ["l", "litros"].includes(rawUnit) ? "l" : "ml";
  return { measurable: true, amount, unit, massGrams: unit === "kg" ? amount * 1000 : unit === "g" ? amount : null, volumeMl: unit === "l" ? amount * 1000 : unit === "ml" ? amount : null, reason: null };
}

function inspectFood(record) {
  const data = record?.data || {};
  const issues = [];
  const name = String(data.food || "").trim();
  if (!name) issues.push({ code: "FOOD_NAME_MISSING", severity: "error", field: "food" });
  const portion = parseFoodReferencePortion(data.portion);
  if (!portion.measurable) issues.push({ code: portion.reason === "missing_portion" ? "PORTION_MISSING" : "PORTION_AMBIGUOUS", severity: "warning", field: "portion" });
  if (portion.measurable && portion.volumeMl !== null) issues.push({ code: "VOLUME_REQUIRES_DENSITY", severity: "warning", field: "portion" });

  const values = {};
  for (const key of NUTRIENTS) {
    const raw = data[key];
    const parsed = number(raw);
    values[key] = parsed;
    if (raw === "" || raw === null || raw === undefined) issues.push({ code: "NUTRIENT_MISSING", severity: "warning", field: key });
    else if (parsed === null) issues.push({ code: "NUTRIENT_NOT_FINITE", severity: "error", field: key });
    else if (parsed < 0) issues.push({ code: "NUTRIENT_NEGATIVE", severity: "error", field: key });
  }
  const sourceText = String(data.source || "").trim();
  const sourceType = ["label", "official_database", "manual", "import"].includes(data.sourceType) ? data.sourceType : null;
  if (!sourceText) issues.push({ code: "SOURCE_MISSING", severity: "warning", field: "source" });
  if (sourceText && !sourceType) issues.push({ code: "SOURCE_TYPE_UNSPECIFIED", severity: "info", field: "sourceType" });

  return {
    id: record?.id || null,
    name,
    normalizedName: normalizeFoodCatalogName(name),
    brand: String(data.brand || "").trim(),
    normalizedBrand: normalizeFoodCatalogName(data.brand),
    state: String(data.state || "").trim(),
    portion,
    nutrients: values,
    completeMacros: NUTRIENTS.every(key => values[key] !== null && values[key] >= 0),
    source: sourceText || null,
    sourceType,
    issues
  };
}

export function auditFoodCatalog(records = []) {
  const foods = records.filter(record => record?.kind === "alimentos").map(inspectFood);
  const groups = new Map();
  for (const food of foods) {
    if (!food.normalizedName) continue;
    const key = [food.normalizedName, food.normalizedBrand, normalizeFoodCatalogName(food.state)].join("|");
    const group = groups.get(key) || [];
    group.push(food);
    groups.set(key, group);
  }
  const possibleDuplicates = [...groups.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([key, group]) => ({ key, foodIds: group.map(food => food.id), names: group.map(food => food.name), count: group.length }));

  const issueCount = foods.reduce((sum, food) => sum + food.issues.length, 0);
  return {
    total: foods.length,
    complete: foods.filter(food => food.completeMacros && Number(food.portion.massGrams) > 0).length,
    incomplete: foods.filter(food => !food.completeMacros).length,
    possibleDuplicateGroups: possibleDuplicates.length,
    issueCount,
    possibleDuplicates,
    foods
  };
}
