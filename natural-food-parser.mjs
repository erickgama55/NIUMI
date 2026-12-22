import { describeFoodIdentity } from "./food-identity.mjs";

// NIÚMI · Interpretación conservadora de descripciones alimentarias en español.
// Extrae únicamente ingredientes y cantidades expresados de forma explícita.
// No estima gramos, piezas, volúmenes, marcas, recetas ni nutrientes.
const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").replace(/([0-9])[,.]([0-9])/g, "$1.$2").replace(/[^a-z0-9.\s]/g, " ").trim().replace(/\s+/g, " ");

const NUMBER_WORDS = Object.freeze({un:1,una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10});
const INGREDIENTS = Object.freeze([
  {id:"egg",name:"Huevo",patterns:["huevo","huevos"],unit:"pieza"},
  {id:"sausage",name:"Salchicha",patterns:["salchicha","salchichas"],unit:"pieza"},
  {id:"quesillo",name:"Quesillo",patterns:["quesillo","queso oaxaca"],unit:null},
  {id:"tomato",name:"Jitomate",patterns:["jitomate","jitomates","tomate rojo"],unit:null},
  {id:"oil",name:"Aceite",patterns:["aceite","aceites"],unit:null},
  {id:"butter",name:"Mantequilla",patterns:["mantequilla"],unit:null}
]);

function explicitQuantity(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(new RegExp("(\\b\\d+(?:[.,]\\d+)?|\\bun\\b|\\buna\\b|\\buno\\b|\\bdos\\b|\\btres\\b|\\bcuatro\\b|\\bcinco\\b|\\bseis\\b|\\bsiete\\b|\\bocho\\b|\\bnueve\\b|\\bdiez\\b)\\s+" + pattern + "\\b"));
    if (!match) continue;
    const token = match[1].replace(",", ".");
    return NUMBER_WORDS[token] ?? Number(token);
  }
  return null;
}

export function parseNaturalFoodDescription(description = "") {
  const raw = String(description ?? "").trim();
  const text = normalize(raw);
  if (!text) return {status:"empty",description:raw,items:[],questions:[],nutrition:{status:"unavailable",reason:"No se proporcionó una descripción."}};

  const items = [];
  const add = (ingredient, sourceText) => {
    const quantity = explicitQuantity(text, ingredient.patterns);
    items.push({id:ingredient.id,name:ingredient.name,present:true,quantity,unit:quantity === null ? null : ingredient.unit,quantityStatus:quantity === null ? "unknown" : "explicit",sourceText,identity:describeFoodIdentity(ingredient.id,raw)});
  };
  for (const ingredient of INGREDIENTS) {
    const matched = ingredient.patterns.find(term=>text.includes(term));
    if (matched) add(ingredient,matched);
  }

  const plainWaterMentioned = /\\bagua\\s+natural\\b/.test(text);
  const mineralWaterMentioned = /\\bagua\\s+mineral\\b/.test(text);
  const flavoredWaterMentioned = /\\bagua\\b/.test(text) && /(maracuya|sabor|bebida|endulzad|azucar|miel|jamaica|horchata|limon|stevia|sucralosa|edulcorante)/.test(text);
  const beverageMentioned = plainWaterMentioned || mineralWaterMentioned || flavoredWaterMentioned;
  let beverage = null;
  if (beverageMentioned) {
    const unsweetened = /sin azucar|sin endulzar|no endulzad/.test(text) || plainWaterMentioned || mineralWaterMentioned;
    const sweetened = /endulzad|con azucar|azucarada|azucar|con miel|miel|stevia|sucralosa|edulcorante/.test(text);
    const volumeMatch = text.match(/\\b(\\d+(?:[.,]\\d+)?)\\s*(ml|mililitros|l|litros)\\b/);
    const volumeValue = volumeMatch ? Number(volumeMatch[1].replace(",", ".")) : null;
    const volumeMl = volumeValue === null ? null : /^(l|litros)$/.test(volumeMatch[2]) ? volumeValue * 1000 : volumeValue;
    const sugarMatch = text.match(/\\b(\\d+(?:[.,]\\d+)?)\\s*(g|gramos)\\s*(?:de\\s*)?azucar\\b/);
    const sweetenerAmount = sugarMatch ? Number(sugarMatch[1].replace(",", ".")) : null;
    const sweetenerType = /miel/.test(text) ? "honey" : /edulcorante|stevia|sucralosa/.test(text) ? "non_sugar_sweetener" : sweetened && !unsweetened ? "sugar" : unsweetened ? "none" : "unknown";
    const type = plainWaterMentioned ? "plain-water" : mineralWaterMentioned ? "mineral-water" : "flavored-water";
    const name = plainWaterMentioned ? "Agua natural" : mineralWaterMentioned ? "Agua mineral" : text.includes("maracuya") ? "Agua de maracuyá" : text.includes("jamaica") ? "Agua de jamaica" : text.includes("horchata") ? "Agua de horchata" : "Agua de sabor";
    beverage = {
      type,
      name,
      volumeMl,
      volumeStatus:volumeMl === null ? "unknown" : "explicit",
      sweetening:sweetened && !unsweetened ? "sweetened" : unsweetened ? "unsweetened" : "unknown",
      sweetenerType,
      sweetenerAmount,
      sweetenerAmountUnit:sweetenerAmount === null ? null : "g",
      sweetenerAmountStatus:sweetenerAmount === null ? "unknown" : "explicit",
      nutrition: type !== "flavored-water" || unsweetened
        ? { status:"not_applicable", reason:"No se declaró azúcar ni otro aporte energético." }
        : sweetenerType === "sugar" && sweetenerAmount !== null
          ? { status:"calculated", calories:Number((sweetenerAmount * 4).toFixed(2)), carbs:sweetenerAmount, protein:0, fat:0, basis:"azúcar explícita · 4 kcal/g" }
          : { status:"needs_confirmation", reason:"Se necesita la cantidad exacta y el tipo de endulzante para estimar nutrientes." }
    };
    items.push({id:"beverage",name:beverage.name,present:true,quantity:null,unit:null,quantityStatus:"unknown",details:beverage});
  }

  const questions = [];
  for (const item of items) {
    if (item.quantityStatus === "unknown" && item.id !== "beverage") questions.push({item:item.name,field:"quantity",reason:"No se indicó cantidad."});
  }
  if (beverage) {
    if (beverage.volumeMl === null) questions.push({item:beverage.name,field:"volume",reason:"No se indicó el volumen del vaso o recipiente."});
    if (beverage.sweetening === "sweetened" && beverage.sweetenerAmount === null) questions.push({item:beverage.name,field:"sweetenerAmount",reason:"Se indicó que está endulzada, pero no cuánto azúcar o endulzante contiene."});
  }

  return {
    status:"needs_review",
    description:raw,
    items,
    questions,
    nutrition:{status:"not_calculated",reason:"Faltan cantidades y/o datos nutricionales verificados. No se asignaron valores por defecto."},
    safeguards:{inventedQuantities:false,inventedIngredients:false,assumedServingSizes:false}
  };
}
