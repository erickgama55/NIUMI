// NIÚMI · Recomendación determinista basada en consumo real y recetas del perfil activo.
import { rankMealOptions, matchMealInventory, remainingTargets } from "./smart-meals.mjs";
const numeric=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value));
const localDay=value=>{const date=value instanceof Date?value:new Date(value);return Number.isNaN(date.getTime())?null:date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");};
const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim();
function personalRecipeOptions(records,remaining,inventory,constraints){
 return records.filter(record=>record?.kind==="recetas"&&record.data&&Number(record.data.servings)>0).flatMap(record=>{
  const data=record.data,servings=Number(data.servings),ingredients=Array.isArray(data.ingredients)?data.ingredients:[];
  if(!ingredients.length||!numeric(data.calories)||!numeric(data.protein))return [];
  const names=ingredients.map(item=>String(item?.name||"").trim()).filter(Boolean);
  if(!names.length)return [];
  const ingredientText=normalize(names.join(" "));
  const blocked=[...(constraints.allergies||[]),...(constraints.intolerances||[]),...(constraints.dislikedFoods||[])].some(term=>term&&ingredientText.includes(normalize(term)));
  if(blocked||constraints.foodPattern==="vegan"||constraints.foodPattern==="vegetarian"||Number.isFinite(constraints.maxCookingMinutes))return [];
  const kcal=Number(data.calories)/servings,protein=Number(data.protein)/servings;
  if(!Number.isFinite(kcal)||!Number.isFinite(protein))return [];
  const cost=numeric(data.cost)?Number(data.cost)/servings:null;
  let score=0;
  if(numeric(remaining.calories))score+=Math.abs(kcal-Number(remaining.calories))/Math.max(1,Number(remaining.calories))*20;
  if(numeric(remaining.protein))score+=Math.abs(protein-Number(remaining.protein))/Math.max(1,Number(remaining.protein))*30-protein/Math.max(1,Number(remaining.protein))*5;
  return [{id:record.id,meal:"Personal",name:String(data.name||"Receta personal"),kcal:Math.round(kcal),protein:Number(protein.toFixed(1)),minutes:numeric(data.minutes)?Number(data.minutes):null,cost:cost===null?null:Number(cost.toFixed(2)),score:Number(score.toFixed(1)),ingredients:names,origin:"personal",stockMatch:matchMealInventory({ingredients:names},inventory)}];
 });
}
export function buildNextMealGuidance({records=[],profileId="owner",targets=null,assessment=null,costOverrides={},now=new Date()}={}){
 const scopedRecords=records.filter(record=>(record?.profileId||"owner")===profileId);
 const current=now instanceof Date?now:new Date(now),today=localDay(current);
 if(!today||!Number.isFinite(current.getTime()))return {status:"invalid_date"};
 const targetCalories=targets?.calories,targetProtein=targets?.protein;
 if(targets?.source!=="confirmed-assessment"||!numeric(targetCalories)||Number(targetCalories)<=0||!numeric(targetProtein)||Number(targetProtein)<=0)return {status:"targets_unconfirmed"};
 const meals=scopedRecords.filter(record=>record?.kind==="nutricion"&&localDay(record.createdAt)===today&&Date.parse(record.createdAt)<=current.getTime());
 if(!meals.length)return {status:"no_meals"};
 const missing=[];for(const key of ["calories","protein"])if(meals.some(record=>!numeric(record.data?.[key])))missing.push(key);
 if(missing.length)return {status:"incomplete_data",missing,mealCount:meals.length};
 const consumed={calories:meals.reduce((sum,record)=>sum+Number(record.data.calories),0),protein:meals.reduce((sum,record)=>sum+Number(record.data.protein),0)};
 const remaining=remainingTargets({calories:Number(targetCalories),protein:Number(targetProtein)},consumed);
 const logged=new Set(meals.map(record=>normalize(record.data?.meal)).filter(Boolean));
 const preferred=current.getHours()<11?["Desayuno","Comida","Cena"]:current.getHours()<16?["Comida","Cena","Desayuno"]:["Cena","Desayuno","Comida"];
 const mealType=preferred.find(type=>!logged.has(normalize(type)));
 if(!mealType)return {status:"all_meals_logged",consumed,remaining,mealCount:meals.length};
 const hard=assessment?.confirmed===true?assessment.evaluation?.hardConstraints||{}:{};
 const inventory=scopedRecords.filter(record=>record?.kind==="inventario"&&record.data?.status==="Disponible").map(record=>record.data?.product||record.data?.name).filter(Boolean);
 const library=rankMealOptions(mealType,remaining,Infinity,"",costOverrides,hard).map(meal=>({...meal,origin:"library",stockMatch:matchMealInventory(meal,inventory)}));
 const personal=personalRecipeOptions(scopedRecords,remaining,inventory,hard);
 const ranked=[...library,...personal].sort((a,b)=>b.stockMatch.matchedCount-a.stockMatch.matchedCount||a.score-b.score).slice(0,2);
 if(!ranked.length)return {status:"no_options",mealType,consumed,remaining,mealCount:meals.length};
 return {status:"ready",mealType,consumed,remaining,mealCount:meals.length,options:ranked,inventoryAvailable:inventory.length>0};
}
