import { toComparableMass } from "./inventory-units.mjs";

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

const recipeIngredients = recipe => Array.isArray(recipe?.data?.ingredients)
  ? recipe.data.ingredients.map(item => ({
      name: String(item?.name || item?.food || "").trim(),
      grams: n(item?.grams)
    })).filter(item => item.name)
  : [];

const recipeServings = recipe => Math.max(1, n(recipe?.data?.servings) || 1);

export function summarizeMenuInventory(inventory = []) {
  const stock = new Map();
  for (const row of inventory.filter(item => item?.data?.status === "Disponible")) {
    const key = normalizeMenuIngredient(row.data?.product);
    if (!key) continue;
    const current = stock.get(key) || { name: String(row.data.product), grams: 0, hasUnknownQuantity: false, rows: 0, costTotal: 0, costQuantity: 0 };
    const grams = inventoryMass(row);
    if (grams === null) current.hasUnknownQuantity = true;
    else { current.grams += grams; const cost = n(row.data?.cost); if (cost !== null && grams > 0) { current.costTotal += cost; current.costQuantity += grams; } }
    current.rows += 1;
    current.costPerGram = current.costQuantity > 0 ? current.costTotal / current.costQuantity : null;
    stock.set(key, current);
  }
  return stock;
}

export function analyzeWeeklyMenuNeeds({ plans = [], recipes = [], inventory = [] } = {}) {
  const recipeMap = new Map(recipes.map(recipe => [recipe.id, recipe]));
  const needs = new Map();
  for (const plan of plans) {
    const recipe = recipeMap.get(plan.data?.recipeId);
    if (!recipe) continue;
    const servings = Math.max(1, n(plan.data?.servings) || 1);
    const factor = servings / recipeServings(recipe);
    for (const ingredient of recipeIngredients(recipe)) {
      if (!(ingredient.grams > 0)) continue;
      const key = normalizeMenuIngredient(ingredient.name);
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
      status: available.hasUnknownQuantity ? "needs_verification" : missingGrams > 0 ? "missing" : "covered"
    };
  }).sort((a, b) => b.missingGrams - a.missingGrams || a.name.localeCompare(b.name, "es"));
}

const recipeCost = (recipe, stock, servings = 1) => {
  const direct = n(recipe?.data?.cost);
  if (direct !== null) return direct * servings / recipeServings(recipe);
  const ingredients = recipeIngredients(recipe);
  if (!ingredients.length || ingredients.some(item => !(item.grams > 0))) return null;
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

const candidateMetrics = (recipe, stock, servings = 1) => {
  const ingredients = recipeIngredients(recipe);
  const measurable = ingredients.filter(item => item.grams > 0);
  const coverage = measurable.length ? measurable.filter(item => {
    const row = stock.get(normalizeMenuIngredient(item.name));
    return row && !row.hasUnknownQuantity && row.grams >= item.grams * servings / recipeServings(recipe);
  }).length / measurable.length : 0;
  const names = measurable.map(item => normalizeMenuIngredient(item.name));
  return { coverage, ingredientNames: names };
};

/** Creates a draft only. It never saves plans or changes inventory. */
export function generateWeeklyMenu({
  recipes = [], inventory = [], days = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"],
  mealTypes = ["Desayuno", "Comida", "Cena"], servings = 1, budgetPerDay = null,
  targetsPerMeal = {}, preferences = {}
} = {}) {
  const stock = summarizeMenuInventory(inventory);
  const eligible = recipes.filter(recipe => recipe?.id && recipeIngredients(recipe).length && (!preferences.foodPattern || (Array.isArray(recipe.data?.tags) && recipe.data.tags.some(tag => String(tag).toLowerCase() === (preferences.foodPattern === "vegan" ? "vegano" : "vegetariano")))));
  const used = new Set(), ingredientUse = new Map(), draft = [];
  const count = Math.max(1, Math.floor(n(servings) || 1));
  for (const day of days) {
    let dayCost = 0;
    for (const meal of mealTypes) {
      const target = targetsPerMeal[meal] || {};
      const ranked = eligible.map(recipe => {
        const metrics = candidateMetrics(recipe, stock, count);
        const nutrition = recipeNutrition(recipe);
        let score = (1 - metrics.coverage) * 45;
        if (used.has(recipe.id)) score += 28;
        const repeatPenalty = metrics.ingredientNames.reduce((sum, key) => sum + (ingredientUse.get(key) || 0), 0);
        score -= Math.min(12, repeatPenalty * 1.5);
        const scaledCost = recipeCost(recipe, stock, count);
        if (Number.isFinite(budgetPerDay) && scaledCost !== null && scaledCost + dayCost > budgetPerDay) score += (scaledCost + dayCost - budgetPerDay) * 0.8;
        for (const key of ["calories", "protein", "carbs", "fat"]) {
          const goal = n(target[key]), actual = nutrition[key];
          if (goal !== null && actual !== null) score += Math.abs(actual * count - goal) / Math.max(1, goal) * (key === "protein" ? 12 : 5);
        }
        const avoid = (preferences.avoidIngredients || []).map(normalizeMenuIngredient);
        if (metrics.ingredientNames.some(name => avoid.some(term => term && name.includes(term)))) score += 10000;
        return { recipe, metrics, nutrition, cost: scaledCost, score };
      }).sort((a, b) => a.score - b.score);
      const choice = ranked.find(item => item.score < 10000) || ranked[0];
      if (!choice) continue;
      used.add(choice.recipe.id);
      if (choice.cost !== null) dayCost += choice.cost;
      for (const key of choice.metrics.ingredientNames) ingredientUse.set(key, (ingredientUse.get(key) || 0) + 1);
      draft.push({
        id: choice.recipe.id + ":" + draft.length, day, meal, recipeId: choice.recipe.id,
        dish: choice.recipe.data.name || "Receta", servings: count,
        estimatedCost: choice.cost, inventoryCoverage: Math.round(choice.metrics.coverage * 100),
        nutritionPerServing: choice.nutrition
      });
    }
  }
  return { draft, estimatedTotalCost: draft.every(item => item.estimatedCost !== null) ? draft.reduce((sum, item) => sum + item.estimatedCost, 0) : null };
}

/** Aggregates repeated ingredients across all planned meals before comparing stock. */
export function buildWeeklyShoppingList({ plans = [], recipes = [], inventory = [] } = {}) {
  return analyzeWeeklyMenuNeeds({ plans, recipes, inventory }).filter(item => item.missingGrams > 0 || item.hasUnknownQuantity);
}

/** Emergency suggestions require every ingredient quantity to be known and fully covered. */
export function buildEmergencyWeeklyMeals({ recipes = [], inventory = [], servings = 1, limit = 10 } = {}) {
  const stock = summarizeMenuInventory(inventory), count = Math.max(1, Math.floor(n(servings) || 1));
  return recipes.map(recipe => {
    const ingredients = recipeIngredients(recipe);
    if (!ingredients.length || ingredients.some(item => !(item.grams > 0))) return null;
    const factor = count / recipeServings(recipe);
    const checks = ingredients.map(item => {
      const available = stock.get(normalizeMenuIngredient(item.name));
      const required = item.grams * factor;
      return { name: item.name, requiredGrams: required, availableGrams: available?.grams || 0, sufficient: !!available && !available.hasUnknownQuantity && available.grams >= required };
    });
    return checks.every(item => item.sufficient) ? {
      recipeId: recipe.id, name: recipe.data.name || "Receta", servings: count,
      ingredients: checks, message: "Todas las cantidades están verificadas en el inventario disponible."
    } : null;
  }).filter(Boolean).slice(0, Math.max(1, limit));
}
