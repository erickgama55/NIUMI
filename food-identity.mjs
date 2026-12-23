// NIÚMI · Identidad alimentaria: alimento, marca y estado/preparación.
// La coincidencia es deliberadamente estricta: nunca equipara alimentos parecidos.
const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");

const FOOD_ALIASES = Object.freeze({
  egg: ["huevo","huevos","huevo de gallina"],
  sausage: ["salchicha","salchichas","salchicha de pavo","salchicha de cerdo","salchicha de pollo","salchicha de res","salchicha tipo frankfurt"],
  quesillo: ["quesillo","queso oaxaca","quesillo oaxaqueno"],
  tomato: ["jitomate","jitomates","tomate rojo"],
  oil: ["aceite","aceites","aceite vegetal"],
  butter: ["mantequilla"]
});

// Nombres candidatos equivalentes al alimento buscado: el nombre exacto, un
// alias conocido, cada parte de un nombre compuesto con «/» (p. ej.
// «Quesillo / queso Oaxaca») o un alias declarado en la propia ficha.
// Sigue sin equiparar parecidos: «Queso fresco» no es quesillo y
// «Huevo de chocolate» no es huevo.
function candidateNames(candidate) {
  const raw = String(candidate.food || candidate.name || "");
  const names = [normalize(raw), ...raw.split("/").map(part => normalize(part))];
  if (Array.isArray(candidate.aliases)) names.push(...candidate.aliases.map(alias => normalize(alias)));
  return names.filter(Boolean);
}

export function inferFoodPreparation(foodId, description = "") {
  const text = normalize(description);
  if (foodId === "egg") {
    if (/omelette|omelet|huevo revuelto|huevo frito|huevo cocido|huevo hervido/.test(text)) return "cooked";
    if (/huevo crudo/.test(text)) return "raw";
  }
  if (foodId === "tomato") {
    if (/jitomate crudo|tomate crudo|jitomate fresco/.test(text)) return "raw";
    if (/jitomate cocido|tomate cocido|jitomate asado|tomate asado|salsa de jitomate/.test(text)) return "cooked";
  }
  if (foodId === "sausage" && /salchicha frita|salchicha asada|salchicha cocida/.test(text)) return "cooked";
  if (foodId === "quesillo" && /quesillo fundido|queso oaxaca fundido/.test(text)) return "melted";
  return "unspecified";
}

function normalizePreparation(value) {
  const key = normalize(value);
  if (["cooked","cocido","cocida","cocidos","cocidas","preparado","preparada","frito","frita","asado","asada","hervido","hervida","omelette"].includes(key)) return "cooked";
  if (["raw","crudo","cruda","fresco","fresca"].includes(key)) return "raw";
  if (["melted","fundido","fundida"].includes(key)) return "melted";
  return key;
}

export function foodIdentityMatches({ foodId, foodName, brand = "", preparation = "unspecified" } = {}, candidate = {}) {
  const aliases = FOOD_ALIASES[foodId] || [];
  const expected = normalize(foodName || aliases[0] || "");
  const accepted = new Set([expected, ...aliases.map(alias => normalize(alias))]);
  const nameMatches = candidateNames(candidate).some(name => accepted.has(name));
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

// Una ficha semilla genérica puede ELEGIRSE explícitamente como respaldo
// (p. ej. salchicha sin marca conocida), pero no es una identidad
// confirmada: foodIdentityMatches sigue exigiendo marca para la salchicha,
// así que la memoria por perfil nunca la guarda como marca confirmada.
// Si la persona escribió una marca, la genérica deja de coincidir: esos
// valores no son de esa marca.
export function isGenericSeedCandidate(candidate = {}) {
  return candidate?.generic === true && candidate?.catalogOrigin === "niumi-seed-generic";
}

export function foodIdentityMatchesForSelection({ foodId, foodName, brand = "", preparation = "unspecified" } = {}, candidate = {}) {
  if (isGenericSeedCandidate(candidate)) {
    if (String(brand || "").trim()) return false;
    const aliases = FOOD_ALIASES[foodId] || [];
    const expected = normalize(foodName || aliases[0] || "");
    const accepted = new Set([expected, ...aliases.map(alias => normalize(alias))]);
    if (!candidateNames(candidate).some(name => accepted.has(name))) return false;
    if (preparation && preparation !== "unspecified") {
      const candidatePreparation = normalize(candidate.state || candidate.preparation || "");
      if (!candidatePreparation || normalizePreparation(candidatePreparation) !== normalizePreparation(preparation)) return false;
    }
    return true;
  }
  return foodIdentityMatches({ foodId, foodName, brand, preparation }, candidate);
}

export function findCompatibleFoodCatalogEntries({ foodId, foodName, preparation = "unspecified" } = {}, catalog = []) {
  if (!Array.isArray(catalog)) return [];
  return catalog.filter(entry => {
    const candidate = entry?.data && typeof entry.data === "object" ? entry.data : entry;
    const brand = foodId === "sausage" ? String(candidate?.brand || "").trim() : "";
    return foodIdentityMatchesForSelection({ foodId, foodName, brand, preparation }, candidate);
  });
}
