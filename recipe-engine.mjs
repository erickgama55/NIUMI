import { toComparableMass, inventoryAvailability } from "./inventory-units.mjs";
// Motor local de sustituciones y menú de emergencia. Solo usa el catálogo del perfil.
const num=v=>typeof v!=="boolean"&&v!==null&&v!==undefined&&v!==""&&!Array.isArray(v)&&Number.isFinite(Number(v))?Number(v):null;
const nonNegative=v=>{const parsed=num(v);return parsed!==null&&parsed>=0?parsed:null;};
const nutrientKeys=["calories","protein","carbs","fat"];
export function scaleFood(food,grams){
 const portionText=String(food?.data?.portion??"").trim(),portionMatch=portionText.match(/^([\d.]+)\s*(kg|g)?$/i),portionValue=portionMatch?Number(portionMatch[1]):null,portionUnit=(portionMatch?.[2]||"g").toLowerCase(),portion=portionValue!==null&&portionValue>0?(portionUnit==="kg"?portionValue*1000:portionValue):null,factor=portion!==null&&Number(grams)>0?Number(grams)/portion:null;
 const values={};for(const k of nutrientKeys)values[k]=factor===null||nonNegative(food?.data?.[k])===null?null:nonNegative(food.data[k])*factor;
 const unitCost=nonNegative(food?.data?.cost),cost=factor===null||unitCost===null?null:unitCost*factor;
 return {foodId:food.id,name:food.data?.food||"Alimento",grams:Number(grams),...values,cost};
}
export function compareSubstitution(original,replacement){
 const grams=num(original?.grams);
 if(grams===null||grams<=0)throw new Error("Indica una cantidad en gramos verificables antes de comparar la sustitución.");
 const a=scaleFood(original,grams),b=scaleFood(replacement,grams);
 const delta={};for(const k of nutrientKeys)delta[k]=a[k]===null||b[k]===null?null:b[k]-a[k];
 return {original:a,replacement:b,delta,complete:nutrientKeys.every(k=>delta[k]!==null),costDelta:a.cost===null||b.cost===null?null:b.cost-a.cost};
}
/** Suggests measured alternatives that are actually available in the active profile. */
export function suggestRecipeSubstitutions({original,foods=[],inventory=[],grams=0,limit=4}={}){
 const amount=num(grams);if(!original||!(amount>0))return [];
 const base=scaleFood({...original,grams:amount},amount),keys=nutrientKeys;
 const norm=s=>normalizeName(s).replace(/[^a-z0-9 ]/g,""),stock=new Map();
 for(const row of inventory){
  const availability=inventoryAvailability(row);
  if(availability==="unavailable"||availability==="expired")continue;
  const key=norm(row.data?.product);if(!key)continue;
  const entry=stock.get(key)||{grams:0,unknown:false};
  if(availability==="unknown")entry.unknown=true;
  else {const mass=gramsFromStock(row);if(mass===null)entry.unknown=true;else entry.grams+=mass;}
  stock.set(key,entry);
 }
 return foods.filter(f=>f?.id&&f.id!==original.id&&norm(f.data?.food)!==norm(original.data?.food)).map(food=>{
  const available=stock.get(norm(food.data?.food));if(!available||available.unknown||available.grams<amount)return null;
  const replacement=scaleFood({...food,grams:amount},amount);
  if(keys.some(k=>base[k]===null||replacement[k]===null))return null;
  const delta=Object.fromEntries(keys.map(k=>[k,replacement[k]-base[k]]));
  const score=keys.reduce((sum,k)=>sum+Math.abs(delta[k])/Math.max(10,Math.abs(base[k]))*(k==="protein"?1.5:1),0);
  return {foodId:food.id,name:food.data.food,grams:amount,availableGrams:available.grams,original:base,replacement,delta,costDelta:base.cost===null||replacement.cost===null?null:replacement.cost-base.cost,nutrientSimilarity:Math.round(Math.max(0,100-score*25)),score};
 }).filter(Boolean).sort((a,b)=>a.score-b.score).slice(0,Math.max(1,limit));
}

export function buildEmergencyMeals({foods=[],availableIds=[],limit=5}={}){
 const available=new Set(availableIds),stock=foods.filter(f=>available.has(f.id));
 if(!stock.length)return [];
 const groups=[
  {name:"Huevos con tortillas y jitomate",terms:["huevo","tortilla","jitomate|tomate"]},
  {name:"Frijoles con huevo",terms:["frijol","huevo"]},
  {name:"Tacos de frijol con jitomate",terms:["frijol","tortilla","jitomate|tomate"]},
  {name:"Tortilla con huevo y frijoles",terms:["tortilla","huevo","frijol"]},
  {name:"Guiso sencillo de jitomate y huevo",terms:["jitomate|tomate","huevo"]}
 ];
 const normalized=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 return groups.map(g=>{const matched=g.terms.map(term=>stock.find(f=>term.split("|").some(alias=>normalized(f.data?.food).includes(alias)))).filter(Boolean);return {...g,matched,missing:g.terms.filter(term=>!stock.some(f=>term.split("|").some(alias=>normalized(f.data?.food).includes(alias))))}}).filter(g=>g.matched.length>=2&&g.missing.length===0).slice(0,limit).map(g=>({name:g.name,ingredients:g.matched.map(f=>f.data.food),ingredientIds:g.matched.map(f=>f.id),message:"Sugerencia basada únicamente en ingredientes marcados como disponibles."}));
}
export function calculateRecipeTotals(ingredients=[],servings=1){
 const list=Array.isArray(ingredients)?ingredients:[];
 const valid=list.filter(x=>Number(x?.grams)>0),totals={};
 // A partial sum must never be presented as a complete total: ingredients
 // without verifiable grams, or missing/negative nutrient values, mark the
 // result incomplete (and null out that nutrient) instead of being dropped.
 let incomplete=valid.length!==list.length;
 for(const k of [...nutrientKeys,"cost"]){const vals=valid.map(x=>num(x[k]));const usable=vals.length&&vals.every(v=>v!==null&&v>=0);if(!usable)incomplete=true;totals[k]=usable?vals.reduce((a,b)=>a+b,0):null;}
 const servingCount=num(servings)!==null&&num(servings)>0?num(servings):1;
 return {totals,perServing:Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,v===null?null:v/servingCount])),ingredientCount:valid.length,incomplete,complete:!incomplete};
}

const normalizeName=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
function gramsFromStock(row){
 const data=row?.data||{};
 const comparable=toComparableMass({
  quantity:data.quantity,
  unit:data.unit,
  equivalenceValue:data.equivalenceValue,
  equivalenceUnit:data.equivalenceUnit,
  densityGPerMl:data.densityGPerMl
 });
 return comparable.unit==="g"&&comparable.quantity!==null?comparable.quantity:null;
}
export function auditWeeklyInventory({plans=[],recipes=[],inventory=[]}={}){
 const recipeMap=new Map(recipes.map(r=>[r.id,r])),needs=new Map();
 for(const plan of plans){
  const recipe=recipeMap.get(plan.data?.recipeId);if(!recipe)continue;
  const planServings=num(plan.data?.servings),recipeServings=num(recipe.data?.servings);
  const factor=(planServings!==null&&planServings>0?planServings:1)/(recipeServings!==null&&recipeServings>0?recipeServings:1);
  const raw=recipe.data?.ingredients;
  // Text-form ingredients and ingredients without verifiable grams are flagged
  // incomplete instead of being silently dropped from the audit.
  const entries=typeof raw==="string"?raw.split(/[\n;,]+/).map(name=>({name:name.trim(),grams:null}))
   :Array.isArray(raw)?raw.map(ing=>typeof ing==="string"?{name:ing.trim(),grams:null}:ing):[];
  for(const ing of entries){
   const name=String(ing?.name||"").trim(),key=normalizeName(name),grams=num(ing?.grams);
   if(!key)continue;
   const item=needs.get(key)||{name,needed:0,incomplete:false};
   if(grams===null||grams<=0)item.incomplete=true;else item.needed+=grams*factor;
   needs.set(key,item);
  }
 }
 const stockMap=new Map();
 for(const row of inventory){
  // Expired or unavailable stock never counts as available; unknown expiry or
  // unmeasurable quantities mark the row incomplete instead of counting grams.
  const availability=inventoryAvailability(row);
  if(availability==="unavailable"||availability==="expired")continue;
  const key=normalizeName(row.data?.product);if(!key)continue;
  const item=stockMap.get(key)||{available:0,costTotal:0,costQuantity:0,hasUnknownQuantity:false};
  const grams=availability==="unknown"?null:gramsFromStock(row);
  if(grams===null)item.hasUnknownQuantity=true;
  else{
   item.available+=grams;
   const cost=num(row.data?.cost);
   if(cost!==null&&grams>0){item.costTotal+=cost;item.costQuantity+=grams;}
  }
  stockMap.set(key,item);
 }
 return [...needs.entries()].map(([key,need])=>{
  const stock=stockMap.get(key)||{available:0,costTotal:0,costQuantity:0,hasUnknownQuantity:false},missing=Math.max(0,need.needed-stock.available),costPerGram=stock.costQuantity>0?stock.costTotal/stock.costQuantity:null;
  const incomplete=Boolean(need.incomplete||stock.hasUnknownQuantity);
  return {name:need.name,needed:need.needed,available:stock.available,missing,costEstimate:costPerGram===null?null:missing*costPerGram,incomplete,hasUnknownQuantity:Boolean(stock.hasUnknownQuantity),needsRecipeQuantity:Boolean(need.incomplete)};
 }).filter(x=>x.missing>0||x.incomplete);
}

const inventoryMassForProduct=(inventory,productName)=>{
 const key=normalizeName(productName),rows=inventory.filter(row=>normalizeName(row.data?.product)===key&& !["unavailable","expired"].includes(inventoryAvailability(row)));
 let grams=0,hasUnmeasurable=false;
 for(const row of rows){if(inventoryAvailability(row)==="unknown"){hasUnmeasurable=true;continue;}const value=gramsFromStock(row);if(value===null)hasUnmeasurable=true;else grams+=value;}
 return {grams,hasUnmeasurable,rows:rows.length};
};

/**
 * Compares a recipe's ingredient requirements with the active profile's available stock.
 * Ingredient grams are interpreted as the amount for the recipe's base serving count.
 * Unknown piece/package equivalences remain unknown; quantities are never guessed.
 */
export function analyzeRecipeAvailability({recipe,inventory=[],servings=null}={}){
 const rawBase=num(recipe?.data?.servings);
 const baseServings=rawBase!==null&&rawBase>0?rawBase:1;
 const rawRequested=num(servings);
 const validServings=rawRequested!==null&&rawRequested>0?rawRequested:baseServings;
 const factor=validServings/baseServings;
 const rawIngredients=recipe?.data?.ingredients;
 const ingredients=typeof rawIngredients==="string"
  ?rawIngredients.split(/[\n;,]+/).map(name=>({name:name.trim(),grams:null})).filter(x=>x.name)
  :Array.isArray(rawIngredients)?rawIngredients.map(ing=>typeof ing==="string"?{name:ing.trim(),grams:null}:ing):[];
 // Duplicate ingredients are aggregated by normalized name before comparing
 // stock: Pollo 100 g + Pollo 100 g against 150 g stock is not preparable
 // (maxServings 0.75 for a 1-serving base), not two separate 100 g checks.
 // A duplicate without verifiable grams makes the aggregated amount unknown.
 const aggregated=new Map();
 for(const ingredient of ingredients){
  const name=String(ingredient?.name||"").trim(),key=normalizeName(name)||"__sin_nombre__",grams=num(ingredient?.grams);
  const entry=aggregated.get(key)||{name,grams:0,unknown:false};
  if(!name||grams===null||grams<=0)entry.unknown=true;else entry.grams+=grams;
  aggregated.set(key,entry);
 }
 const grouped=[...aggregated.values()];
 const details=grouped.map(ingredient=>{
  const name=ingredient.name,perRecipe=ingredient.unknown?null:ingredient.grams;
  if(!name||perRecipe===null||perRecipe<=0)return {name:name||"Ingrediente sin nombre",required:null,available:null,missing:null,status:"unknown",reason:"recipe_quantity_missing"};
  const required=perRecipe*factor,stock=inventoryMassForProduct(inventory,name);
  const missing=Math.max(0,required-stock.grams);
  const status=stock.grams>=required?"sufficient":stock.hasUnmeasurable?"unknown":"insufficient";
  return {name,required,available:stock.grams,missing:status==="unknown"?null:missing,status,unit:"g",stockRows:stock.rows,reason:status==="unknown"?"inventory_equivalence_required":null};
 });
 const hasUnknown=details.some(item=>item.status==="unknown");
 const hasMissing=details.some(item=>item.status==="insufficient");
 const perServing=grouped.filter(x=>x.name&&!x.unknown&&x.grams>0);
 let maxServings=perServing.length===grouped.length&&perServing.length?Infinity:null;
 if(maxServings!==null)for(const ingredient of perServing){
  const stock=inventoryMassForProduct(inventory,ingredient.name);
  if(stock.hasUnmeasurable){maxServings=null;break;}
  maxServings=Math.min(maxServings,Math.floor((stock.grams/(ingredient.grams/baseServings))*100)/100);
 }
 if(maxServings===Infinity)maxServings=null;
 return {recipeId:recipe?.id||null,recipeName:recipe?.data?.name||recipe?.data?.title||"Receta",baseServings,requestedServings:validServings,ingredients:details,canPrepare:!hasUnknown&&!hasMissing&&details.length>0,maxServings,hasUnknown,hasMissing,inventoryChanged:false};
}
