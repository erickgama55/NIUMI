// NIÚMI · Semilla nutricional offline curada desde USDA FoodData Central.
// Valores por 100 g de porción comestible. Datos públicos CC0 1.0.
// Solo se incluyen nutrientes expresamente reportados; null significa no informado, nunca cero.
export const USDA_FOUNDATION_RELEASE = "2026-10";
export const USDA_FOUNDATION_ARCHIVE_SHA256 = "c3158a5d1b758f56ef20ec76d93603d2bf872e739d51f5f3079e3ef46181351a";
export const USDA_FOUNDATION_VERIFICATION_DATE = "2026-12-17";
export const USDA_FOUNDATION_FOODS = Object.freeze([
  {
    id:"usda-2710824", fdcId:2710824, name:"Aguacate Hass, pulpa cruda", sourceDescription:"Avocado, Hass, peeled, raw",
    category:"Frutas", aliases:["aguacate hass"],
    state:"Pulpa pelada, cruda", portion:"100 g",
    calories:206.0493, protein:1.8125, carbs:8.3235, fat:20.31,
    fiber:null, sodium:0,
    energyBasis:"Atwater specific factors", energyAlternatives:{atwaterGeneral:223.334},
    recordDate:"2024-10-31"
  },
  {
    id:"usda-2646170", fdcId:2646170, name:"Pechuga de pollo cruda, sin piel ni hueso", sourceDescription:"Chicken, breast, boneless, skinless, raw",
    category:"Carnes y aves", aliases:["pollo pechuga cruda"],
    state:"Cruda, sin piel ni hueso", portion:"100 g",
    calories:112.20227, protein:22.525, carbs:0, fat:1.934,
    fiber:null, sodium:65.75,
    energyBasis:"Atwater specific factors", energyAlternatives:{atwaterGeneral:106.034},
    recordDate:"2023-10-26"
  },
  {
    id:"usda-2647442", fdcId:2647442, name:"Queso fresco sólido (referencia USDA)", sourceDescription:"Cheese, queso fresco, solid",
    category:"Lácteos", aliases:[],
    state:"Sólido", portion:"100 g",
    calories:297.608, protein:18.8848, carbs:2.9572, fat:23.36,
    fiber:null, sodium:626.5,
    energyBasis:"Atwater general factors",
    energyAlternatives:{atwaterSpecific:297.41686},
    recordDate:"2023-10-26"
  },
  {
    id:"usda-2747662", fdcId:2747662, name:"Chile poblano sin semillas, crudo", sourceDescription:"Peppers, poblano, seeded, raw",
    category:"Verduras", aliases:["poblano crudo"],
    state:"Sin semillas, crudo", portion:"100 g",
    calories:27.9906, protein:1.425625, carbs:5.143175, fat:0.1906,
    fiber:2.07, sodium:0,
    energyBasis:"Atwater general factors",
    recordDate:"2025-12-18"
  },
  {
    id:"usda-2710835", fdcId:2710835, name:"Harina de maíz para masa (masa harina)", sourceDescription:"Corn flour, masa harina, white or yellow, dry, raw",
    category:"Cereales y derivados", aliases:["masa harina","harina para tortillas"],
    state:"Harina seca de maíz blanco o amarillo", portion:"100 g",
    calories:366.03011, protein:7.5625, carbs:76.6895, fat:4.34,
    fiber:7.038, sodium:2.733,
    energyBasis:"Atwater specific factors", energyAlternatives:{atwaterGeneral:376.068},
    recordDate:"2024-10-31"
  },
  {
    id:"usda-2710834", fdcId:2710834, name:"Mango Ataulfo, pulpa cruda", sourceDescription:"Mango, Ataulfo, peeled, raw",
    category:"Frutas", aliases:["mango ataulfo"],
    state:"Pelado, sin hueso, crudo", portion:"100 g",
    calories:70.638801, protein:0.6875, carbs:17.3962, fat:0.6813,
    fiber:1.289, sodium:0,
    energyBasis:"Atwater specific factors", energyAlternatives:{atwaterGeneral:78.4665},
    recordDate:"2024-10-31"
  },
  {
    id:"usda-2710826", fdcId:2710826, name:"Granos de maíz dulce amarillo y blanco, crudos", sourceDescription:"Corn, sweet, yellow and white kernels,  fresh, raw",
    category:"Cereales y derivados", aliases:["granos de elote","elote desgranado","maiz dulce en grano"],
    state:"Granos frescos crudos", portion:"100 g",
    calories:72.85765625, protein:2.789375, carbs:14.689625, fat:1.626,
    fiber:2.428, sodium:0,
    energyBasis:"Atwater specific factors", energyAlternatives:{atwaterGeneral:84.55},
    recordDate:"2024-10-31"
  },
  {
    id:"usda-2710817", fdcId:2710817, name:"Plátano macho maduro, crudo", sourceDescription:"Plantains, ripe, raw",
    category:"Frutas", aliases:["platano macho maduro","plátano macho"],
    state:"Maduro, crudo", portion:"100 g",
    calories:122.789661, protein:1.15625, carbs:30.95215, fat:0.8933,
    fiber:2.125, sodium:0,
    energyBasis:"Atwater specific factors", energyAlternatives:{atwaterGeneral:136.4733},
    recordDate:"2024-10-31"
  }
].map(food=>Object.freeze({...food,aliases:Object.freeze(food.aliases)})));

export function searchUsdaFoundationFoods(query="",{category=""}={}){
  const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim().replace(/\s+/g," ");
  const q=normalize(query),c=normalize(category);
  return USDA_FOUNDATION_FOODS.filter(food=>(!c||normalize(food.category)===c)&&(!q||[food.name,food.category,...food.aliases].some(value=>normalize(value).includes(q))))
    .map(food=>({...food,aliases:[...food.aliases]}));
}
export function createUsdaFoodRecord(foodId,{capturedAt=new Date().toISOString().slice(0,10)}={}){
  const food=USDA_FOUNDATION_FOODS.find(item=>item.id===String(foodId));
  if(!food)throw new Error("Alimento USDA no encontrado.");
  return {
    food:food.name,brand:"",state:food.state,portion:food.portion,
    sourceRecordDescription:food.sourceDescription,
    energyAlternatives:{...(food.energyAlternatives??{})},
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
    verificationStatus:"bulk-verified",
    verificationMethod:"official-bulk-csv-reconciliation",
    verificationRelease:USDA_FOUNDATION_RELEASE,
    verificationArchiveSha256:USDA_FOUNDATION_ARCHIVE_SHA256,
    verificationDate:USDA_FOUNDATION_VERIFICATION_DATE,
    verificationNote:"Cotejado contra el CSV oficial USDA Foundation Foods 2026-10 v2, con coincidencia de FDC ID, tipo, descripción, fecha y nutrientes reportados."
  };
}
