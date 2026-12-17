// NIÚMI · Índice offline de alimentos de uso común en México.
// Este índice organiza nombres y categorías; deliberadamente NO contiene valores nutricionales.
// Cada alimento debe curarse con una fuente nutricional verificable antes de usarse en cálculos.
export const MEXICAN_FOOD_CATALOG_VERSION = "1.2.0";
export const MEXICAN_FOOD_CATALOG = [
  ["maiz-tortilla","Tortilla de maíz","Cereales y derivados",["tortilla","tortilla de maiz"]],
  ["maiz-elote","Elote / maíz dulce","Cereales y derivados",["elote","maiz dulce"]],
  ["maiz-masa","Masa de maíz nixtamalizado","Cereales y derivados",["masa","masa de maiz","nixtamal"]],
  ["masa-harina","Harina de maíz para masa (masa harina)","Cereales y derivados",["masa harina","harina para tortillas"]],
  ["maiz-grano-dulce","Granos de maíz dulce amarillo y blanco","Cereales y derivados",["granos de elote","elote desgranado","maiz dulce en grano"]],
  ["arroz-blanco","Arroz blanco","Cereales y derivados",["arroz"]],
  ["avena","Avena","Cereales y derivados",["avena"]],
  ["frijol-negro","Frijol negro cocido","Leguminosas",["frijol negro","frijoles negros"]],
  ["frijol-bayo","Frijol bayo cocido","Leguminosas",["frijol bayo","frijoles bayos"]],
  ["lenteja","Lenteja cocida","Leguminosas",["lentejas"]],
  ["garbanzo","Garbanzo cocido","Leguminosas",["garbanzo","garbanzos"]],
  ["nopal","Nopal","Verduras",["nopales"]],
  ["jitomate","Jitomate","Verduras",["tomate rojo","jitomates"]],
  ["tomate-verde","Tomate verde","Verduras",["tomatillo"]],
  ["chile-serrano","Chile serrano","Verduras",["serrano"]],
  ["chile-poblano","Chile poblano","Verduras",["poblano"]],
  ["calabacita","Calabacita","Verduras",["calabacitas"]],
  ["chayote","Chayote","Verduras",["chayotes"]],
  ["flor-calabaza","Flor de calabaza","Verduras",["flor de calabacita"]],
  ["quelites","Quelites","Verduras",["quintoniles","verdolagas","pápalo"]],
  ["aguacate","Aguacate","Frutas",["palta"]],
  ["papaya","Papaya","Frutas",[]],
  ["platano","Plátano","Frutas",["banana"]],
  ["mango","Mango","Frutas",[]],
  ["mango-ataulfo","Mango Ataulfo","Frutas",["mango ataulfo"]],
  ["platano-macho-maduro","Plátano macho maduro","Frutas",["platano macho maduro","plátano macho"]],
  ["guayaba","Guayaba","Frutas",[]],
  ["huevo-gallina","Huevo de gallina","Huevo y derivados",["huevo","huevos"]],
  ["pollo-pechuga","Pechuga de pollo","Carnes y aves",["pollo","pechuga"]],
  ["res-magra","Carne de res magra","Carnes y aves",["res","bistec"]],
  ["cerdo-lomo","Lomo de cerdo","Carnes y aves",["cerdo","puerco"]],
  ["queso-fresco","Queso fresco","Lácteos",["queso fresco"]],
  ["quesillo-oaxaca","Quesillo / queso Oaxaca","Lácteos",["quesillo","queso oaxaca","quesillo oaxaqueño"]],
  ["leche-entera","Leche entera","Lácteos",[]],
  ["yogur-natural","Yogur natural sin azúcar","Lácteos",["yogurt natural"]]
].map(([id,name,category,aliases]) => Object.freeze({id,name,category,aliases:Object.freeze(aliases)}));

const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim().replace(/\s+/g," ");

export function searchMexicanFoodCatalog(query = "", { category = "" } = {}) {
  const q = normalize(query), c = normalize(category);
  return MEXICAN_FOOD_CATALOG.filter(food => {
    if (c && normalize(food.category) !== c) return false;
    if (!q) return true;
    return [food.name,food.category,...food.aliases].some(value => normalize(value).includes(q));
  }).map(({id,name,category,aliases}) => ({id,name,category,aliases:[...aliases]}));
}

export function createPersonalFoodDraft(catalogId) {
  const food = MEXICAN_FOOD_CATALOG.find(item => item.id === String(catalogId));
  if (!food) throw new Error("Alimento no encontrado en el índice offline de NIÚMI.");
  return {
    food: food.name, brand: "", state: "", portion: "",
    calories: "", protein: "", carbs: "", fat: "", fiber: "", sodium: "",
    source: "", sourceType: "", sourceReference: "", sourceDate: "",
    catalogOrigin: "niumi-mexican-index",
    catalogVersion: MEXICAN_FOOD_CATALOG_VERSION,
    nutritionStatus: "pending_verification"
  };
}
