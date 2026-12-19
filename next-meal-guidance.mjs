// NIÚMI · Recomendación determinista de la siguiente comida basada en registros del día.
// No modifica metas, registros ni planes. Si falta información, no estima el consumo.
import { rankMealOptions, matchMealInventory, remainingTargets } from "./smart-meals.mjs";
const numeric=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value));
const localDay=value=>{const date=value instanceof Date?value:new Date(value);return Number.isNaN(date.getTime())?null:date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");};
const normalize=value=>String(value??"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLocaleLowerCase("es-MX").trim();
export function buildNextMealGuidance({records=[],targets=null,assessment=null,costOverrides={},now=new Date()}={}){
 const current=now instanceof Date?now:new Date(now),today=localDay(current);
 if(!today||!Number.isFinite(current.getTime()))return {status:"invalid_date"};
 const targetCalories=targets?.calories,targetProtein=targets?.protein;
 if(targets?.source!=="confirmed-assessment"||!numeric(targetCalories)||Number(targetCalories)<=0||!numeric(targetProtein)||Number(targetProtein)<=0)return {status:"targets_unconfirmed"};
 const meals=records.filter(record=>record?.kind==="nutricion"&&localDay(record.createdAt)===today&&Date.parse(record.createdAt)<=current.getTime());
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
 const options=rankMealOptions(mealType,remaining,Infinity,"",costOverrides,hard);
 const inventory=records.filter(record=>record?.kind==="inventario"&&record.data?.status==="Disponible").map(record=>record.data?.product||record.data?.name).filter(Boolean);
 const ranked=options.map(meal=>({...meal,stockMatch:matchMealInventory(meal,inventory)})).sort((a,b)=>b.stockMatch.matchedCount-a.stockMatch.matchedCount||a.score-b.score).slice(0,2);
 if(!ranked.length)return {status:"no_options",mealType,consumed,remaining,mealCount:meals.length};
 return {status:"ready",mealType,consumed,remaining,mealCount:meals.length,options:ranked,inventoryAvailable:inventory.length>0};
}
