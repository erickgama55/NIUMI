// Validador reproducible de archivos oficiales USDA Foundation Foods (CSV local, sin red).
import { parseDelimitedFoodText } from "./food-csv-import.mjs";
import { USDA_FOUNDATION_FOODS, USDA_FOUNDATION_RELEASE, USDA_FOUNDATION_ARCHIVE_SHA256, USDA_FOUNDATION_VERIFICATION_DATE } from "./usda-foundation-foods.mjs";

const NUTRIENTS = Object.freeze({
  1003: { key: "protein", label: "Protein", unit: "g" },
  1004: { key: "fat", label: "Total lipid (fat)", unit: "g" },
  1005: { key: "carbs", label: "Carbohydrate, by difference", unit: "g" },
  1079: { key: "fiber", label: "Fiber, total dietary", unit: "g" },
  1093: { key: "sodium", label: "Sodium, Na", unit: "mg" },
  2047: { key: "calories", label: "Metabolizable Energy (Atwater General Factor)", unit: "kcal" },
  2048: { key: "calories", label: "Metabolizable Energy (Atwater Specific Factor)", unit: "kcal" },
  1008: { key: "calories", label: "Legacy Energy", unit: "kcal" }
});
const DEFAULT_TOLERANCE = Object.freeze({ calories: 0.02, protein: 0.002, carbs: 0.002, fat: 0.002, fiber: 0.002, sodium: 0.02 });
const norm = value => String(value ?? "").trim().toLowerCase().replace(/[_\s]+/g, " ");
function rowsFromCsv(input, required, label) {
  const matrix = parseDelimitedFoodText(input, ",");
  if (!matrix.length) throw new Error(label + ": archivo vacío.");
  const headers = matrix[0].map(value => String(value).replace(/^\uFEFF/, "").trim().toLowerCase());
  const missing = required.filter(name => !headers.includes(name));
  if (missing.length) throw new Error(label + ": faltan columnas " + missing.join(", "));
  return matrix.slice(1).filter(row => row.some(cell => String(cell ?? "").trim() !== "")).map(cells => {
    const record = {};
    headers.forEach((name, index) => { record[name] = String(cells[index] ?? "").trim(); });
    return record;
  });
}
const numeric = value => value === "" || value === null || value === undefined ? null : Number(value);
const roundEnough = (a, b, tolerance) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tolerance;

export function validateUsdaFoundationCsv({ foodCsv, foodNutrientCsv, nutrientCsv, foodPortionCsv = "", expectedFoods = USDA_FOUNDATION_FOODS, release = USDA_FOUNDATION_RELEASE, tolerance = {} }) {
  const foods = rowsFromCsv(foodCsv, ["fdc_id", "data_type", "description", "publication_date"], "food.csv");
  const foodNutrients = rowsFromCsv(foodNutrientCsv, ["fdc_id", "nutrient_id", "amount"], "food_nutrient.csv");
  const nutrients = rowsFromCsv(nutrientCsv, ["id", "name", "unit_name"], "nutrient.csv");
  const foodPortions = foodPortionCsv ? rowsFromCsv(foodPortionCsv, ["fdc_id", "gram_weight"], "food_portion.csv") : [];
  const nutrientMeta = new Map(nutrients.map(row => [String(row.id), row]));
  const foodById = new Map();
  for (const row of foods) {
    const id = String(row.fdc_id);
    if (!foodById.has(id)) foodById.set(id, []);
    foodById.get(id).push(row);
  }
  const portionsByFood = new Map();
  for (const row of foodPortions) {
    const id = String(row.fdc_id);
    if (!portionsByFood.has(id)) portionsByFood.set(id, []);
    const gramWeight = numeric(row.gram_weight);
    const amount = numeric(row.amount);
    const validWeight = Number.isFinite(gramWeight) && gramWeight > 0;
    portionsByFood.get(id).push({
      sourceRowId: row.id || null,
      sequence: numeric(row.seq_num),
      amount: Number.isFinite(amount) ? amount : null,
      measureUnitId: row.measure_unit_id || null,
      description: row.portion_description || "",
      modifier: row.modifier || "",
      gramWeight: validWeight ? gramWeight : null,
      weightStatus: validWeight ? "documented" : (String(row.gram_weight ?? "").trim() ? "invalid" : "unavailable"),
      dataPoints: numeric(row.data_points),
      minYearAcquired: numeric(row.min_year_acquired),
      footnote: row.footnote || "",
      convertible: validWeight
    });
  }
  const nutrientRowsByFood = new Map();
  for (const row of foodNutrients) {
    const id = String(row.fdc_id);
    if (!nutrientRowsByFood.has(id)) nutrientRowsByFood.set(id, []);
    nutrientRowsByFood.get(id).push(row);
  }
  const results = expectedFoods.map(expected => {
    const id = String(expected.fdcId);
    const foodMatches = foodById.get(id) ?? [];
    const issues = [];
    if (foodMatches.length !== 1) issues.push({ code: foodMatches.length ? "duplicate-food" : "food-not-found", detail: "food.csv debe contener exactamente una fila para FDC " + id + "." });
    const sourceFood = foodMatches.length === 1 ? foodMatches[0] : null;
    if (sourceFood && !["foundation food", "foundation foods"].includes(norm(sourceFood.data_type))) issues.push({ code: "wrong-data-type", detail: "El registro " + id + " no es Foundation Foods." });
    if (sourceFood && !norm(sourceFood.description)) issues.push({ code: "missing-description", detail: "Descripción USDA vacía." });
    if (sourceFood && expected.sourceDescription && norm(sourceFood.description) !== norm(expected.sourceDescription)) {
      issues.push({ code: "description-mismatch", expected: expected.sourceDescription, actual: sourceFood.description, detail: "La descripción oficial no coincide con la identidad declarada en la semilla." });
    }
    if (sourceFood && expected.recordDate && String(sourceFood.publication_date || "") !== String(expected.recordDate)) {
      issues.push({ code: "publication-date-mismatch", expected: expected.recordDate, actual: sourceFood.publication_date || null, detail: "La fecha de publicación FDC no coincide con la semilla." });
    }
    const allRows = nutrientRowsByFood.get(id) ?? [];
    const byNutrient = new Map();
    for (const row of allRows) {
      const nutrientId = String(row.nutrient_id);
      if (!byNutrient.has(nutrientId)) byNutrient.set(nutrientId, []);
      byNutrient.get(nutrientId).push(row);
    }
    const values = { protein: null, fat: null, carbs: null, fiber: null, sodium: null, calories: null };
    const provenance = {};
    const energyAlternatives = {};
    const expectedFields = ["protein", "fat", "carbs", "fiber", "sodium", "calories"];
    const idsForField = key => {
      if (key !== "calories") return Object.entries(NUTRIENTS).filter(([, meta]) => meta.key === key).map(([nutrientId]) => nutrientId);
      if (expected.energyBasis === "Atwater specific factors") return ["2048"];
      if (expected.energyBasis === "Atwater general factors") return ["2047"];
      if (expected.energyBasis === "USDA reported energy") return ["2047", "2048"];
      if (expected.energyBasis === "Legacy energy") return ["1008"];
      issues.push({ code: "energy-basis-undefined", nutrient: key, detail: "La semilla debe declarar la base de energía antes de validar calorías." });
      return [];
    };
    for (const key of expectedFields) {
      const ids = idsForField(key);
      const presentIds = ids.filter(nutrientId => byNutrient.has(nutrientId));
      if (presentIds.length > 1) {
        issues.push({ code: "ambiguous-energy-basis", nutrient: key, detail: "Se encontraron varias bases de energía para FDC " + id + "." });
        continue;
      }
      if (!presentIds.length) {
        if (expected[key] !== null && expected[key] !== undefined) issues.push({ code: "nutrient-missing", nutrient: key, detail: "Falta el nutriente " + key + " en el CSV oficial." });
        continue;
      }
      const nutrientId = presentIds[0], matches = byNutrient.get(nutrientId);
      if (matches.length !== 1) {
        issues.push({ code: "duplicate-nutrient", nutrient: key, detail: "FDC " + id + " tiene " + matches.length + " filas para nutriente " + nutrientId + "; no se promedian muestras." });
        continue;
      }
      const meta = nutrientMeta.get(nutrientId);
      if (!meta) {
        issues.push({ code: "nutrient-definition-missing", nutrient: key, detail: "No existe definición para nutriente " + nutrientId + "." });
        continue;
      }
      const expectedUnit = NUTRIENTS[nutrientId].unit;
      if (norm(meta.unit_name) !== expectedUnit) {
        issues.push({ code: "wrong-unit", nutrient: key, detail: "Unidad " + meta.unit_name + " inesperada; se esperaba " + expectedUnit + "." });
        continue;
      }
      const amount = numeric(matches[0].amount);
      const loq = numeric(matches[0].loq);
      const optionalNumeric = field => numeric(matches[0][field]);
      const analyticMetadata = {
        foodNutrientRowId: matches[0].id || null,
        derivationId: matches[0].derivation_id || null,
        dataPoints: optionalNumeric("data_points"),
        min: optionalNumeric("min"),
        max: optionalNumeric("max"),
        median: optionalNumeric("median"),
        standardError: optionalNumeric("standard_error"),
        minYearAcquired: optionalNumeric("min_year_acquired"),
        maxYearAcquired: optionalNumeric("max_year_acquired"),
        footnote: matches[0].footnote || ""
      };
      for (const field of ["dataPoints", "min", "max", "median", "standardError", "minYearAcquired", "maxYearAcquired"]) {
        const rawField = field.replace(/[A-Z]/g, letter => "_" + letter.toLowerCase());
        if (String(matches[0][rawField] ?? "").trim() && !Number.isFinite(analyticMetadata[field])) {
          issues.push({ code: "invalid-analytic-metadata", nutrient: key, field, detail: "Metadato analítico no numérico: " + field + "." });
        }
      }
      if (Number.isFinite(analyticMetadata.min) && Number.isFinite(analyticMetadata.max) && analyticMetadata.min > analyticMetadata.max) {
        issues.push({ code: "invalid-analytic-range", nutrient: key, detail: "El mínimo reportado supera al máximo." });
      }
      if (Number.isFinite(analyticMetadata.standardError) && analyticMetadata.standardError < 0) {
        issues.push({ code: "invalid-standard-error", nutrient: key, detail: "El error estándar no puede ser negativo." });
      }
      if (!Number.isFinite(amount) || amount < 0) {
        issues.push({ code: "invalid-amount", nutrient: key, detail: "Cantidad no numérica o negativa para " + key + "." });
        continue;
      }
      values[key] = amount;
      provenance[key] = { nutrientId: Number(nutrientId), nutrientName: meta.name, unit: meta.unit_name, loq: Number.isFinite(loq) ? loq : null, ...analyticMetadata };
      if (amount === 0 && Number.isFinite(loq) && loq > 0) {
        issues.push({ code: "below-quantification-limit", nutrient: key, amount, loq, detail: "USDA reporta cero con un límite de cuantificación positivo; no debe interpretarse como cero exacto." });
      }
      const expectedValue = expected[key];
      if (expectedValue === null || expectedValue === undefined) {
        issues.push({ code: "unexpected-reported-value", nutrient: key, detail: "La semilla deja " + key + " sin informar, pero el CSV contiene un valor." });
      } else if (!roundEnough(amount, Number(expectedValue), tolerance[key] ?? DEFAULT_TOLERANCE[key])) {
        issues.push({ code: "value-mismatch", nutrient: key, expected: Number(expectedValue), actual: amount, tolerance: tolerance[key] ?? DEFAULT_TOLERANCE[key] });
      }
    }
    const selectedEnergyId = expected.energyBasis === "Atwater specific factors" ? "2048"
      : expected.energyBasis === "Atwater general factors" ? "2047" : null;
    for (const nutrientId of ["2047", "2048"]) {
      if (nutrientId === selectedEnergyId) continue;
      const rows = byNutrient.get(nutrientId) ?? [];
      const key = nutrientId === "2047" ? "atwaterGeneral" : "atwaterSpecific";
      const expectedAlternative = expected.energyAlternatives?.[key];
      if (!rows.length) {
        if (expectedAlternative !== undefined && expectedAlternative !== null) {
          issues.push({ code: "energy-alternative-missing", nutrientId: Number(nutrientId), detail: "Falta una base de energía alternativa declarada en la semilla." });
        }
        continue;
      }
      if (rows.length !== 1) {
        issues.push({ code: "duplicate-energy-alternative", nutrientId: Number(nutrientId), detail: "La base de energía alternativa tiene filas duplicadas." });
        continue;
      }
      const alternativeMeta = nutrientMeta.get(nutrientId);
      if (!alternativeMeta) {
        issues.push({ code: "energy-alternative-definition-missing", nutrientId: Number(nutrientId), detail: "Falta la definición USDA de la base de energía alternativa." });
        continue;
      }
      if (norm(alternativeMeta.unit_name) !== "kcal") {
        issues.push({ code: "energy-alternative-wrong-unit", nutrientId: Number(nutrientId), actualUnit: alternativeMeta.unit_name });
        continue;
      }
      const amount = numeric(rows[0].amount);
      if (!Number.isFinite(amount) || amount < 0) {
        issues.push({ code: "invalid-energy-alternative", nutrientId: Number(nutrientId), detail: "La energía alternativa no es numérica o es negativa." });
        continue;
      }
      if (expectedAlternative === undefined || expectedAlternative === null) {
        issues.push({ code: "untracked-energy-alternative", nutrientId: Number(nutrientId), actual: amount, detail: "Existe otra base de energía USDA; debe declararse explícitamente en la semilla." });
      } else if (!roundEnough(amount, Number(expectedAlternative), tolerance.calories ?? DEFAULT_TOLERANCE.calories)) {
        issues.push({ code: "energy-alternative-mismatch", nutrientId: Number(nutrientId), expected: Number(expectedAlternative), actual: amount });
      }
      energyAlternatives[key] = {
        nutrientId: Number(nutrientId), amount,
        rowId: rows[0].id || null,
        derivationId: rows[0].derivation_id || null,
        unit: nutrientMeta.get(nutrientId)?.unit_name || null
      };
    }
    const sourceRecord = sourceFood ? {
      fdcId: Number(id), description: sourceFood.description, dataType: sourceFood.data_type,
      publicationDate: sourceFood.publication_date || null
    } : null;
    return {
      fdcId: Number(id), expectedName: expected.name, sourceRecord, values, provenance,
      portions: portionsByFood.get(id) ?? [], energyAlternatives,
      status: issues.length ? "review" : "matched", issues
    };
  });
  const extraFdcIds = []; // El archivo completo contiene miles de alimentos fuera del subconjunto auditado.
  const datasetIssues = release === USDA_FOUNDATION_RELEASE ? [] : [{
    code: "release-mismatch",
    expected: USDA_FOUNDATION_RELEASE,
    actual: release,
    detail: "El release del CSV debe coincidir con el release fijado en la semilla."
  }];
  const ok = datasetIssues.length === 0 && results.every(result => result.status === "matched");
  return {
    schemaVersion: 1, dataset: "USDA FoodData Central Foundation Foods", release,
    license: "CC0 1.0 Universal", sourceUrl: "https://fdc.nal.usda.gov/download-datasets/",
    generatedAt: null, sourceArchiveSha256: USDA_FOUNDATION_ARCHIVE_SHA256, verificationDate: USDA_FOUNDATION_VERIFICATION_DATE, status: ok ? "matched" : "review",
    verificationStatus: ok ? "bulk-verified" : "review-required",
    verificationMethod: "official-bulk-csv-reconciliation", datasetIssues,
    summary: { expectedFoods: results.length, matched: results.filter(item => item.status === "matched").length, review: results.filter(item => item.status !== "matched").length },
    results, extraFdcIds
  };
}

export function buildUsdaFoundationExport(report, { generatedAt = new Date().toISOString().slice(0, 10) } = {}) {
  if (!report || report.status !== "matched") throw new Error("No se puede exportar: hay discrepancias o registros ambiguos.");
  return {
    schemaVersion: 3, dataset: report.dataset, release: report.release,
    verificationStatus: "bulk-verified",
    verificationMethod: "official-bulk-csv-reconciliation",
    verificationRelease: report.release,
    sourceArchiveSha256: report.sourceArchiveSha256,
    verificationDate: report.verificationDate,
    license: report.license, sourceUrl: report.sourceUrl, generatedAt,
    nutritionBasis: "per-100g-edible-portion",
    analyticMetadataPolicy: "Preserve USDA data_points, min, max, median, standard_error, derivation_id, acquisition years, footnotes, and LOQ when supplied. Never aggregate sample records or derive missing statistics.",
    portionPolicy: "Only positive USDA gram_weight values are convertible; missing or invalid weights remain non-convertible. No volume-to-mass or unit inference is performed.",
    foods: report.results.map(item => ({
      fdcId: item.fdcId, verificationStatus: "bulk-verified",
      verificationMethod: "official-bulk-csv-reconciliation",
      verificationRelease: report.release,
      sourceArchiveSha256: report.sourceArchiveSha256,
      verificationDate: report.verificationDate,
      description: item.sourceRecord.description,
      dataType: item.sourceRecord.dataType, publicationDate: item.sourceRecord.publicationDate,
      nutrients: item.values, nutrientSources: item.provenance,
      energyAlternatives: { ...item.energyAlternatives },
      portions: item.portions.map(portion => ({ ...portion }))
    }))
  };
}
