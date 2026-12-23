const DAY=86400000;
const KIND_RULES={
  nutricion:{points:8,limit:2,label:"Alimentación registrada"},
  hidratacion:{points:5,limit:3,label:"Hidratación registrada"},
  ejercicio:{points:20,limit:1,label:"Movimiento registrado"},
  sueno:{points:8,limit:1,label:"Descanso registrado"},
  recuperacion:{points:8,limit:1,label:"Recuperación registrada"},
  habitos:{points:8,limit:1,label:"Hábito registrado"},
  checkin:{points:10,limit:1,label:"Revisión diaria"}
};
const dateKey=value=>{const d=value instanceof Date?value:new Date(value);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const validRecord=r=>r&&r.id&&r.kind&&r.createdAt&&KIND_RULES[r.kind];
export function buildGamificationSnapshot(records,{now=new Date(),profileId}={}){
  const parsedNow=new Date(now).getTime();
  const nowMs=Number.isFinite(parsedNow)?parsedNow:Date.now();
  const unique=new Map();
  for(const r of records||[]){
    const recordProfile=r?.profileId||"owner";
    if(profileId!==undefined&&recordProfile!==profileId)continue;
    if(!validRecord(r))continue;
    // Igual que rank-engine: fecha inválida o futura (> ahora + 5 min de
    // tolerancia de reloj) no otorga XP ni cuenta para misiones/insignias.
    const timestamp=Date.parse(r.createdAt);
    if(!Number.isFinite(timestamp)||timestamp>nowMs+300000)continue;
    if(!unique.has(String(r.id)))unique.set(String(r.id),r);
  }
  const rows=[...unique.values()].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt));
  const byDay=new Map();
  for(const r of rows){const day=dateKey(r.createdAt);if(!byDay.has(day))byDay.set(day,[]);byDay.get(day).push(r)}
  let xp=0;const awards=[];
  for(const [day,dayRows] of [...byDay.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
    const counts={};let daily=0;
    for(const r of dayRows){
      const rule=KIND_RULES[r.kind],count=counts[r.kind]||0;
      if(count>=rule.limit||daily>=60)continue;
      const earned=Math.min(rule.points,60-daily);if(earned<=0)continue;
      counts[r.kind]=count+1;daily+=earned;xp+=earned;
      awards.push({id:String(r.id),day,kind:r.kind,points:earned,label:rule.label});
    }
  }
  const current=new Date(nowMs);
  const today=dateKey(current),todayRows=byDay.get(today)||[];
  const todayKinds=new Set(todayRows.map(r=>r.kind));
  const weekStartDate=new Date(current);weekStartDate.setDate(weekStartDate.getDate()-6);
  const weekStartKey=dateKey(weekStartDate);
  const weekDays=[...byDay.keys()].filter(key=>key>=weekStartKey&&key<=today).sort();
  const level=Math.floor(xp/250)+1,levelFloor=(level-1)*250,nextLevel=level*250;
  const missions=[
    {id:"food",title:"Registrar una comida",detail:"Anota una comida sin juzgar cantidades.",done:todayKinds.has("nutricion"),points:8},
    {id:"water",title:"Hacer una pausa para hidratarte",detail:"Registra agua o la bebida que corresponda a tu plan.",done:todayKinds.has("hidratacion"),points:5},
    {id:"move",title:"Registrar movimiento adaptado",detail:"Cuenta la actividad que sea adecuada para tu evaluación; también puede ser movilidad.",done:todayKinds.has("ejercicio"),points:20},
    {id:"recover",title:"Cuidar tu recuperación",detail:"Registra sueño o recuperación. Descansar también cuenta.",done:todayKinds.has("sueno")||todayKinds.has("recuperacion"),points:8}
  ];
  const badges=[
    {id:"first",title:"Primer paso",detail:"Guardaste tu primer registro.",icon:"sprout",unlocked:rows.length>=1},
    {id:"three-days",title:"Tres días presentes",detail:"Registraste actividad en 3 días distintos.",icon:"calendar-check",unlocked:new Set(rows.map(r=>dateKey(r.createdAt))).size>=3},
    {id:"week",title:"Semana constante",detail:"Tuviste actividad en 5 días distintos.",icon:"footprints",unlocked:new Set(rows.map(r=>dateKey(r.createdAt))).size>=5},
    {id:"hydration",title:"Pausa consciente",detail:"Registraste hidratación en 3 días.",icon:"droplets",unlocked:new Set(rows.filter(r=>r.kind==="hidratacion").map(r=>dateKey(r.createdAt))).size>=3},
    {id:"movement",title:"En movimiento",detail:"Registraste 5 sesiones de actividad.",icon:"activity",unlocked:rows.filter(r=>r.kind==="ejercicio").length>=5},
    {id:"rest",title:"Recuperación presente",detail:"Registraste descanso o recuperación 3 veces.",icon:"moon",unlocked:rows.filter(r=>r.kind==="sueno"||r.kind==="recuperacion").length>=3},
    {id:"meals",title:"Alimentación consciente",detail:"Registraste 10 comidas.",icon:"utensils",unlocked:rows.filter(r=>r.kind==="nutricion").length>=10}
  ];
  const daysSinceFirst=rows.length?Math.max(1,Math.floor((nowMs-Math.min(...rows.map(r=>Date.parse(r.createdAt))))/DAY)+1):0;
  return {xp,level,levelName:level<3?"Comenzando":level<6?"Construyendo hábitos":level<10?"Consolidando": "Bienestar en equilibrio",levelProgress:Math.max(0,Math.min(100,(xp-levelFloor)/(nextLevel-levelFloor)*100)),xpToNext:Math.max(0,nextLevel-xp),weekActiveDays:weekDays.length,weekGoal:3,weekProgress:Math.min(100,weekDays.length/3*100),missions,badges,unlockedBadges:badges.filter(b=>b.unlocked).length,totalBadges:badges.length,awards,daysSinceFirst};
}
