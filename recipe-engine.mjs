// Motor local de sustituciones y menú de emergencia. Solo usa el catálogo del perfil.
const num=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))?Number(v):null;
const nutrientKeys=["calories","protein","carbs","fat"];
export function scaleFood(food,grams){
 const portion=num(String(food?.data?.portion||"100").match(/[\d.]+/)?.[0])||100, factor=Number(grams)/portion;
 const values={};for(const k of nutrientKeys)values[k]=num(food?.data?.[k])===null?null:num(food.data[k])*factor;
 const unitCost=num(food?.data?.cost),cost=unitCost===null?null:unitCost*factor;
 return {foodId:food.id,name:food.data?.food||"Alimento",grams:Number(grams),...values,cost};
}
export function compareSubstitution(original,replacement){
 const a=scaleFood(original,Number(original.grams)||100),b=scaleFood(replacement,Number(original.grams)||100);
 const delta={};for(const k of nutrientKeys)delta[k]=a[k]===null||b[k]===null?null:b[k]-a[k];
 return {original:a,replacement:b,delta,complete:nutrientKeys.every(k=>delta[k]!==null),costDelta:a.cost===null||b.cost===null?null:b.cost-a.cost};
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
 const valid=ingredients.filter(x=>Number(x.grams)>0),totals={};for(const k of [...nutrientKeys,"cost"]){const vals=valid.map(x=>num(x[k]));totals[k]=vals.length&&vals.every(v=>v!==null)?vals.reduce((a,b)=>a+b,0):null;}
 return {totals,perServing:Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,v===null?null:v/Math.max(1,Number(servings)||1)])),ingredientCount:valid.length};
}
