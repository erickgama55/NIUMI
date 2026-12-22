import { describeFoodIdentity } from "./food-identity.mjs";

// NIÚMI · Interpretación conservadora de descripciones alimentarias en español.
// Extrae únicamente ingredientes y cantidades expresados de forma explícita.
// No estima gramos, piezas, volúmenes, marcas, recetas ni nutrientes.
const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").replace(/[^a-z0-9\s]/g, " ").trim().replace(/\s+/g, " ");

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

  const beverageMentioned = /\bagua\b/.test(text) && /(maracuya|sabor|bebida|endulzad|azucar|miel)/.test(text);
  let beverage = null;
  if (beverageMentioned) {
    const sweetened = /endulzad|con azucar|azucarada|con miel/.test(text);
    const unsweetened = /sin azucar|sin endulzar|no endulzad/.test(text);
    beverage = {
      type:"flavored-water",
      name:text.includes("maracuya") ? "Agua de maracuyá" : "Agua de sabor",
      volumeMl:null,
      volumeStatus:"unknown",
      sweetening:sweetened && !unsweetened ? "sweetened" : unsweetened ? "unsweetened" : "unknown",
      sweetenerAmount:null,
      sweetenerAmountStatus:"unknown"
    };
    items.push({id:"beverage",name:beverage.name,present:true,quantity:null,unit:null,quantityStatus:"unknown",details:beverage});
  }

  const questions = [];
  for (const item of items) {
    if (item.quantityStatus === "unknown" && item.id !== "beverage") questions.push({item:item.name,field:"quantity",reason:"No se indicó cantidad."});
  }
  if (beverage) {
    questions.push({item:beverage.name,field:"volume",reason:"No se indicó el volumen del vaso o recipiente."});
    if (beverage.sweetening === "sweetened") questions.push({item:beverage.name,field:"sweetenerAmount",reason:"Se indicó que está endulzada, pero no cuánto azúcar o endulzante contiene."});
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
