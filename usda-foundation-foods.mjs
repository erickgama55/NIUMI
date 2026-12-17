// NIÚMI · Semilla nutricional offline curada desde USDA FoodData Central.
// Valores por 100 g de porción comestible. Datos públicos CC0 1.0.
// Solo se incluyen nutrientes expresamente reportados; null significa no informado, nunca cero.
export const USDA_FOUNDATION_RELEASE = "2026-10";
export const USDA_FOUNDATION_FOODS = Object.freeze([
  {
    id:"usda-2710824", fdcId:2710824, name:"Aguacate Hass, pulpa cruda",
    category:"Frutas", aliases:["aguacate hass"],
    state:"Pulpa pelada, cruda", portion:"100 g",
    calories:206, protein:1.81, carbs:8.32, fat:20.3,
    fiber:null, sodium:null,
    energyBasis:"Atwater specific factors",
    recordDate:"2024-10-31"
  },
  {
    id:"usda-2646170", fdcId:2646170, name:"Pechuga de pollo cruda, sin piel ni hueso",
    category:"Carnes y aves", aliases:["pollo pechuga cruda"],
    state:"Cruda, sin piel ni hueso", portion:"100 g",
    calories:112.20227, protein:22.525, carbs:0, fat:1.934,
    fiber:null, sodium:65.75,
    energyBasis:"Atwater specific factors",
    recordDate:"2023-10-26"
  },
  {
    id:"usda-2647442", fdcId:2647442, name:"Queso fresco sólido (referencia USDA)",
    category:"Lácteos", aliases:[],
    state:"Sólido", portion:"100 g",
    calories:298, protein:18.9, carbs:3, fat:23.4,
    fiber:null, sodium:626,
    energyBasis:"USDA reported energy",
    recordDate:"2023-10-26"
  },
  {
    id:"usda-2747662", fdcId:2747662, name:"Chile poblano sin semillas, crudo",
    category:"Verduras", aliases:["poblano crudo"],
    state:"Sin semillas, crudo", portion:"100 g",
    calories:28, protein:1.425625, carbs:5.143175, fat:0.1906,
    fiber:2.07, sodium:0,
    energyBasis:"USDA reported energy",
    recordDate:"2025-12-18"
  }
].map(food=>Object.freeze({...food,aliases:Object.freeze(food.aliases)})));

export function searchUsdaFoundationFoods(query="",{category=""}={}){
  const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim().replace(/\s+/g," ");
  const q=normalize(query),c=normalize(category);
  return USDA_FOUNDATION_FOODS.filter(food=>(!c||normalize(food.category)===c)&&(!q||[food.name,food.category,...food.aliases].some(value=>normalize(value).includes(q))))
    .map(food=>({...food,aliases:[...food.aliases]}));
}
export function createUsdaFoodRecord(foodId,{capturedAt="2026-12-16"}={}){
  const food=USDA_FOUNDATION_FOODS.find(item=>item.id===String(foodId));
  if(!food)throw new Error("Alimento USDA no encontrado.");
  return {
    food:food.name,brand:"",state:food.state,portion:food.portion,
    calories:food.calories,protein:food.protein,carbs:food.carbs,fat:food.fat,
    fiber:food.fiber===null?"":food.fiber,sodium:food.sodium===null?"":food.sodium,
    source:"USDA FoodData Central · Foundation Foods · CC0 1.0",
    sourceType:"official_database",
    sourceReference:"https://fdc.nal.usda.gov/food-details/"+food.fdcId+"/nutrients",
    sourceDate:capturedAt,
    sourceRecordDate:food.recordDate,
    sourceDataset:"Foundation Foods "+USDA_FOUNDATION_RELEASE,
    sourceFoodId:String(food.fdcId),
    nutritionBasis:"per-100g-edible-portion",
    energyBasis:food.energyBasis,
    catalogOrigin:"usda-foundation-foods",
    nutritionStatus:"source-documented",
    verificationStatus:"source-linked-unreconciled",
    verificationNote:"El registro tiene enlace y FDC ID identificados, pero aún no se ha cotejado contra el CSV oficial del release indicado. No tratar como verificación por archivo masivo."
  };
}
