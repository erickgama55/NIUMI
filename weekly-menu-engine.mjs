import { toComparableMass, inventoryAvailability } from "./inventory-units.mjs";
import { resolveFoodQuantityToGrams } from "./food-equivalences.mjs";

const n = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
export const normalizeMenuIngredient = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es-MX").replace(/\s+/g, " ");

const inventoryMass = row => {
  const data = row?.data || {};
  const result = toComparableMass({
    quantity: data.quantity, unit: data.unit,
    equivalenceValue: data.equivalenceValue, equivalenceUnit: data.equivalenceUnit,
    densityGPerMl: data.densityGPerMl
  });
  return result.unit === "g" && result.quantity !== null ? result.quantity : null;
};

const recipeIngredients = (recipe, equivalences = []) => Array.isArray(recipe?.data?.ingredients)
  ? recipe.data.ingredients.map(item => {
      const name = String(item?.name || item?.food || "").trim();
      const storedGrams = n(item?.grams);
      const quantityValue = n(item?.quantityValue);
      const quantityUnit = String(item?.quantityUnit || "").trim().toLocaleLowerCase("es-MX");
      const resolved = storedGrams === null && quantityValue !== null && quantityUnit
        ? resolveFoodQuantityToGrams({ foodName: name, quantity: quantityValue, unit: quantityUnit, equivalences })
        : null;
      const grams = storedGrams !== null ? storedGrams : (resolved?.ok ? resolved.grams : null);
      return {
        ...item, name, grams,
        rawText: String(item?.rawText || item?.quantityLabel || "").trim(),
        quantityLabel: String(item?.quantityLabel || item?.rawText || (grams !== null ? grams + " g" : "Cantidad por verificar")).trim(),
        quantityStatus: resolved?.method === "user-confirmed" ? "user_confirmed_equivalence" : grams !== null ? "verified_mass" : "needs_verification",
        equivalenceId: resolved?.ok ? resolved.equivalenceId : (item?.equivalenceId || null)
      };
    }).filter(item => item.name)
  : [];

const cleanIngredientLabel = raw => String(raw || "")
  .replace(/\([^)]*\)/g, " ")
  .replace(/^\s*(?:\d+\/\d+|\d+(?:[.,]\d+)?)\s*(?:g|gr|kg|ml|l|tazas?|cucharadas?|cucharaditas?|piezas?|pzas?|unidades?|porciones?|porción|rebanadas?|hojas?|dientes?|latas?|bolsas?|pizcas?|puñados?|chorritos?|ramitas?|manojos?|trozos?|pedazos?)?\s*/i, "")
  .replace(/^de\s+/i, "").replace(/\s+/g, " ").trim();

const parseRecipeAmount = token => {
  const value = String(token || "").trim().replace(",", ".");
  if (/^\d+\/\d+$/.test(value)) {
    const [numerator, denominator] = value.split("/").map(Number);
    return denominator > 0 ? numerator / denominator : null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};
const recipeUnitAliases = new Map([
  ["g","g"],["gr","g"],["gramo","g"],["gramos","g"],["kg","kg"],["kilogramo","kg"],["kilogramos","kg"],
  ["pieza","pieza"],["piezas","pieza"],["pza","pieza"],["pzas","pieza"],["unidad","unidad"],["unidades","unidad"],
  ["taza","taza"],["tazas","taza"],["cucharada","cucharada"],["cucharadas","cucharada"],
  ["cucharadita","cucharadita"],["cucharaditas","cucharadita"],["porcion","porcion"],["porción","porcion"],["porciones","porcion"],
  ["rebanada","rebanada"],["rebanadas","rebanada"],["hoja","hoja"],["hojas","hoja"],
  ["diente","diente"],["dientes","diente"],["lata","lata"],["latas","lata"],["bolsa","bolsa"],["bolsas","bolsa"]
]);
const parseRecipeQuantity = (prefix, grams) => {
  if (!prefix) return { quantityValue: grams, quantityUnit: grams === null ? null : "g" };
  const quantityValue = parseRecipeAmount(prefix[1]), remainder = prefix[2].trim();
  const explicit = remainder.match(/^(g|gr|gramos?|kg|kilogramos?|pzas?|piezas?|unidades?|tazas?|cucharadas?|cucharaditas?|porciones?|porción|rebanadas?|hojas?|dientes?|latas?|bolsas?)(?:\s+de)?\s+(.+)$/i);
  if (explicit) {
    const unitToken = explicit[1].toLocaleLowerCase("es-MX");
    const quantityUnit = recipeUnitAliases.get(unitToken) || null;
    return { quantityValue, quantityUnit };
  }
  // A bare count such as "1 manzana" or "2 huevos" is a piece count,
  // not a gram estimate. Unknown measures (pizca, puñado, chorrito...) stay unresolved.
  if (/^(?:pizca|puñado|chorrito|ramita|manojo|trozo|pedazo|chorro)(?:\s|$)/i.test(remainder)) return { quantityValue, quantityUnit: null };
  if (!/\bde\b/i.test(remainder)) return { quantityValue, quantityUnit: "pieza" };
  return { quantityValue, quantityUnit: null };
};

export function buildSmartMealCandidates(meals = []) {
  return meals.map(meal => {
    const ingredients = (meal.ingredients || []).map(raw => {
      const text = String(raw || "").trim();
      const gramsMatch = text.match(/\((\d+(?:[.,]\d+)?)\s*(kg|kilogramos?|g|gr|gramos?)\)/i) || text.match(/(\d+(?:[.,]\d+)?)\s*(kg|kilogramos?|g|gr|gramos?)\b/i);
      const grams = gramsMatch
        ? Number(gramsMatch[1].replace(",", ".")) * (/^k/i.test(gramsMatch[2]) ? 1000 : 1)
        : null;
      const prefix = text.match(/^\s*(\d+(?:\/\d+)?(?:[.,]\d+)?)\s+(.+)$/);
      const parsed = parseRecipeQuantity(prefix, grams);
      const quantityLabel = prefix ? prefix[1] + " " + prefix[2].replace(/\s*\([^)]*\)/g, "").trim() : (grams !== null ? grams + " g" : "Cantidad por verificar");
      return {
        name: cleanIngredientLabel(text), grams, rawText: text, quantityLabel,
        quantityValue: parsed.quantityValue, quantityUnit: parsed.quantityUnit,
        quantityStatus: grams !== null ? "verified_mass" : "needs_verification"
      };
    }).filter(item => item.name);
    return {
      id: "smart:" + meal.id, source: "niumi-library",
      data: { name: meal.name, servings: 1, ingredients, calories: meal.kcal, protein: meal.protein, carbs: meal.carbs, fat: meal.fat, cost: meal.cost, prepMinutes: meal.minutes, tags: meal.tags || [], mealType: meal.meal, steps: meal.steps || "" }
    };
  }).filter(recipe => recipe.data.ingredients.length);
}

const textOfRecipe = recipe => [
  recipe?.data?.name || "",
  ...(recipeIngredients(recipe).map(item => item.name)),
  // Text-form ingredients (personal recipes) must still be visible to allergy checks.
  ...(typeof recipe?.data?.ingredients === "string" ? [recipe.data.ingredients]
    : Array.isArray(recipe?.data?.ingredients) ? recipe.data.ingredients.filter(item => typeof item === "string") : []),
  ...(recipe?.data?.tags || [])
].join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX");

// Word-boundary matching (optional plural s/es): alias «pan» must not match
// inside «panela», and «mani» must not match inside «manzana».
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const containsWord = (text, term) => {
  const t = normalizeMenuIngredient(term);
  if (!t) return false;
  return new RegExp("(?:^|[^a-z0-9])" + escapeRegExp(t).replace(/\s+/g, "\\s+") + "(?:e?s)?(?:$|[^a-z0-9])").test(text);
};

const allergenMatches = (text, term) => {
  const t = normalizeMenuIngredient(term), aliases = {
    leche: ["leche","lactosa","yogur","queso","panela","oaxaca","mantequilla","crema"], milk: ["leche","lactosa","yogur","queso","panela","oaxaca","mantequilla","crema"], dairy: ["leche","lactosa","yogur","queso","panela","oaxaca","mantequilla","crema"],
    lactosa: ["leche","lactosa","yogur","queso","panela","oaxaca","mantequilla","crema"],
    lacteos: ["leche","lactosa","yogur","queso","panela","oaxaca","mantequilla","crema"],
    huevo: ["huevo","huevos"], egg: ["huevo","huevos"],
    cacahuate: ["cacahuate","cacahuates","mani"],
    mani: ["cacahuate","cacahuates","mani"],
    pescado: ["atun","pescado"], fish: ["atun","pescado"],
    mariscos: ["camaron","mariscos","crustaceos"],
    gluten: ["trigo","harina de trigo","pan","bolillo","tostada"],
    trigo: ["trigo","harina de trigo","pan","bolillo","tostada"]
  };
  const key = Object.keys(aliases).find(k => containsWord(t, k) || t === k);
  return key ? aliases[key].some(alias => containsWord(text, alias)) : containsWord(text, t);
};

const recipeAllowed = (recipe, preferences) => {
  const text = textOfRecipe(recipe), tags = (recipe?.data?.tags || []).map(tag => normalizeMenuIngredient(tag));
  const blocked = [...(preferences.allergies || []), ...(preferences.intolerances || [])];
  if (blocked.some(term => allergenMatches(text, term))) return false;
  if ((preferences.dislikedFoods || []).some(term => containsWord(text, term))) return false;
  if ((preferences.avoidIngredients || []).some(term => containsWord(text, term))) return false;
  const minutes = n(recipe?.data?.prepMinutes);
  if (n(preferences.maxCookingMinutes) !== null && minutes !== null && minutes > Number(preferences.maxCookingMinutes)) return false;
  if (preferences.foodPattern === "vegan" && !tags.includes("vegano")) return false;
  if (preferences.foodPattern === "vegetarian" && !tags.some(tag => ["vegetariano","vegetariana","vegano"].includes(tag))) return false;
  return true;
};

const mainProtein = recipe => {
  const text = textOfRecipe(recipe);
  return ["pollo","res","cerdo","atun","pescado","huevo","legumbres","queso"].find(term => containsWord(text, term)) || "otro";
};

const recipeServings = recipe => Math.max(1, n(recipe?.data?.servings) || 1);

export function summarizeMenuInventory(inventory = []) {
  const stock = new Map();
  for (const row of inventory) {
    const availability = inventoryAvailability(row);
    if (availability === "unavailable" || availability === "expired") continue;
    const key = normalizeMenuIngredient(row.data?.product);
    if (!key) continue;
    const current = stock.get(key) || { name: String(row.data.product), grams: 0, hasUnknownQuantity: false, rows: 0, costTotal: 0, costQuantity: 0 };
    if (availability === "unknown") {
      current.hasUnknownQuantity = true;
      current.rows += 1;
      stock.set(key, current);
      continue;
    }
    const grams = inventoryMass(row);
    if (grams === null) current.hasUnknownQuantity = true;
    else { current.grams += grams; const cost = n(row.data?.cost); if (cost !== null && grams > 0) { current.costTotal += cost; current.costQuantity += grams; } }
    current.rows += 1;
    current.costPerGram = current.costQuantity > 0 ? current.costTotal / current.costQuantity : null;
    stock.set(key, current);
  }
  return stock;
}

export function analyzeWeeklyMenuNeeds({ plans = [], recipes = [], inventory = [], equivalences = [] } = {}) {
  const recipeMap = new Map(recipes.map(recipe => [recipe.id, recipe]));
  const needs = new Map();
  for (const plan of plans) {
    // A saved plan is an immutable snapshot: recipe edits must affect future plans only.
    // Legacy plans without a snapshot may still resolve against the current recipe library.
    const recipe = plan.data?.recipeSnapshot
      ? { id: plan.data.recipeId, data: plan.data.recipeSnapshot }
      : (recipeMap.get(plan.data?.recipeId) || null);
    if (!recipe) continue;
    const servings = Math.max(1, n(plan.data?.servings) || 1);
    const factor = servings / recipeServings(recipe);
    // Ingredients stored as free text (personal-recipe textarea snapshots) have
    // no verifiable quantities: flag them instead of returning a reassuring [].
    const rawIngredients = recipe.data?.ingredients;
    const textFragments = typeof rawIngredients === "string"
      ? rawIngredients.split(/[\n;,]+/)
      : Array.isArray(rawIngredients) ? rawIngredients.filter(item => typeof item === "string") : [];
    for (const fragment of textFragments) {
      const name = cleanIngredientLabel(fragment) || String(fragment).trim();
      if (!name) continue;
      const key = normalizeMenuIngredient(name);
      const item = needs.get(key) || { name, neededGrams: 0, plannedMeals: 0, needsRecipeQuantity: true };
      item.needsRecipeQuantity = true;
      needs.set(key, item);
    }
    for (const ingredient of recipeIngredients(recipe, equivalences)) {
      const key = normalizeMenuIngredient(ingredient.name);
      if (!(ingredient.grams > 0)) { const item = needs.get(key) || { name: ingredient.name, neededGrams: 0, plannedMeals: 0, needsRecipeQuantity: true }; item.needsRecipeQuantity = true; needs.set(key, item); continue; }
      const item = needs.get(key) || { name: ingredient.name, neededGrams: 0, plannedMeals: 0 };
      item.neededGrams += ingredient.grams * factor;
      item.plannedMeals += 1;
      needs.set(key, item);
    }
  }
  const stock = summarizeMenuInventory(inventory);
  return [...needs.entries()].map(([key, need]) => {
    const available = stock.get(key) || { grams: 0, hasUnknownQuantity: false };
    const missingGrams = Math.max(0, need.neededGrams - available.grams);
    return {
      ...need, availableGrams: available.grams, missingGrams,
      hasUnknownQuantity: available.hasUnknownQuantity,
      // A known shortfall wins over needs_recipe_quantity (the flag stays set
      // separately) so the missing grams reach the shopping list as "missing".
      // Unknown stock quantity still wins, since the shortfall is not verified.
      status: available.hasUnknownQuantity ? "needs_verification" : missingGrams > 0 ? "missing" : need.needsRecipeQuantity ? "needs_recipe_quantity" : "covered"
    };
  }).sort((a, b) => b.missingGrams - a.missingGrams || a.name.localeCompare(b.name, "es"));
}

const recipeCost = (recipe, stock, servings = 1, equivalences = []) => {
  const direct = n(recipe?.data?.cost);
  if (direct !== null) return direct * servings / recipeServings(recipe);
  const ingredients = recipeIngredients(recipe, equivalences);
  if (!ingredients.length || ingredients.some(item => !(item.grams > 0)) || !recipeAllowed(recipe, {})) return null;
  const factor = servings / recipeServings(recipe);
  const costs = ingredients.map(item => {
    const row = stock.get(normalizeMenuIngredient(item.name));
    return row?.costPerGram === null || row?.costPerGram === undefined ? null : item.grams * factor * row.costPerGram;
  });
  return costs.every(value => value !== null) ? costs.reduce((sum, value) => sum + value, 0) : null;
};

const recipeNutrition = recipe => {
  const servings = recipeServings(recipe);
  return {
    calories: n(recipe?.data?.calories) === null ? null : n(recipe.data.calories) / servings,
    protein: n(recipe?.data?.protein) === null ? null : n(recipe.data.protein) / servings,
    carbs: n(recipe?.data?.carbs) === null ? null : n(recipe.data.carbs) / servings,
    fat: n(recipe?.data?.fat) === null ? null : n(recipe.data.fat) / servings
  };
};

const candidateMetrics = (recipe, stock, servings = 1, equivalences = []) => {
  const ingredients = recipeIngredients(recipe, equivalences);
  const measurable = ingredients.filter(item => item.grams > 0);
  const unknownQuantityCount = ingredients.filter(item => !(item.grams > 0)).length;
  // Duplicate ingredients are aggregated by normalized name before comparing
  // stock: Pollo 100 g + Pollo 100 g needs 200 g, not two separate 100 g checks.
  const requiredByKey = new Map();
  for (const item of measurable) {
    const key = normalizeMenuIngredient(item.name);
    requiredByKey.set(key, (requiredByKey.get(key) || 0) + item.grams);
  }
  const coverage = requiredByKey.size ? [...requiredByKey.entries()].filter(([key, grams]) => {
    const row = stock.get(key);
    return row && !row.hasUnknownQuantity && row.grams >= grams * servings / recipeServings(recipe);
  }).length / requiredByKey.size : 0;
  return { coverage, ingredientNames: [...requiredByKey.keys()], unknownQuantityCount };
};


/** Snapshot of the planned servings; missing nutrition remains null, never zero. */
export function buildPlannedNutritionSnapshot(recipe, plannedServings = 1) {
  const data = recipe?.data || {}, base = Math.max(1, n(data.servings) || 1);
  const count = Math.max(1, n(plannedServings) || 1), factor = count / base;
  return Object.fromEntries(["calories", "protein", "carbs", "fat", "cost"].map(key => {
    const value = n(data[key]);
    return [key, value === null ? null : Number((value * factor).toFixed(2))];
  }));
}

/** Creates a draft only. It never saves plans or changes inventory. */
export function generateWeeklyMenu({
  recipes = [], inventory = [], days = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"],
  mealTypes = ["Desayuno", "Comida", "Cena"], servings = 1, budgetPerDay = null,
  targetsPerMeal = {}, preferences = {}, equivalences = []
} = {}) {
  const stock = summarizeMenuInventory(inventory);
  const eligible = recipes.filter(recipe => recipe?.id && recipeIngredients(recipe, equivalences).length && recipeAllowed(recipe, preferences));
  const used = new Set(), ingredientUse = new Map(), proteinUse = new Map(), draft = [];
  const count = Math.max(1, Math.floor(n(servings) || 1));
  for (const day of days) {
    let dayCost = 0;
    for (const meal of mealTypes) {
      const target = targetsPerMeal[meal] || {};
      const ranked = eligible.filter(recipe => !recipe.data?.mealType || recipe.data.mealType === meal).map(recipe => {
        const metrics = candidateMetrics(recipe, stock, count, equivalences);
        const nutrition = recipeNutrition(recipe);
        let score = (1 - metrics.coverage) * 45 + metrics.unknownQuantityCount * 7;
        if (used.has(recipe.id)) score += 1000;
        const repeatPenalty = metrics.ingredientNames.reduce((sum, key) => sum + (ingredientUse.get(key) || 0), 0);
        score -= Math.min(12, repeatPenalty * 1.5);
        const protein = mainProtein(recipe), proteinRepeats = proteinUse.get(protein) || 0;
        if (protein !== "otro") score += proteinRepeats * 9;
        const scaledCost = recipeCost(recipe, stock, count, equivalences);
        if (Number.isFinite(budgetPerDay) && scaledCost !== null && scaledCost + dayCost > budgetPerDay) score += (scaledCost + dayCost - budgetPerDay) * 0.8;
        for (const key of ["calories", "protein", "carbs", "fat"]) {
          const goal = n(target[key]), actual = nutrition[key];
          if (goal !== null && actual !== null) score += Math.abs(actual * count - goal) / Math.max(1, goal) * (key === "protein" ? 12 : 5);
        }
        
        return { recipe, metrics, nutrition, cost: scaledCost, score };
      }).sort((a, b) => a.score - b.score);
      const choice = ranked.find(item => item.score < 10000) || ranked[0];
      if (!choice) continue;
      used.add(choice.recipe.id);
      const selectedProtein = mainProtein(choice.recipe); proteinUse.set(selectedProtein, (proteinUse.get(selectedProtein) || 0) + 1);
      if (choice.cost !== null) dayCost += choice.cost;
      for (const key of choice.metrics.ingredientNames) ingredientUse.set(key, (ingredientUse.get(key) || 0) + 1);
      draft.push({
        id: choice.recipe.id + ":" + draft.length, day, meal, recipeId: choice.recipe.id,
        dish: choice.recipe.data.name || "Receta", servings: count,
        estimatedCost: choice.cost, inventoryCoverage: Math.round(choice.metrics.coverage * 100),
        nutritionPerServing: choice.nutrition, source: choice.recipe.source || "personal-recipe",
        recipeSnapshot: choice.recipe.data,
        recipeDetails: {
          name: choice.recipe.data.name || "Receta",
          servings: recipeServings(choice.recipe),
          ingredients: recipeIngredients(choice.recipe, equivalences).map(item => ({ name: item.name, grams: item.grams, quantityLabel: item.quantityLabel || item.rawText || (item.grams > 0 ? item.grams + " g" : "Cantidad por verificar"), verified: item.grams > 0, equivalenceId: item.equivalenceId || null })),
          steps: String(choice.recipe.data.steps || choice.recipe.data.instructions || "").trim(),
          prepMinutes: n(choice.recipe.data.prepMinutes),
          nutritionPerServing: choice.nutrition
        },
        quantityVerificationNeeded: choice.metrics.unknownQuantityCount > 0
      });
    }
  }
  return { draft, estimatedTotalCost: draft.every(item => item.estimatedCost !== null) ? draft.reduce((sum, item) => sum + item.estimatedCost, 0) : null };
}

/** Aggregates repeated ingredients across all planned meals before comparing stock. */
export function buildWeeklyShoppingList({ plans = [], recipes = [], inventory = [], equivalences = [] } = {}) {
  return analyzeWeeklyMenuNeeds({ plans, recipes, inventory, equivalences }).filter(item => item.missingGrams > 0 || item.hasUnknownQuantity || item.needsRecipeQuantity);
}

/** Emergency suggestions require every ingredient quantity to be known and fully covered. */
export function buildEmergencyWeeklyMeals({ recipes = [], inventory = [], servings = 1, limit = 10, equivalences = [] } = {}) {
  const stock = summarizeMenuInventory(inventory), count = Math.max(1, Math.floor(n(servings) || 1));
  return recipes.map(recipe => {
    const ingredients = recipeIngredients(recipe, equivalences);
    if (!ingredients.length || ingredients.some(item => !(item.grams > 0))) return null;
    const factor = count / recipeServings(recipe);
    // Aggregate duplicates by normalized name before comparing stock.
    const requiredByKey = new Map();
    for (const item of ingredients) {
      const key = normalizeMenuIngredient(item.name);
      const entry = requiredByKey.get(key) || { name: item.name, grams: 0 };
      entry.grams += item.grams;
      requiredByKey.set(key, entry);
    }
    const checks = [...requiredByKey.entries()].map(([key, item]) => {
      const available = stock.get(key);
      const required = item.grams * factor;
      return { name: item.name, requiredGrams: required, availableGrams: available?.grams || 0, sufficient: !!available && !available.hasUnknownQuantity && available.grams >= required };
    });
    return checks.every(item => item.sufficient) ? {
      recipeId: recipe.id, name: recipe.data.name || "Receta", servings: count,
      ingredients: checks, message: "Todas las cantidades están verificadas en el inventario disponible."
    } : null;
  }).filter(Boolean).slice(0, Math.max(1, limit));
}


/** Prevents duplicate recipe slots within the same profile and week. */
export function filterDuplicateWeeklyPlans(existingRecords = [], candidates = [], profileId = "owner") {
  const scope = String(profileId || "owner");
  const keyOf = record => {
    const data = record?.data || {};
    const week = String(data.weekOf || "").trim();
    const day = normalizeMenuIngredient(data.day);
    const meal = normalizeMenuIngredient(data.meal);
    const recipeId = String(data.recipeId || "").trim();
    if (!week || !day || !meal || !recipeId) return null;
    return [String(record?.profileId || "owner"), week, day, meal, recipeId].join("|");
  };
  const seen = new Set();
  for (const record of existingRecords) {
    if (record?.kind !== "plansemanal" || String(record?.profileId || "owner") !== scope) continue;
    const key = keyOf(record);
    if (key) seen.add(key);
  }
  const accepted = [], duplicates = [];
  for (const candidate of candidates) {
    const record = { ...candidate, profileId: candidate?.profileId || scope };
    const key = keyOf(record);
    if (key && seen.has(key)) { duplicates.push(candidate); continue; }
    if (key) seen.add(key);
    accepted.push(candidate);
  }
  return { accepted, duplicates };
}


/** Updates a pending weekly plan without rewriting its historical recipe snapshot. */
export function updateWeeklyPlanDraft(plan, updates = {}, recipeFallback = null) {
  // Whether a plan has actual consumption is checked by the caller against nutrition records.
  // Legacy flags alone must not lock an otherwise unconsumed plan.
  if (!plan || plan.kind !== "plansemanal") return null;
  const data = plan.data || {};
  const day = String(updates.day ?? data.day ?? "").trim();
  const meal = String(updates.meal ?? data.meal ?? "").trim();
  const servingsValue = Number(updates.servings ?? data.servings ?? 1);
  const allowedDays = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  const allowedMeals = ["Desayuno", "Colación", "Comida", "Cena"];
  if (!allowedDays.includes(day) || !allowedMeals.includes(meal) || !Number.isInteger(servingsValue) || servingsValue < 1 || servingsValue > 30) return null;
  const recipeData = data.recipeSnapshot || recipeFallback?.data || null;
  const recipeSnapshot = data.recipeSnapshot || (recipeData ? { ...recipeData } : null);
  const previousServings = Math.max(1, n(data.servings) || 1);
  const nutritionSnapshot = recipeData
    ? buildPlannedNutritionSnapshot({ data: recipeData }, servingsValue)
    : data.nutritionSnapshot && typeof data.nutritionSnapshot === "object"
      ? Object.fromEntries(["calories", "protein", "carbs", "fat", "cost"].map(key => {
          const value = n(data.nutritionSnapshot[key]);
          return [key, value === null ? null : Number((value * servingsValue / previousServings).toFixed(2))];
        }))
      : (data.nutritionSnapshot || null);
  return { ...plan, data: { ...data, day, meal, servings: servingsValue,
    ...(recipeSnapshot ? { recipeSnapshot } : {}),
    ...(nutritionSnapshot ? { nutritionSnapshot } : {})
  }};
}
