import { inventoryAvailability } from "./inventory-units.mjs";
// NIÚMI · Biblioteca inicial de comidas cotidianas mexicanas.
// Nutrientes y costos son estimaciones orientativas por porción; varían con marcas,
// tamaño real, preparación y precios locales. No sustituye una base analítica validada.
export const SMART_MEALS = [
  {id:"b01",meal:"Desayuno",name:"Huevos a la mexicana con frijoles y tortillas",kcal:430,protein:27,carbs:43,fat:16,cost:18,minutes:12,ingredients:["2 huevos","1/2 taza de frijoles cocidos (90 g)","2 tortillas de maíz","1 jitomate chico","2 cucharadas de cebolla","chile opcional"],steps:"Revuelve los huevos con jitomate y cebolla. Acompaña con frijoles calientes y tortillas.",tags:["económico","alto en proteína","vegetariano"]},
  {id:"b02",meal:"Desayuno",name:"Avena con leche, plátano y yogur natural",kcal:390,protein:20,carbs:61,fat:8,cost:14,minutes:5,ingredients:["1/2 taza de avena (40 g)","1 taza de leche (240 ml)","1/2 plátano","1/2 taza de yogur natural (120 g)"],steps:"Cocina la avena con leche y sirve con plátano y yogur.",tags:["sin cocinar mucho","económico"]},
  {id:"b03",meal:"Desayuno",name:"Quesadillas de panela con pico de gallo",kcal:410,protein:25,carbs:42,fat:15,cost:20,minutes:10,ingredients:["3 tortillas de maíz","90 g de queso panela","1 jitomate","1 cucharada de cilantro","limón al gusto"],steps:"Rellena las tortillas con panela y calienta en comal. Añade jitomate y cilantro.",tags:["rápido","vegetariano"]},
  {id:"b04",meal:"Desayuno",name:"Tostadas de atún con jitomate",kcal:360,protein:30,carbs:38,fat:8,cost:25,minutes:8,ingredients:["1 lata de atún en agua escurrida (130 g)","3 tostadas horneadas","1/2 jitomate","1 taza de repollo","limón al gusto"],steps:"Mezcla el atún con jitomate y limón. Sirve sobre tostadas con repollo.",tags:["alto en proteína","rápido"]},
  {id:"b05",meal:"Desayuno",name:"Molletes sencillos con frijol y queso",kcal:450,protein:23,carbs:58,fat:14,cost:17,minutes:12,ingredients:["1 bolillo chico","1/2 taza de frijoles cocidos","50 g de queso Oaxaca o panela","1 jitomate"],steps:"Parte el bolillo, unta frijoles, agrega queso y calienta hasta fundir. Acompaña con jitomate.",tags:["económico","familiar","vegetariano"]},
  {id:"l01",meal:"Comida",name:"Pollo a la plancha con arroz y calabacitas",kcal:520,protein:42,carbs:55,fat:12,cost:38,minutes:25,ingredients:["140 g de pechuga de pollo","3/4 taza de arroz cocido","1 taza de calabacitas picadas","1 jitomate","1 cucharadita de aceite"],steps:"Asa el pollo. Saltea calabacitas con jitomate y sirve con arroz.",tags:["alto en proteína","comida completa"]},
  {id:"l02",meal:"Comida",name:"Tazón de lentejas con huevo y verduras",kcal:470,protein:27,carbs:62,fat:11,cost:20,minutes:25,ingredients:["3/4 taza de lentejas cocidas (150 g)","2 huevos","1/2 zanahoria","1 jitomate","2 cucharadas de cebolla"],steps:"Cuece las lentejas con verduras. Sirve con dos huevos cocidos o estrellados.",tags:["muy económico","fibra"]},
  {id:"l03",meal:"Comida",name:"Tacos de pollo con frijoles y nopales",kcal:490,protein:39,carbs:48,fat:13,cost:32,minutes:20,ingredients:["120 g de pollo cocido y deshebrado","3 tortillas","1/3 taza de frijoles","1 taza de nopales cocidos","salsa al gusto"],steps:"Deshebra el pollo, calienta los nopales y arma tacos. Acompaña con frijoles.",tags:["alto en proteína","antojito casero"]},
  {id:"l04",meal:"Comida",name:"Atún con papa, verduras y tostadas",kcal:460,protein:32,carbs:58,fat:9,cost:30,minutes:18,ingredients:["1 lata de atún en agua (130 g escurrido)","1 papa mediana (150 g)","1/2 zanahoria","1/4 taza de chícharos","2 tostadas horneadas","limón al gusto"],steps:"Cuece la papa y zanahoria. Mezcla con atún y verduras; acompaña con tostadas.",tags:["práctico","sin carne fresca"]},
  {id:"l05",meal:"Comida",name:"Picadillo de res con verduras y tortillas",kcal:540,protein:34,carbs:48,fat:22,cost:42,minutes:25,ingredients:["120 g de carne molida magra","1/2 papa","1/2 zanahoria","1 jitomate","2 tortillas"],steps:"Cocina la carne con jitomate y verduras picadas. Sirve con tortillas.",tags:["comida casera","rendidor"]},
  {id:"d01",meal:"Cena",name:"Ensalada de pollo con tostadas",kcal:350,protein:35,carbs:31,fat:8,cost:24,minutes:10,ingredients:["110 g de pollo cocido","1 taza de repollo o lechuga","1 jitomate","2 tostadas horneadas","limón al gusto"],steps:"Deshebra el pollo y mezcla con verduras. Acompaña con tostadas.",tags:["ligero","alto en proteína"]},
  {id:"d02",meal:"Cena",name:"Huevos con nopales y frijoles",kcal:370,protein:25,carbs:32,fat:15,cost:16,minutes:12,ingredients:["2 huevos","1 taza de nopales cocidos","1/3 taza de frijoles","1 tortilla","1/2 jitomate"],steps:"Saltea nopales con jitomate, agrega huevos y sirve con frijoles y tortilla.",tags:["económico","rápido"]},
  {id:"d03",meal:"Cena",name:"Quesadillas de champiñones y panela",kcal:390,protein:23,carbs:42,fat:14,cost:20,minutes:12,ingredients:["2 tortillas","70 g de queso panela","1 taza de champiñones rebanados (70 g)","2 cucharadas de cebolla","salsa al gusto"],steps:"Saltea champiñones con cebolla. Rellena tortillas con queso y champiñones.",tags:["vegetariano","rápido"]},
  {id:"d04",meal:"Cena",name:"Sopa de pollo con verduras",kcal:330,protein:31,carbs:29,fat:8,cost:25,minutes:20,ingredients:["100 g de pollo cocido","1/2 zanahoria","1/2 calabacita","1/2 chayote","1 tortilla"],steps:"Hierve las verduras en caldo y agrega pollo deshebrado. Acompaña con tortilla.",tags:["calientito","ligero"]},
  {id:"d05",meal:"Cena",name:"Yogur con avena, fruta y cacahuate",kcal:340,protein:21,carbs:43,fat:10,cost:18,minutes:5,ingredients:["1 taza de yogur natural alto en proteína (200 g)","1/3 taza de avena (30 g)","1/2 manzana o plátano","1 cucharada de cacahuates (10 g)"],steps:"Mezcla todo en un tazón. Ajusta la fruta a lo que tengas disponible.",tags:["sin cocinar","rápido"]}
  ,
  {id:"b06",meal:"Desayuno",name:"Avena con manzana y canela (sin lácteos)",kcal:310,protein:8,carbs:59,fat:6,cost:10,minutes:10,ingredients:["1/2 taza de avena","1 manzana chica","canela","agua"],steps:"Cuece la avena en agua y sirve con manzana picada y canela.",tags:["vegano","económico","sin lácteos"]},
  {id:"l06",meal:"Comida",name:"Tazón de frijoles con arroz y nopales",kcal:480,protein:19,carbs:82,fat:8,cost:19,minutes:20,ingredients:["3/4 taza de frijoles cocidos","1/2 taza de arroz cocido","1 taza de nopales cocidos","jitomate","cilantro"],steps:"Sirve los frijoles y el arroz con nopales, jitomate y cilantro.",tags:["vegano","económico","fibra"]},
  {id:"d06",meal:"Cena",name:"Tostadas de frijol con champiñones",kcal:360,protein:16,carbs:57,fat:8,cost:18,minutes:15,ingredients:["2 tostadas horneadas","1/2 taza de frijoles","1 taza de champiñones","lechuga","salsa"],steps:"Saltea los champiñones, unta frijoles en las tostadas y agrega verduras.",tags:["vegano","rápido","económico"]}
];

const MACROS = ["calories","protein","carbs"];
const asTermList=value=>Array.isArray(value)?value:(typeof value==="string"&&value.trim()?[value]:[]);
export function rankMealOptions(mealType, remaining={}, budgetPerMeal=Infinity, excludedText="", costOverrides={}, constraints={}) {
  const excluded=String(excludedText||"").toLocaleLowerCase("es-MX").split(",").map(x=>x.trim()).filter(Boolean);
  const known=MACROS.some(k=>remaining[k]!==null&&remaining[k]!==undefined&&remaining[k]!==""&&Number.isFinite(Number(remaining[k]))&&Number(remaining[k])>=0);
  const normalize=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX");
  // Word-boundary matching (optional plural s/es), same criterion as
  // weekly-menu-engine: alias «pan» must not match inside «panela».
  const matches=(haystack,term)=>{
    const h=normalize(haystack),t=normalize(term).trim().replace(/\s+/g," ");
    if(!t)return false;
    const escaped=t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/\s+/g,"\\s+");
    return new RegExp("(?:^|[^a-z0-9])"+escaped+"(?:e?s)?(?:$|[^a-z0-9])").test(h);
  };
  const allergenAliases=[
    [["leche","lacteos","lactosa","milk","dairy"],["leche","lactosa","yogur","queso","panela","oaxaca","mantequilla","crema"]],
    [["huevo","huevos","egg"],["huevo","huevos"]],
    [["cacahuate","mani","peanut"],["cacahuate","cacahuates","mani"]],
    [["nuez","nueces","almendra","almendras","avellana","pistache","nuez de la india","tree nut"],["nuez","almendra","avellana","pistache","nuez de la india","cacahuate"]],
    [["pescado","fish"],["atun","pescado"]],
    [["mariscos","camarones","crustaceos","shellfish"],["camaron","mariscos","crustaceos"]],
    [["soya","soja","soy"],["soya","soja"]],
    [["trigo","gluten","wheat"],["trigo","harina de trigo","pan","bolillo"]]
  ];
  const allergyBlocked=(text,term)=>{
    const t=normalize(term);
    const group=allergenAliases.find(([keys])=>keys.some(k=>t===normalize(k)||t.includes(normalize(k))));
    return group?group[1].some(alias=>matches(text,alias)):matches(text,term);
  };
  const pool=SMART_MEALS.filter(m=>{
    if(m.meal!==mealType)return false;
    const text=m.name+" "+m.ingredients.join(" ");
    if(excluded.some(x=>matches(text,x)))return false;
    if([...asTermList(constraints.allergies),...asTermList(constraints.intolerances)].some(x=>allergyBlocked(text,x)))return false;
    if(asTermList(constraints.dislikedFoods).some(x=>matches(text,x)))return false;
    if(Number.isFinite(constraints.maxCookingMinutes)&&m.minutes>constraints.maxCookingMinutes)return false;
    if(constraints.foodPattern==="vegan"&&!m.tags.includes("vegano"))return false;
    if(constraints.foodPattern==="vegetarian"&&!m.tags.some(t=>t==="vegetariano"||t==="vegano"))return false;
    return true;
  });
  const scored=pool.map(m=>{
    let score=0;
    if(known){
      for(const key of MACROS){const r=Number(remaining[key]);if(remaining[key]!==null&&remaining[key]!==undefined&&remaining[key]!==""&&Number.isFinite(r)&&r>=0){const value=key==="calories"?m.kcal:m[key];const diff=value-r;score+=diff>0?Math.min(100,diff/Math.max(1,r)*42):Math.min(45,Math.abs(diff)/Math.max(1,r)*9)}}
      if(Number.isFinite(Number(remaining.protein))&&remaining.protein>0)score-=Math.min(24,m.protein/remaining.protein*12);
    }
    const rawCost=Number(costOverrides?.[m.id]??m.cost);
    const cost=Number.isFinite(rawCost)&&rawCost>=0?rawCost:m.cost;
    if(Number.isFinite(budgetPerMeal)&&cost>budgetPerMeal)score+=(cost-budgetPerMeal)*1.4;
    return {...m,cost,score:Math.round(score*10)/10,withinBudget:!Number.isFinite(budgetPerMeal)||cost<=budgetPerMeal};
  }).sort((a,b)=>a.score-b.score);
  return scored.slice(0,5);
}
export function matchMealInventory(meal, availableIngredients=[]) {
  // Single-escaped combining-mark range: the previous double escape stripped
  // uppercase letters and f/u, so stock «Limón»/«Huevo» never matched.
  const normalize=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX");
  // Preparation adjectives and optional markers are not ingredients: «pollo
  // cocido» must not match «arroz cocido», and «opcional»/«al gusto» tokens
  // never make an ingredient count as present or missing by themselves.
  const ignored=new Set(["taza","cucharada","cucharadita","pieza","piezas","gramos","agua","del","con","opcional","gusto","chico","chica","mediano","mediana","grande",
    "cocido","cocida","asado","asada","hervido","hervida","frito","frita","horneado","horneada","picado","picada","rebanado","rebanada",
    "deshebrado","deshebrada","escurrido","escurrida","estrellado","estrellada","revuelto","revuelta","molido","molida","rallado","rallada",
    "pelado","pelada","lavado","lavada","crudo","cruda","fresco","fresca","natural","caliente","tibio","tibia"]);
  const tokens=s=>normalize(s).split(/[^a-z0-9]+/).map(x=>x.replace(/es$/,"").replace(/s$/,"")).filter(x=>x.length>=4&&!ignored.has(x));
  const stock=(Array.isArray(availableIngredients)?availableIngredients:[]).flatMap(x=>{
    if(typeof x==="string")return x?[x]:[];
    if(!x||typeof x!=="object")return [];
    // Inventory records (or plain product rows) with status/expiry: expired,
    // unavailable or unknown-expiry stock never counts as available.
    const data=x.data&&typeof x.data==="object"?x.data:x;
    if(data.status!==undefined||data.expiry!==undefined||data.quantity!==undefined){
      const availability=inventoryAvailability({createdAt:x.createdAt,data:{status:data.status||"Disponible",expiry:data.expiry,receivedAt:data.receivedAt}});
      if(availability!=="available")return [];
      // Cantidad registrada en cero (o inválida) no es ingrediente presente.
      if(data.quantity!==undefined){
        const qty=typeof data.quantity==="boolean"?NaN:Number(String(data.quantity).replace(",","."));
        if(!Number.isFinite(qty)||qty<=0)return [];
      }
    }
    const name=data.product||data.name||x.product||x.name||"";
    return name?[name]:[];
  });
  const matchedIngredients=[],missingIngredients=[];
  for(const ingredient of meal?.ingredients||[]){
    const needed=tokens(ingredient);
    const found=stock.some(item=>{const have=tokens(item);return needed.some(token=>have.includes(token)||have.some(other=>other.length>=5&&(other.includes(token)||token.includes(other))))});
    (found?matchedIngredients:missingIngredients).push(ingredient);
  }
  const total=(meal?.ingredients||[]).length;
  return {matchedIngredients,missingIngredients,matchedCount:matchedIngredients.length,totalIngredients:total,coverage:total?Math.round(matchedIngredients.length/total*100):0,hasInventory:stock.length>0};
}

export function remainingTargets(target={},consumed={}) {
  const out={};
  for(const key of ["calories","protein","carbs","fat"]){
    const t=Number(target[key]),c=Number(consumed[key]);
    out[key]=typeof target[key]!=="boolean"&&typeof consumed[key]!=="boolean"&&target[key]!==null&&target[key]!==undefined&&target[key]!==""&&consumed[key]!==null&&consumed[key]!==undefined&&consumed[key]!==""&&Number.isFinite(t)&&t>0&&Number.isFinite(c)&&c>=0?Math.max(0,t-c):null;
  }
  return out;
}
