// NIÚMI · Búsqueda unificada del índice mexicano y los registros USDA verificados.
// Los vínculos son explícitos: no se fusionan variedades ni preparaciones solo parecidas.
import { MEXICAN_FOOD_CATALOG } from "./mexican-food-catalog.mjs";
import { USDA_FOUNDATION_FOODS } from "./usda-foundation-foods.mjs";

export const FOOD_SEARCH_INDEX_VERSION = "1.0.0";

const normalize = value => String(value ?? "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLocaleLowerCase("es-MX").trim().replace(/\\s+/g, " ");

// Solo coincidencias de identidad suficientemente específicas.
const USDA_LINKS = Object.freeze({
  "pollo-pechuga": "usda-2646170",
  "queso-fresco": "usda-2647442",
  "chile-poblano": "usda-2747662",
  "masa-harina": "usda-2710835",
  "maiz-grano-dulce": "usda-2710826",
  "mango-ataulfo": "usda-2710834",
  "platano-macho-maduro": "usda-2710817"
});

const usdaById = new Map(USDA_FOUNDATION_FOODS.map(food => [food.id, food]));
const linkedCatalogIds = new Set(Object.keys(USDA_LINKS));

function searchableFood(food, catalogFood = null) {
  const aliases = [...new Set([...(food.aliases || []), ...(catalogFood?.aliases || []), ...(catalogFood ? [catalogFood.name] : [])])];
  return {
    ...food,
    id: food.id,
    aliases,
    catalogId: catalogFood?.id || null,
    nutritionAvailable: true,
    nutritionSource: "USDA Foundation Foods",
    verificationStatus: "bulk-verified"
  };
}

const SEARCH_INDEX = Object.freeze([
  ...MEXICAN_FOOD_CATALOG.filter(food => !linkedCatalogIds.has(food.id)).map(food => ({
    id: food.id, name: food.name, category: food.category, aliases: [...food.aliases],
    catalogId: food.id, fdcId: null, nutritionAvailable: false, nutritionSource: null,
    verificationStatus: "pending"
  })),
  ...Object.entries(USDA_LINKS).map(([catalogId, usdaId]) => {
    const catalogFood = MEXICAN_FOOD_CATALOG.find(food => food.id === catalogId);
    const food = usdaById.get(usdaId);
    if (!catalogFood || !food) throw new Error("Vínculo de catálogo USDA inválido: " + catalogId);
    return searchableFood(food, catalogFood);
  }),
  ...USDA_FOUNDATION_FOODS.filter(food => !Object.values(USDA_LINKS).includes(food.id)).map(food => searchableFood(food))
]);

export function searchFoodIndex(query = "", { category = "" } = {}) {
  const q = normalize(query), c = normalize(category);
  return SEARCH_INDEX.filter(food => {
    if (c && normalize(food.category) !== c) return false;
    if (!q) return true;
    return [food.name, food.category, ...(food.aliases || [])].some(value => normalize(value).includes(q));
  }).map(food => ({ ...food, aliases: [...food.aliases] }));
}

export function getFoodIndexEntryById(id) {
  const food = SEARCH_INDEX.find(item => item.id === String(id));
  return food ? { ...food, aliases: [...food.aliases] } : null;
}
