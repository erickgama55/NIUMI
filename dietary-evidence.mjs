// NIÚMI · Fuentes alimentarias iniciales. URLs oficiales/estables; revisar antes de
// asignar reglas cuantitativas. La ficha conserva población, tipo y limitaciones.
const source = (id,citation,year,type,population,url,limitations) => Object.freeze({id,citation,year,type,population,url,limitations});
export const DIETARY_EVIDENCE_VERSION = "1.0.0";
export const DIETARY_SOURCES = Object.freeze([
 source("mexico-dietary-guidelines-2025","Secretaría de Salud. Guías Alimentarias Saludables y Sostenibles para la Población Mexicana, segunda edición.",2025,"Guía alimentaria nacional","Población mexicana; adaptar a edad, situación clínica y contexto individual.","https://www.gob.mx/promosalud/documentos/guias-alimentarias-saludables-y-sostenibles-para-la-poblacion-mexicana","Orientación poblacional; no sustituye valoración nutricional individual."),
 source("who-healthy-diet-2024","World Health Organization. Healthy diet. Fact sheet.",2024,"Orientación oficial de salud pública","Población general; recomendaciones generales de alimentación saludable.","https://www.who.int/news-room/fact-sheets/detail/healthy-diet","Recomendaciones poblacionales; no es un plan individual ni resuelve necesidades clínicas específicas."),
 source("nhlbi-dash","National Heart, Lung, and Blood Institute. DASH Eating Plan.",2022,"Recurso oficial basado en evidencia","Adultos y personas interesadas en patrones para presión arterial; considerar indicaciones clínicas.","https://www.nhlbi.nih.gov/education/dash-eating-plan","No sustituye tratamiento antihipertensivo ni individualización de sodio/minerales."),
 source("aha-dietary-guidance-2021","Lichtenstein et al. 2021 Dietary Guidance to Improve Cardiovascular Health: A Scientific Statement From the American Heart Association. Circulation.",2021,"Declaración científica","Adultos y prevención cardiovascular poblacional.","https://doi.org/10.1161/CIR.0000000000001031","Declaración de prevención cardiovascular; no constituye prescripción para cada enfermedad."),
 source("and-vegetarian-position-2016","Melina, Craig & Levin. Position of the Academy of Nutrition and Dietetics: Vegetarian Diets. Journal of the Academy of Nutrition and Dietetics.",2016,"Position paper","Personas que siguen dietas vegetarianas; requiere considerar calidad y planificación.","https://doi.org/10.1016/j.jand.2016.09.025","Publicación de 2016; verificar actualizaciones y recomendaciones específicas antes de convertirla en reglas."),
 source("ada-nutrition-consensus-2019","Evert et al. Nutrition Therapy for Adults With Diabetes or Prediabetes: A Consensus Report. Diabetes Care.",2019,"Informe de consenso","Adultos con diabetes o prediabetes.","https://doi.org/10.2337/dci19-0014","La elección de patrón debe individualizarse; consultar Standards of Care vigentes antes de reglas clínicas.")
]);
export const DIETARY_EVIDENCE_BY_ID = Object.freeze(Object.fromEntries(DIETARY_SOURCES.map(item=>[item.id,item])));
export function getDietarySources(ids=[]){return (Array.isArray(ids)?ids:[]).map(id=>DIETARY_EVIDENCE_BY_ID[id]).filter(Boolean);}
export function validateDietaryEvidence(){
 const ids=DIETARY_SOURCES.map(x=>x.id);
 const unique=new Set(ids).size===ids.length;
 const valid=DIETARY_SOURCES.every(x=>x.citation&&x.year>=2000&&x.type&&x.population&&x.limitations&&x.url.startsWith("https://"));
 return {ok:unique&&valid,unique,valid,count:DIETARY_SOURCES.length};
}
