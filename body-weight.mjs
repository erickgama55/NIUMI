// NIÚMI · Peso corporal: un solo criterio para Inicio, progreso, tendencias
// y comparativa. «Peso muerto (kg)» es un levantamiento, no peso corporal;
// una unidad lb explícita se convierte a kg y una unidad desconocida excluye
// el registro en vez de leerlo como kg. Sin unidad se conserva la lectura
// histórica de la medida «Peso (kg)». Un booleano no es 1 kg.
const number = value => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(",", ".");
  return text !== "" && Number.isFinite(Number(text)) ? Number(text) : null;
};
const normalize = value => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

export function isBodyWeightMeasure(measure) {
  return /^peso( corporal)?\s*(\(|$)/.test(normalize(measure));
}

/** Peso corporal en kg desde un registro de progreso, o null si no es válido. */
export function bodyWeightKg(record) {
  if (!isBodyWeightMeasure(record?.data?.measure)) return null;
  const value = number(record?.data?.value);
  if (value === null || value <= 0) return null;
  const rawUnit = String(record?.data?.unit || "").trim()
    || String(record?.data?.measure || "").match(/\(([^)]+)\)/)?.[1] || "";
  const unit = normalize(rawUnit);
  let kg = null;
  if (!unit || ["kg", "kilo", "kilos", "kilogramo", "kilogramos"].includes(unit)) kg = value;
  else if (["lb", "lbs", "libra", "libras", "pound", "pounds"].includes(unit)) kg = value * 0.45359237;
  return kg !== null && kg <= 1000 ? kg : null;
}
