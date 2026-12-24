// NIÚMI · Recomendación determinista basada en consumo real y recetas del perfil activo.
import { rankMealOptions, matchMealInventory, remainingTargets } from "./smart-meals.mjs";
import { summarizeDailyNutrition } from "./food-flow-engine.mjs";
import { inventoryAvailability } from "./inventory-units.mjs";
const numeric=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value));
const localDay=value=>{const date=value instanceof Date?value:new Date(value);return Number.isNaN(date.getTime())?null:date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");};
const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim();
function personalRecipeOptions(records,remaining,inventory,constraints){
 return records.filter(record=>record?.kind==="recetas"&&record.data&&Number(record.data.servings)>0).flatMap(record=>{
  const data=record.data,servings=Number(data.servings),ingredients=Array.isArray(data.ingredients)?data.ingredients:[];
  if(!ingredients.length||!numeric(data.calories)||!numeric(data.protein))return [];
  const names=ingredients.map(item=>String(item?.name||"").trim()).filter(Boolean);
  if(!names.length)return [];
  const ingredientText=" "+normalize(names.join(" "))+" ";
  // Límites de palabra: «pan» no bloquea queso panela; el término completo sí.
  const termMatches=term=>{const t=normalize(term);return t&&new RegExp("(^|[^a-z0-9])"+t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(e?s)?([^a-z0-9]|$)").test(ingredientText);};
  const asTermList=value=>Array.isArray(value)?value:(typeof value==="string"&&value.trim()?[value]:[]);
  const blocked=[...asTermList(constraints.allergies),...asTermList(constraints.intolerances),...asTermList(constraints.dislikedFoods)].some(termMatches);
  const tags=[...(Array.isArray(data.tags)?data.tags:[]),data.diet||"",data.foodPattern||""].map(normalize);
  const patternOk=!constraints.foodPattern||constraints.foodPattern==="omnivore"||tags.some(tag=>tag.includes(normalize(constraints.foodPattern))||(constraints.foodPattern==="vegan"&&tag.includes("vegan"))||(constraints.foodPattern==="vegetarian"&&(tag.includes("vegetarian")||tag.includes("vegan"))));
  const minutes=numeric(data.prepMinutes)?Number(data.prepMinutes):numeric(data.minutes)?Number(data.minutes):null;
  const timeOk=!Number.isFinite(constraints.maxCookingMinutes)||(minutes!==null&&minutes<=constraints.maxCookingMinutes);
  if(blocked||!patternOk||!timeOk)return [];
  const kcal=Number(data.calories)/servings,protein=Number(data.protein)/servings;
  if(!Number.isFinite(kcal)||!Number.isFinite(protein)||kcal<0||protein<0)return [];
  const cost=numeric(data.cost)&&Number(data.cost)>=0?Number(data.cost)/servings:null;
  let score=0;
  if(numeric(remaining.calories))score+=Math.abs(kcal-Number(remaining.calories))/Math.max(1,Number(remaining.calories))*20;
  if(numeric(remaining.protein))score+=Math.abs(protein-Number(remaining.protein))/Math.max(1,Number(remaining.protein))*30-protein/Math.max(1,Number(remaining.protein))*5;
  return [{id:record.id,meal:"Personal",name:String(data.name||"Receta personal"),kcal:Math.round(kcal),protein:Number(protein.toFixed(1)),minutes,cost:cost===null?null:Number(cost.toFixed(2)),score:Number(score.toFixed(1)),ingredients:names,origin:"personal",stockMatch:matchMealInventory({ingredients:names},inventory)}];
 });
}
export function buildNextMealGuidance({records=[],profileId="owner",targets=null,assessment=null,costOverrides={},now=new Date()}={}){
 const scopedRecords=records.filter(record=>(record?.profileId||"owner")===profileId);
 const current=now instanceof Date?now:new Date(now),today=localDay(current);
 if(!today||!Number.isFinite(current.getTime()))return {status:"invalid_date"};
 const targetCalories=targets?.calories,targetProtein=targets?.protein;
 // Una meta confirmada pero stale/no usable (la evaluación cambió) no da
 // ready: además de la fuente se exige usable y status no stale.
 const targetStale=targets?.status==="stale"||targets?.usable===false;
 if(targets?.source!=="confirmed-assessment"||targetStale||!numeric(targetCalories)||Number(targetCalories)<=0||!numeric(targetProtein)||Number(targetProtein)<=0)return {status:"targets_unconfirmed"};
 const daily=summarizeDailyNutrition(scopedRecords,{profileId,now:current}),meals=daily.meals;
 // La proyección de bebida endulzada aporta nutrientes estimados, pero no
 // es una comida registrada.
 const mealCount=meals.filter(record=>record.source!=="hydration-sugar-estimate").length;
 const estimatedEntries=Math.max(daily.totals.calories?.estimated||0,daily.totals.protein?.estimated||0);
 if(!mealCount)return {status:"no_meals",mealCount,estimatedEntries};
 // Estimado no es faltante: solo bloquea que falte el dato (missing>0 o sin
 // datos); una bebida endulzada con estimación completa no bloquea.
 const missing=["calories","protein"].filter(key=>!daily.totals[key]||daily.totals[key].missing>0);
 if(missing.length)return {status:"incomplete_data",missing,mealCount,estimatedEntries};
 const consumed={calories:daily.totals.calories.value,protein:daily.totals.protein.value};
 const remaining=remainingTargets({calories:Number(targetCalories),protein:Number(targetProtein)},consumed);
 const logged=new Set(meals.map(record=>normalize(record.data?.meal)).filter(Boolean));
 const preferred=current.getHours()<11?["Desayuno","Comida","Cena"]:current.getHours()<16?["Comida","Cena","Desayuno"]:["Cena","Desayuno","Comida"];
 const mealType=preferred.find(type=>!logged.has(normalize(type)));
 if(!mealType)return {status:"all_meals_logged",consumed,remaining,mealCount,estimatedEntries};
 const hard=assessment?.confirmed===true?assessment.evaluation?.hardConstraints||{}:{};
 // Registros completos: matchMealInventory excluye caducado/no disponible.
 const inventory=scopedRecords.filter(record=>record?.kind==="inventario"&&record.data);
 const library=rankMealOptions(mealType,remaining,Infinity,"",costOverrides,hard).map(meal=>({...meal,origin:"library",stockMatch:matchMealInventory(meal,inventory)}));
 const personal=personalRecipeOptions(scopedRecords,remaining,inventory,hard);
 const ranked=[...library,...personal].sort((a,b)=>b.stockMatch.matchedCount-a.stockMatch.matchedCount||a.score-b.score).slice(0,2);
 if(!ranked.length)return {status:"no_options",mealType,consumed,remaining,mealCount,estimatedEntries};
 return {status:"ready",mealType,consumed,remaining,mealCount,estimatedEntries,options:ranked,inventoryAvailable:inventory.some(record=>inventoryAvailability(record,current)==="available"&&(record.data.quantity===undefined||(Number.isFinite(Number(String(record.data.quantity).replace(",",".")))&&Number(String(record.data.quantity).replace(",","."))>0)))};
}
