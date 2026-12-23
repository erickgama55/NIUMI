// NIÚMI · Identidad alimentaria: alimento, marca y estado/preparación.
// La coincidencia es deliberadamente estricta: nunca equipara alimentos parecidos.
const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");

const FOOD_ALIASES = Object.freeze({
  egg: ["huevo","huevos","huevo de gallina"],
  sausage: ["salchicha","salchichas"],
  quesillo: ["quesillo","queso oaxaca","quesillo oaxaqueno"],
  tomato: ["jitomate","jitomates","tomate rojo"],
  oil: ["aceite","aceites"],
  butter: ["mantequilla"]
});

export function inferFoodPreparation(foodId, description = "") {
  const text = normalize(description);
  if (foodId === "egg") {
    if (/omelette|omelet|huevos? (revueltos?|fritos?|cocidos?|hervidos?|estrellados?|pochados?)/.test(text)) return "cooked";
    if (/huevos? crudos?/.test(text)) return "raw";
  }
  if (foodId === "tomato") {
    if (/(jitomates?|tomates?) (crudos?|frescos?)/.test(text)) return "raw";
    if (/(jitomates?|tomates?) (cocidos?|asados?)|salsa de jitomate/.test(text)) return "cooked";
    // «Picado» describe el corte, no si está crudo o cocido: queda unspecified
    // y el parser lo pregunta, nunca lo supone.
  }
  if (foodId === "sausage" && /salchichas? (fritas?|asadas?|cocidas?|doradas?)/.test(text)) return "cooked";
  if (foodId === "quesillo" && /(quesillo|queso oaxaca) (fundidos?|derretidos?)/.test(text)) return "melted";
  if (foodId === "butter" && /mantequilla (fundida|derretida)/.test(text)) return "melted";
  return "unspecified";
}

function normalizePreparation(value) {
  const key = normalize(value);
  if (["cooked","cocido","cocida","cocidos","cocidas","preparado","preparada","frito","frita","fritos","fritas","asado","asada","asados","asadas","hervido","hervida","hervidos","hervidas","revuelto","revuelta","revueltos","revueltas","dorado","dorada","dorados","doradas","estrellado","estrellados","omelette"].includes(key)) return "cooked";
  if (["raw","crudo","cruda","crudos","crudas","fresco","fresca","frescos","frescas"].includes(key)) return "raw";
  if (["melted","fundido","fundida","fundidos","fundidas","derretido","derretida","derretidos","derretidas"].includes(key)) return "melted";
  return key;
}

export function foodIdentityMatches({ foodId, foodName, brand = "", preparation = "unspecified" } = {}, candidate = {}) {
  const candidateName = normalize(candidate.food || candidate.name || "");
  const aliases = FOOD_ALIASES[foodId] || [];
  const expected = normalize(foodName || aliases[0] || "");
  const nameMatches = candidateName === expected || aliases.some(alias => candidateName === normalize(alias));
  if (!nameMatches) return false;
  if (foodId === "sausage" && (!String(candidate.brand || "").trim() || !String(brand || "").trim())) return false;
  const expectedBrand = normalize(brand);
  const candidateBrand = normalize(candidate.brand);
  if (expectedBrand && expectedBrand !== candidateBrand) return false;
  if (preparation && preparation !== "unspecified") {
    const candidatePreparation = normalize(candidate.state || candidate.preparation || "");
    if (!candidatePreparation || normalizePreparation(candidatePreparation) !== normalizePreparation(preparation)) return false;
  }
  return true;
}

export function describeFoodIdentity(foodId, description = "") {
  const preparation = inferFoodPreparation(foodId, description);
  return { foodId, preparation, brand: null, identityStatus: preparation === "unspecified" ? "needs_confirmation" : "partially_resolved" };
}

export function findCompatibleFoodCatalogEntries({ foodId, foodName, preparation = "unspecified" } = {}, catalog = []) {
  if (!Array.isArray(catalog)) return [];
  return catalog.filter(entry => {
    const candidate = entry?.data && typeof entry.data === "object" ? entry.data : entry;
    const brand = foodId === "sausage" ? String(candidate?.brand || "").trim() : "";
    return foodIdentityMatches({ foodId, foodName, brand, preparation }, candidate);
  });
}
