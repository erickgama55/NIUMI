import { describeFoodIdentity } from "./food-identity.mjs";

// NIÚMI · Interpretación conservadora de descripciones alimentarias en español.
// Extrae únicamente ingredientes y cantidades expresados de forma explícita,
// siempre dentro del segmento del propio ingrediente: una cantidad de otro
// ingrediente nunca se reutiliza, los ingredientes negados («sin… ni…») se
// excluyen y lo no reconocido se devuelve visible en `unrecognized` en vez de
// omitirse en silencio. No estima gramos ni nutrientes; la cantidad en
// medida casera («2 rebanadas de jitomate», «una salchicha») se conserva
// como cantidad+unidad para que household-measures la convierta a gramos
// aproximados declarados, sin pedir gramos cuando ya hay cantidad.
const normalize = value => String(value ?? "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("es-MX")
  .replace(/([0-9]),([0-9])/g, "$1.$2")
  .replace(/-(\d)/g, " menos $1")
  .replace(/[^a-z0-9./:;,\s]/g, " ")
  .trim().replace(/\s+/g, " ");

const NUMBER_WORDS = Object.freeze({ un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 });
const NUMBER_TOKEN = String.raw`(?:\d+(?:\.\d+)?|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)`;
const INGREDIENTS = Object.freeze([
  { id: "egg", name: "Huevo", patterns: ["huevos", "huevo"], unit: "pieza" },
  { id: "sausage", name: "Salchicha", patterns: ["salchichas", "salchicha"], unit: "pieza" },
  { id: "quesillo", name: "Quesillo", patterns: ["queso oaxaca", "quesillo"], unit: null },
  { id: "tomato", name: "Jitomate", patterns: ["tomate rojo", "jitomates", "jitomate"], unit: null },
  { id: "oil", name: "Aceite", patterns: ["aceites", "aceite"], unit: null },
  { id: "butter", name: "Mantequilla", patterns: ["mantequilla"], unit: null },
  { id: "pozole", name: "Pozole", patterns: ["pozole"], unit: null },
  { id: "tostada", name: "Tostada", patterns: ["tostadas", "tostada"], unit: "pieza" },
  { id: "radish", name: "Rábano", patterns: ["rabanos", "rábanos", "rabano", "rábano"], unit: null },
  { id: "cream", name: "Crema", patterns: ["crema"], unit: null },
  { id: "avocado", name: "Aguacate", patterns: ["aguacates", "aguacate"], unit: null }
]);
const PREPARATION_WORDS = "revueltos?|revueltas?|fritos?|fritas?|cocidos?|cocidas?|hervidos?|hervidas?|asados?|asadas?|dorados?|doradas?|derretidos?|derretidas?|fundidos?|fundidas?|crudos?|crudas?|frescos?|frescas?|picados?|picadas?|estrellados?|pochados?";

const tokenValue = token => NUMBER_WORDS[token] ?? Number(token);
const round = value => Number(value.toFixed(4));

// «Mantequilla de maní/cacahuate/almendra…» no es mantequilla: es otro
// alimento (queda como no reconocido, visible, hasta que exista su ficha).
const isNutButter = (text, end) => /^\s+de\s+(mani|cacahuate|almendra|avellana|nuez)\b/.test(text.slice(end));

function findOccurrences(text) {
  const occurrences = [];
  for (const ingredient of INGREDIENTS) {
    for (const pattern of ingredient.patterns) {
      const regex = new RegExp(String.raw`\b${pattern}\b`, "g");
      let match;
      while ((match = regex.exec(text)) !== null) {
        const start = match.index, end = start + pattern.length;
        if (ingredient.id === "butter" && isNutButter(text, end)) continue;
        if (occurrences.some(item => start >= item.start && start < item.end)) continue;
        occurrences.push({ ingredient, pattern, start, end });
      }
    }
  }
  return occurrences.sort((a, b) => a.start - b.start);
}

// Negación: «sin salchicha ni quesillo, de dos huevos…». El alcance de «sin»
// termina en la coma/punto o en un conector positivo («pero con…»).
function isNegated(text, start) {
  const clauseStart = Math.max(text.lastIndexOf(",", start - 1), text.lastIndexOf(";", start - 1), text.lastIndexOf(".", start - 1)) + 1;
  const prefix = text.slice(clauseStart, start);
  const negation = prefix.match(/\b(sin|no lleva|no tiene|no quiero|no)\b([^,;.]*)$/);
  if (!negation) return false;
  if (/\bcon\b/.test(negation[2]) && !/\bni\s*$/.test(prefix)) {
    const afterCon = negation[2].split(/\bcon\b/).pop();
    if (!/\b(sin|ni)\b/.test(afterCon)) return false;
  }
  return true;
}

function segmentBounds(text, occurrence, occurrences) {
  let start = Math.max(text.lastIndexOf(",", occurrence.start - 1), text.lastIndexOf(";", occurrence.start - 1), text.lastIndexOf(".", occurrence.start - 1)) + 1;
  let end = text.length;
  for (const separator of [",", ";", "."]) {
    const index = text.indexOf(separator, occurrence.end);
    if (index !== -1) end = Math.min(end, index);
  }
  for (const other of occurrences) {
    if (other === occurrence) continue;
    if (other.end <= occurrence.start) start = Math.max(start, other.end);
    if (other.start >= occurrence.end) end = Math.min(end, other.start);
  }
  return { start, end };
}

// Cantidad solo si está pegada al ingrediente dentro de su segmento.
function explicitQuantity(text, occurrence, occurrences) {
  const { start, end } = segmentBounds(text, occurrence, occurrences);
  const before = text.slice(start, occurrence.start);
  const after = text.slice(occurrence.end, end);
  let quantity = null, unit = null, grams = null, ambiguous = null;
  if (/\bmenos\s+[\d.]+\s*(?:kg|kilos?|g|gramos|piezas?|rebanadas?|cucharadas?|cucharaditas?|tazas?)?\s+(?:de\s+)?$/.test(before)
    || /^\s*(?::|=|x|por)?\s*menos\s+[\d.]+\b/.test(after)) {
    return { quantity: null, unit: null, grams: null, ambiguous: "cantidad negativa" };
  }

  const gramsBefore = before.match(/(\d+(?:\.\d+)?)\s*(kg|kilos?|g|gramos)\s+(?:de\s+)?$/)
    || before.match(/\b(medio|media|cuarto)\s+(kilo|kg)\s+(?:de\s+)?$/);
  if (gramsBefore) {
    const value = gramsBefore[1] === "medio" || gramsBefore[1] === "media" ? 0.5
      : gramsBefore[1] === "cuarto" ? 0.25 : Number(gramsBefore[1]);
    grams = round(/^(kg|kilo)/.test(gramsBefore[2]) ? value * 1000 : value);
  }
  const gramsAfter = after.match(new RegExp(String.raw`^\s*(?:(?:${PREPARATION_WORDS})\s+)?(?:de\s+)?(\d+(?:\.\d+)?)\s*(kg|kilos?|g|gramos)\b`));
  if (grams === null && gramsAfter) {
    grams = round(/^(kg|kilo)/.test(gramsAfter[2]) ? Number(gramsAfter[1]) * 1000 : Number(gramsAfter[1]));
  }

  // Medidas coloquiales de plato/puño: conservar la unidad declarada sin convertirla a gramos.
  if (grams === null) {
    const colloquial = before.match(new RegExp(String.raw`\b(${NUMBER_TOKEN})\s+(plato(?:\s+hondo)?|puno)\s+(?:de\s+)?import { describeFoodIdentity } from "./food-identity.mjs";

// NIÚMI · Interpretación conservadora de descripciones alimentarias en español.
// Extrae únicamente ingredientes y cantidades expresados de forma explícita,
// siempre dentro del segmento del propio ingrediente: una cantidad de otro
// ingrediente nunca se reutiliza, los ingredientes negados («sin… ni…») se
// excluyen y lo no reconocido se devuelve visible en `unrecognized` en vez de
// omitirse en silencio. No estima gramos ni nutrientes; la cantidad en
// medida casera («2 rebanadas de jitomate», «una salchicha») se conserva
// como cantidad+unidad para que household-measures la convierta a gramos
// aproximados declarados, sin pedir gramos cuando ya hay cantidad.
const normalize = value => String(value ?? "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("es-MX")
  .replace(/([0-9]),([0-9])/g, "$1.$2")
  .replace(/-(\d)/g, " menos $1")
  .replace(/[^a-z0-9./:;,\s]/g, " ")
  .trim().replace(/\s+/g, " ");

const NUMBER_WORDS = Object.freeze({ un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 });
const NUMBER_TOKEN = String.raw`(?:\d+(?:\.\d+)?|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)`;
const INGREDIENTS = Object.freeze([
  { id: "egg", name: "Huevo", patterns: ["huevos", "huevo"], unit: "pieza" },
  { id: "sausage", name: "Salchicha", patterns: ["salchichas", "salchicha"], unit: "pieza" },
  { id: "quesillo", name: "Quesillo", patterns: ["queso oaxaca", "quesillo"], unit: null },
  { id: "tomato", name: "Jitomate", patterns: ["tomate rojo", "jitomates", "jitomate"], unit: null },
  { id: "oil", name: "Aceite", patterns: ["aceites", "aceite"], unit: null },
  { id: "butter", name: "Mantequilla", patterns: ["mantequilla"], unit: null },
  { id: "pozole", name: "Pozole", patterns: ["pozole"], unit: null },
  { id: "tostada", name: "Tostada", patterns: ["tostadas", "tostada"], unit: "pieza" },
  { id: "radish", name: "Rábano", patterns: ["rabanos", "rábanos", "rabano", "rábano"], unit: null },
  { id: "cream", name: "Crema", patterns: ["crema"], unit: null },
  { id: "avocado", name: "Aguacate", patterns: ["aguacates", "aguacate"], unit: null }
]);
const PREPARATION_WORDS = "revueltos?|revueltas?|fritos?|fritas?|cocidos?|cocidas?|hervidos?|hervidas?|asados?|asadas?|dorados?|doradas?|derretidos?|derretidas?|fundidos?|fundidas?|crudos?|crudas?|frescos?|frescas?|picados?|picadas?|estrellados?|pochados?";

const tokenValue = token => NUMBER_WORDS[token] ?? Number(token);
const round = value => Number(value.toFixed(4));

// «Mantequilla de maní/cacahuate/almendra…» no es mantequilla: es otro
// alimento (queda como no reconocido, visible, hasta que exista su ficha).
const isNutButter = (text, end) => /^\s+de\s+(mani|cacahuate|almendra|avellana|nuez)\b/.test(text.slice(end));

function findOccurrences(text) {
  const occurrences = [];
  for (const ingredient of INGREDIENTS) {
    for (const pattern of ingredient.patterns) {
      const regex = new RegExp(String.raw`\b${pattern}\b`, "g");
      let match;
      while ((match = regex.exec(text)) !== null) {
        const start = match.index, end = start + pattern.length;
        if (ingredient.id === "butter" && isNutButter(text, end)) continue;
        if (occurrences.some(item => start >= item.start && start < item.end)) continue;
        occurrences.push({ ingredient, pattern, start, end });
      }
    }
  }
  return occurrences.sort((a, b) => a.start - b.start);
}

// Negación: «sin salchicha ni quesillo, de dos huevos…». El alcance de «sin»
// termina en la coma/punto o en un conector positivo («pero con…»).
function isNegated(text, start) {
  const clauseStart = Math.max(text.lastIndexOf(",", start - 1), text.lastIndexOf(";", start - 1), text.lastIndexOf(".", start - 1)) + 1;
  const prefix = text.slice(clauseStart, start);
  const negation = prefix.match(/\b(sin|no lleva|no tiene|no quiero|no)\b([^,;.]*)$/);
  if (!negation) return false;
  if (/\bcon\b/.test(negation[2]) && !/\bni\s*$/.test(prefix)) {
    const afterCon = negation[2].split(/\bcon\b/).pop();
    if (!/\b(sin|ni)\b/.test(afterCon)) return false;
  }
  return true;
}

function segmentBounds(text, occurrence, occurrences) {
  let start = Math.max(text.lastIndexOf(",", occurrence.start - 1), text.lastIndexOf(";", occurrence.start - 1), text.lastIndexOf(".", occurrence.start - 1)) + 1;
  let end = text.length;
  for (const separator of [",", ";", "."]) {
    const index = text.indexOf(separator, occurrence.end);
    if (index !== -1) end = Math.min(end, index);
  }
  for (const other of occurrences) {
    if (other === occurrence) continue;
    if (other.end <= occurrence.start) start = Math.max(start, other.end);
    if (other.start >= occurrence.end) end = Math.min(end, other.start);
  }
  return { start, end };
}

// Cantidad solo si está pegada al ingrediente dentro de su segmento.
function explicitQuantity(text, occurrence, occurrences) {
  const { start, end } = segmentBounds(text, occurrence, occurrences);
  const before = text.slice(start, occurrence.start);
  const after = text.slice(occurrence.end, end);
  let quantity = null, unit = null, grams = null, ambiguous = null;
  if (/\bmenos\s+[\d.]+\s*(?:kg|kilos?|g|gramos|piezas?|rebanadas?|cucharadas?|cucharaditas?|tazas?)?\s+(?:de\s+)?$/.test(before)
    || /^\s*(?::|=|x|por)?\s*menos\s+[\d.]+\b/.test(after)) {
    return { quantity: null, unit: null, grams: null, ambiguous: "cantidad negativa" };
  }

  const gramsBefore = before.match(/(\d+(?:\.\d+)?)\s*(kg|kilos?|g|gramos)\s+(?:de\s+)?$/)
    || before.match(/\b(medio|media|cuarto)\s+(kilo|kg)\s+(?:de\s+)?$/);
  if (gramsBefore) {
    const value = gramsBefore[1] === "medio" || gramsBefore[1] === "media" ? 0.5
      : gramsBefore[1] === "cuarto" ? 0.25 : Number(gramsBefore[1]);
    grams = round(/^(kg|kilo)/.test(gramsBefore[2]) ? value * 1000 : value);
  }
  const gramsAfter = after.match(new RegExp(String.raw`^\s*(?:(?:${PREPARATION_WORDS})\s+)?(?:de\s+)?(\d+(?:\.\d+)?)\s*(kg|kilos?|g|gramos)\b`));
  if (grams === null && gramsAfter) {
    grams = round(/^(kg|kilo)/.test(gramsAfter[2]) ? Number(gramsAfter[1]) * 1000 : Number(gramsAfter[1]));
  }

  // Medidas coloquiales de plato/puño: conservar la unidad declarada sin convertirla a gramos.
  if (grams === null) {
    ));
    if (colloquial) return { quantity: tokenValue(colloquial[1]), unit: colloquial[2] === "puno" ? "puño" : colloquial[2], grams: null, ambiguous: null };
  }

  // Medida casera explícita pegada al ingrediente: «2 rebanadas de
  // jitomate», «media cucharada de aceite», «1 pieza de salchicha»,
  // «jitomate: 2 rebanadas». Los gramos explícitos siguen mandando: si ya
  // hay gramos, la medida casera no los sustituye.
  if (grams === null) {
    const householdPattern = String.raw`(?:\b(\d+)\s+(\d+)\s*/\s*(\d+)|\b(${NUMBER_TOKEN})\s+y\s+(?:media|medio)|\b(${NUMBER_TOKEN})|(\d+)\s*/\s*(\d+)|\b(medio|media|cuarto))\s+(piezas?|rebanadas?|cucharadas?|cucharaditas?|tazas?|platos?\s+(?:hondos?\s+)?|puños?)`;
    const householdBefore = before.match(new RegExp(householdPattern + String.raw`\s+(?:de\s+)?$`));
    const householdAfter = after.match(new RegExp(String.raw`^\s*(?::|=|x|por)\s*` + householdPattern + String.raw`\b`));
    const household = householdBefore || householdAfter;
    if (household) {
      const value = household[1] ? (Number(household[3]) === 0 ? null : round(Number(household[1]) + Number(household[2]) / Number(household[3])))
        : household[4] ? round(tokenValue(household[4]) + 0.5)
        : household[5] ? tokenValue(household[5])
        : household[6] ? (Number(household[7]) === 0 ? null : round(Number(household[6]) / Number(household[7])))
        : household[8] === "cuarto" ? 0.25 : 0.5;
      if (value !== null && value > 0) {
        quantity = value;
        unit = household[9].replace(/s$/, "");
        return { quantity, unit, grams, ambiguous };
      }
    }
  }

  if (grams === null || occurrence.ingredient.unit === "pieza") {
    const andHalf = before.match(new RegExp(String.raw`\b(${NUMBER_TOKEN})\s+y\s+(?:media|medio)\s+(?:de\s+)?$`));
    const fraction = before.match(/(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)\s+(?:de\s+)?$/);
    const half = before.match(/\b(medio|media|cuarto)\s+(?:de\s+)?$/);
    const plain = before.match(new RegExp(String.raw`\b(${NUMBER_TOKEN})\s+(?:de\s+)?$`));
    const afterFraction = after.match(/^\s*(?::|=|x|por)\s*(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)\b/);
    const afterCount = after.match(new RegExp(String.raw`^\s*(?::|=|x|por)\s*(${NUMBER_TOKEN})\b`));
    if (andHalf) {
      quantity = round(tokenValue(andHalf[1]) + 0.5);
    } else if (fraction && Number(fraction[3]) !== 0) {
      quantity = round((fraction[1] ? Number(fraction[1]) : 0) + Number(fraction[2]) / Number(fraction[3]));
    } else if (half) {
      quantity = half[1] === "cuarto" ? 0.25 : 0.5;
    } else if (plain && !before.slice(0, plain.index).trimEnd().endsWith("/")) {
      quantity = tokenValue(plain[1]);
      // «30 quesillo»: número sin unidad junto a un alimento sin unidad de
      // pieza no se interpreta; se pregunta. «Dos jitomates»/«un quesillo»
      // sí cuentan piezas por la concordancia.
      if (!occurrence.ingredient.unit && quantity !== 1 && !occurrence.pattern.endsWith("s")) {
        ambiguous = plain[1];
        quantity = null;
      }
    } else if (afterFraction) {
      quantity = Number(afterFraction[3]) === 0 ? null
        : round((afterFraction[1] ? Number(afterFraction[1]) : 0) + Number(afterFraction[2]) / Number(afterFraction[3]));
    } else if (afterCount) {
      quantity = tokenValue(afterCount[1]);
    }
    // «una salchicha y media» = 1.5, nunca truncar a 1.
    const trailingHalf = after.match(/^\s+y\s+(media|medio|cuarto)\b/);
    // «media salchicha y medio huevo»: ese «medio» es del siguiente
    // ingrediente, no un «y medio» de la salchicha.
    const halfBelongsToNext = trailingHalf
      && after.slice(trailingHalf[0].length).trim() === ""
      && occurrences.some(other => other.start === end);
    if (trailingHalf && !halfBelongsToNext) {
      quantity = round((quantity ?? 1) + (trailingHalf[1] === "cuarto" ? 0.25 : 0.5));
    }
    if (quantity !== null) unit = occurrence.ingredient.unit || "pieza";
  }

  if (grams !== null && quantity === null) {
    quantity = grams;
    unit = "g";
  }
  return { quantity, unit, grams, ambiguous };
}

const STOPWORDS = new Set(("hoy ayer comi come comimos tome tomo bebi bebe desayune cene almorzamos prepare hice tambien un una uno unos unas el la los las de del con y e en a al mi mis su por para sin ni pero que es estaba estan muy poco mucha mucho vaso taza tazas plato porcion pieza piezas plato platos hondo hondos puño puños rebanada rebanadas cucharada cucharadas cucharadita cucharaditas gramos gramo g kg kilo kilos ml mililitros litro litros l x relleno rellena acompanado acompanada endulzado endulzada azucar miel stevia sucralosa edulcorante sabor natural mineral agua refresco jugo omelette omelet media medio cuarto revuelto revuelta revueltos revueltas frito frita fritos fritas cocido cocida cocidos cocidas hervido hervida hervidos hervidas asado asada asados asadas dorado dorada dorados doradas derretido derretida derretidos derretidas fundido fundida fundidos fundidas crudo cruda crudos crudas fresco fresca frescos frescas picado picada picados picadas estrellado estrellados pochado pochados").split(/\s+/));

function findUnrecognized(text, occurrences) {
  const segments = text.split(/[,;.]+|\s+(?:y|con|ni|pero|tambien)\s+/);
  const unrecognized = [];
  for (const segment of segments) {
    const clean = segment.trim();
    if (!clean) continue;
    const hasRecognized = occurrences.some(item => new RegExp(String.raw`\b${item.pattern}\b`).test(clean));
    if (hasRecognized || /\b(agua|refresco|jugo|omelette|omelet)\b/.test(clean)) continue;
    const leftover = clean.split(/\s+/).filter(token => token && !STOPWORDS.has(token) && !/^\d+(?:\.\d+)?(?:\/\d+)?$/.test(token) && !NUMBER_WORDS[token]);
    if (leftover.length) {
      const label = leftover.join(" ");
      if (!unrecognized.some(item => item.text === label)) {
        unrecognized.push({ text: label, reason: "No se reconoció con seguridad; no se incluyó en el cálculo." });
      }
    }
  }
  return unrecognized;
}

function parseBeverage(text) {
  // Una bebida negada no se registra: «sin refresco, agua natural» es agua,
  // y «no tomé refresco» no crea un refresco. Cada tipo se evalúa en su
  // propia mención, igual que los ingredientes sólidos.
  const mentioned = pattern => {
    const regex = new RegExp(pattern, "g");
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (!isNegated(text, match.index)) return true;
    }
    return false;
  };
  const plainWater = mentioned(String.raw`\bagua\s+natural\b`);
  const mineralWater = mentioned(String.raw`\bagua\s+mineral\b`);
  const soda = mentioned(String.raw`\brefresco\b`);
  const juice = mentioned(String.raw`\bjugo\b`);
  const flavoredWater = mentioned(String.raw`\bagua\s+de\s+(?:maracuya|jamaica|horchata|limon|sabor)\b`)
    || (mentioned(String.raw`\bagua\b`) && /(sabor|bebida|endulzad)/.test(text) && !plainWater && !mineralWater);
  const anyWater = mentioned(String.raw`\bagua\b`);
  if (!plainWater && !mineralWater && !soda && !juice && !flavoredWater && !anyWater) return null;
  const beverageKinds = [soda, juice, plainWater, mineralWater, flavoredWater].filter(Boolean).length;

  const sugarMatch = text.match(/\b(\d+(?:\.\d+)?)\s*(g|gramos)\s*(?:de\s*)?azucar\b/);
  const sugarGramsRaw = sugarMatch ? Number(sugarMatch[1]) : null;
  const sugarGramsValid = sugarGramsRaw !== null && sugarGramsRaw >= 0 && sugarGramsRaw <= 1000;
  const explicitSugar = sugarMatch !== null || /\bcon\s+azucar\b|\bazucarada\b|\bendulzad[oa]\s+con\s+azucar\b/.test(text);
  const explicitHoney = /\bmiel\b/.test(text) && !/\bsin\s+miel\b/.test(text);
  const explicitNonSugar = /\b(stevia|sucralosa|edulcorante)\b/.test(text) && !/\bsin\s+(stevia|sucralosa|edulcorante)\b/.test(text);
  const genericSweetened = /\bendulzad[oa]\b/.test(text) && !/\b(no|sin)\s+endulzad/.test(text);
  const explicitSweetener = explicitSugar || explicitHoney || explicitNonSugar || genericSweetened;
  const unsweetenedPhrase = /\bsin\s+azucar\b|\bsin\s+endulzar\b|\bno\s+endulzad/.test(text);
  const noAddedSugar = /\bsin\s+azucar\s+anadida\b/.test(text);
  // El endulzante explícito manda sobre «natural/mineral/sin azúcar»; si la
  // frase se contradice, se marca para confirmar en vez de forzar unsweetened.
  const conflict = ((/\bsin\s+azucar\b/.test(text) && !noAddedSugar && (explicitSugar || explicitHoney))
    || ((/\bsin\s+endulzar\b|\bno\s+endulzad/.test(text)) && explicitSweetener));

  // Volumen: «medio litro» = 500, «1 litro y medio» = 1500. Varios
  // volúmenes o varios tipos de bebida no se atribuyen a una sola: el
  // volumen queda por confirmar en vez de asignar el del agua al refresco.
  const volumeMatches = [...text.matchAll(/\b(menos\s+)?(\d+(?:\.\d+)?)\s*(ml|mililitros|litros?|l)\b(\s+y\s+(?:medio|media))?/g)];
  const halfLitre = /\bmedio\s+litro\b/.test(text) && !volumeMatches.length;
  const multipleBeverages = beverageKinds > 1 || volumeMatches.length > 1;
  let volumeMl = null, volumeInvalid = false;
  if (!multipleBeverages && volumeMatches.length === 1) {
    const [, negative, rawValue, unit, andHalf] = volumeMatches[0];
    const value = Number(rawValue);
    const ml = /^(l|litros?)$/.test(unit) ? value * 1000 + (andHalf ? 500 : 0) : value;
    if (negative || !(ml > 0) || ml > 20000) volumeInvalid = true;
    else volumeMl = ml;
  } else if (!multipleBeverages && halfLitre) {
    volumeMl = 500;
  }

  let type, name;
  if (soda) {
    type = "soda";
    const flavor = text.match(/\brefresco\s+de\s+([a-z]+)/);
    name = flavor ? `Refresco de ${flavor[1]}` : "Refresco";
  } else if (juice) {
    type = "juice";
    const flavor = text.match(/\bjugo\s+de\s+([a-z]+)/);
    name = flavor ? `Jugo de ${flavor[1]}` : "Jugo";
  } else if (plainWater) { type = "plain-water"; name = "Agua natural"; }
  else if (mineralWater) { type = "mineral-water"; name = "Agua mineral"; }
  else if (flavoredWater) {
    type = "flavored-water";
    name = text.includes("maracuya") ? "Agua de maracuyá" : text.includes("jamaica") ? "Agua de jamaica" : text.includes("horchata") ? "Agua de horchata" : text.includes("limon") ? "Agua de limón" : "Agua de sabor";
  } else {
    // «Un vaso de agua»: tipo por confirmar, sin suponer natural ni endulzada.
    type = "water-unspecified";
    name = "Agua (tipo por confirmar)";
  }

  const sweetenerType = explicitHoney ? "honey"
    : explicitNonSugar ? "non_sugar_sweetener"
    : explicitSugar ? "sugar"
    : genericSweetened ? "unknown"
    : unsweetenedPhrase || plainWater || mineralWater ? "none"
    : "unknown";
  const sweetening = explicitSweetener ? "sweetened"
    : unsweetenedPhrase || plainWater || mineralWater ? "unsweetened"
    : "unknown";
  const sweetenerAmount = sugarGramsValid ? sugarGramsRaw : null;

  let nutrition;
  if (multipleBeverages) {
    nutrition = { status: "needs_confirmation", reason: "Se mencionaron varias bebidas; regístralas por separado para no atribuir el volumen o el azúcar de una a otra." };
  } else if (sweetenerType === "sugar" && sweetenerAmount !== null) {
    nutrition = { status: "calculated", calories: Number((sweetenerAmount * 4).toFixed(2)), carbs: sweetenerAmount, protein: 0, fat: 0, basis: "azúcar explícita · 4 kcal/g" };
  } else if (sweetening === "unsweetened" && type !== "juice" && type !== "water-unspecified") {
    nutrition = { status: "not_applicable", reason: "No se declaró azúcar ni otro aporte energético." };
  } else {
    nutrition = { status: "needs_confirmation", reason: "Se necesita confirmar el tipo de bebida y/o la cantidad y el tipo de endulzante para estimar nutrientes; no se inventó azúcar." };
  }

  return {
    type, name, volumeMl,
    volumeStatus: volumeMl === null ? "unknown" : "explicit",
    sweetening, sweetenerType,
    sweetenerAmount,
    sweetenerAmountUnit: sweetenerAmount === null ? null : "g",
    sweetenerAmountStatus: sweetenerAmount === null ? "unknown" : "explicit",
    sweetenerAmountInvalid: sugarGramsRaw !== null && !sugarGramsValid,
    needsConfirmation: conflict || multipleBeverages || volumeInvalid || type === "water-unspecified" || sweetening === "unknown",
    conflict,
    multipleBeverages,
    volumeInvalid,
    nutrition
  };
}

export function parseNaturalFoodDescription(description = "") {
  const raw = String(description ?? "").trim();
  const text = normalize(raw);
  if (!text) return { status: "empty", description: raw, items: [], questions: [], unrecognized: [], hasUnrecognized: false, excluded: [], nutrition: { status: "unavailable", reason: "No se proporcionó una descripción." } };

  const occurrences = findOccurrences(text);
  const items = [];
  const excluded = [];
  for (const ingredient of INGREDIENTS) {
    const own = occurrences.filter(item => item.ingredient.id === ingredient.id);
    if (!own.length) continue;
    const positive = own.filter(item => !isNegated(text, item.start));
    if (!positive.length) {
      excluded.push({ id: ingredient.id, name: ingredient.name, reason: "Mencionado como excluido («sin…»); no se incluyó." });
      continue;
    }
    const evaluated = positive.map(occurrence => ({ occurrence, ...explicitQuantity(text, occurrence, occurrences) }));
    // Menciones repetidas con cantidad: «2 huevos y 3 huevos» son 5, no 2.
    // Misma unidad se suma; unidades distintas no se mezclan en silencio.
    const explicit = evaluated.filter(item => item.quantity !== null);
    let chosen;
    if (explicit.length > 1 && explicit.every(item => item.unit === explicit[0].unit)) {
      chosen = {
        ...explicit[0],
        quantity: round(explicit.reduce((sum, item) => sum + item.quantity, 0)),
        grams: explicit.every(item => item.grams !== null)
          ? round(explicit.reduce((sum, item) => sum + item.grams, 0)) : null
      };
    } else if (explicit.length > 1) {
      chosen = { ...explicit[0], quantity: null, unit: null, grams: null, ambiguous: "varias cantidades" };
    } else {
      chosen = explicit[0] || evaluated[0];
    }
    if ((chosen.quantity !== null && chosen.quantity > 10000) || (chosen.grams !== null && chosen.grams > 100000)) {
      chosen = { ...chosen, quantity: null, unit: null, grams: null, ambiguous: "cantidad imposible" };
    }
    if (chosen.quantity === 0) {
      excluded.push({ id: ingredient.id, name: ingredient.name, reason: "Cantidad cero indicada; no se incluyó." });
      continue;
    }
    const { start, end } = segmentBounds(text, chosen.occurrence, occurrences);
    const identityText = (ingredient.id === "egg" && /\bomelette|omelet\b/.test(text) ? "omelette " : "")
      + text.slice(Math.max(0, start - 30), Math.min(text.length, end + 30));
    items.push({
      id: ingredient.id,
      name: ingredient.name,
      present: true,
      quantity: chosen.quantity,
      unit: chosen.unit,
      grams: chosen.grams,
      quantityStatus: chosen.quantity === null ? "unknown" : "explicit",
      ambiguousQuantity: chosen.ambiguous,
      sourceText: chosen.occurrence.pattern,
      identity: describeFoodIdentity(ingredient.id, identityText)
    });
  }

  const beverage = parseBeverage(text);
  if (beverage) {
    items.push({ id: "beverage", name: beverage.name, present: true, quantity: null, unit: null, grams: null, quantityStatus: "unknown", details: beverage });
  }

  const unrecognized = findUnrecognized(text, occurrences);
  const questions = [];
  for (const item of items) {
    if (item.id === "beverage") continue;
    if (item.ambiguousQuantity === "cantidad negativa") {
      questions.push({ item: item.name, field: "quantity", reason: "Se indicó una cantidad negativa; confirma cuánto fue en realidad." });
    } else if (item.ambiguousQuantity === "cantidad imposible") {
      questions.push({ item: item.name, field: "quantity", reason: "La cantidad indicada supera lo razonable para un registro; revísala." });
    } else if (item.ambiguousQuantity === "varias cantidades") {
      questions.push({ item: item.name, field: "quantityUnit", reason: "Se indicaron cantidades en unidades distintas para el mismo alimento; confirma el total en una sola unidad." });
    } else if (item.ambiguousQuantity) {
      questions.push({ item: item.name, field: "quantityUnit", reason: `Se indicó «${item.ambiguousQuantity}» sin unidad: ¿son gramos, piezas u otra unidad?` });
    } else if (item.quantityStatus === "unknown") {
      questions.push({ item: item.name, field: "quantity", reason: "No se indicó cantidad." });
    }
    if (["egg", "sausage", "quesillo", "tomato"].includes(item.id) && item.identity?.preparation === "unspecified") {
      questions.push({
        item: item.name,
        field: "preparation",
        reason: /\bpicad[oa]s?\b/.test(text) && item.id === "tomato"
          ? "«Picado» no aclara si el jitomate está crudo o cocido; confírmalo."
          : "No se indicó la preparación (crudo/cocido u otra); confírmala."
      });
    }
  }
  for (const item of unrecognized) {
    questions.push({ item: item.text, field: "unrecognized", reason: "No se reconoció este alimento con seguridad; el registro queda parcial hasta confirmarlo o quitarlo." });
  }
  if (beverage) {
    if (beverage.type === "water-unspecified") questions.push({ item: beverage.name, field: "beverageType", reason: "Solo se dijo «agua»: confirma si es natural, mineral o de sabor y si está endulzada." });
    if (beverage.conflict) questions.push({ item: beverage.name, field: "sweeteningConflict", reason: "La descripción dice «sin azúcar/sin endulzar» pero también menciona un endulzante; confirma cuál manda." });
    if (beverage.multipleBeverages) questions.push({ item: beverage.name, field: "multipleBeverages", reason: "Se mencionaron varias bebidas; regístralas por separado con su volumen y endulzado." });
    else if (beverage.volumeInvalid) questions.push({ item: beverage.name, field: "volume", reason: "El volumen indicado no es válido (negativo, cero o mayor de 20 litros); revísalo." });
    else if (beverage.volumeMl === null) questions.push({ item: beverage.name, field: "volume", reason: "No se indicó el volumen del vaso o recipiente." });
    if (beverage.sweetenerAmountInvalid) questions.push({ item: beverage.name, field: "sweetenerAmount", reason: "La cantidad de azúcar indicada supera el máximo razonable de 1000 g; revísala." });
    else if (beverage.sweetening === "sweetened" && beverage.sweetenerAmount === null) questions.push({ item: beverage.name, field: "sweetenerAmount", reason: "Se indicó que está endulzada, pero no cuánto azúcar o endulzante contiene." });
    else if (beverage.sweetening === "unknown" && beverage.type !== "water-unspecified") questions.push({ item: beverage.name, field: "sweetening", reason: "No se indicó si está endulzada ni con cuánto azúcar; no se supuso ninguna cantidad." });
  }

  return {
    status: "needs_review",
    description: raw,
    items,
    questions,
    unrecognized,
    hasUnrecognized: unrecognized.length > 0,
    completeness: unrecognized.length ? "partial" : "recognized_only",
    excluded,
    nutrition: { status: "not_calculated", reason: "Faltan cantidades y/o datos nutricionales verificados. No se asignaron valores por defecto." },
    safeguards: { inventedQuantities: false, inventedIngredients: false, assumedServingSizes: false, householdMeasuresApproximate: true }
  };
}
