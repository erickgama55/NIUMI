// NIÚMI · Catálogo semilla genérico de alimentos comunes en México.
//
// Propósito: que un perfil nuevo, sin catálogo personal, pueda confirmar
// ingredientes frecuentes (p. ej. el omelette: huevo, salchicha, quesillo y
// jitomate) sin crear fichas a mano con nombre exacto.
//
// Valores: aproximados por 100 g de porción comestible, redondeados a partir
// de referencias genéricas tipo USDA FoodData Central (SR Legacy). NO están
// cotejados contra un registro FDC concreto como la semilla USDA verificada
// (usda-foundation-foods.mjs): son estimaciones genéricas, marcadas como
// tales en cada ficha (`generic: true`, fuente declarada) y editables al
// materializarse como ficha personal. Nunca representan una marca: la
// salchicha semilla no tiene marca y no puede recordarse como identidad
// confirmada mientras la marca siga sin resolverse.
//
// Prioridad: la ficha personal del perfil siempre manda. La semilla solo se
// ofrece como respaldo cuando no hay ninguna ficha personal compatible, y
// nunca se selecciona ni se confirma en automático: la persona la elige
// explícitamente y confirma los gramos.
import { findCompatibleFoodCatalogEntries } from "./food-identity.mjs";

export const SEED_CATALOG_VERSION = "1.0.0";
export const SEED_CATALOG_ORIGIN = "niumi-seed-generic";
export const SEED_SOURCE_LABEL = "Catálogo semilla NIÚMI · valor genérico aproximado por 100 g (referencia tipo USDA SR Legacy, sin cotejo de registro) · editable";

// [id, foodId de identidad (o null), nombre, estado, alias, kcal, proteína, carbs, grasa, fibra, sodio mg]
const SEED_ROWS = [
  // Ingredientes del flujo de lenguaje natural (identidad estricta).
  ["seed-egg-cooked", "egg", "Huevo", "Cocido", ["huevos", "huevo de gallina", "huevo cocido"], 155, 12.6, 1.1, 10.6, 0, 124],
  ["seed-egg-raw", "egg", "Huevo", "Crudo", ["huevos", "huevo de gallina", "huevo crudo"], 143, 12.6, 0.7, 9.5, 0, 142],
  ["seed-egg-standard", "egg", "Huevo (promedio estándar)", "Promedio estándar", ["huevo", "huevos", "huevo entero", "huevo de gallina"], 149, 12.6, 0.9, 10.05, 0, 133],
  ["seed-sausage-turkey", "sausage", "Salchicha de pavo", "Cocido", ["salchicha", "salchichas", "salchicha de pavo"], 196, 13.5, 2.5, 14.5, 0, 850],
  ["seed-sausage-pork", "sausage", "Salchicha de cerdo", "Cocido", ["salchicha", "salchichas", "salchicha de cerdo", "salchicha tipo frankfurt"], 290, 11.0, 3.0, 26.0, 0, 900],
  ["seed-quesillo", "quesillo", "Quesillo / queso Oaxaca", "Empacado", ["quesillo", "queso oaxaca", "quesillo oaxaqueño"], 320, 22.0, 2.5, 24.0, 0, 620],
  ["seed-quesillo-melted", "quesillo", "Quesillo / queso Oaxaca", "Fundido", ["quesillo", "queso oaxaca", "quesillo fundido"], 320, 22.0, 2.5, 24.0, 0, 620],
  ["seed-tomato-raw", "tomato", "Jitomate", "Crudo", ["jitomates", "tomate rojo", "jitomate crudo"], 18, 0.9, 3.9, 0.2, 1.2, 5],
  ["seed-tomato-cooked", "tomato", "Jitomate", "Cocido", ["jitomates", "tomate rojo", "jitomate cocido"], 18, 0.9, 4.0, 0.1, 1.0, 60],
  ["seed-oil", "oil", "Aceite vegetal", "Empacado", ["aceite", "aceites", "aceite vegetal"], 884, 0, 0, 100, 0, 0],
  ["seed-butter", "butter", "Mantequilla", "Empacado", ["mantequilla"], 717, 0.9, 0.1, 81.1, 0, 11],
  // Alimentos comunes mexicanos para sembrar el catálogo personal.
  ["seed-tortilla-maiz", null, "Tortilla de maíz", "Cocido", ["tortilla", "tortillas de maíz"], 218, 5.7, 44.6, 2.9, 6.3, 45],
  ["seed-arroz-blanco-cocido", null, "Arroz blanco cocido", "Cocido", ["arroz", "arroz blanco"], 130, 2.7, 28.2, 0.3, 0.4, 1],
  ["seed-frijol-negro-cocido", null, "Frijol negro cocido", "Cocido", ["frijoles negros", "frijol negro"], 132, 8.9, 23.7, 0.5, 8.7, 1],
  ["seed-lenteja-cocida", null, "Lenteja cocida", "Cocido", ["lentejas"], 116, 9.0, 20.1, 0.4, 7.9, 2],
  ["seed-avena-cruda", null, "Avena cruda", "Crudo", ["avena", "hojuelas de avena"], 389, 16.9, 66.3, 6.9, 10.6, 2],
  ["seed-leche-entera", null, "Leche entera", "Empacado", ["leche"], 61, 3.2, 4.8, 3.3, 0, 43],
  ["seed-yogur-natural", null, "Yogur natural sin azúcar", "Empacado", ["yogurt natural", "yogur natural"], 63, 5.3, 7.0, 1.6, 0, 46],
  ["seed-queso-fresco", null, "Queso fresco", "Empacado", ["queso fresco"], 264, 18.0, 3.0, 20.0, 0, 600],
  ["seed-pechuga-pollo-cocida", null, "Pechuga de pollo cocida", "Cocido", ["pollo", "pechuga de pollo"], 165, 31.0, 0, 3.6, 0, 74],
  ["seed-res-magra-cocida", null, "Carne de res magra cocida", "Cocido", ["res", "bistec de res"], 187, 27.0, 0, 8.0, 0, 65],
  ["seed-aguacate", null, "Aguacate", "Crudo", ["aguacate hass", "palta"], 160, 2.0, 8.5, 14.7, 6.7, 7],
  ["seed-platano", null, "Plátano", "Crudo", ["banana", "plátano tabasco"], 89, 1.1, 22.8, 0.3, 2.6, 1],
  ["seed-manzana", null, "Manzana", "Crudo", ["manzanas"], 52, 0.3, 13.8, 0.2, 2.4, 1],
  ["seed-papaya", null, "Papaya", "Crudo", ["papaya maradol"], 43, 0.5, 10.8, 0.3, 1.7, 8],
  ["seed-nopal-cocido", null, "Nopal cocido", "Cocido", ["nopales"], 16, 1.3, 3.3, 0.1, 2.2, 20],
  ["seed-cebolla-cruda", null, "Cebolla cruda", "Crudo", ["cebolla"], 40, 1.1, 9.3, 0.1, 1.7, 4],
  ["seed-papa-cocida", null, "Papa cocida", "Cocido", ["papa", "patata cocida"], 87, 1.9, 20.1, 0.1, 1.8, 4],
  ["seed-pan-blanco", null, "Pan blanco", "Empacado", ["pan de caja"], 265, 9.0, 49.0, 3.2, 2.7, 490]
];

export const SEED_FOOD_CATALOG = Object.freeze(SEED_ROWS.map(([id, identityFoodId, food, state, aliases, calories, protein, carbs, fat, fiber, sodium]) => Object.freeze({
  id,
  data: Object.freeze({
    food,
    brand: "",
    state,
    portion: "100 g",
    calories, protein, carbs, fat, fiber, sodium,
    aliases: Object.freeze([...aliases]),
    identityFoodId,
    generic: true,
    catalogOrigin: SEED_CATALOG_ORIGIN,
    catalogVersion: SEED_CATALOG_VERSION,
    seedFoodId: id,
    source: SEED_SOURCE_LABEL,
    sourceType: "generic_reference",
    nutritionBasis: "per-100g-edible-portion",
    nutritionStatus: "generic_approximate"
  })
})));

export function isSeedGenericEntry(entry) {
  const data = entry?.data && typeof entry.data === "object" ? entry.data : entry;
  return data?.generic === true && data?.catalogOrigin === SEED_CATALOG_ORIGIN;
}

export function getSeedFoodEntry(seedId) {
  const entry = SEED_FOOD_CATALOG.find(item => item.id === String(seedId));
  return entry ? { id: entry.id, data: { ...entry.data, aliases: [...entry.data.aliases] } } : null;
}

// Respaldo semilla: si el perfil ya tiene ficha personal compatible, manda
// la suya y la semilla no se ofrece. Solo sin personal compatible aparecen
// las fichas genéricas, para elegirlas explícitamente.
export function compatibleCatalogEntriesWithSeedFallback({ foodId, foodName, preparation = "unspecified" } = {}, personalCatalog = []) {
  const personal = findCompatibleFoodCatalogEntries({ foodId, foodName, preparation }, personalCatalog);
  if (personal.length) return personal.map(entry => ({ ...entry, catalogSource: "personal" }));
  return findCompatibleFoodCatalogEntries({ foodId, foodName, preparation }, SEED_FOOD_CATALOG)
    .map(entry => ({ ...entry, catalogSource: "seed-generic" }));
}

// Al confirmar/recordar, la semilla se materializa como ficha personal
// editable del perfil (vía saveRecord en la app). Conserva el origen y la
// fuente genérica; la marca queda vacía: nunca se inventa una marca.
export function createPersonalFoodDataFromSeed(seedId) {
  const entry = getSeedFoodEntry(seedId);
  if (!entry) throw new Error("Alimento semilla no encontrado.");
  const { generic, ...data } = entry.data;
  return {
    ...data,
    brand: "",
    notes: "Ficha creada desde el catálogo semilla genérico de NIÚMI. Valores aproximados por 100 g: edítalos con la etiqueta o fuente de tu producto cuando la tengas."
  };
}

export function searchSeedFoodCatalog(query = "") {
  const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").trim().replace(/\s+/g, " ");
  const q = normalize(query);
  return SEED_FOOD_CATALOG
    .filter(entry => !q || [entry.data.food, ...entry.data.aliases].some(value => normalize(value).includes(q)))
    .map(entry => getSeedFoodEntry(entry.id));
}
