const TYPES = {
  HKQuantityTypeIdentifierStepCount: "steps",
  HKQuantityTypeIdentifierDistanceWalkingRunning: "distance",
  HKQuantityTypeIdentifierActiveEnergyBurned: "energy",
  HKQuantityTypeIdentifierHeartRate: "heartRate",
  HKQuantityTypeIdentifierRestingHeartRate: "restingHeartRate",
  HKQuantityTypeIdentifierBodyMass: "weight",
  HKQuantityTypeIdentifierBodyFatPercentage: "bodyFat",
  HKQuantityTypeIdentifierHeight: "height"
};
const MAX_BYTES = 150 * 1024 * 1024;
const esc = s => String(s ?? "").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)));
function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*(["'])(.*?)\2/g)) out[m[1]] = esc(m[3]);
  return out;
}
function normalizedDate(value) { return String(value || "").replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})\s+([+-]\d{4})$/, "$1T$2$3"); }
function localDate(value) {
  // Preserve the calendar date and UTC offset written by Apple; do not shift it to UTC.
  const m = String(value || "").match(/^(\d{4}-\d{2}-\d{2})[T ]/);
  return m?.[1] || null;
}
function iso(value) { const d = new Date(normalizedDate(value)); return Number.isFinite(d.getTime()) ? d.toISOString() : null; }
function stableId(prefix, key) {
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let i=0;i<key.length;i++) { const c=key.charCodeAt(i); h1=Math.imul(h1^c,0x01000193); h2=Math.imul(h2+c,0x85ebca6b); }
  return `${prefix}:${(h1>>>0).toString(16)}${(h2>>>0).toString(16)}`;
}
function finiteAttr(a, key) { const n = Number(a[key]); return a[key] !== undefined && a[key] !== "" && Number.isFinite(n) ? n : null; }
function quantityValue(type, a) {
  const raw = finiteAttr(a,"value"); if (raw === null) return null;
  const unit = (a.unit || "").toLowerCase();
  switch(type) {
    case "distance": return unit === "m" ? raw/1000 : unit === "km" ? raw : unit === "mi" ? raw*1.609344 : null;
    case "energy": return unit === "kj" ? raw/4.184 : unit === "kcal" ? raw : null;
    case "weight": return unit === "lb" ? raw*0.45359237 : unit === "kg" ? raw : null;
    case "height": return unit === "m" ? raw*100 : unit === "cm" ? raw : unit === "in" ? raw*2.54 : null;
    case "bodyFat": return unit === "%" ? (raw <= 1 ? raw*100 : raw) : null;
    case "steps": return unit === "count" || unit === "" ? raw : null;
    case "heartRate": case "restingHeartRate": return unit === "count/min" || unit === "count/minute" ? raw : null;
    default: return null;
  }
}
function record(id,kind,date,data) { return {id,kind,createdAt:date,updatedAt:date,source:"apple-health-import",data}; }
export function parseAppleHealthExport(xmlText) {
  if (typeof xmlText !== "string" || xmlText.length < 20 || xmlText.length > MAX_BYTES) throw new Error("El XML está vacío o supera el límite de 150 MB.");
  const clean = xmlText.replace(/^\uFEFF/,"").replace(/<!DOCTYPE[\s\S]*?>/i,"");
  if (!/<HealthData(?:\s|>)/i.test(clean) || !/<\/HealthData\s*>/i.test(clean)) throw new Error("El archivo no parece ser un export.xml válido de Apple Salud.");
  const records = [], seen = new Set(), sleepByDay = new Map(), activityByDay = new Map();
  for (const match of clean.matchAll(/<Record\b[^>]*\/?\s*>/g)) {
    const a=attrs(match[0]), type=a.type;
    if (type === "HKCategoryTypeIdentifierSleepAnalysis") {
      const start=iso(a.startDate), end=iso(a.endDate), day=localDate(a.endDate)||localDate(a.startDate);
      const stage=a.value || "unknown";
      if (!start || !end || !day || /InBed|Awake/i.test(stage)) continue;
      const minutes=Math.max(0,(Date.parse(end)-Date.parse(start))/60000);
      if (!minutes) continue;
      const bucket=sleepByDay.get(day)||{minutes:0,segments:[],sourceName:a.sourceName||"Apple Salud"};
      bucket.minutes+=minutes; bucket.segments.push({start,end,stage}); sleepByDay.set(day,bucket); continue;
    }
    const metric=TYPES[type]; if (!metric) continue;
    const start=iso(a.startDate), end=iso(a.endDate)||start, day=localDate(a.startDate);
    const value=quantityValue(metric,a); if (!start || !day || value===null) continue;
    const key=[type,start,end,value,a.sourceBundleId||""].join("|"); if(seen.has(key))continue; seen.add(key);
    const rounded=Number(value.toFixed(3));
    if(metric==="heartRate"||metric==="restingHeartRate") {
      records.push(record(stableId("apple-health",key),"cardiovascular",start,{date:start.slice(0,16),heartRate:rounded,context:metric==="restingHeartRate"?"Al despertar":"Apple Salud",notes:`Importado de Apple Salud${a.sourceName?` · ${a.sourceName}`:""}`}));
    } else if(metric==="weight"||metric==="height"||metric==="bodyFat") {
      const measure=metric==="weight"?"Peso (kg)":metric==="height"?"Estatura (cm)":"Grasa corporal (%)";
      records.push(record(stableId("apple-health",key),"progreso",start,{date:day,measure,value:String(rounded),unit:metric==="weight"?"kg":metric==="height"?"cm":"%",notes:`Importado de Apple Salud${a.sourceName?` · ${a.sourceName}`:""}`}));
    } else {
      const bucket=activityByDay.get(day)||{steps:"",distanceKm:"",activeKcal:"",sources:new Set()};
      if(metric==="steps")bucket.steps=Number(bucket.steps||0)+rounded;
      if(metric==="distance")bucket.distanceKm=Number(bucket.distanceKm||0)+rounded;
      if(metric==="energy")bucket.activeKcal=Number(bucket.activeKcal||0)+rounded;
      if(a.sourceName)bucket.sources.add(a.sourceName);
      activityByDay.set(day,bucket);
    }
  }
  for(const [day,b] of activityByDay) {
    const key=`daily-activity|${day}|${b.steps}|${b.distanceKm}|${b.activeKcal}`;
    records.push(record(stableId("apple-health",key),"ejercicio",`${day}T23:59:00.000Z`,{date:day,activity:"Actividad diaria (Apple Salud)",type:"Cardio",duration:"",steps:b.steps,distanceKm:b.distanceKm,activeKcal:b.activeKcal,notes:`Importado de Apple Salud${b.sources.size?` · ${[...b.sources].join(", ")}`:""}`}));
  }
  for(const [day,b] of sleepByDay) {
    const first=b.segments.reduce((m,s)=>s.start<m?s.start:m,b.segments[0].start);
    const last=b.segments.reduce((m,s)=>s.end>m?s.end:m,b.segments[0].end);
    const key=`sleep|${day}|${b.segments.map(s=>`${s.start}:${s.end}:${s.stage}`).sort().join(";")}`;
    records.push(record(stableId("apple-health",key),"sueno",last,{date:day,hours:Number((b.minutes/60).toFixed(2)),bedtime:first.slice(11,16),wake:last.slice(11,16),notes:`Importado de Apple Salud · ${b.segments.length} segmentos de sueño` }));
  }
  for(const match of clean.matchAll(/<Workout\b[^>]*\/?\s*>/g)) {
    const a=attrs(match[0]),start=iso(a.startDate),end=iso(a.endDate)||start,day=localDate(a.startDate); if(!start||!day)continue;
    const duration=finiteAttr(a,"duration"),energy=finiteAttr(a,"totalEnergyBurned"),distance=finiteAttr(a,"totalDistance");
    const eUnit=(a.totalEnergyBurnedUnit||"kcal").toLowerCase(),dUnit=(a.totalDistanceUnit||"m").toLowerCase();
    const kcal=energy===null?"":eUnit==="kj"?Number((energy/4.184).toFixed(1)):eUnit==="kcal"?energy:"";
    const km=distance===null?"":dUnit==="m"?Number((distance/1000).toFixed(3)):dUnit==="km"?distance:dUnit==="mi"?Number((distance*1.609344).toFixed(3)):"";
    const key=`workout|${start}|${end}|${a.workoutActivityType||""}`;
    records.push(record(stableId("apple-health",key),"ejercicio",start,{date:day,activity:a.workoutActivityType||"Entrenamiento",type:"Cardio",duration:duration===null?"":Number(duration.toFixed(1)),activeKcal:kcal,distanceKm:km,notes:`Entrenamiento importado de Apple Salud${a.sourceName?` · ${a.sourceName}`:""}`}));
  }
  return records;
}
