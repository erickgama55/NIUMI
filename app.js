import { summarizeHydrationRecords } from "./hydration-summary.mjs";
import { resolveFirebaseRuntimeConfig } from "./firebase-runtime-config.mjs";
import { scientificWhyMarkup, curatedLibraryMarkup } from "./scientific-ui.mjs";
import { trainingTodayMarkup, bindTrainingToday } from "./training-ui.mjs";
import { primaryRuleForSurface } from "./scientific-library.mjs";
import { attachHydrationNutritionEstimate } from "./hydration-nutrition-estimate.mjs";
import { parseNaturalFoodDescription } from "./natural-food-parser.mjs";
import { calculateNaturalFoodNutrition } from "./natural-food-nutrition.mjs";
import { householdMeasuresFor, resolveHouseholdQuantity, createPersonalHouseholdEquivalence } from "./household-measures.mjs";
import { createMealNutritionCalculation, attachMealNutritionCalculation, isMealNutritionCalculationCurrent, clearStaleCalculatedTotals, pendingCalculationForEditedMeal } from "./meal-nutrition-integration.mjs";
import { foodIdentityMatches, foodIdentityMatchesForSelection, findCompatibleFoodCatalogEntries } from "./food-identity.mjs";
import { SEED_FOOD_CATALOG, compatibleCatalogEntriesWithSeedFallback, createPersonalFoodDataFromSeed, isSeedGenericEntry } from "./seed-food-catalog.mjs";
import { resolveFoodCatalogMemory, saveFoodCatalogMemory } from "./food-catalog-memory.mjs";
import { parseAppleHealthExport } from "./apple-health-import.mjs";
import { assessmentPanelMarkup, bindAssessmentPanel } from "./assessment-ui.mjs";
import { evaluateAssessment } from "./personalization-engine.mjs";
import { rankMealOptions, remainingTargets, SMART_MEALS, matchMealInventory } from "./smart-meals.mjs";
import { buildNextMealGuidance } from "./next-meal-guidance.mjs";
import { summarizeDailyNutrition, findPlannedMealConsumption } from "./food-flow-engine.mjs";
import { buildDailySnapshot, chooseNextAction, buildConsistencySummary, buildRoutineDraft, isRecordFresh, buildDailyDecisionContext } from "./daily-guidance.mjs";
import { buildDailyThread } from "./daily-thread.mjs";
import { buildFourWeekComparison, fourWeekComparisonMarkup } from "./four-week-comparison.mjs";
import { buildOneTapToday, oneTapMarkup, oneTapThreadSecondary, existingOneTapNames, normalizeOneTapDefinitions } from "./one-tap-habits.mjs";
import { buildWellbeingTrends } from "./wellbeing-trends.mjs";
import { buildWellbeingRecommendations } from "./wellbeing-trend-guidance.mjs";
import { scaleFood, compareSubstitution, buildEmergencyMeals, auditWeeklyInventory, analyzeRecipeAvailability, suggestRecipeSubstitutions } from "./recipe-engine.mjs";
import { validateFoodEquivalence, resolveFoodQuantityToGrams, resolveRecipeIngredientGrams } from "./food-equivalences.mjs";
import { auditFoodCatalog } from "./food-catalog-quality.mjs";
import { normalizeImportedFoodRows, markImportedFoodDuplicates } from "./food-csv-import.mjs";
import { createPersonalFoodDraft } from "./mexican-food-catalog.mjs";
import { createUsdaFoodRecord } from "./usda-foundation-foods.mjs";
import { searchFoodIndex } from "./food-search-index.mjs";
import { generateWeeklyMenu, analyzeWeeklyMenuNeeds, buildWeeklyShoppingList, buildEmergencyWeeklyMeals, buildSmartMealCandidates, buildPlannedNutritionSnapshot, filterDuplicateWeeklyPlans, updateWeeklyPlanDraft } from "./weekly-menu-engine.mjs";
import { filterNewShoppingItems, reconcileShoppingItems, mergeShoppingItemEdit } from "./shopping-list-dedupe.mjs";
import { prepareShoppingReceipt } from "./shopping-receiving.mjs";
import { buildSmartShoppingList, smartShoppingCandidates, smartShoppingMarkup } from "./smart-shopping-list.mjs";
import { buildAdaptiveNutritionTargets } from "./nutrition-engine.mjs";
import { isNutritionTargetUsable } from "./nutrition-target-lifecycle.mjs";
import { buildGamificationSnapshot } from "./gamification.mjs";
import { buildRankSnapshot, sanitizeRankAlias } from "./rank-engine.mjs";
import { buildIntegratedWellbeing, buildProgressTrend, buildFitoContext, applyRecipeSubstitution, buildAdaptiveRoutine, buildExperiencePresentation } from "./wellbeing-orchestrator.mjs";
import { buildWeeklyTrainingAgendaDraft, materializeWeeklyTrainingAgendaDraft } from "./weekly-training-agenda.mjs";
import { attachRoutineToAgendaEntry } from "./agenda-routine-link.mjs";
import { buildTrainingExecutionDraft, replaceTrainingExecutionExercise, createExerciseSessionRecord, completeAgendaTrainingEntry, findExistingAgendaExerciseRecord } from "./training-session-execution.mjs";
import { EXERCISE_CATALOG, getExercise } from "./training-catalog.mjs";
import { createDailyTrainingSessionRecord, localTrainingDateKey } from "./training-day-session.mjs";
import { buildAgendaDailyExercises } from "./training-agenda-daily-sync.mjs";
import { buildCatalogRoutine } from "./training-routine-builder.mjs";
import { buildTrainingProgress } from "./training-progress.mjs";
import { buildMuscleMap, muscleMapMarkup } from "./muscle-map.mjs";
import { buildTrainingRecoveryInsights, buildTrainingRecoveryGuidance } from "./training-recovery-insights.mjs";
import { buildDashboardControlModel } from "./dashboard-control.mjs";
import { buildHomeExperience, HOME_FOCUS_OPTIONS, normalizeHomeFocuses } from "./home-experience.mjs";
import { buildWeeklyFoodSummary } from "./weekly-food-summary.mjs";
import { buildDailyReview, buildDailyReviewDashboard, dailyReviewRecordId } from "./daily-review.mjs";
import { compareUpdatedAt, shouldPreferLocal, makeDeleteTombstone } from "./sync-core.mjs";
import { validateBackupOutboxConsistency } from "./backup-outbox-consistency.mjs";
import { assertCurrentProfilePreferenceKey, assertCurrentProfileRecord, isCurrentProfilePreferenceKey, isCurrentProfileOutbox, isCurrentProfileRecord, normalizeProfilePreferenceKey } from "./profile-isolation.mjs";
import { isAllowedFitoEndpoint } from "./fito-endpoint-security.mjs";
import { encryptBackupEnvelope, decryptBackupEnvelope } from "./backup-crypto.mjs";
import { createVault, unlockVaultWithPassword, unlockVaultWithRecovery, rotateVaultRecoveryKey, createDeviceUnlock, unlockVaultWithDeviceRecord } from "./vault-crypto.mjs";
import { prepareEncryptedVaultRestore, scopeVaultRestorePayload } from "./vault-restore.mjs";
import { restoreVaultFromPlan, createIndexedDbVaultRestoreAdapter } from "./vault-restore-transaction.mjs";
import { migrateLocalDataToVault } from "./vault-migration.mjs";
import { createIndexedDbVaultMigrationAdapter, createIndexedDbVaultRepositoryAdapter } from "./indexeddb-vault-adapter.mjs";
import { VaultRuntime } from "./vault-runtime.mjs";
import { FamilyVaultRuntime } from "./family-vault-runtime.mjs";
import { EncryptedVaultRepository } from "./vault-repository.mjs";
import { migrateLegacyDataToFamilyVault } from "./family-vault-migration.mjs";
import { buildFamilyVaultCutoverPlan } from "./family-vault-cutover.mjs";
import { persistFamilyVaultCutoverPlan, createIndexedDbFamilyVaultCutoverAdapter } from "./family-vault-cutover-persistence.mjs";
import { createFamilyVaultBackupEnvelope, prepareFamilyVaultBackupRestore } from "./family-vault-backup.mjs";
import { persistFamilyVaultRestorePlan, createIndexedDbFamilyVaultRestoreRepository } from "./family-vault-restore-persistence.mjs";
import { createVaultLifecycle } from "./vault-lifecycle.mjs";
import { resolvePendingVaultOwnership } from "./vault-pending-ownership.mjs";
import { assertFamilyVaultLegacyCloudSyncAllowed } from "./family-vault-sync-policy.mjs";
import { createFamilyVaultSyncCoordinator } from "./family-vault-sync-coordinator.mjs";
import { createFamilyVaultSyncSession } from "./family-vault-sync-session.mjs";
import { createFamilyVaultOwnerScopedMigration } from "./family-vault-owner-scoped-migration.mjs";
import { authenticateFamilyAdmin, resetFamilyProfilePin } from "./family-profiles.mjs";
import { FamilyProfileKeyring, createFamilyAccessWithOwner, addFamilyProfileWithDataKey, ensureFamilyProfileDataKeys, familyProfileDescriptorsFromState } from "./family-profile-keyring.mjs";
import { createFamilyVaultOwnerGrantIssuer } from "./family-vault-owner-grant-issuer.mjs";
import { createFamilyVaultRecipientDeviceOnboarding } from "./family-vault-recipient-device-onboarding.mjs";
import { createFamilyVaultActiveStorageContext, clearFamilyVaultRecipientContextAndRestoreLocalProfile } from "./family-vault-active-storage-context.mjs";
import { createFirestoreFamilyVaultRecipientAdapter } from "./firestore-family-vault-recipient-adapter.mjs";

// Firebase se carga de forma diferida: si el CDN falla o el dispositivo está
// desconectado, la interfaz local debe seguir funcionando.
let initializeApp, getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
    signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, reload, signOut,
    getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, runTransaction, writeBatch, serverTimestamp,
    query, where, orderBy, startAfter, limit, documentId;
let firebaseReady = false, authBound = false, firebaseInitPromise = null;
async function loadFirebaseSDK(){
  if(firebaseReady) return true;
  const [appSDK, authSDK, dbSDK] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js"),
    import("https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js")
  ]);
  ({initializeApp}=appSDK);
  ({getAuth,onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,sendPasswordResetEmail,sendEmailVerification,reload,signOut}=authSDK);
  ({getFirestore,collection,doc,getDoc,getDocs,setDoc,updateDoc,deleteDoc,onSnapshot,runTransaction,writeBatch,serverTimestamp,
    query,where,orderBy,startAfter,limit,documentId}=dbSDK);
  firebaseReady=true;
  return true;
}
(()=>{"use strict";
const firebaseConfig=resolveFirebaseRuntimeConfig(location.hostname);
let firebaseApp=null,auth=null,cloud=null,currentUser=null,currentMembership=null,localDataBlocked=false,localDataForeign=false,localDataUnclaimed=false,authBooting=true,signedOutByUser=false,cloudUnsub=null,prefsUnsub=null,membershipUnsub=null,syncBusy=false,syncRequested=false,syncAllowed=false,onlineHandler=null,visibilityHandler=null;
const NIUMI_GROUP_ID="niumioax-main";
// Staged integration only. Keep false until rules and two-device rollout are explicitly approved.
const FAMILY_VAULT_SYNC_ENABLED=false;
const APP_VERSION="3.3.0-integral-wellbeing",DB="niumi_integral_10",VER=16,STORE="records",PREF="prefs",OUTBOX="outbox",VAULT="vaultMeta";
let vaultDescriptor=null,vaultSessionKey=null,vaultRuntime=null,vaultRememberDeviceUntil=null,vaultPlaintextPurged=false,vaultLifecycle=null,vaultVisibilityHandler=null,vaultPageHideHandler=null,vaultShield=null,vaultRestorePlan=null,ownerClaimBusy=false;
function encryptedStorage(){if(!vaultDescriptor)return null;if(!vaultRuntime)throw new Error("La bóveda está configurada pero no está disponible. Se bloqueó el acceso sin usar datos en texto claro.");return vaultRuntime.getStorage();}
function assertLegacyCloudSyncAllowed(operation="sincronización"){return assertFamilyVaultLegacyCloudSyncAllowed(operation,!!vaultDescriptor)}
async function initializeFirebase(){if(firebaseApp){auth=getAuth(firebaseApp);cloud=getFirestore(firebaseApp);return true}if(firebaseInitPromise)return firebaseInitPromise;firebaseInitPromise=(async()=>{await loadFirebaseSDK();firebaseApp=initializeApp(firebaseConfig);auth=getAuth(firebaseApp);cloud=getFirestore(firebaseApp);return true})();try{return await firebaseInitPromise}catch(error){firebaseInitPromise=null;throw error}}
let db, editingId=null;
let pendingMealNutritionCalculation=null,pendingNaturalMealCalculator=null,pendingNaturalMealAutoCalculate=false;
let activeProfileId="owner", familyProfiles=[], legacyProfilesArchive=[];
const activeRecipientStorageContext=createFamilyVaultActiveStorageContext();
const FAMILY_PREF="_familyProfiles";
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
// Módulos retirados de la navegación por simplificación: conservan código y registros.
// Reponerlos requiere volver a incluirlos en index.html y retirarlos del test de poda.
const HIDDEN_MODULES=["profesionales","recuperacion","deportivo","lesiones","agenda","objetivos","alimentos","listaCompras","habitos","digestiva","cardiovascular","medicamentos","laboratorios","inventario","presupuesto"];
const labels={inventario:"Inventario de despensa",inicio:"Inicio",perfil:"Mi perfil y evaluación",progreso:"Mi evolución",nutricion:"Nutrición y comidas",alimentos:"Base de alimentos",recetas:"Recetas y menús",ejercicio:"Ejercicio y rutinas",hidratacion:"Hidratación",sueno:"Sueño y recuperación",habitos:"Hábitos y bienestar",digestiva:"Salud digestiva",suplementos:"Suplementos",medicamentos:"Medicamentos",laboratorios:"Laboratorios",cardiovascular:"Salud cardiovascular",mental:"Bienestar emocional",deportivo:"Rendimiento deportivo",lesiones:"Lesiones y movilidad",sustancias:"Alcohol y sustancias",compras:"Compras e inventario",finanzas:"Presupuesto bienestar",familia:"Grupo familiar",profesionales:"Profesionales",dispositivos:"Dispositivos",fito:"Fito",ciencia:"Biblioteca científica",reportes:"Reportes",privacidad:"Privacidad y seguridad",ajustes:"Ajustes",plansemanal:"Planificador semanal",rutinas:"Biblioteca de rutinas",objetivos:"Objetivos y metas",recuperacion:"Recuperación y fatiga",listaCompras:"Lista de compras",presupuesto:"Presupuesto personal",agenda:"Agenda de bienestar",checkin:"Revisión diaria",fitoDiario:"Bitácora de Fito",fuentes:"Fuentes científicas",gamificacion:"RANK",trainingTodayPage:"Sesión de hoy",trainingRoutinePage:"Generar rutina",trainingProgressPage:"Progreso de entrenamiento",trainingRecoveryPage:"Recuperación del entrenamiento",trainingHistoryPage:"Historial de entrenamiento"};
const configs={
perfil:{icon:"◎",desc:"Construye tu punto de partida. Puedes completar tu perfil por etapas.",fields:[["Nombre o alias","text","displayName"],["Edad","number","age"],["Estatura (cm)","number","height"],["Peso actual (kg)","number","weight"],["Peso objetivo (kg)","number","targetWeight"],["Objetivo principal","select","goal",["Perder grasa conservando músculo","Ganar masa muscular","Recomposición corporal","Mantener peso y mejorar hábitos","Rendimiento deportivo","Otro"]],["Sexo biológico (opcional)","select","sex",["Femenino","Masculino","Prefiero no responder","Otro contexto clínico"]],["Nivel de actividad","select","activity",["Sedentario","Ligero","Moderado","Alto","Muy alto"]],["Antecedentes, restricciones o notas","textarea","healthNotes"]],hint:"La evaluación no sustituye una valoración profesional. Los datos clínicos y antropométricos de este prototipo se guardan localmente sin cifrado."},
nutricion:{icon:"◒",desc:"Describe lo que comiste con tus propias palabras. NIÚMI separa los alimentos y distingue cantidades confirmadas de datos pendientes; no inventa porciones ni nutrientes.",fields:[["Describe tu comida","textarea","food","Ej. Omelette de dos huevos con salchicha, quesillo y jitomate. Agua de maracuyá endulzada."],["Costo estimado (MXN, opcional)","number","cost"],["Tipo de comida","select","meal",["Desayuno","Colación","Comida","Cena","Bebida"]],["Cantidad / porción","text","portion","Ej. 1 pieza, 150 g"],["Preparación","select","preparation",["Crudo","Cocido","Asado","Horneado","Frito","Preparado / receta"]],["Energía (kcal, opcional)","number","calories"],["Proteína (g, opcional)","number","protein"],["Carbohidratos (g, opcional)","number","carbs"],["Grasas (g, opcional)","number","fat"],["Fibra (g, opcional)","number","fiber"],["Sodio (mg, opcional)","number","sodium"],["Hora","time","time"],["Hambre antes (1–10)","number","hunger"],["Saciedad después (1–10)","number","satiety"],["Notas","textarea","notes"]],hint:"Registra los nutrientes desde una etiqueta o fuente confiable. Si no conoces un valor, déjalo vacío; no se contará como cero confirmado."},
alimentos:{icon:"▦",desc:"Catálogo personal de alimentos, marcas, ingredientes y preparaciones.",fields:[["Nombre del alimento","text","food"],["Marca (opcional)","text","brand"],["Estado/preparación","select","state",["Crudo","Cocido","Asado","Hervido","Frito","Fundido","Empacado"]],["Porción de referencia","text","portion"],["Energía (kcal por porción)","number","calories"],["Proteína (g)","number","protein"],["Carbohidratos (g)","number","carbs"],["Grasas (g)","number","fat"],["Fibra (g, opcional)","number","fiber"],["Sodio (mg, opcional)","number","sodium"],["Fuente de información","text","source"],["Tipo de fuente","select","sourceType",["Etiqueta del producto","Base de datos oficial","Captura manual","Importación"]],["Referencia / URL / identificador de fuente (opcional)","text","sourceReference"],["Fecha de consulta o captura (opcional)","date","sourceDate"],["Notas / etiqueta","textarea","notes"]]},
recetas:{icon:"♨",desc:"Guarda recetas, ingredientes, cantidades, porciones, preparación y costo.",fields:[["Nombre de receta","text","name"],["Porciones","number","servings"],["Tiempo (min)","number","minutes"],["Ingredientes y cantidades","textarea","ingredients"],["Preparación","textarea","method"],["Energía total (kcal, opcional)","number","calories"],["Proteína total (g, opcional)","number","protein"],["Carbohidratos totales (g, opcional)","number","carbs"],["Grasas totales (g, opcional)","number","fat"],["Costo estimado total (MXN)","number","cost"],["Notas / sustituciones","textarea","notes"]]},
ejercicio:{icon:"⌁",desc:"Registra entrenamiento, cargas, duración, esfuerzo y recuperación.",fields:[["Actividad / ejercicio","text","activity","Ej. Fuerza tren inferior"],["Tipo","select","type",["Fuerza","Cardio","Movilidad","Flexibilidad","Equilibrio","Deporte","Rehabilitación indicada"]],["Duración (min)","number","duration"],["Series","number","sets"],["Repeticiones","text","reps"],["Carga (kg)","number","load"],["Esfuerzo percibido (1–10)","number","rpe"],["Dolor o molestias","text","pain"],["Notas","textarea","notes"]],hint:"Detén la actividad ante síntomas de alarma. NIÚMI no diagnostica lesiones ni prescribe rehabilitación clínica."},
hidratacion:{icon:"◌",desc:"Registra agua natural, mineral y bebidas preparadas. El tipo de endulzado y el volumen se capturan por separado; no se presuponen.",fields:[["Bebida","select","drink",["Agua natural","Agua mineral","Agua de sabor","Café","Té","Leche","Bebida deportiva","Otra"]],["Sabor / preparación (opcional)","text","flavor","Ej. Maracuyá, jamaica, horchata, limón"],["¿Cómo está endulzada?","select","sweetening",["Sin endulzar","Con azúcar","Con miel","Con edulcorante","No sé / no recuerdo","No aplica"]],["Cantidad de azúcar, miel o endulzante (g, opcional)","number","sweetenerGrams"],["Cantidad (ml)","number","amount"],["Hora","time","time"],["Notas","text","notes"]]},
sueno:{icon:"☾",desc:"Observa duración, calidad, horarios y recuperación.",fields:[["Horas dormidas","number","hours"],["Calidad (1–5)","number","quality"],["Hora de dormir","time","bedtime"],["Hora de despertar","time","wake"],["Despertares","number","awakenings"],["Energía al despertar (1–10)","number","energy"],["Notas","textarea","notes"]]},
habitos:{icon:"✳",desc:"Seguimiento amable de hábitos, ánimo, estrés y obstáculos cotidianos.",fields:[["Hábito / observación","text","habit"],["Categoría","select","category",["Bienestar","Ánimo","Estrés","Hambre","Antojo","Energía","Adherencia","Otro"]],["Intensidad (1–10)","number","intensity"],["¿Se cumplió?","select","completed",["Sí","Parcialmente","No aplica","No"]],["Notas","textarea","notes"]]},
digestiva:{icon:"◉",desc:"Diario de síntomas digestivos, alimentos relacionados y observaciones. No genera diagnósticos.",fields:[["Síntoma / observación","text","symptom"],["Intensidad (1–10)","number","intensity"],["Momento","select","timing",["Antes de comer","Después de comer","Al despertar","Durante el día","Noche"]],["Alimento relacionado (si aplica)","text","food"],["Evacuación / escala Bristol (opcional)","select","bristol",["1","2","3","4","5","6","7","No registrar"]],["Notas","textarea","notes"]],hint:"Sangrado, dolor intenso, deshidratación u otros síntomas graves requieren valoración profesional; no esperes a una aplicación."},
suplementos:{icon:"✧",desc:"Registra productos, dosis, objetivos, evidencia consultada y posibles precauciones.",fields:[["Producto / marca","text","product"],["Ingrediente activo","text","ingredient"],["Dosis indicada en etiqueta o prescripción","text","dose"],["Frecuencia","text","frequency"],["Objetivo","text","purpose"],["Fuente / evidencia","text","evidence"],["Notas y posibles interacciones a consultar","textarea","notes"]],hint:"No inicies, suspendas ni modifiques suplementos o tratamientos basándote únicamente en esta aplicación."},
medicamentos:{icon:"＋",desc:"Registro personal de medicamentos prescritos y recordatorios informativos.",fields:[["Medicamento","text","medicine"],["Dosis prescrita","text","dose"],["Horario","text","schedule"],["Duración / fecha final","text","duration"],["Profesional que indicó","text","professional"],["Notas","textarea","notes"]],hint:"Este registro no prescribe ni modifica dosis. Confirma cambios e interacciones con médico o farmacéutico."},
laboratorios:{icon:"⌗",desc:"Organiza resultados de laboratorio, fechas, unidades y preguntas para consulta.",fields:[["Estudio / analito","text","test"],["Resultado","text","result"],["Unidad","text","unit"],["Rango de referencia del laboratorio","text","range"],["Fecha del estudio","date","date"],["Archivo / referencia (no se carga aún)","text","file"],["Preguntas para profesional","textarea","questions"]],hint:"No se interpretan resultados automáticamente en esta versión. Los rangos dependen del laboratorio y del contexto clínico."},
cardiovascular:{icon:"♡",desc:"Registro de presión arterial, frecuencia cardiaca y observaciones.",fields:[["Presión sistólica (mmHg)","number","systolic"],["Presión diastólica (mmHg)","number","diastolic"],["Frecuencia cardiaca (lpm)","number","heartRate"],["Contexto de medición","select","context",["Reposo","Después de actividad","Al despertar","Otro"]],["Fecha y hora","datetime-local","date"],["Notas","textarea","notes"]],hint:"Una lectura aislada no establece un diagnóstico. Ante dolor torácico, dificultad respiratoria intensa o desmayo, busca atención urgente."},
mental:{icon:"☼",desc:"Espacio de autoobservación emocional y hábitos de bienestar.",fields:[["Estado de ánimo","select","mood",["Muy bien","Bien","Neutral","Bajo","Muy bajo","Prefiero no decir"]],["Disposición para entrenar","select","trainingReadiness",["Con mucha energía","Con ganas","Me siento neutral","Con poco ánimo","Prefiero descansar"]],["Estrés (1–10)","number","stress"],["Energía (1–10)","number","energy"],["Hambre emocional / antojos","text","craving"],["Situación o detonante","textarea","trigger"],["Qué podría ayudar hoy","textarea","support"]],hint:"No diagnostica trastornos de salud mental. Si estás en peligro inmediato, busca ayuda de emergencia o una persona de confianza."},
deportivo:{icon:"⚑",desc:"Rendimiento, pruebas funcionales, resistencia, fuerza y recuperación.",fields:[["Prueba / indicador","text","test"],["Resultado","text","result"],["Unidad","text","unit"],["Nivel de esfuerzo","number","effort"],["Fecha","date","date"],["Contexto y condiciones","textarea","notes"]]},
lesiones:{icon:"◇",desc:"Registra molestias, limitaciones y adaptaciones para conversar con un profesional.",fields:[["Zona / molestia","text","area"],["Descripción","textarea","description"],["Intensidad (0–10)","number","intensity"],["Actividad relacionada","text","activity"],["Qué lo modifica","textarea","modifiers"],["Valoración profesional (si existe)","textarea","professional"]],hint:"No es una herramienta de diagnóstico. Dolor súbito intenso, pérdida de fuerza o sensibilidad o incapacidad funcional requieren valoración."},
sustancias:{icon:"◍",desc:"Registro voluntario y confidencial de consumo y contexto, sin juicios.",fields:[["Sustancia","select","substance",["Alcohol","Tabaco","Nicotina","Cannabis","Otra","Prefiero no especificar"]],["Cantidad / unidad","text","amount"],["Frecuencia","text","frequency"],["Contexto","text","context"],["Relación con sueño/ánimo/actividad","textarea","notes"]]},
compras:{icon:"🛒",desc:"Lista de compras, cantidades, precios unitarios y reposición.",fields:[["Producto","text","product"],["Cantidad","text","quantity"],["Precio (MXN)","number","price"],["Tienda / mercado","text","store"],["Fecha","date","date"],["¿Comprado?","select","bought",["Pendiente","Comprado"]]]},inventario:{icon:"▤",desc:"Existencias reales de refrigerador, congelador y despensa. Registra cantidades y costos para planear sin compras innecesarias.",fields:[["Alimento o producto","text","product"],["Cantidad disponible","number","quantity"],["Unidad","select","unit",["g","kg","ml","L","pieza","paquete"]],["Equivalencia por pieza/paquete (opcional)","number","equivalenceValue","Ej. 150"],["Unidad de equivalencia","select","equivalenceUnit",["g","kg","ml","L"]],["Densidad (g/ml, opcional)","number","densityGPerMl","Ej. 1.03"],["Ubicación","select","storage",["Refrigerador","Congelador","Despensa"]],["Costo total estimado (MXN)","number","cost"],["Caducidad (opcional)","date","expiry"],["Estado","select","status",["Disponible","Agotado","Reservado"]],["Notas","textarea","notes"]],hint:"Para piezas o paquetes, indica cuánto pesa o contiene cada unidad. Para comparar ml con gramos, añade densidad en g/ml. Si no conoces la equivalencia, déjala vacía y no se calcularán faltantes."},
finanzas:{icon:"＄",desc:"Presupuesto de bienestar y gastos personales. No se conecta a cuentas bancarias.",fields:[["Concepto","text","concept"],["Categoría","select","category",["Alimentos","Suplementos","Consultas","Estudios","Actividad física","Dispositivos","Otro"]],["Importe (MXN)","number","amount"],["Fecha","date","date"],["Notas","text","notes"]]},
familia:{icon:"⌂",desc:"Perfiles familiares locales y administración de accesos.",fields:[],hint:"Los perfiles internos y las invitaciones Firebase son sistemas distintos. El cambio de perfil seguirá bloqueado hasta disponer de cifrado independiente por integrante."},
profesionales:{icon:"♧",desc:"Organiza profesionales, citas, preguntas y documentos que quieras preparar.",fields:[["Nombre del profesional","text","name"],["Especialidad","text","specialty"],["Fecha de consulta","date","date"],["Contacto / referencia","text","contact"],["Preguntas para consulta","textarea","questions"],["Indicaciones recibidas (resumen)","textarea","notes"]]},
dispositivos:{icon:"▣",desc:"Centro de dispositivos vinculados a tu cuenta. Puedes consultar los navegadores que han iniciado sesión.",fields:[["Dispositivo / aplicación","text","device"],["Tipo de dato","select","type",["Actividad","Sueño","Peso","Frecuencia cardiaca","Presión arterial","Otro"]],["Método de importación previsto","select","method",["Manual","CSV","JSON","Integración futura"]],["Notas","textarea","notes"]],hint:"Apple Health y Health Connect no están conectados. La PWA no obtiene sus datos automáticamente."},
ciencia:{icon:"⌘",desc:"Organiza preguntas y fuentes científicas para revisar. No se inventan referencias ni se presenta esta lista como biblioteca validada.",fields:[["Tema / pregunta","text","topic"],["Fuente o DOI / URL","text","source"],["Tipo de evidencia","select","type",["Guía clínica","Revisión sistemática","Metaanálisis","Ensayo clínico","Estudio observacional","Otro"]],["Fecha de publicación","date","date"],["Calidad / limitaciones por revisar","textarea","notes"]]},
progreso:{icon:"↗",desc:"Seguimiento longitudinal de medidas y evolución. Prioriza tendencias, no fluctuaciones aisladas.",fields:[["Tipo de medición","select","measure",["Peso (kg)","Estatura (cm)","Grasa corporal (%)","Cintura (cm)","Cadera (cm)","Frecuencia cardiaca reposo","Presión arterial","Fuerza / rendimiento","Otra"]],["Valor","text","value"],["Unidad","text","unit"],["Fecha","date","date"],["Contexto / método","textarea","notes"]]},
reportes:{icon:"▤",desc:"Resumen de registros locales y exportación de datos.",fields:[]},
privacidad:{icon:"⬡",desc:"Estado transparente de las protecciones disponibles en este prototipo.",fields:[]},
ajustes:{icon:"⚙",desc:"Solo se muestran preferencias que la app aplica hoy. El tema claro/oscuro se cambia con el botón de la barra superior; idioma, unidades y notificaciones aún no están disponibles.",fields:[["Nombre visible","text","displayName"]]}
  ,plansemanal:{icon:"▦",desc:"Organiza tus comidas de la semana y registra ideas de preparación. Los valores nutricionales solo se calculan cuando los capturas.",fields:[["Día","select","day",["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"]],["Tiempo de comida","select","meal",["Desayuno","Colación","Comida","Cena"]],["Platillo / idea","text","dish"],["Porciones","number","servings"],["Preparación anticipada","select","prep",["Sí","No","Parcial"]],["Notas","textarea","notes"]]},
  rutinas:{icon:"⌁",desc:"Construye una biblioteca personal de ejercicios y rutinas. Registra parámetros; no constituye una prescripción clínica.",fields:[["Nombre de rutina","text","name"],["Objetivo","select","goal",["Fuerza","Hipertrofia","Resistencia","Movilidad","Flexibilidad","Equilibrio","General"]],["Grupo / patrón","text","pattern"],["Ejercicios y orden","textarea","exercises"],["Series y repeticiones","text","setsReps"],["Descanso (segundos)","number","rest"],["Frecuencia semanal","number","frequency"],["Notas","textarea","notes"]]},
  objetivos:{icon:"◎",desc:"Define metas observables y revisa avances sin convertir el seguimiento en una obligación rígida.",fields:[["Objetivo","text","goal"],["Área","select","area",["Nutrición","Actividad","Fuerza","Movilidad","Sueño","Hidratación","Bienestar","Otra"]],["Indicador de avance","text","metric"],["Valor inicial","text","start"],["Meta","text","target"],["Fecha objetivo","date","due"],["Estado","select","status",["En curso","En pausa","Completado","Cancelado"]],["Próximo paso","textarea","nextStep"]]},
  recuperacion:{icon:"☾",desc:"Observa fatiga, descanso y recuperación percibida para contextualizar tu actividad.",fields:[["Fecha","date","date"],["Fatiga (1–10)","number","fatigue"],["Dolor muscular (1–10)","number","soreness"],["Estrés (1–10)","number","stress"],["Calidad de recuperación (1–5)","number","recovery"],["Descanso realizado","select","rest",["Completo","Activo","Parcial","No"]],["Notas","textarea","notes"]]},
  listaCompras:{icon:"🛒",desc:"Crea listas de compras vinculadas a tus alimentos y recetas. Marca productos y registra cantidades y costos estimados.",fields:[["Producto","text","item"],["Categoría","select","category",["Frutas y verduras","Proteínas","Lácteos","Cereales y leguminosas","Despensa","Bebidas","Higiene","Otro"]],["Cantidad","text","quantity"],["Costo estimado (MXN)","number","cost"],["Prioridad","select","priority",["Alta","Media","Baja"]],["Estado","select","status",["Pendiente","Comprado","No disponible","Ya no se necesita"]],["Tienda","text","store"],["Notas","textarea","notes"]]},
  presupuesto:{icon:"＄",desc:"Registra gastos relacionados con alimentación, actividad y bienestar. Es un control personal, no una herramienta bancaria.",fields:[["Concepto","text","concept"],["Categoría","select","category",["Alimentos","Suplementos","Gimnasio","Equipo","Profesionales","Estudios","Otros"]],["Tipo","select","type",["Gasto","Presupuesto"]],["Monto (MXN)","number","amount"],["Fecha","date","date"],["Frecuencia","select","frequency",["Único","Semanal","Quincenal","Mensual"]],["Notas","textarea","notes"]]},
  agenda:{icon:"▣",desc:"Organiza citas, evaluaciones, entrenamientos y recordatorios personales. No envía notificaciones externas todavía.",fields:[["Actividad / cita","text","title"],["Tipo","select","type",["Consulta profesional","Entrenamiento","Evaluación","Compra","Preparación de alimentos","Otro"]],["Fecha","date","date"],["Hora","time","time"],["Lugar / enlace","text","location"],["Estado","select","status",["Pendiente","Confirmado","Realizado","Cancelado"]],["Notas","textarea","notes"]]},
  checkin:{icon:"✳",desc:"Haz una revisión breve del día: energía, ánimo, adherencia y una acción pequeña para mañana.",fields:[["Fecha","date","date"],["Energía (1–10)","number","energy"],["Ánimo","select","mood",["Muy bien","Bien","Neutral","Bajo","Muy bajo","Prefiero no decir"]],["Estrés (1–10)","number","stress"],["Qué salió bien","textarea","wins"],["Dificultad principal","textarea","challenge"],["Una acción pequeña para mañana","textarea","next"]]},
  fitoDiario:{icon:"✧",desc:"Guarda preguntas, reflexiones y respuestas de apoyo local. Fito todavía no usa un modelo de IA ni sustituye atención profesional.",fields:[["Tema","select","topic",["Nutrición","Ejercicio","Sueño","Hábitos","Motivación","Bienestar emocional","Otro"]],["Pregunta o reflexión","textarea","question"],["Qué me gustaría conseguir","textarea","goal"],["Próxima acción","textarea","action"]]},
  fuentes:{icon:"⌘",desc:"Biblioteca científica curada con reglas y fuentes verificables; debajo, tus fuentes personales declaradas por ti y no verificadas.",fields:[["Título de la fuente","text","title"],["Autor / institución","text","author"],["DOI o URL","text","url","10.xxxx/… o https://…"],["Año","number","year"],["Tipo de evidencia","select","evidence",["Guía clínica","Revisión sistemática","Metaanálisis","Ensayo clínico","Estudio observacional","Documento institucional","Otro"]],["Pregunta que responde","textarea","question"],["Limitaciones / notas","textarea","limitations"]]}
};
const sectionDescriptions={alimentos:"Biblioteca personal",recetas:"Cocina y planificación",digestiva:"Síntomas y observaciones",suplementos:"Productos y evidencia",medicamentos:"Tratamientos prescritos",laboratorios:"Resultados y consultas",cardiovascular:"Indicadores y tendencias",mental:"Ánimo y autocuidado",deportivo:"Capacidad funcional",lesiones:"Molestias y adaptaciones",sustancias:"Registro voluntario",compras:"Lista inteligente",finanzas:"Gastos de bienestar",familia:"Colaboración con privacidad",profesionales:"Consultas y seguimiento",dispositivos:"Integraciones opcionales",ciencia:"Fuentes y evidencia",progreso:"Mediciones y evolución"};
function openDB(){return new Promise((res,rej)=>{let r=indexedDB.open(DB,VER);r.onupgradeneeded=()=>{let d=r.result;if(!d.objectStoreNames.contains(STORE))d.createObjectStore(STORE,{keyPath:"id"});if(!d.objectStoreNames.contains(PREF))d.createObjectStore(PREF,{keyPath:"key"});if(!d.objectStoreNames.contains(OUTBOX))d.createObjectStore(OUTBOX,{keyPath:"opId"});if(!d.objectStoreNames.contains(VAULT))d.createObjectStore(VAULT,{keyPath:"id"});if(!d.objectStoreNames.contains("vaultRecords"))d.createObjectStore("vaultRecords",{keyPath:"id"});if(!d.objectStoreNames.contains("vaultPreferences"))d.createObjectStore("vaultPreferences",{keyPath:"id"});if(!d.objectStoreNames.contains("vaultOutbox"))d.createObjectStore("vaultOutbox",{keyPath:"id"});if(!d.objectStoreNames.contains("restoreVaultRecords"))d.createObjectStore("restoreVaultRecords",{keyPath:"id"});if(!d.objectStoreNames.contains("restoreVaultPreferences"))d.createObjectStore("restoreVaultPreferences",{keyPath:"id"});if(!d.objectStoreNames.contains("restoreVaultOutbox"))d.createObjectStore("restoreVaultOutbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyRestoreVaultRecords"))d.createObjectStore("familyRestoreVaultRecords",{keyPath:"id"});if(!d.objectStoreNames.contains("familyRestoreVaultPreferences"))d.createObjectStore("familyRestoreVaultPreferences",{keyPath:"id"});if(!d.objectStoreNames.contains("familyRestoreVaultOutbox"))d.createObjectStore("familyRestoreVaultOutbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyRestoreVaultInbox"))d.createObjectStore("familyRestoreVaultInbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyRestoreVaultClocks"))d.createObjectStore("familyRestoreVaultClocks",{keyPath:"id"});if(!d.objectStoreNames.contains("familyRestoreVaultCursors"))d.createObjectStore("familyRestoreVaultCursors",{keyPath:"id"});if(!d.objectStoreNames.contains("familyRestoreVaultTombstones"))d.createObjectStore("familyRestoreVaultTombstones",{keyPath:"id"});if(!d.objectStoreNames.contains("familyVaultRecords"))d.createObjectStore("familyVaultRecords",{keyPath:"id"});if(!d.objectStoreNames.contains("familyVaultPreferences"))d.createObjectStore("familyVaultPreferences",{keyPath:"id"});if(!d.objectStoreNames.contains("familyVaultOutbox"))d.createObjectStore("familyVaultOutbox",{keyPath:"id"});if(!d.objectStoreNames.contains("profileVaultRecords"))d.createObjectStore("profileVaultRecords",{keyPath:"id"});if(!d.objectStoreNames.contains("profileVaultPreferences"))d.createObjectStore("profileVaultPreferences",{keyPath:"id"});if(!d.objectStoreNames.contains("profileVaultOutbox"))d.createObjectStore("profileVaultOutbox",{keyPath:"id"});if(!d.objectStoreNames.contains("profileVaultInbox"))d.createObjectStore("profileVaultInbox",{keyPath:"id"});if(!d.objectStoreNames.contains("profileVaultClocks"))d.createObjectStore("profileVaultClocks",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerMigrationRecords"))d.createObjectStore("familyOwnerMigrationRecords",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerMigrationPreferences"))d.createObjectStore("familyOwnerMigrationPreferences",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerMigrationOutbox"))d.createObjectStore("familyOwnerMigrationOutbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerMigrationInbox"))d.createObjectStore("familyOwnerMigrationInbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerMigrationClocks"))d.createObjectStore("familyOwnerMigrationClocks",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerMigrationCursors"))d.createObjectStore("familyOwnerMigrationCursors",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerMigrationTombstones"))d.createObjectStore("familyOwnerMigrationTombstones",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerVaultRecords"))d.createObjectStore("familyOwnerVaultRecords",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerVaultPreferences"))d.createObjectStore("familyOwnerVaultPreferences",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerVaultOutbox"))d.createObjectStore("familyOwnerVaultOutbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerVaultInbox"))d.createObjectStore("familyOwnerVaultInbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerVaultClocks"))d.createObjectStore("familyOwnerVaultClocks",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerVaultCursors"))d.createObjectStore("familyOwnerVaultCursors",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerVaultTombstones"))d.createObjectStore("familyOwnerVaultTombstones",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRestoreRecords"))d.createObjectStore("familyOwnerRestoreRecords",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRestorePreferences"))d.createObjectStore("familyOwnerRestorePreferences",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRestoreOutbox"))d.createObjectStore("familyOwnerRestoreOutbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRestoreInbox"))d.createObjectStore("familyOwnerRestoreInbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRestoreClocks"))d.createObjectStore("familyOwnerRestoreClocks",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRestoreCursors"))d.createObjectStore("familyOwnerRestoreCursors",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRestoreTombstones"))d.createObjectStore("familyOwnerRestoreTombstones",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRollbackRecords"))d.createObjectStore("familyOwnerRollbackRecords",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRollbackPreferences"))d.createObjectStore("familyOwnerRollbackPreferences",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRollbackOutbox"))d.createObjectStore("familyOwnerRollbackOutbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRollbackInbox"))d.createObjectStore("familyOwnerRollbackInbox",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRollbackClocks"))d.createObjectStore("familyOwnerRollbackClocks",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRollbackCursors"))d.createObjectStore("familyOwnerRollbackCursors",{keyPath:"id"});if(!d.objectStoreNames.contains("familyOwnerRollbackTombstones"))d.createObjectStore("familyOwnerRollbackTombstones",{keyPath:"id"});};r.onsuccess=()=>{db=r.result;res(db)};r.onerror=()=>rej(r.error)})}
function txStore(name,mode="readonly"){return db.transaction(name,mode).objectStore(name)}
// Perfiles familiares locales: PIN con PBKDF2; esto es un bloqueo de interfaz,
// no una identidad Firebase ni una frontera de seguridad contra el titular de la cuenta.
const bytesToB64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const b64ToBytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function pinDigest(pin,salt){const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);return bytesToB64(await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:210000,hash:"SHA-256"},material,256));}
async function checkPin(pin,entry){if(!/^\d{6}$/.test(pin||"")||!entry)return false;return (await pinDigest(pin,b64ToBytes(entry.salt)))===entry.hash;}
async function familyInit(){
  if(vaultDescriptor&&!vaultRuntime){familyProfiles=[];legacyProfilesArchive=[];activeProfileId="owner";return;}
  // Los antiguos perfiles PIN se conservan en el dispositivo para no borrar datos,
  // pero ya no conceden identidad ni acceso a datos de otros usuarios.
  familyProfiles=await getPref(FAMILY_PREF)||[];
  legacyProfilesArchive=await getPref("_legacyProfilesArchive")||[];
  activeProfileId="owner";
  if(familyProfiles.some(p=>p.id!=="owner")){
    console.warn("NIÚMI: perfiles locales heredados detectados. La sincronización seguirá bloqueada hasta migrarlos individualmente.");
  }
}
async function saveMealHydrationRecordsAtomically(records,{deleteIds=[]}={}) {
 const profileId=activeProfileId;
 if(localDataBlocked)throw new Error("Los datos locales pertenecen a otra cuenta. Inicia sesión con la cuenta propietaria antes de modificarlos.");
 if(!Array.isArray(records)||!Array.isArray(deleteIds)||records.length<1)throw new Error("Mutación de comida e hidratación inválida.");
 const ids=new Set();
 for(const record of records){
  if(!record||typeof record.id!=="string"||!record.id||!record.data||typeof record.data!=="object")throw new Error("Registro inválido en la mutación de comida e hidratación.");
  if(record.profileId&&record.profileId!==profileId)throw new Error("La mutación contiene registros de otro perfil.");
  if(ids.has(record.id))throw new Error("La mutación contiene identificadores duplicados.");
  ids.add(record.id);
 }
 for(const id of deleteIds){if(typeof id!=="string"||!id||ids.has(id))throw new Error("Eliminación inválida o contradictoria en la mutación de comida e hidratación.");ids.add(id);}
 const puts=records.map(record=>({...record,profileId,updatedAt:record.updatedAt||new Date().toISOString(),source:record.source||"local"}));
 if(activeRecipientStorageContext.isActive){
  const grant=activeRecipientStorageContext.current,storage=activeRecipientStorageContext.resolve(grant.profileId);
  if(grant.profileId!==profileId||typeof storage.adapter?.applyAtomic!=="function")throw new Error("El almacenamiento compartido no admite una mutación atómica compatible.");
  await storage.adapter.applyAtomic({puts:puts.map(item=>({dataset:"records",logicalId:item.id,value:item})),deletes:deleteIds.map(logicalId=>({dataset:"records",logicalId}))});
  refreshSyncIndicator();return;
 }
 if(vaultDescriptor){
  const storage=encryptedStorage();
  if(typeof storage.applyProfileMutation!=="function")throw new Error("La bóveda no expone una operación atómica para registros.");
  await storage.applyProfileMutation({puts:puts.map(item=>({kind:"records",item})),deletes:deleteIds.map(id=>({kind:"records",id}))});
  refreshSyncIndicator();return;
 }
 await new Promise((resolve,reject)=>{
  const includeOutbox=!familyProfiles.some(p=>p.id!=="owner");
  const tx=db.transaction(includeOutbox?[STORE,OUTBOX]:[STORE],"readwrite"),store=tx.objectStore(STORE);
  for(const item of puts){
   store.put(item);
   if(includeOutbox){const op={opId:`record:${item.id}`,entity:"record",action:"upsert",id:item.id,payload:item,updatedAt:item.updatedAt,createdAt:new Date().toISOString()};tx.objectStore(OUTBOX).put(op);}
  }
  for(const id of deleteIds){
   store.delete(id);
   if(includeOutbox){const updatedAt=new Date().toISOString();tx.objectStore(OUTBOX).put({opId:`record:${id}`,entity:"record",action:"delete",id,profileId,updatedAt,createdAt:updatedAt});}
  }
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("Falló la transacción local de comida e hidratación."));tx.onabort=()=>reject(tx.error||new Error("Se canceló la transacción local de comida e hidratación."));
 });
 refreshSyncIndicator();
 if(currentUser)flushOutbox().catch(error=>{console.warn("NIÚMI outbox:",error);setCloudStatus("Guardado local · cambios pendientes")});
}
function saveRecord(record,profileId=activeProfileId){if(localDataBlocked)return Promise.reject(new Error("Los datos locales pertenecen a otra cuenta. Inicia sesión con la cuenta propietaria antes de modificarlos."));try{if(activeRecipientStorageContext.isActive){const grant=activeRecipientStorageContext.current;if(profileId!==activeProfileId&&profileId!==grant.profileId)throw new Error("El registro no pertenece al perfil compartido abierto.");if(record?.profileId&&record.profileId!==grant.profileId&&record.profileId!==activeProfileId)throw new Error("El registro pertenece a otro perfil.");return activeRecipientStorageContext.resolve(grant.profileId).saveRecord({...record,profileId:grant.profileId}).then(()=>{refreshSyncIndicator();return undefined});}assertCurrentProfileRecord(record,profileId)}catch(error){return Promise.reject(error)}if(vaultDescriptor)return encryptedStorage().saveRecord({...record,profileId:record.profileId||profileId}).then(()=>{refreshSyncIndicator();return undefined});return new Promise((res,rej)=>{const saved={...record,profileId:record.profileId||profileId,updatedAt:record.updatedAt||new Date().toISOString(),source:record.source||"local"};const op={opId:`record:${saved.id}`,entity:"record",action:"upsert",id:saved.id,payload:saved,updatedAt:saved.updatedAt,createdAt:new Date().toISOString()};let t=db.transaction(familyProfiles.some(p=>p.id!=="owner")?[STORE]:[STORE,OUTBOX],"readwrite");t.objectStore(STORE).put(saved);if(!familyProfiles.some(p=>p.id!=="owner"))t.objectStore(OUTBOX).put(op);t.oncomplete=()=>{res();refreshSyncIndicator();if(currentUser)flushOutbox().catch(e=>{console.warn("NIÚMI outbox:",e);setCloudStatus("Guardado local · cambios pendientes")})};t.onerror=()=>rej(t.error)})}
function allRecords(profileId=activeProfileId){if(localDataBlocked)return Promise.resolve([]);if(activeRecipientStorageContext.isActive){const grant=activeRecipientStorageContext.current;if(profileId!==activeProfileId&&profileId!==grant.profileId)return Promise.reject(new Error("Lectura fuera del perfil compartido abierto."));return activeRecipientStorageContext.resolve(grant.profileId).allRecords().then(rows=>rows.filter(x=>(x.profileId||grant.profileId)===grant.profileId));}if(vaultDescriptor)return encryptedStorage().allRecords().then(rows=>rows.filter(x=>(x.profileId||"owner")===profileId));return new Promise((res,rej)=>{let r=txStore(STORE).getAll();r.onsuccess=()=>res((r.result||[]).filter(x=>(x.profileId||"owner")===profileId));r.onerror=()=>rej(r.error)})}
function getLocalRecordsForOwnershipCheck(){if(activeRecipientStorageContext.isActive)return Promise.reject(new Error("Los perfiles compartidos no participan en comprobaciones de propiedad de la bóveda local."));if(vaultDescriptor)return encryptedStorage().allRecords().then(rows=>rows.filter(x=>(x.profileId||"owner")===activeProfileId));return new Promise((resolve,reject)=>{const request=txStore(STORE).getAll();request.onsuccess=()=>resolve((request.result||[]).filter(x=>(x.profileId||"owner")===activeProfileId));request.onerror=()=>reject(request.error)})}
function prefStorageKey(key,profileId=activeProfileId){assertCurrentProfilePreferenceKey(key,profileId);return normalizeProfilePreferenceKey(key,profileId)}
function getPref(key,profileId=activeProfileId){if(localDataBlocked&&!String(key).startsWith("_"))return Promise.resolve("");if(activeRecipientStorageContext.isActive){const grant=activeRecipientStorageContext.current;const raw=String(key);if(raw.startsWith("_"))return Promise.resolve("");if(profileId!==activeProfileId&&profileId!==grant.profileId)return Promise.reject(new Error("Preferencia fuera del perfil compartido abierto."));const prefix="profile:"+grant.profileId+":";if(raw.startsWith("profile:")&&!raw.startsWith(prefix))return Promise.reject(new Error("Preferencia fuera del perfil compartido abierto."));return activeRecipientStorageContext.resolve(grant.profileId).getPreference(raw.startsWith(prefix)?raw.slice(prefix.length):raw);}const sk=prefStorageKey(key,profileId);if(vaultDescriptor)return encryptedStorage().getPreference(sk);return new Promise(res=>{let r=txStore(PREF).get(sk);r.onsuccess=()=>{if(r.result){res(r.result.value??"");return}if(profileId==="owner"&&!String(key).startsWith("_")){let legacy=txStore(PREF).get(key);legacy.onsuccess=()=>res(legacy.result?.value??"");legacy.onerror=()=>res("");return}res("")};r.onerror=()=>res("")})}
async function getAllLocalPreferences(){if(activeRecipientStorageContext.isActive)throw new Error("El perfil compartido no puede enumerar preferencias de la bóveda propietaria.");if(vaultDescriptor)return encryptedStorage().allPreferences();return new Promise((resolve,reject)=>{const request=txStore(PREF).getAll();request.onsuccess=()=>resolve(request.result||[]);request.onerror=()=>reject(request.error)})}
function setPref(key,value,profileId=activeProfileId){if(localDataBlocked)return Promise.reject(new Error("Los datos locales pertenecen a otra cuenta."));if(activeRecipientStorageContext.isActive){const grant=activeRecipientStorageContext.current;const raw=String(key);if(raw.startsWith("_"))return Promise.reject(new Error("Las preferencias internas no se escriben desde un perfil compartido."));if(profileId!==activeProfileId&&profileId!==grant.profileId)return Promise.reject(new Error("Preferencia fuera del perfil compartido abierto."));const prefix="profile:"+grant.profileId+":";if(raw.startsWith("profile:")&&!raw.startsWith(prefix))return Promise.reject(new Error("Preferencia fuera del perfil compartido abierto."));return activeRecipientStorageContext.resolve(grant.profileId).setPreference(raw.startsWith(prefix)?raw.slice(prefix.length):raw,value).then(()=>refreshSyncIndicator());}const sk=prefStorageKey(key,profileId);if(vaultDescriptor)return encryptedStorage().setPreference(sk,value).then(()=>{refreshSyncIndicator()});return new Promise((res,rej)=>{const updatedAt=new Date().toISOString(),item={key:sk,value,updatedAt};const stores=(String(key).startsWith("_")||familyProfiles.some(p=>p.id!=="owner"))?[PREF]:[PREF,OUTBOX];let t=db.transaction(stores,"readwrite");t.objectStore(PREF).put(item);if(stores.length>1)t.objectStore(OUTBOX).put({opId:`preference:${sk}`,entity:"preference",action:"upsert",id:sk,payload:item,updatedAt,createdAt:updatedAt});t.oncomplete=()=>{res();refreshSyncIndicator();if(currentUser&&!String(key).startsWith("_"))flushOutbox().catch(e=>{console.warn("NIÚMI preferencias:",e);setCloudStatus("Preferencias guardadas localmente · pendientes")})};t.onerror=()=>rej(t.error)})}

function askSecret(message,{numeric=false}={}){
  return new Promise(resolve=>{
    const dialog=document.createElement("dialog");
    dialog.className="family-switch-dialog";
    dialog.innerHTML=`<form method="dialog" class="family-switch-card"><h3>Acceso protegido</h3><p class="module-desc"></p><div class="field"><label>Contraseña o PIN<input type="password" autocomplete="off" ${numeric?'inputmode="numeric" maxlength="6" pattern="[0-9]{6}"':""}></label></div><div class="family-switch-actions"><button type="button" class="btn btn-outline" data-cancel>Cancelar</button><button type="submit" class="btn btn-gold">Continuar</button></div></form>`;
    dialog.querySelector(".module-desc").textContent=message;
    const input=dialog.querySelector("input"),form=dialog.querySelector("form");
    let settled=false;
    const finish=value=>{if(settled)return;settled=true;input.value="";dialog.close();dialog.remove();resolve(value)};
    form.addEventListener("submit",event=>{event.preventDefault();finish(input.value)});
    dialog.querySelector("[data-cancel]").addEventListener("click",()=>finish(null));
    dialog.addEventListener("cancel",()=>finish(null));
    document.body.append(dialog);dialog.showModal();input.focus();
  });
}
// Plantilla inicial de Hoy (sin datos personales): limpiar la vista la
// restaura en vez de vaciarla, porque refreshDashboard solo rellena hosts
// existentes; con innerHTML="" los 3 bloques desaparecían para siempre.
const homeInitialMarkup=$("#page-inicio")?.innerHTML||"";
function clearRenderedProfileData(){
  const home=$("#page-inicio");if(home)home.innerHTML=homeInitialMarkup;
  const dynamic=$("#dynamicPage");if(dynamic)dynamic.innerHTML="";
  const password=$("#authPassword");if(password)password.value="";
}
async function signOutClean(){
  if(!currentUser){toast("No hay una sesión iniciada.");return;}
  if(cloudUnsub)cloudUnsub();if(prefsUnsub)prefsUnsub();if(membershipUnsub)membershipUnsub();
  cloudUnsub=null;prefsUnsub=null;membershipUnsub=null;currentMembership=null;syncAllowed=false;
  signedOutByUser=true;
  purgeTransientProfileState();clearRenderedProfileData();
  vaultLifecycle?.signOut();
  await signOut(auth);
  purgeTransientProfileState();clearRenderedProfileData();
  hideVaultShield();showAccount();
  toast("Sesión cerrada. La bóveda permanece cifrada y bloqueada.");
}
function purgeTransientProfileState(){
  clearFamilyVaultRecipientContextAndRestoreLocalProfile({context:activeRecipientStorageContext,setActiveProfileId:profileId=>{activeProfileId=profileId;},setCloseButtonDisabled:disabled=>{const button=$("#familyRecipientCloseProfile");if(button)button.disabled=disabled;}});
  editingId=null;
  if(typeof pendingAppleHealthRecords!=="undefined")pendingAppleHealthRecords=[];
  if(typeof pendingFoodCsvRows!=="undefined")pendingFoodCsvRows=[];
  if(typeof lastDraft!=="undefined")lastDraft=[];
  pendingMealNutritionCalculation=null;
  document.querySelectorAll('input[type="password"]').forEach(input=>{input.value=""});
}
function legacyMigrationProfiles(){const all=[...familyProfiles,...legacyProfilesArchive];return all.filter((p,i)=>all.findIndex(x=>x.id===p.id)===i)}
function bindLegacyMigration(){
  const button=$("#exportLegacyProfile"),select=$("#legacyProfileSelect"),pinInput=$("#legacyProfilePin"),status=$("#legacyMigrationStatus");
  if(!button||button.dataset.bound==="1")return;
  button.dataset.bound="1";
  const finalize=$("#finalizeLegacyMigration");if(finalize&&!finalize.dataset.bound){finalize.dataset.bound="1";finalize.onclick=async()=>{if(localDataForeign||(localDataBlocked&&!localDataUnclaimed)){toast("Los datos locales pertenecen a otra cuenta o la identidad aún no está verificada.");return}const pending=legacyMigrationProfiles().filter(p=>p.id!=="owner"&&!p.migrationExportedAt);if(pending.length){toast("Primero exporta todos los perfiles individuales.");return}if(!legacyMigrationProfiles().some(p=>p.id!=="owner")){toast("No hay perfiles familiares heredados que finalizar.");return}const names=legacyMigrationProfiles().filter(p=>p.id!=="owner").map(p=>p.name||p.id).join(", ");if(!confirm(`Confirma que ya guardaste los respaldos cifrados de: ${names}. Se retirarán sus accesos locales de esta instalación, pero sus registros originales no se borrarán. ¿Continuar?`))return;legacyProfilesArchive=legacyMigrationProfiles().filter(p=>p.id!=="owner");familyProfiles=familyProfiles.filter(p=>p.id==="owner");await putPrefLocal("_legacyProfilesArchive",legacyProfilesArchive);await putPrefLocal(FAMILY_PREF,familyProfiles);toast("Migración local finalizada. Solo el espacio propietario podrá sincronizar desde este dispositivo.");navigate("familia")}};
  button.onclick=async()=>{
    if(localDataForeign||(localDataBlocked&&!localDataUnclaimed)){toast("Los datos locales pertenecen a otra cuenta o la identidad aún no está verificada.");return}
    const profile=legacyMigrationProfiles().find(p=>p.id===select?.value),pin=pinInput?.value||"";
    try{
      if(!profile?.pin)throw new Error("No se encontró el PIN individual de ese perfil.");
      const guard=profile.pinGuard||{failedAttempts:0,lockedUntil:null};
      if(guard.lockedUntil&&Date.parse(guard.lockedUntil)>Date.now())throw new Error("Acceso temporalmente bloqueado por intentos fallidos. Inténtalo más tarde.");
      if(!(await checkPin(pin,profile.pin))){
        const failed=(guard.failedAttempts||0)+1;
        profile.pinGuard={failedAttempts:failed,lockedUntil:failed>=5?new Date(Date.now()+Math.min(30000*2**(failed-5),900000)).toISOString():null};
        if(legacyProfilesArchive.some(p=>p.id===profile.id))await putPrefLocal("_legacyProfilesArchive",legacyProfilesArchive);else await putPrefLocal(FAMILY_PREF,familyProfiles);
        throw new Error("PIN incorrecto. No se exportó ningún dato.");
      }
      profile.pinGuard={failedAttempts:0,lockedUntil:null};
      const all= vaultDescriptor ? await encryptedStorage().allRecords() : await new Promise((resolve,reject)=>{const req=txStore(STORE).getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)});
      const rawPrefs= vaultDescriptor ? await encryptedStorage().allPreferences() : await new Promise((resolve,reject)=>{const req=txStore(PREF).getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)});
      const records=all.filter(r=>(r.profileId||"owner")===profile.id).map(r=>({...r,profileId:"owner"}));
      const prefix=`profile:${profile.id}:`;
      const preferences=rawPrefs.filter(x=>typeof x.key==="string"&&!x.key.startsWith("_")&&x.key!=="fitoCloudConsent"&&!x.key.endsWith(":fitoCloudConsent")&&(x.key.startsWith(prefix)||(profile.id==="owner"&&!x.key.startsWith("profile:")))).map(x=>({key:x.key.startsWith(prefix)?`profile:owner:${x.key.slice(prefix.length)}`:`profile:owner:${x.key}`,value:x.value,updatedAt:x.updatedAt||new Date().toISOString()}));
      const pass=await askSecret("Crea una contraseña nueva para cifrar el archivo de migración. Usa al menos 12 caracteres.");
      if(pass===null)return;if(pass.length<12)throw new Error("La contraseña debe tener al menos 12 caracteres.");
      const confirmPass=await askSecret("Repite la contraseña para confirmar.");if(confirmPass!==pass)throw new Error("Las contraseñas no coinciden.");
      const payload={application:"NIÚMI",version:APP_VERSION,schemaVersion:4,exportedAt:new Date().toISOString(),migration:{source:"legacy-local-profile",profileName:profile.name||"Perfil personal"},records,preferences,notice:"Exportación individual cifrada. Incluye solo los datos del perfil cuyo PIN fue validado."};
      const envelope=await encryptBackupEnvelope(payload,pass),safeId=String(profile.id).replace(/[^a-z0-9_-]/gi,"");
      await download(`niumi-migracion-${safeId||"personal"}.json`,JSON.stringify(envelope,null,2),"application/json");
      if(status)status.textContent=`Exportación cifrada lista: ${records.length} registros y ${preferences.length} preferencias. Conserva la contraseña: no se puede recuperar.`;
      profile.migrationExportedAt=new Date().toISOString();if(legacyProfilesArchive.some(p=>p.id===profile.id))await putPrefLocal("_legacyProfilesArchive",legacyProfilesArchive);else await putPrefLocal(FAMILY_PREF,familyProfiles);if(pinInput)pinInput.value="";const finalize=$("#finalizeLegacyMigration");if(finalize)finalize.disabled=legacyMigrationProfiles().some(p=>p.id!=="owner"&&!p.migrationExportedAt);toast("Respaldo individual cifrado preparado.");
    }catch(e){if(status)status.textContent=e.message;toast(e.message)}
    finally{if(pinInput)pinInput.value=""}
  };
}
function familyOwnerMigrationPanel(){
  if(!currentUser||currentMembership?.role!=="admin")return "";
  return `<article class="module-card"><h3>Migración familiar owner-scoped</h3><p class="module-desc">Prepara y verifica los siete conjuntos cifrados sin alterar el almacenamiento activo. La activación cambia el enrutamiento local; no activa sincronización ni despliega reglas.</p><div class="privacy-actions"><button class="btn btn-outline" id="stageFamilyOwnerMigration" type="button" ${vaultRuntime instanceof FamilyVaultRuntime&&vaultRuntime.state==="ready"&&vaultRuntime.activeProfileId==="owner"?"":"disabled"}>Preparar y verificar migración</button><button class="btn btn-gold" id="activateFamilyOwnerMigration" type="button" disabled>Activar namespace owner-scoped</button></div><p id="familyOwnerMigrationStatus" class="field-hint">Requiere perfil principal, identidad propietaria vinculada, sesión Firebase verificada y PIN maestro. Los originales se conservan.</p></article>`;
}
async function bindFamilyOwnerMigration(){
  const button=$("#stageFamilyOwnerMigration"),activate=$("#activateFamilyOwnerMigration"),status=$("#familyOwnerMigrationStatus");
  if(!button||button.dataset.bound==="1")return;
  button.dataset.bound="1";
  if(activate&&activate.dataset.bound!=="1"){
    activate.dataset.bound="1";
    activate.onclick=async()=>{
      if(activate.disabled)return;
      const runtime=vaultRuntime,user=currentUser,uid=user?.uid,generation=runtime?.sessionGeneration;
      const assertContext=()=>{
        if(!user||currentUser!==user||auth?.currentUser?.uid!==uid||!user.emailVerified||
           currentMembership?.status!=="active"||currentMembership?.role!=="admin"||
           vaultRuntime!==runtime||runtime?.state!=="ready"||runtime.activeProfileId!=="owner"||
           runtime.sessionGeneration!==generation)throw new Error("La sesión, el propietario o la autorización cambiaron durante el cutover.");
      };
      try{
        if(!(runtime instanceof FamilyVaultRuntime)||!uid)throw new Error("Desbloquea el perfil principal e inicia sesión con la cuenta propietaria.");
        assertContext();await initializeFirebase();await reload(user);assertContext();await user.getIdToken(true);assertContext();
        const membership=await getDoc(doc(cloud,"groups",NIUMI_GROUP_ID,"members",uid));assertContext();
        if(!membership.exists()||membership.data()?.status!=="active"||membership.data()?.role!=="admin")throw new Error("Firebase no confirmó la membresía administrativa activa.");
        const masterPin=await askSecret("Confirma el PIN maestro para activar el namespace owner-scoped.");
        if(masterPin===null)return;
        activate.disabled=true;if(status)status.textContent="Verificando el staging y activando el namespace en una transacción...";
        const marker=await runtime.activateOwnerScopedCutover({authenticatedUid:uid,masterPin,assertAuthenticatedContext:assertContext});
        assertContext();
        const routed=await runtime.enableOwnerScopedRouting({authenticatedUid:uid,assertAuthenticatedContext:assertContext});
        assertContext();
        if(!routed.enabled||marker.status!=="active")throw new Error("El namespace se activó, pero el enrutamiento no pudo confirmarse.");
        if(status)status.textContent="Namespace owner-scoped activo y enrutamiento local verificado. Los datos originales permanecen conservados; sincronización en nube desactivada.";
        toast("Family Vault ahora usa el namespace owner-scoped en este dispositivo.");
        await refreshOwnerScopedRestoreRollbackControl();
        await refreshDashboard();refreshCurrentPage();
      }catch(error){if(status)status.textContent="Activación no confirmada: "+error.message;toast(error.message||"No se pudo activar el namespace.");}
      finally{activate.disabled=false;}
    };
  }
  button.onclick=async()=>{
    if(button.disabled)return;
    const runtime=vaultRuntime,user=currentUser,uid=user?.uid;
    const generation=runtime?.sessionGeneration;
    const assertContext=()=>{
      if(!user||currentUser!==user||auth?.currentUser?.uid!==uid||!user.emailVerified||
         currentMembership?.status!=="active"||currentMembership?.role!=="admin"||
         vaultRuntime!==runtime||runtime?.state!=="ready"||runtime.activeProfileId!=="owner"||
         runtime.sessionGeneration!==generation) {
        throw new Error("La sesión, el propietario o la autorización administrativa cambiaron.");
      }
    };
    try{
      if(!(runtime instanceof FamilyVaultRuntime)||runtime.state!=="ready"||runtime.activeProfileId!=="owner") {
        throw new Error("Desbloquea el perfil principal de Family Vault.");
      }
      if(!uid||!user.emailVerified||currentMembership?.status!=="active"||currentMembership?.role!=="admin") {
        throw new Error("Se requiere una cuenta Firebase verificada con membresía administrativa activa.");
      }
      assertContext();
      await initializeFirebase();
      await reload(user);assertContext();
      await user.getIdToken(true);assertContext();
      const membership=await getDoc(doc(cloud,"groups",NIUMI_GROUP_ID,"members",uid));assertContext();
      if(!membership.exists()||membership.data()?.status!=="active"||membership.data()?.role!=="admin") {
        throw new Error("Firebase no confirmó la membresía administrativa activa.");
      }
      const masterPin=await askSecret("Introduce el PIN maestro para preparar y verificar la migración familiar.");
      if(masterPin===null)return;
      assertContext();
      button.disabled=true;
      if(status)status.textContent="Preparando los siete conjuntos cifrados y verificando su lectura...";
      const migration=createFamilyVaultOwnerScopedMigration({
        db,runtime,authenticatedUid:uid,masterPin,assertAuthenticatedContext:assertContext,batchSize:40
      });
      const result=await migration.stageAndVerify();
      assertContext();
      if(result.status!=="verified")throw new Error("El staging no alcanzó el estado verificado.");
      if(status)status.textContent="Staging verificado. El namespace aún no está activo. "+JSON.stringify(result.counts);
      if(activate)activate.disabled=false;
      toast("Migración owner-scoped preparada y verificada. La activación queda como paso explícito.");
    }catch(error){
      if(status)status.textContent=error.message||"No se pudo verificar la migración.";
      toast(error.message||"No se pudo verificar la migración.");
    }finally{button.disabled=false;}
  };
}
function legacyMigrationPanel(){
  if(localDataForeign||(localDataBlocked&&!localDataUnclaimed))return '<div class="notice warn">La migración de perfiles locales está bloqueada hasta verificar la identidad y confirmar que los datos pertenecen a esta cuenta.</div>';
  return `<article class="module-card"><h3>Migrar perfiles locales anteriores</h3><p class="module-desc">Cada persona puede exportar sus propios datos anteriores validando su PIN individual. El PIN maestro ya no permite abrir los datos de otros perfiles. El archivo se cifra con una contraseña nueva.</p><div class="form-grid"><div class="field"><label for="legacyProfileSelect">Perfil que realizará la exportación</label><select id="legacyProfileSelect">${legacyMigrationProfiles().filter(p=>p.pin).map(p=>`<option value="${esc(p.id)}">${esc(p.name||p.id)}${p.migrationExportedAt?" · exportado":""}</option>`).join("")}</select></div><div class="field"><label for="legacyProfilePin">PIN individual de 6 dígitos</label><input id="legacyProfilePin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></div></div><button class="btn btn-outline" id="exportLegacyProfile" type="button" ${legacyMigrationProfiles().some(p=>p.pin)?"":"disabled"}>Exportar mis datos en archivo cifrado</button><p id="legacyMigrationStatus" class="field-hint">${legacyMigrationProfiles().some(p=>p.pin)?"La exportación incluye únicamente los registros y preferencias del perfil seleccionado.":"No se detectaron perfiles locales exportables en este dispositivo."}</p><button class="btn btn-outline" id="finalizeLegacyMigration" type="button" ${(!legacyMigrationProfiles().some(p=>p.id!=="owner")||legacyMigrationProfiles().some(p=>p.id!=="owner"&&!p.migrationExportedAt))?"disabled":""}>Finalizar migración de perfiles antiguos</button><p class="field-hint">Finalizar no borra registros antiguos: retira la lista de perfiles heredados para permitir que la cuenta propietaria sincronice solo su propio espacio. Hazlo únicamente después de exportar cada perfil integrante.</p></article>`;
}
async function bindLocalFamilyAccess(){
  const host=$("#localFamilyProfiles"),create=$("#createLocalFamilyProfile"),reset=$("#resetLocalFamilyPin"),manage=$("#manageLocalFamilyProfile"),rotate=$("#rotateLocalMasterPin"),rotateProfileKey=$("#rotateLocalProfileDataKey");
  if(!host)return;
  const vaultReady=!!(vaultDescriptor&&vaultRuntime&&vaultSessionKey);
  const familyRuntime=vaultRuntime instanceof FamilyVaultRuntime;
  let state=null;
  if(vaultDescriptor&&!vaultRuntime){host.innerHTML='<div class="notice warn">La bóveda está bloqueada o pendiente de verificación. Desbloquéala antes de administrar credenciales familiares.</div>';return;}
  if(familyRuntime){
    const safeProfiles=vaultRuntime.listProfiles();
    const switchDialog=$("#familyProfileSwitchDialog"),switchForm=$("#familyProfileSwitchForm");
    const switchPin=$("#familyProfileSwitchPin"),switchError=$("#familyProfileSwitchError");
    let pendingProfileId=null;
    host.onclick=event=>{
      const button=event.target.closest("[data-switch-family-profile]");
      if(!button||button.disabled)return;
      const profileId=button.dataset.switchFamilyProfile;
      const target=safeProfiles.find(profile=>profile.id===profileId);
      if(!target||profileId===activeProfileId||!switchDialog||!switchForm)return;
      pendingProfileId=profileId;
      switchForm.querySelector("[data-profile-name]").textContent=target.name;
      switchPin.value="";
      switchError.textContent="";
      switchDialog.showModal();
      requestAnimationFrame(()=>switchPin.focus());
    };
    switchDialog?.querySelectorAll("[data-close-family-switch]").forEach(button=>button.addEventListener("click",()=>{
      pendingProfileId=null;switchPin.value="";switchDialog.close();
    }));
    switchDialog?.addEventListener("click",event=>{
      if(event.target===switchDialog){pendingProfileId=null;switchPin.value="";switchDialog.close();}
    });
    if(switchForm&&!switchForm.dataset.bound){
      switchForm.dataset.bound="1";
      switchForm.addEventListener("submit",async event=>{
        event.preventDefault();
        const profileId=pendingProfileId,target=safeProfiles.find(profile=>profile.id===profileId);
        const pin=switchPin.value;
        if(!target||!/^\d{6}$/.test(pin)){switchError.textContent="Introduce un PIN válido de seis dígitos.";return;}
        const submit=switchForm.querySelector('button[type="submit"]');
        submit.disabled=true;switchPin.disabled=true;switchError.textContent="Comprobando acceso…";
        try{
          await vaultRuntime.unlockProfile({familyVaultKey:vaultSessionKey,profileId,pin,authenticatedUid:currentUser?.uid});
          purgeTransientProfileState();
          activeProfileId=profileId;
          await restoreOwnerScopedRoutingIfActive(vaultRuntime);
          await refreshOwnerScopedRestoreRollbackControl();
          familyProfiles=safeProfiles.map(profile=>({id:profile.id,name:profile.name}));
          pendingProfileId=null;switchPin.value="";switchDialog.close();
          updateVaultUI();
          await refreshDashboard();
          refreshCurrentPage();
          toast(`Perfil activo: ${target.name}. Los datos y la memoria de Fito permanecen separados.`);
        }catch(error){switchError.textContent=error.message;switchPin.value="";}
        finally{submit.disabled=false;switchPin.disabled=false;}
      });
    }
    if(activeProfileId!=="owner"){
      host.innerHTML=safeProfiles.map(profile=>`<div class="list-item"><div><b>${esc(profile.name)}</b><small>Datos cifrados independientes</small></div>${profile.id===activeProfileId?'<span class="pill">Activo</span>':`<button class="mini-btn" data-switch-family-profile="${esc(profile.id)}">Cambiar a este perfil</button>`}</div>`).join("");
      create?.toggleAttribute("hidden",true);
      reset?.toggleAttribute("hidden",true);
      manage?.toggleAttribute("hidden",true);
      rotate?.toggleAttribute("hidden",true);
      return;
    }
  }
  state=await getPref("_familyAccessState");
  const render=()=>{
    const profiles=state?.profiles||[];
    const visibleProfiles=familyRuntime?[{id:"owner",name:"Perfil principal"},...profiles.map(p=>({id:p.id,name:p.name}))]:profiles;
    host.innerHTML=visibleProfiles.length
      ? visibleProfiles.map(p=>`<div class="list-item"><div><b>${esc(p.name)}</b><small>${familyRuntime?"Datos cifrados independientes":"Perfil local · clave de datos independiente preparada"}</small></div>${familyRuntime?(p.id===activeProfileId?'<span class="pill">Activo</span>':`<button class="mini-btn" data-switch-family-profile="${esc(p.id)}">Cambiar a este perfil</button>`):'<span class="pill">Inactivo</span>'}</div>`).join("")
      : '<p class="muted">Todavía no hay perfiles familiares locales.</p>';
    const select=$("#familyResetProfile");
    if(select)select.innerHTML=profiles.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
    const manageSelect=$("#familyManageProfile");
    if(manageSelect)manageSelect.innerHTML=profiles.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
    const rotateProfileSelect=$("#familyRotateDataKeyProfile");
    if(rotateProfileSelect)rotateProfileSelect.innerHTML=profiles.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
    $("#familyProfileDataKeyRotateFields")?.toggleAttribute("hidden",!familyRuntime||!profiles.length);
    $("#familyProfileManageFields")?.toggleAttribute("hidden",!state||!profiles.length);
    $("#familyMasterRotateFields")?.toggleAttribute("hidden",!state);
    const configured=!!state;
    $("#familyProfileSetupNotice")?.toggleAttribute("hidden",vaultReady);
    if(create){const submit=create.querySelector('button[type="submit"]');if(submit)submit.disabled=!vaultReady;}
    if(reset){const submit=reset.querySelector('button[type="submit"]');if(submit)submit.disabled=!vaultReady||!profiles.length;}
    $("#familyMasterSetup")?.toggleAttribute("hidden",configured);
    $("#familyMasterExisting")?.toggleAttribute("hidden",!configured);
    const firstMaster=$("#familyMasterSetup input"),existingMaster=$("#familyMasterExisting input");
    if(firstMaster)firstMaster.disabled=configured;
    if(existingMaster)existingMaster.disabled=!configured;
    $("#familyProfileResetFields")?.toggleAttribute("hidden",!configured||!profiles.length);
  };
  render();
  if(create&&!create.dataset.bound){
    create.dataset.bound="1";
    create.onsubmit=async event=>{
      event.preventDefault();
      if(create.dataset.busy==="1")return;
      const submit=create.querySelector('button[type="submit"]'),feedback=$("#createFamilyProfileFeedback");
      const setFeedback=(message,type="error")=>{if(feedback){feedback.textContent=message;feedback.dataset.state=type;}};
      const data=new FormData(create),name=String(data.get("profileName")||"").trim();
      const pin=String(data.get("profilePin")||""),master=String(data.get(state?"masterPin":"newMasterPin")||"");
      if(!name){setFeedback("Escribe el nombre del integrante.");return;}
      if(!/^\d{6}$/.test(pin)){setFeedback("El PIN individual debe contener exactamente seis dígitos.");return;}
      if(!/^\d{6}$/.test(master)){setFeedback("El PIN maestro debe contener exactamente seis dígitos.");return;}
      create.dataset.busy="1";submit.disabled=true;create.setAttribute("aria-busy","true");setFeedback("Guardando perfil…","pending");
      try{
        if(!vaultReady)throw new Error("Activa primero la bóveda cifrada. No guardaremos credenciales PIN en almacenamiento sin cifrar.");
        if(vaultRuntime instanceof FamilyVaultRuntime){
          const added=await vaultRuntime.addProfile({name,pin,masterPin:master});
          state=await vaultRuntime.base.getPreference("_familyAccessState");
          familyProfiles=vaultRuntime.listProfiles().map(profile=>({id:profile.id,name:profile.name}));
          create.reset();render();setFeedback(`Perfil «${added.name}» incorporado con clave independiente.`,"success");
          return;
        }
        let keyring;
        if(!state){
          const setup=await createFamilyAccessWithOwner(master,vaultSessionKey);
          state=setup.state;
          keyring=setup.keyring;
        }else{
          const authResult=await authenticateFamilyAdmin(state,master);
          state=authResult.state;
          await setPref("_familyAccessState",state);
          if(!authResult.authenticated)throw new Error(authResult.reason==="locked"?"Administrador bloqueado temporalmente.": "PIN maestro incorrecto.");
          keyring=new FamilyProfileKeyring({familyVaultKey:vaultSessionKey,descriptors:familyProfileDescriptorsFromState(state)});
          state=await ensureFamilyProfileDataKeys(state,keyring);
        }
        state=await addFamilyProfileWithDataKey(state,{name,pin},keyring);
        await setPref("_familyAccessState",state);
        create.reset();render();setFeedback("Perfil creado con clave de datos independiente. Activa y verifica la bóveda familiar para habilitar su acceso.","success");
      }catch(error){setFeedback(error.message);create.querySelectorAll('input[type="password"]').forEach(input=>{input.value=""});}
      finally{delete create.dataset.busy;create.removeAttribute("aria-busy");submit.disabled=!vaultReady;}
    };
  }
  if(reset&&!reset.dataset.bound){
    reset.dataset.bound="1";
    const confirmPanel=$("#resetFamilyPinConfirm"),confirmName=$("#resetFamilyPinTarget"),confirmButton=$("#confirmFamilyPinReset"),cancelButton=$("#cancelFamilyPinReset");
    let pendingReset=null;
    const feedback=$("#resetFamilyPinFeedback");
    const setFeedback=(message,type="error")=>{if(feedback){feedback.textContent=message;feedback.dataset.state=type;}};
    reset.onsubmit=event=>{
      event.preventDefault();
      if(reset.dataset.busy==="1")return;
      const data=new FormData(reset),profileId=String(data.get("profileId")||"");
      const master=String(data.get("masterPin")||""),newPin=String(data.get("newPin")||"");
      if(!profileId){setFeedback("Selecciona el perfil al que deseas restablecer el PIN.");return;}
      if(!/^\d{6}$/.test(master)){setFeedback("El PIN maestro debe contener exactamente seis dígitos.");return;}
      if(!/^\d{6}$/.test(newPin)){setFeedback("El nuevo PIN debe contener exactamente seis dígitos.");return;}
      const profile=(state?.profiles||[]).find(item=>item.id===profileId);
      if(!profile){setFeedback("El perfil seleccionado ya no está disponible.");return;}
      pendingReset={profileId,master,newPin};
      if(confirmName)confirmName.textContent=profile.name;
      try{confirmPanel?.showModal();confirmButton?.focus();}
      catch(error){pendingReset=null;setFeedback("No se pudo abrir la confirmación segura. Inténtalo de nuevo.");return;}
      setFeedback("Revisa el perfil antes de confirmar el cambio.","pending");
    };
    const clearResetCredentials=()=>{
      pendingReset=null;
      reset.querySelector('[name="masterPin"]').value="";
      reset.querySelector('[name="newPin"]').value="";
    };
    confirmPanel?.addEventListener("close",()=>{
      const wasPending=Boolean(pendingReset);
      clearResetCredentials();
      if(wasPending&&reset.dataset.busy!=="1")setFeedback("Cambio cancelado.");
      reset.querySelector('button[type="submit"]')?.focus();
    });
    cancelButton?.addEventListener("click",()=>confirmPanel?.close());
    confirmPanel?.addEventListener("click",event=>{
      if(event.target===confirmPanel)confirmPanel.close();
    });
    confirmButton?.addEventListener("click",async()=>{
      if(!pendingReset||reset.dataset.busy==="1")return;
      const submit=reset.querySelector('button[type="submit"]');
      reset.dataset.busy="1";submit.disabled=true;confirmButton.disabled=true;reset.setAttribute("aria-busy","true");
      setFeedback("Verificando autorización…","pending");
      try{
        if(!vaultReady)throw new Error("Activa primero la bóveda cifrada.");
        const result=await resetFamilyProfilePin(state,pendingReset.profileId,pendingReset.master,pendingReset.newPin);
        state=result.state;
        await setPref("_familyAccessState",state);
        if(!result.reset)throw new Error(result.reason==="locked"?"Administrador bloqueado temporalmente.":"PIN maestro incorrecto.");
        pendingReset=null;if(confirmPanel?.open)confirmPanel.close();reset.reset();render();
        setFeedback("PIN restablecido. La clave de datos independiente del perfil se conservó.","success");
      }catch(error){setFeedback(error.message)}
      finally{
        if(confirmPanel?.open)confirmPanel.close();
        clearResetCredentials();
        delete reset.dataset.busy;reset.removeAttribute("aria-busy");
        submit.disabled=!vaultReady||!(state?.profiles||[]).length;
        if(confirmButton)confirmButton.disabled=false;
      }
    });
  }
  if(manage&&!manage.dataset.bound){
    manage.dataset.bound="1";
    manage.onsubmit=async event=>{
      event.preventDefault();
      if(manage.dataset.busy==="1")return;
      const feedback=$("#manageFamilyProfileFeedback");
      const setFeedback=(message,type="error")=>{if(feedback){feedback.textContent=message;feedback.dataset.state=type;}};
      const data=new FormData(manage),profileId=String(data.get("profileId")||"");
      const master=String(data.get("masterPin")||""),newName=String(data.get("newName")||"").trim();
      const action=event.submitter?.value||"rename";
      const profile=(state?.profiles||[]).find(item=>item.id===profileId);
      if(!profile){setFeedback("Selecciona un perfil disponible.");return;}
      if(action==="rename"&&!newName){setFeedback("Escribe el nuevo nombre.");return;}
      if(action==="remove"&&!confirm(`Eliminar el perfil «${profile.name}» y sus datos activos de la bóveda familiar en este dispositivo. Los respaldos descargados y las copias anteriores de migración o restauración no se borran con esta acción. ¿Continuar?`))return;
      manage.dataset.busy="1";
      try{
        if(!(vaultRuntime instanceof FamilyVaultRuntime))throw new Error("Activa primero la bóveda familiar para administrar perfiles.");
        if(action==="rename"){
          await vaultRuntime.renameProfile({profileId,name:newName,masterPin:master});
          setFeedback(`Perfil renombrado a «${newName}».`,"success");
        }else{
          await vaultRuntime.removeProfile({profileId,masterPin:master});
          purgeTransientProfileState();
          setFeedback(`Perfil «${profile.name}» eliminado de la bóveda activa. Respaldos y copias anteriores no se borraron.`,"success");
        }
        state=await vaultRuntime.base.getPreference("_familyAccessState");
        familyProfiles=vaultRuntime.listProfiles().map(item=>({id:item.id,name:item.name}));
        manage.reset();render();
      }catch(error){setFeedback(error.message)}
      finally{delete manage.dataset.busy;manage.querySelectorAll('input[type="password"]').forEach(input=>{input.value=""});}
    };
  }
  if(rotateProfileKey&&!rotateProfileKey.dataset.bound){
    rotateProfileKey.dataset.bound="1";
    rotateProfileKey.onsubmit=async event=>{
      event.preventDefault();
      if(rotateProfileKey.dataset.busy==="1")return;
      const feedback=$("#rotateProfileDataKeyFeedback");
      const setFeedback=(message,type="error")=>{if(feedback){feedback.textContent=message;feedback.dataset.state=type;}};
      const data=new FormData(rotateProfileKey),profileId=String(data.get("profileId")||""),masterPin=String(data.get("masterPin")||"");
      const target=(state?.profiles||[]).find(profile=>profile.id===profileId);
      if(!target){setFeedback("Selecciona un perfil disponible.");return;}
      if(!/^\d{6}$/.test(masterPin)){setFeedback("El PIN maestro debe contener exactamente seis dígitos.");return;}
      if(!confirm("Se generará una nueva clave de cifrado para "+target.name+" y se volverán a cifrar sus datos locales. Sus datos no se eliminarán. Continúa solo si tienes un respaldo familiar reciente. ¿Rotar la clave?"))return;
      rotateProfileKey.dataset.busy="1";
      const submit=rotateProfileKey.querySelector("button[type=submit]");
      if(submit)submit.disabled=true;
      setFeedback("Autenticando administrador y rotando la clave del perfil…","pending");
      try{
        if(!(vaultRuntime instanceof FamilyVaultRuntime)||vaultRuntime.state!=="ready"||activeProfileId!=="owner")throw new Error("Desbloquea el perfil principal para rotar claves individuales.");
        const result=await vaultRuntime.rotateProfileDataEncryptionKey({profileId,masterPin});
        if(!result?.rotated)throw new Error("La rotación no confirmó su finalización.");
        state=await vaultRuntime.base.getPreference("_familyAccessState");
        familyProfiles=vaultRuntime.listProfiles().map(profile=>({id:profile.id,name:profile.name}));
        render();
        setFeedback("Clave de cifrado de "+target.name+" renovada. Sus registros, preferencias y operaciones cifradas fueron conservados.","success");
      }catch(error){setFeedback(error.message||"No se pudo rotar la clave del perfil.");}
      finally{delete rotateProfileKey.dataset.busy;rotateProfileKey.querySelectorAll("input[type=password]").forEach(input=>{input.value="";});if(submit)submit.disabled=!(vaultRuntime instanceof FamilyVaultRuntime)||vaultRuntime.state!=="ready"||activeProfileId!=="owner";}
    };
  }
  if(rotate&&!rotate.dataset.bound){
    rotate.dataset.bound="1";
    rotate.onsubmit=async event=>{
      event.preventDefault();
      if(rotate.dataset.busy==="1")return;
      const feedback=$("#rotateMasterPinFeedback");
      const setFeedback=(message,type="error")=>{if(feedback){feedback.textContent=message;feedback.dataset.state=type;}};
      const data=new FormData(rotate);
      rotate.dataset.busy="1";
      try{
        if(!(vaultRuntime instanceof FamilyVaultRuntime))throw new Error("Activa primero la bóveda familiar para cambiar el PIN maestro.");
        await vaultRuntime.rotateMasterPin({currentMasterPin:String(data.get("currentMasterPin")||""),newMasterPin:String(data.get("newMasterPin")||"")});
        state=await vaultRuntime.base.getPreference("_familyAccessState");
        rotate.reset();setFeedback("PIN maestro cambiado. El anterior ya no sirve.","success");
      }catch(error){setFeedback(error.message)}
      finally{delete rotate.dataset.busy;rotate.querySelectorAll('input[type="password"]').forEach(input=>{input.value=""});}
    };
  }
}
function familyAdminPanel(){return `<article class="module-card"><p class="eyebrow">PERFILES EN ESTE DISPOSITIVO</p><h3>Administración familiar local</h3><p class="module-desc">Cada perfil activo tiene una clave de datos independiente. Selecciona un integrante e introduce su PIN para cambiar de espacio; la administración del grupo permanece en el perfil principal.</p><div class="notice warn">El PIN de seis dígitos es una barrera de acceso, no una clave criptográfica. La protección de los datos depende de las claves aleatorias independientes y de la bóveda cifrada. El administrador con el PIN maestro puede restablecer PIN individuales, crear el respaldo familiar completo y eliminar perfiles con sus datos: compártelo solo con quien deba administrar el grupo. Si olvidas el PIN maestro, no hay recuperación: guarda un respaldo familiar cifrado.</div><div id="familyProfileSetupNotice" class="notice warn">Para guardar credenciales PIN, primero activa la bóveda cifrada y verifica su migración. No guardaremos PIN ni hashes en almacenamiento sin cifrar.</div><div id="localFamilyProfiles" class="family-admin-list"></div><dialog id="familyProfileSwitchDialog" class="family-switch-dialog" aria-labelledby="familyProfileSwitchTitle"><form id="familyProfileSwitchForm" class="family-switch-card"><button type="button" class="family-switch-close" data-close-family-switch aria-label="Cerrar">×</button><p class="eyebrow">ACCESO PRIVADO</p><h3 id="familyProfileSwitchTitle">Cambiar de perfil</h3><p class="module-desc">Vas a abrir el espacio de <strong data-profile-name></strong>. Sus datos permanecen separados.</p><label for="familyProfileSwitchPin">PIN individual de seis dígitos</label><input id="familyProfileSwitchPin" name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]{6}" required aria-describedby="familyProfileSwitchError"><p id="familyProfileSwitchError" class="family-switch-error" role="status" aria-live="polite"></p><div class="family-switch-actions"><button type="button" class="btn btn-outline" data-close-family-switch>Cancelar</button><button class="btn btn-gold" type="submit">Desbloquear perfil</button></div></form></dialog><form id="createLocalFamilyProfile" class="module-card family-add"><h3>Agregar perfil</h3><div id="familyMasterSetup"><div class="field"><label>Crear PIN maestro (6 dígitos)</label><input name="newMasterPin" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required></div></div><div id="familyMasterExisting" hidden><div class="field"><label>PIN maestro</label><input name="masterPin" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required></div></div><div class="field"><label>Nombre del integrante</label><input name="profileName" maxlength="50" required></div><div class="field"><label>PIN individual (6 dígitos)</label><input name="profilePin" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required></div><p id="createFamilyProfileFeedback" class="family-admin-feedback" role="status" aria-live="polite"></p><button class="btn btn-gold" type="submit">Guardar perfil local</button></form><form id="resetLocalFamilyPin" class="module-card family-add"><h3>Restablecer PIN individual</h3><div id="familyProfileResetFields" hidden><div class="field"><label>Perfil</label><select id="familyResetProfile" name="profileId"></select></div><div class="field"><label>PIN maestro</label><input name="masterPin" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required></div><div class="field"><label>Nuevo PIN individual</label><input name="newPin" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required></div><p id="resetFamilyPinFeedback" class="family-admin-feedback" role="status" aria-live="polite"></p><dialog id="resetFamilyPinConfirm" class="family-switch-dialog family-pin-dialog" aria-labelledby="resetFamilyPinConfirmTitle" aria-describedby="resetFamilyPinConfirmDescription"><div class="family-switch-card"><p class="eyebrow">SEGURIDAD FAMILIAR</p><h4 id="resetFamilyPinConfirmTitle">Confirma el cambio de PIN</h4><p id="resetFamilyPinConfirmDescription">Se actualizará el PIN de <strong id="resetFamilyPinTarget"></strong>. Su clave de cifrado y sus datos no se modificarán.</p><div class="family-pin-confirm-actions"><button id="cancelFamilyPinReset" class="btn btn-outline" type="button">Cancelar</button><button id="confirmFamilyPinReset" class="btn btn-gold" type="button">Confirmar cambio</button></div></div></dialog><button class="btn btn-outline" type="submit">Revisar restablecimiento</button></div></form><form id="manageLocalFamilyProfile" class="module-card family-add"><h3>Renombrar o eliminar perfil</h3><div id="familyProfileManageFields" hidden><div class="field"><label>Perfil</label><select id="familyManageProfile" name="profileId"></select></div><div class="field"><label>Nuevo nombre (solo para renombrar)</label><input name="newName" maxlength="50"></div><div class="field"><label>PIN maestro</label><input name="masterPin" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" autocomplete="off" required></div><p id="manageFamilyProfileFeedback" class="family-admin-feedback" role="status" aria-live="polite"></p><div class="btn-row"><button class="btn btn-outline" type="submit" name="action" value="rename">Renombrar</button><button class="btn btn-danger" type="submit" name="action" value="remove">Eliminar perfil y sus datos</button></div><p class="field-hint">Eliminar borra registros, preferencias, operaciones pendientes y la clave del perfil en este dispositivo. Exporta antes su respaldo si necesitas conservarlos.</p></div></form><form id="rotateLocalProfileDataKey" class="module-card family-add"><h3>Rotar clave de cifrado de un perfil</h3><p class="field-hint">Renueva únicamente la clave de datos del perfil seleccionado y vuelve a cifrar sus registros, preferencias y operaciones locales. No cambia su PIN individual ni elimina información.</p><div id="familyProfileDataKeyRotateFields" hidden><div class="field"><label for="familyRotateDataKeyProfile">Perfil</label><select id="familyRotateDataKeyProfile" name="profileId" required></select></div><div class="field"><label>PIN maestro</label><input name="masterPin" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" autocomplete="off" required></div><p id="rotateProfileDataKeyFeedback" class="family-admin-feedback" role="status" aria-live="polite"></p><button class="btn btn-outline" type="submit">Rotar clave del perfil seleccionado</button></div></form><form id="rotateLocalMasterPin" class="module-card family-add"><h3>Cambiar PIN maestro</h3><div id="familyMasterRotateFields" hidden><div class="field"><label>PIN maestro actual</label><input name="currentMasterPin" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" autocomplete="off" required></div><div class="field"><label>Nuevo PIN maestro</label><input name="newMasterPin" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" autocomplete="off" required></div><p id="rotateMasterPinFeedback" class="family-admin-feedback" role="status" aria-live="polite"></p><button class="btn btn-outline" type="submit">Cambiar PIN maestro</button></div></form></article><article class="module-card"><p class="eyebrow">ACCESO PRIVADO</p><h3>Miembros e invitaciones</h3><p class="module-desc">Estas invitaciones administran cuentas Firebase independientes para acceso externo al grupo. No son los perfiles internos de la cuenta principal y no permiten convertirlos en perfiles locales con PIN.</p><div class="notice warn">La primera cuenta administradora debe inicializarse manualmente en Firebase Console. Hasta entonces, las cuentas sin membresía activa no sincronizan datos ni pueden usar Fito IA.</div><div id="membershipStatus" class="notice">Consultando permisos…</div><section class="module-card family-add" id="familyVaultDeviceSharing"><p class="eyebrow">FAMILY VAULT · DOS DISPOSITIVOS</p><h3>Compartir un perfil cifrado</h3><p class="module-desc">El destinatario registra una clave de este dispositivo; después, el propietario autoriza un perfil concreto y el destinatario acepta la concesión. La membresía del grupo por sí sola no concede acceso a los datos. Este flujo no activa sincronización.</p><div class="notice warn">Comparte los identificadores de forma privada. El propietario debe tener vinculada su identidad y desbloqueado el perfil exacto que desea compartir.</div><div class="form-grid"><div class="field"><label for="familyRecipientKeyId">ID de este dispositivo</label><input id="familyRecipientKeyId" autocomplete="off" placeholder="Se genera al registrar"></div><div class="field"><button type="button" class="btn btn-outline" id="familyRecipientRegister">Registrar este dispositivo</button></div></div><p class="field-hint" id="familyRecipientDeviceStatus" role="status" aria-live="polite">Registra el dispositivo destinatario con su bóveda local desbloqueada.</p><div class="form-grid"><div class="field"><label for="familyGrantOwnerUid">UID del propietario</label><input id="familyGrantOwnerUid" autocomplete="off"></div><div class="field"><label for="familyGrantProfileId">ID exacto del perfil</label><input id="familyGrantProfileId" autocomplete="off"></div><div class="field"><label for="familyGrantInviteId">ID de invitación aceptada</label><input id="familyGrantInviteId" autocomplete="off"></div><div class="field"><label for="familyGrantKeyId">ID de dispositivo registrado</label><input id="familyGrantKeyId" autocomplete="off"></div></div><button type="button" class="btn btn-gold" id="familyRecipientAcceptGrant">Aceptar concesión en este dispositivo</button><p class="field-hint" id="familyRecipientGrantStatus" role="status" aria-live="polite"></p><div class="btn-row"><button type="button" class="btn btn-outline" id="familyRecipientOpenProfile" disabled>Abrir perfil compartido</button><button type="button" class="btn btn-outline" id="familyRecipientCloseProfile" disabled>Cerrar perfil compartido</button></div><p class="field-hint" id="familyRecipientActiveStatus" role="status" aria-live="polite">No hay ningún perfil compartido abierto.</p><hr><h3>Autorizar a un integrante (propietario)</h3><p class="field-hint">Requiere cuenta verificada, membresía administrativa activa, identidad de propietario vinculada y perfil exacto desbloqueado.</p><div class="form-grid"><div class="field"><label for="familyOwnerGrantRecipientUid">UID del destinatario</label><input id="familyOwnerGrantRecipientUid" autocomplete="off"></div><div class="field"><label for="familyOwnerGrantInviteId">ID de invitación aceptada</label><input id="familyOwnerGrantInviteId" autocomplete="off"></div><div class="field"><label for="familyOwnerGrantKeyId">ID de dispositivo del destinatario</label><input id="familyOwnerGrantKeyId" autocomplete="off"></div><div class="field"><label for="familyOwnerGrantProfileId">Perfil desbloqueado</label><input id="familyOwnerGrantProfileId" autocomplete="off"></div></div><button type="button" class="btn btn-outline" id="familyOwnerIssueGrant">Autorizar perfil seleccionado</button><p class="field-hint" id="familyOwnerGrantStatus" role="status" aria-live="polite"></p></section><form id="inviteCreateForm" class="module-card family-add"><h3>Invitar a una persona</h3><div class="form-grid"><div class="field"><label>Correo electrónico</label><input name="email" type="email" autocomplete="email" required></div><div class="field"><label>Vigencia</label><select name="days"><option value="1">24 horas</option><option value="3" selected>3 días</option><option value="7">7 días</option></select></div><div class="field"><label>Permiso</label><select name="role"><option value="member">Integrante</option></select></div></div><button class="btn btn-gold" type="submit">Crear invitación privada</button></form><div id="inviteList" class="family-admin-list"></div><h3>Miembros del grupo</h3><div id="memberList" class="family-admin-list"></div>${legacyMigrationPanel()}${familyOwnerMigrationPanel()}</article>`}
async function bindFamilyVaultDeviceSharing(){
  const host=$("#familyVaultDeviceSharing");
  if(!host||host.dataset.bound==="1")return;
  host.dataset.bound="1";
  const status=(id,message)=>{const el=$("#"+id);if(el)el.textContent=message};
  let recipientOnboarding=null;let acceptedRecipientGrant=null;
  const readyContext=async()=>{
    if(!currentUser||!currentUser.emailVerified)throw new Error("Inicia sesión con correo verificado.");
    if(!vaultSessionKey||!db)throw new Error("Desbloquea primero la bóveda local de este dispositivo.");
    await initializeFirebase();
    const adapter=createFirestoreFamilyVaultRecipientAdapter({
      db:cloud,authenticatedUid:currentUser.uid,sdk:{doc,getDoc,setDoc,updateDoc}
    });
    return createFamilyVaultRecipientDeviceOnboarding({
      db,recipientUid:currentUser.uid,familyVaultKey:vaultSessionKey,recipientAdapter:adapter
    });
  };
  $("#familyRecipientRegister")?.addEventListener("click",async()=>{
    const button=$("#familyRecipientRegister");button.disabled=true;
    try{
      const onboarding=await readyContext();
      let keyId=$("#familyRecipientKeyId").value.trim();
      if(!keyId){keyId="device_"+crypto.randomUUID().replaceAll("-","");$("#familyRecipientKeyId").value=keyId;}
      await onboarding.registerDevice({keyId});
      status("familyRecipientDeviceStatus","Dispositivo registrado. Comparte este ID de forma privada con el propietario: "+keyId);
    }catch(error){status("familyRecipientDeviceStatus",error.message);toast(error.message);}
    finally{button.disabled=false;}
  });
  $("#familyRecipientAcceptGrant")?.addEventListener("click",async()=>{
    const button=$("#familyRecipientAcceptGrant");button.disabled=true;
    try{
      const onboarding=await readyContext();recipientOnboarding=onboarding;
      const result=await onboarding.acceptGrant({
        ownerUid:$("#familyGrantOwnerUid").value.trim(),
        profileId:$("#familyGrantProfileId").value.trim(),
        inviteId:$("#familyGrantInviteId").value.trim(),
        keyId:$("#familyGrantKeyId").value.trim()
      });
      acceptedRecipientGrant={ownerUid:$("#familyGrantOwnerUid").value.trim(),profileId:result.profileId};
      const openButton=$("#familyRecipientOpenProfile");if(openButton)openButton.disabled=false;
      status("familyRecipientGrantStatus","Concesión instalada localmente para "+result.profileId+". Puedes abrirla explícitamente; la sincronización permanece desactivada.");
    }catch(error){status("familyRecipientGrantStatus",error.message);toast(error.message);}
    finally{button.disabled=false;}
  });
  $("#familyRecipientOpenProfile")?.addEventListener("click",async()=>{
    const button=$("#familyRecipientOpenProfile");button.disabled=true;
    try{
      if(!currentUser||!vaultSessionKey)throw new Error("Desbloquea la bóveda local destinataria e inicia sesión.");
      const onboarding=await readyContext();recipientOnboarding=onboarding;
      const ownerUid=$("#familyGrantOwnerUid").value.trim(),profileId=$("#familyGrantProfileId").value.trim();
      if(!acceptedRecipientGrant||acceptedRecipientGrant.ownerUid!==ownerUid||acceptedRecipientGrant.profileId!==profileId)throw new Error("Acepta primero la concesión exacta que deseas abrir.");
      const opened=await onboarding.openSharedProfileStorage({ownerUid,profileId});
      const previousProfileId=activeProfileId;
      activeRecipientStorageContext.activate({...opened,onboarding,previousProfileId});
      activeProfileId=profileId;
      status("familyRecipientActiveStatus","Abierto · perfil "+profileId+" compartido por "+ownerUid+". Los cambios se guardan cifrados solo en este dispositivo; sincronización desactivada.");
      $("#familyRecipientCloseProfile").disabled=false;
      await refreshDashboard();refreshCurrentPage();
    }catch(error){status("familyRecipientActiveStatus",error.message);toast(error.message);}
    finally{button.disabled=false;}
  });
  $("#familyRecipientCloseProfile")?.addEventListener("click",async()=>{
    const closed=clearFamilyVaultRecipientContextAndRestoreLocalProfile({context:activeRecipientStorageContext,setActiveProfileId:profileId=>{activeProfileId=profileId;},setCloseButtonDisabled:disabled=>{$("#familyRecipientCloseProfile").disabled=disabled;}});
    if(closed){status("familyRecipientActiveStatus","Perfil compartido cerrado. El almacenamiento propietario vuelve a estar activo.");await refreshDashboard();refreshCurrentPage();}
  });
  $("#familyOwnerIssueGrant")?.addEventListener("click",async()=>{
    const button=$("#familyOwnerIssueGrant");button.disabled=true;
    try{
      activeRecipientStorageContext.assertOwner("autorizar otro perfil");
      const runtime=vaultRuntime,owner=currentUser;
      if(!(runtime instanceof FamilyVaultRuntime)||runtime.state!=="ready")throw new Error("Desbloquea Family Vault en el dispositivo propietario.");
      if(!owner?.emailVerified||currentMembership?.status!=="active"||currentMembership?.role!=="admin")throw new Error("Se requiere propietario verificado con membresía administrativa activa.");
      const recipientUid=$("#familyOwnerGrantRecipientUid").value.trim(),inviteId=$("#familyOwnerGrantInviteId").value.trim();
      const keyId=$("#familyOwnerGrantKeyId").value.trim(),profileId=$("#familyOwnerGrantProfileId").value.trim();
      if(runtime.activeProfileId!==profileId||activeProfileId!==profileId)throw new Error("Cambia y desbloquea exactamente el perfil que vas a compartir antes de autorizarlo.");
      await initializeFirebase();
      const adapter=createFirestoreFamilyVaultRecipientAdapter({db:cloud,authenticatedUid:owner.uid,sdk:{doc,getDoc,setDoc,updateDoc}});
      const issuer=createFamilyVaultOwnerGrantIssuer({
        runtime,ownerAdapter:adapter,ownerUid:owner.uid,
        assertOwnerIdentity:uid=>runtime.assertOwnerIdentity(uid)
      });
      const result=await issuer.issue({recipientUid,profileId,inviteId,keyId});
      status("familyOwnerGrantStatus","Concesión activa para "+result.recipientUid+" · perfil "+result.profileId+" · época "+result.epoch+". El enrutamiento de datos y la sincronización siguen desactivados.");
    }catch(error){status("familyOwnerGrantStatus",error.message);toast(error.message);}
    finally{button.disabled=false;}
  });
}
async function bindFamilyAdmin(){
  bindLegacyMigration();
  await bindLocalFamilyAccess();
  await bindFamilyVaultDeviceSharing();
  await bindFamilyOwnerMigration();
  const status=$("#membershipStatus"),invites=$("#inviteList"),members=$("#memberList"),form=$("#inviteCreateForm");
  if(!currentUser||!currentMembership){form?.remove();if(status)status.textContent="Inicia sesión con una cuenta autorizada para administrar el grupo.";return}
  if(currentMembership.role!=="admin"){if(status)status.textContent="Tu cuenta no tiene permisos de administración.";form?.remove();return}
  status.textContent=`Administrador autorizado · ${currentUser.email}`;
  const membersRef=collection(cloud,"groups",NIUMI_GROUP_ID,"members");
  const invitationsRef=collection(cloud,"groups",NIUMI_GROUP_ID,"invitations");
  const [memberSnap,inviteSnap]=await Promise.all([getDocs(membersRef),getDocs(invitationsRef)]);
  members.innerHTML=memberSnap.docs.map(d=>{const m=d.data();return `<div class="list-item"><div><b>${esc(m.email||d.id)}</b><small>${esc(m.role||"member")} · ${esc(m.status||"unknown")}</small></div>${d.id!==currentUser.uid&&m.status==="active"?`<button class="mini-btn danger" data-revoke-member="${esc(d.id)}">Revocar acceso</button>`:""}</div>`}).join("")||'<p class="muted">Aún no hay miembros.</p>';
  invites.innerHTML=inviteSnap.docs.filter(d=>d.data().status==="pending").map(d=>{const x=d.data();return `<div class="list-item"><div><b>${esc(x.email)}</b><small>Caduca: ${esc(x.expiresAt?.toDate?.().toLocaleString("es-MX")||"fecha no disponible")}</small></div><button class="mini-btn" data-copy-invite="${esc(d.id)}">Copiar enlace</button><button class="mini-btn danger" data-revoke-invite="${esc(d.id)}">Revocar</button></div>`}).join("")||'<p class="muted">No hay invitaciones pendientes.</p>';
  if(form)form.onsubmit=async e=>{e.preventDefault();const fd=new FormData(form),email=String(fd.get("email")||"").trim().toLowerCase(),days=Number(fd.get("days")||3);if(!email.includes("@")){toast("Escribe un correo válido.");return}const bytes=crypto.getRandomValues(new Uint8Array(32)),token=[...bytes].map(b=>b.toString(16).padStart(2,"0")).join("");const now=new Date(),expiresAt=new Date(now.getTime()+days*86400000);try{await setDoc(doc(cloud,"groups",NIUMI_GROUP_ID,"invitations",token),{email,role:"member",status:"pending",createdBy:currentUser.uid,createdAt:now,expiresAt});const link=new URL(location.href);link.searchParams.set("invite",token);try{await navigator.clipboard.writeText(link.toString());toast("Invitación creada y enlace copiado.")}catch{prompt("Invitación creada. Copia este enlace:",link.toString())}form.reset();await bindFamilyAdmin()}catch(err){toast(`No se pudo crear la invitación: ${err.message}`)}};
  invites.onclick=async e=>{const copy=e.target.closest("[data-copy-invite]"),revoke=e.target.closest("[data-revoke-invite]");if(copy){const u=new URL(location.href);u.searchParams.set("invite",copy.dataset.copyInvite);try{await navigator.clipboard.writeText(u.toString());toast("Enlace copiado.")}catch{prompt("Copia este enlace de invitación:",u.toString())}}if(revoke){if(!confirm("¿Revocar esta invitación? El enlace dejará de funcionar."))return;await runTransaction(cloud,async tx=>{const ref=doc(cloud,"groups",NIUMI_GROUP_ID,"invitations",revoke.dataset.revokeInvite),snap=await tx.get(ref);if(snap.exists()&&snap.data().status==="pending")tx.update(ref,{status:"revoked",revokedAt:new Date(),revokedBy:currentUser.uid})});await bindFamilyAdmin()}};
  members.onclick=async e=>{const btn=e.target.closest("[data-revoke-member]");if(!btn)return;if(!confirm("¿Revocar el acceso de este integrante? No se eliminarán sus datos."))return;await runTransaction(cloud,async tx=>{const ref=doc(cloud,"groups",NIUMI_GROUP_ID,"members",btn.dataset.revokeMember),snap=await tx.get(ref);if(snap.exists()&&snap.data().role!=="admin")tx.update(ref,{status:"revoked",revokedAt:new Date(),revokedBy:currentUser.uid})});await bindFamilyAdmin()};
}
async function acceptPendingInvitation(token){
  token=String(token||"").toLowerCase();
  if(!/^[a-f0-9]{64}$/.test(token))throw new Error("El código de invitación no tiene un formato válido.");
  if(!currentUser)throw new Error("Inicia sesión antes de aceptar la invitación.");
  if(!currentUser.emailVerified){try{await sendEmailVerification(currentUser)}catch{}throw new Error("Primero verifica tu correo. Te enviamos un enlace de verificación; después vuelve a iniciar sesión y acepta la invitación.")}
  const inviteRef=doc(cloud,"groups",NIUMI_GROUP_ID,"invitations",token),memberRef=doc(cloud,"groups",NIUMI_GROUP_ID,"members",currentUser.uid);
  await runTransaction(cloud,async tx=>{const snap=await tx.get(inviteRef);if(!snap.exists())throw new Error("La invitación no existe o fue revocada.");const invite=snap.data();if(invite.status!=="pending")throw new Error("La invitación ya fue utilizada o revocada.");if(String(invite.email||"").toLowerCase()!==String(currentUser.email||"").toLowerCase())throw new Error("Esta invitación fue emitida para otro correo.");if(!invite.expiresAt||invite.expiresAt.toDate().getTime()<=Date.now())throw new Error("La invitación ha caducado.");const existingMember=await tx.get(memberRef);if(existingMember.exists()){if(existingMember.data().status!=="revoked")throw new Error("Esta cuenta ya pertenece al grupo o no puede reactivarse con esta invitación.");tx.update(memberRef,{email:currentUser.email,status:"active",joinedAt:serverTimestamp(),invitedBy:invite.createdBy,inviteId:token,revokedAt:null,revokedBy:null})}else tx.set(memberRef,{uid:currentUser.uid,email:currentUser.email,role:"member",status:"active",joinedAt:serverTimestamp(),invitedBy:invite.createdBy,inviteId:token});tx.update(inviteRef,{status:"accepted",usedBy:currentUser.uid,usedAt:serverTimestamp()})});
  history.replaceState({},"",location.pathname+location.search.replace(/([?&])invite=[^&]*&?/,(m,p)=>p==="?"?"?":""));
  currentMembership={role:"member",status:"active"};toast("Invitación de grupo aceptada. La membresía está activa; el acceso a un perfil cifrado compartido requiere una concesión Family Vault.");
}

function getPrefMeta(key){const sk=prefStorageKey(key);if(vaultDescriptor)return encryptedStorage().getPreferenceMeta(sk);return new Promise(res=>{let r=txStore(PREF).get(sk);r.onsuccess=()=>res(r.result?.updatedAt||"");r.onerror=()=>res("")})}
function putPrefLocal(key,value,updatedAt){if(localDataBlocked&&!String(key).startsWith("_"))return Promise.reject(new Error("Los datos locales pertenecen a otra cuenta."));const sk=prefStorageKey(key);if(vaultDescriptor)return encryptedStorage().setPreference(sk,value,updatedAt);return new Promise((res,rej)=>{let t=db.transaction(PREF,"readwrite");t.objectStore(PREF).put({key:sk,value,updatedAt:updatedAt||new Date().toISOString()});t.oncomplete=res;t.onerror=()=>rej(t.error)})}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
let toastTimer=null;function toast(msg){let el=$("#toast");if(!el)return;const text=String(msg??"").trim();clearTimeout(toastTimer);if(!text){el.textContent="";el.classList.remove("show");return}el.textContent=text;el.setAttribute("role",/no se|error|revisa|falta|inv[aá]lid|no fue|no pude/i.test(text)?"alert":"status");el.classList.add("show");toastTimer=setTimeout(()=>el.classList.remove("show"),Math.min(7000,Math.max(2800,text.length*55)))}
function fieldHTML(f,i){let [label,type,key,extra]=f;let id="f_"+key;let input;if(type==="select")input=`<select id="${id}" name="${key}"><option value="">Selecciona…</option>${extra.map(x=>`<option>${esc(x)}</option>`).join("")}</select>`;else if(type==="textarea")input=`<textarea id="${id}" name="${key}" placeholder="Escribe aquí…"></textarea>`;else input=`<input id="${id}" name="${key}" type="${type}" ${type==="number"?'step="any" inputmode="decimal"':''} enterkeyhint="done" placeholder="${esc(extra||"")}">`;return `<div class="field ${type==="textarea"?"full":""}"><label for="${id}">${esc(label)}</label>${input}</div>`}
function foodFlowPanel(mode="weekly"){
 const weekly=mode==="weekly",prefix=weekly?"weekly":"nutrition";
 return `<section class="food-flow-panel" aria-label="Conexión de alimentación">
  <div class="food-flow-heading"><div><p class="eyebrow">${weekly?"PLANIFICACIÓN Y REGISTRO":"TU ALIMENTACIÓN CONECTADA"}</p><h3>${weekly?"Una semana que sí puedes llevar":"Tu registro también alimenta tu planificación"}</h3><p>${weekly?"Compara las comidas que planeaste con las que ya registraste.":"Lo que registras hoy y lo que planeas para la semana se mantienen relacionados, sin confundir una idea con una comida consumida."}</p></div><span class="food-flow-mark">✦</span></div>
  <div class="food-flow-stats" id="${prefix}FlowStats"><article><span>Plan semanal</span><b>—</b><small>Comidas planeadas</small></article><article><span>Registro de hoy</span><b>—</b><small>Comidas registradas</small></article></div>
  <div class="food-flow-links"><button type="button" data-page="nutricion">Registrar comida <span>→</span></button><button type="button" data-page="recetas">Ver recetas <span>→</span></button></div>
 </section>`;
}
async function refreshFoodFlowSummary(mode="weekly"){
 const weekly=mode==="weekly",host=$("#"+(weekly?"weekly":"nutrition")+"FlowStats");if(!host)return;
 const profileId=activeProfileId,all=await allRecords(profileId);if(profileId!==activeProfileId)return;const today=localDateKey(new Date()),now=new Date(),offset=(now.getDay()+6)%7;now.setDate(now.getDate()-offset);const weekOf=localDateKey(now);
 const plans=all.filter(r=>r.kind==="plansemanal"&&r.data?.weekOf===weekOf),logged=summarizeDailyNutrition(all,{profileId,now:new Date()}).meals,stock=all.filter(r=>r.kind==="inventario"&&r.data?.status==="Disponible");
 const cards=[["Plan semanal",String(plans.length),plans.length===1?"comida planeada":"comidas planeadas"],["Registro de hoy",String(logged.length),logged.length===1?"registro con nutrientes":"registros con nutrientes"]];
 host.innerHTML=cards.map(([label,value,detail])=>'<article><span>'+label+'</span><b>'+value+'</b><small>'+detail+'</small></article>').join("");
}

function smartShoppingPanel(){return `<article class="module-card"><h3>Lista inteligente desde tu menú semanal</h3><p>Resta tu despensa vigente (lo caducado no cuenta), unifica alias como quesillo = queso Oaxaca y explica qué comida pide cada renglón. Sin precios registrados por ti no se inventa ningún total.</p><div class="form-grid"><div class="field"><label for="smartShoppingWeek">Semana (lunes)</label><input id="smartShoppingWeek" type="date"></div></div><div id="smartShoppingResult" class="list-stack" aria-live="polite">Cargando tu menú planeado…</div></article>`}
async function loadSmartShopping(){
 const host=$("#smartShoppingResult");if(!host)return;
 const profileId=activeProfileId,weekInput=$("#smartShoppingWeek");
 if(weekInput&&!weekInput.value){const d=new Date(),offset=(d.getDay()+6)%7;d.setDate(d.getDate()-offset);weekInput.value=localDateKey(d);}
 const weekOf=weekInput?.value||null;
 const records=await allRecords(profileId);if(profileId!==activeProfileId)return;
 const result=buildSmartShoppingList({records,profileId,weekOf,now:new Date()});
 host.innerHTML=smartShoppingMarkup(result,esc);
 if(weekInput&&!weekInput.dataset.bound){weekInput.dataset.bound="1";weekInput.addEventListener("change",loadSmartShopping);}
 let creatingSmartShopping=false;
 $("#createSmartShopping")?.addEventListener("click",async event=>{
  if(creatingSmartShopping)return;
  if(profileId!==activeProfileId){toast("El perfil cambió. Vuelve a abrir Lista de compras.");return;}
  creatingSmartShopping=true;event.currentTarget.disabled=true;
  try{
  const now=new Date().toISOString(),originKey="weekly-menu:"+(weekOf||localDateKey(new Date()));
  const current=await allRecords(profileId);if(profileId!==activeProfileId)return;
  const fresh=buildSmartShoppingList({records:current,profileId,weekOf,now:new Date()});
  const reconciled=reconcileShoppingItems(current,smartShoppingCandidates(fresh),originKey,profileId);
  for(const update of reconciled.updates){if(profileId!==activeProfileId)return;await saveRecord({...update.record,data:update.data,updatedAt:now},profileId);}
  for(const data of reconciled.additions){if(profileId!==activeProfileId)return;await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),kind:"listaCompras",profileId,data,createdAt:now,updatedAt:now,source:"weekly-menu"},profileId);}
  toast(reconciled.additions.length+reconciled.updates.length?"Lista sincronizada: "+reconciled.additions.length+" nuevos y "+reconciled.updates.length+" actualizados. Marca comprado en un toque abajo.":"Tu lista ya estaba sincronizada; no se duplicó nada.");
  loadHistory("listaCompras");loadSmartShopping();
  }finally{creatingSmartShopping=false;}
 });
}
function weeklyMenuPanel(){return '<article class="module-card"><h3>¿Para qué sirve el menú semanal?</h3><p>Organiza con anticipación qué te gustaría comer cada día. Guardar el menú solo registra una planificación: no significa que ya consumiste esos alimentos ni descuenta existencias.</p></article><article class="module-card"><h3>Menú semanal inteligente</h3><p>Combina tus recetas guardadas con propuestas de la biblioteca mexicana de NIÚMI. Respeta las restricciones confirmadas del perfil, prioriza existencias y estima costos cuando hay precios registrados. Planificar no descuenta inventario.</p><div class="form-grid"><div class="field"><label for="smartWeekServings">Personas / porciones</label><input id="smartWeekServings" type="number" min="1" max="30" value="1"></div><div class="field"><label for="smartWeekBudget">Presupuesto semanal (MXN, opcional)</label><input id="smartWeekBudget" type="number" min="0" max="50000" step="10" placeholder="Sin límite definido"></div><div class="field"><label for="smartWeekPattern">Preferencia alimentaria</label><select id="smartWeekPattern"><option value="">Sin filtro</option><option value="vegetarian">Vegetariana</option><option value="vegan">Vegana</option></select></div><div class="field"><label for="smartWeekAvoid">Ingredientes a evitar</label><input id="smartWeekAvoid" maxlength="200" placeholder="Separados por coma"></div><div class="field full"><span class="field-label">Comidas</span><div class="form-grid"><label class="stock-choice"><input type="checkbox" data-week-meal value="Desayuno" checked> Desayuno</label><label class="stock-choice"><input type="checkbox" data-week-meal value="Comida" checked> Comida</label><label class="stock-choice"><input type="checkbox" data-week-meal value="Cena" checked> Cena</label></div></div><div class="field full"><span class="field-label">Días</span><div class="form-grid">'+["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"].map(day=>'<label class="stock-choice"><input type="checkbox" data-week-day value="'+day+'" checked> '+day+'</label>').join("")+'</div></div></div><div class="btn-row"><button class="btn btn-gold" id="generateWeeklyDraft" type="button">Generar menú semanal</button></div><div id="smartWeeklyContext" class="notice">Se usarán los datos del perfil activo. Las metas solo se aplican si están confirmadas.</div><div id="smartWeeklyDraft" class="list-stack">Configura los días y comidas para generar una propuesta.</div><div id="smartWeeklyGaps" class="notice">Los faltantes aparecerán al generar el menú.</div><div class="btn-row"><button class="btn btn-gold" id="saveSmartWeekDraft" type="button" disabled>Guardar borrador en mi plan</button><button class="btn btn-outline" id="smartWeekShopping" type="button" disabled>Crear lista de compras</button></div><p class="medical-note">Las equivalencias desconocidas se marcan para revisión. No se inventan cantidades ni se modifica el inventario.</p></article><article class="module-card"><h3>Menú de emergencia</h3><p>Busca recetas guardadas que puedas preparar con cantidades verificadas de tu inventario disponible.</p><div class="field"><label for="emergencyWeekServings">Porciones necesarias</label><input id="emergencyWeekServings" type="number" min="1" max="30" value="1"></div><div class="btn-row"><button class="btn btn-outline" id="buildEmergencyWeekly" type="button">Buscar comidas posibles</button></div><div id="emergencyWeeklyResults" class="list-stack">Las opciones aparecerán aquí.</div></article><article class="module-card"><h3>Planificador manual y revisión de inventario</h3><p>Agrega recetas guardadas y revisa los faltantes de tu semana.</p><div class="form-grid"><div class="field"><label for="menuDay">Día</label><select id="menuDay"><option>Lunes</option><option>Martes</option><option>Miércoles</option><option>Jueves</option><option>Viernes</option><option>Sábado</option><option>Domingo</option></select></div><div class="field"><label for="menuMeal">Tiempo de comida</label><select id="menuMeal"><option>Desayuno</option><option>Colación</option><option>Comida</option><option>Cena</option></select></div><div class="field full"><label for="menuRecipe">Receta guardada</label><select id="menuRecipe"><option value="">Selecciona una receta…</option></select></div><div class="field"><label for="menuServings">Porciones planeadas</label><input id="menuServings" type="number" min="1" step="1" value="1"></div><div class="field"><label for="menuDate">Fecha de la semana (lunes)</label><input id="menuDate" type="date"></div></div><div class="btn-row"><button class="btn btn-gold" id="menuAdd" type="button">Agregar al menú</button></div><section id="weeklyMenuProgress" class="weekly-menu-progress" aria-live="polite"><div class="weekly-menu-progress-head"><b>Avance de la semana</b><strong id="weeklyMenuPercent">0%</strong></div><div class="weekly-menu-progress-track"><span id="weeklyMenuProgressBar"></span></div><div id="weeklyMenuCounts" class="weekly-menu-counts">Cargando resumen…</div></section><div class="weekly-menu-filters" role="group" aria-label="Filtrar comidas planeadas"><button type="button" class="active" data-menu-filter="all" aria-pressed="true">Todas</button><button type="button" data-menu-filter="pending" aria-pressed="false">Pendientes</button><button type="button" data-menu-filter="completed" aria-pressed="false">Realizadas</button></div><div id="weeklyMenuBoard" class="list-stack">Cargando planificación…</div><div class="btn-row"><button class="btn btn-outline" id="auditWeeklyMenu" type="button">Revisar inventario y faltantes</button></div><div id="weeklyShoppingGaps" class="notice">Agrega recetas con ingredientes y existencias.</div><div class="btn-row"><button class="btn btn-outline" id="createShoppingFromAudit" type="button" disabled>Crear lista con faltantes</button></div></article><article class="module-card"><h3>Lista de compras desde una receta</h3><p>Escala los ingredientes según las porciones necesarias.</p><div class="field"><label for="shoppingRecipe">Receta</label><select id="shoppingRecipe"><option value="">Selecciona una receta…</option></select></div><div class="field"><label for="shoppingServings">Porciones necesarias</label><input id="shoppingServings" type="number" min="1" value="1"></div><div class="btn-row"><button class="btn btn-outline" id="recipeToShopping" type="button">Enviar ingredientes a compras</button></div><div id="shoppingFeedback" class="notice">Los artículos se agregarán a Lista de compras.</div></article>'}
function routineLibraryPanel(){return `<article class="module-card"><h3>Biblioteca de ejercicios</h3><p>Organiza ejercicios por patrón, grupo muscular y equipo. Las instrucciones son recordatorios generales; adapta la ejecución a tu experiencia y a cualquier indicación profesional.</p><div class="form-grid"><div class="field"><label for="libExerciseName">Nombre</label><input id="libExerciseName" placeholder="Ej. Sentadilla goblet"></div><div class="field"><label for="libMuscle">Grupo / patrón</label><input id="libMuscle" placeholder="Ej. Cuádriceps · sentadilla"></div><div class="field"><label for="libEquipment">Equipo</label><input id="libEquipment" placeholder="Ej. Mancuerna"></div><div class="field full"><label for="libInstructions">Notas de ejecución</label><textarea id="libInstructions" placeholder="Puntos técnicos que quieras recordar…"></textarea></div></div><div class="btn-row"><button class="btn btn-outline" id="saveLibraryExercise" type="button">Guardar ejercicio</button></div><div id="exerciseLibraryList" class="list-stack">Cargando biblioteca…</div></article><article class="module-card"><h3>Constructor de rutina</h3><div class="form-grid"><div class="field full"><label for="routineName">Nombre de rutina</label><input id="routineName" placeholder="Ej. Tren inferior A"></div><div class="field"><label for="routineGoal">Objetivo</label><select id="routineGoal"><option>Fuerza</option><option>Hipertrofia</option><option>Resistencia</option><option>Movilidad</option><option>General</option></select></div><div class="field"><label for="routineFrequency">Días por semana</label><input id="routineFrequency" type="number" min="1" max="7" value="3"></div><div class="field full"><label for="routineExercise">Ejercicio</label><select id="routineExercise"><option value="">Selecciona de tu biblioteca…</option></select></div><div class="field"><label for="routineSets">Series</label><input id="routineSets" type="number" min="1" value="3"></div><div class="field"><label for="routineReps">Repeticiones / tiempo</label><input id="routineReps" placeholder="Ej. 8–12"></div><div class="field"><label for="routineRest">Descanso (seg)</label><input id="routineRest" type="number" min="0" value="90"></div><div class="field"><label for="routineLoad">Carga inicial (kg, opcional)</label><input id="routineLoad" type="number" min="0" step="any"></div></div><div class="btn-row"><button class="btn btn-outline" id="routineAddExercise" type="button">Añadir ejercicio</button></div><div id="routineDraftList" class="list-stack">Aún no agregas ejercicios.</div><div class="btn-row"><button class="btn btn-gold" id="saveStructuredRoutine" type="button">Guardar rutina completa</button></div><div id="savedRoutines" class="list-stack">Cargando rutinas…</div></article>`}
async function initWeeklyMenu(){
 const profileId=activeProfileId,isCurrentProfile=()=>profileId===activeProfileId;
 const all=await allRecords(profileId);if(!isCurrentProfile())return;
 const recipes=all.filter(r=>r.kind==="recetas"),libraryCandidates=buildSmartMealCandidates(SMART_MEALS),menuCandidates=[...recipes,...libraryCandidates];
 const options='<option value="">Selecciona una receta…</option>'+recipes.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.data.name||"Receta")+'</option>').join("");
 ["#menuRecipe","#shoppingRecipe"].forEach(q=>{const el=$(q);if(el)el.innerHTML=options;});
 const date=$("#menuDate");
 if(date&&!date.value){const d=new Date(),offset=(d.getDay()+6)%7;d.setDate(d.getDate()-offset);date.value=localDateKey(d);}
 let lastAuditGaps=[],lastDraft=[],menuFilter="all",editingPlanId=null;
 const renderBoard=async()=>{
  const boardRecords=await allRecords(profileId);if(!isCurrentProfile())return;
  const weeklySummary=buildWeeklyFoodSummary({records:boardRecords,weekOf:date?.value,profileId,now:new Date()});
  const rows=weeklySummary.plans;
  const dayOrder=["lunes","martes","miércoles","jueves","viernes","sábado","domingo"];
  rows.sort((a,b)=>{const da=dayOrder.indexOf(String(a.data.day||"").toLocaleLowerCase("es-MX")),db=dayOrder.indexOf(String(b.data.day||"").toLocaleLowerCase("es-MX"));return (da<0?99:da)-(db<0?99:db)||String(a.data.meal||"").localeCompare(String(b.data.meal||""));});
  const host=$("#weeklyMenuBoard");if(!host)return;
  const completed=weeklySummary.completed.length,pending=weeklySummary.pending,percent=weeklySummary.percent;
  const percentEl=$("#weeklyMenuPercent"),bar=$("#weeklyMenuProgressBar"),counts=$("#weeklyMenuCounts");
  if(percentEl)percentEl.textContent=percent+"%";
  if(bar)bar.style.width=percent+"%";
  if(counts)counts.innerHTML='<span><b>'+rows.length+'</b> planeadas</span><span><b>'+completed+'</b> realizadas</span><span><b>'+pending+'</b> pendientes</span>';
  const filtered=rows.filter(r=>menuFilter==="all"||(menuFilter==="completed"?weeklySummary.completedIds.has(r.id):!weeklySummary.completedIds.has(r.id)));
   host.innerHTML=filtered.length?filtered.map(r=>{const done=weeklySummary.completedIds.has(r.id),editing=editingPlanId===r.id;return '<div class="list-item weekly-menu-item '+(done?'is-completed':'is-pending')+'"><div><b>'+esc(r.data.day||"Día")+' · '+esc(r.data.meal||"Comida")+'</b><small>'+esc(r.data.dish||"Platillo")+' · '+esc(r.data.servings||1)+' porciones</small><small>'+(done?'✓ Realizada · consumo registrado':'Pendiente de realizar')+'</small>'+(editing?'<div class="form-grid weekly-plan-editor"><div class="field"><label>Día</label><select data-menu-edit-day>'+["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"].map(day=>'<option '+(day===r.data.day?'selected':'')+' value="'+day+'">'+day+'</option>').join("")+'</select></div><div class="field"><label>Comida</label><select data-menu-edit-meal>'+["Desayuno","Colación","Comida","Cena"].map(meal=>'<option '+(meal===r.data.meal?'selected':'')+' value="'+meal+'">'+meal+'</option>').join("")+'</select></div><div class="field"><label>Porciones (1–30)</label><input data-menu-edit-servings type="number" min="1" max="30" step="1" value="'+esc(r.data.servings||1)+'"></div><div class="btn-row"><button class="mini-btn" type="button" data-menu-edit-save="'+esc(r.id)+'">Guardar cambios</button><button class="mini-btn" type="button" data-menu-edit-cancel>Cancelar</button></div></div>':'')+'</div><div class="record-actions">'+(done?'<button class="mini-btn" type="button" disabled>Registrada</button>':'<button class="mini-btn" type="button" data-menu-edit="'+esc(r.id)+'">Editar</button><button class="mini-btn" type="button" data-menu-complete="'+esc(r.id)+'">Registrar consumo</button>')+'<button class="mini-btn danger" data-menu-delete="'+esc(r.id)+'">Quitar</button></div></div>'}).join(""):rows.length?'<div class="empty-inline">No hay comidas en este filtro.</div>':'<div class="empty-inline">Todavía no hay comidas planeadas para esta semana.</div>';
  document.querySelectorAll("[data-menu-filter]").forEach(button=>{const active=button.dataset.menuFilter===menuFilter;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));});
 };
 const showGaps=(result,host)=>{
  if(!host)return;
  host.innerHTML='<b>Revisión de ingredientes</b>'+smartShoppingMarkup(result,esc,{showCreateButton:false});
 };
 let weeklyShoppingSyncInProgress=false;
 const addShopping=async gaps=>{
  if(weeklyShoppingSyncInProgress||!isCurrentProfile())return;
  weeklyShoppingSyncInProgress=true;
  try{
   const measured=gaps.rows||[],now=new Date().toISOString(),weekOf=date?.value||localDateKey(new Date()),originKey="weekly-menu:"+weekOf;
   const candidates=smartShoppingCandidates(gaps);
   const current=await allRecords(profileId);if(profileId!==activeProfileId)return;
   const reconciled=reconcileShoppingItems(current,candidates,originKey,profileId);
   for(const update of reconciled.updates){if(profileId!==activeProfileId)return;await saveRecord({...update.record,data:update.data,updatedAt:now},profileId);if(!isCurrentProfile())return;}
   for(const data of reconciled.additions){if(profileId!==activeProfileId)return;await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),kind:"listaCompras",profileId,data,createdAt:now,updatedAt:now,source:"weekly-menu"},profileId);if(!isCurrentProfile())return;}
   const changed=reconciled.additions.length+reconciled.updates.length;
   toast(changed?"Lista de compras sincronizada: "+reconciled.additions.length+" nuevos y "+reconciled.updates.length+" cantidades actualizadas. "+reconciled.preserved.length+" ya comprados/no disponibles se conservaron.":measured.length?"La lista ya estaba sincronizada; no se duplicaron artículos.":"No hay faltantes medibles; revisa las equivalencias pendientes.");
  }finally{weeklyShoppingSyncInProgress=false;}
 };
 const audit=async()=>{
  const rows=await allRecords(profileId);if(!isCurrentProfile())return;
  lastAuditGaps=buildSmartShoppingList({records:rows,profileId,weekOf:date?.value||null,now:new Date()});
  showGaps(lastAuditGaps,$("#weeklyShoppingGaps"));
   const btn=$("#createShoppingFromAudit");if(btn)btn.disabled=!lastAuditGaps.rows.length;
 };
 $("#auditWeeklyMenu")?.addEventListener("click",audit);
 $("#createShoppingFromAudit")?.addEventListener("click",()=>addShopping(lastAuditGaps));
 const saved=await getPref("weeklyMenuPreferences",profileId)||{};if(!isCurrentProfile())return;
 if($("#smartWeekServings"))$("#smartWeekServings").value=saved.servings||1;
 if($("#smartWeekBudget")&&saved.budget!=null)$("#smartWeekBudget").value=saved.budget;
 if($("#smartWeekPattern"))$("#smartWeekPattern").value=saved.foodPattern||"";
 if($("#smartWeekAvoid"))$("#smartWeekAvoid").value=saved.avoidIngredients||"";
 const generate=async()=>{
  if(!isCurrentProfile())return;
  const servings=Math.max(1,Math.min(30,Number($("#smartWeekServings")?.value)||1));
  const budgetText=$("#smartWeekBudget")?.value||"",budget=budgetText===""?null:Number(budgetText);
  if(budget!==null&&(!Number.isFinite(budget)||budget<0||budget>50000)){toast("El presupuesto debe estar entre $0 y $50,000 MXN.");return;}
  const days=[...document.querySelectorAll("[data-week-day]:checked")].map(x=>x.value),meals=[...document.querySelectorAll("[data-week-meal]:checked")].map(x=>x.value);
  if(!days.length||!meals.length){toast("Selecciona al menos un día y un tiempo de comida.");return;}
  const responses=await getPref("assessmentResponses",profileId);if(!isCurrentProfile())return;const foodPattern=responses?.foodPattern&&responses.foodPattern!=="unknown"?responses.foodPattern:($("#smartWeekPattern")?.value||""),avoid=$("#smartWeekAvoid")?.value||"";
  if(!isCurrentProfile())return;await setPref("weeklyMenuPreferences",{servings,budget,foodPattern,avoidIngredients:avoid},profileId);if(!isCurrentProfile())return;
  const current=await allRecords(profileId);if(!isCurrentProfile())return;const stock=current.filter(r=>r.kind==="inventario"),equivalences=current.filter(r=>r.kind==="equivalenciasAlimentos"&&r.data?.confirmed===true);
  const config=await getPref("personalizationConfig",profileId)||{};if(!isCurrentProfile())return;const hardConstraints=config.confirmed===true?config.evaluation?.hardConstraints||{}:{},storedTargets=await getPref("nutritionTargets",profileId)||{};if(!isCurrentProfile())return;const targetsUsable=isNutritionTargetUsable(storedTargets,{profileId,personalizationConfig:config}),targets=targetsUsable?storedTargets:{},confirmed=targetsUsable&&targets.source==="confirmed-assessment",targetsPerMeal={};
  if(confirmed)for(const meal of meals)targetsPerMeal[meal]=Object.fromEntries(["calories","protein","carbs","fat"].map(key=>{const value=targets[key];return [key,value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))?Number(value)/meals.length:null];}));
  const result=generateWeeklyMenu({recipes:menuCandidates,inventory:stock,days,mealTypes:meals,servings,budgetPerDay:budget===null?null:budget/7,targetsPerMeal,equivalences,preferences:{avoidIngredients:avoid.split(",").map(x=>x.trim()).filter(Boolean),foodPattern,allergies:hardConstraints.allergies||[],intolerances:hardConstraints.intolerances||[],dislikedFoods:hardConstraints.dislikedFoods||[],maxCookingMinutes:hardConstraints.maxCookingMinutes}});
  lastDraft=result.draft;
  const context=$("#smartWeeklyContext");if(context)context.textContent=confirmed?"Objetivos nutricionales confirmados aplicados.":"No hay metas confirmadas; se priorizan inventario, preferencias y presupuesto.";
  const host=$("#smartWeeklyDraft");
  if(host)host.innerHTML=lastDraft.length?lastDraft.map(x=>'<div class="list-item"><div><b>'+esc(x.day)+' · '+esc(x.meal)+' — '+esc(x.dish)+'</b><small>'+(x.source==="niumi-library"?"Sugerencia de biblioteca NIÚMI":"Receta personal")+' · '+x.servings+' porciones · inventario medible '+x.inventoryCoverage+'% · '+(x.estimatedCost===null?"costo sin datos":"≈ $"+x.estimatedCost.toFixed(2)+" MXN")+(x.quantityVerificationNeeded?" · cantidades por verificar":"")+'</small><small>'+(x.nutritionPerServing.calories===null?"Energía sin datos":Math.round(x.nutritionPerServing.calories)+" kcal")+' · P '+(x.nutritionPerServing.protein===null?"—":x.nutritionPerServing.protein.toFixed(1)+" g")+' · C '+(x.nutritionPerServing.carbs===null?"—":x.nutritionPerServing.carbs.toFixed(1)+" g")+' · G '+(x.nutritionPerServing.fat===null?"—":x.nutritionPerServing.fat.toFixed(1)+" g")+'</small><details class="menu-recipe-details"><summary>Ver ingredientes y preparación</summary><ul>'+(x.recipeDetails?.ingredients||[]).map(i=>'<li>'+esc(i.name)+' — '+esc(i.quantityLabel)+(i.verified?'':' <em>(por verificar)</em>')+'</li>').join("")+'</ul><p><b>Preparación:</b> '+esc(x.recipeDetails?.steps||"Instrucciones pendientes de completar.")+'</p><small>'+(x.recipeDetails?.prepMinutes?x.recipeDetails.prepMinutes+" min · ":"")+"Valores nutricionales estimados por porción."+'</small></details></div></div>').join(""):'<div class="empty-inline">No hay recetas guardadas con ingredientes. Completa tu biblioteca de recetas para generar el menú.</div>';
  const preview=lastDraft.map((x,i)=>({id:"draft-"+i,kind:"plansemanal",profileId,data:{day:x.day,meal:x.meal,dish:x.dish,recipeId:x.recipeId,servings:x.servings,recipeSnapshot:x.recipeSnapshot||null}}));
  const gaps=buildSmartShoppingList({records:current,plans:preview,recipes:menuCandidates,profileId,now:new Date()});showGaps(gaps,$("#smartWeeklyGaps"));
  if($("#saveSmartWeekDraft"))$("#saveSmartWeekDraft").disabled=!lastDraft.length;
  if($("#smartWeekShopping"))$("#smartWeekShopping").disabled=!gaps.rows.length;
  if(context&&result.estimatedTotalCost!==null)context.textContent+=" · Costo estimado total: $"+result.estimatedTotalCost.toFixed(2)+" MXN.";
 };
 $("#generateWeeklyDraft")?.addEventListener("click",generate);
 let savingSmartDraft=false;
 $("#saveSmartWeekDraft")?.addEventListener("click",async()=>{
  if(savingSmartDraft)return;savingSmartDraft=true;const saveButton=$("#saveSmartWeekDraft");if(saveButton)saveButton.disabled=true;
  try{
  if(!isCurrentProfile())return;if(!lastDraft.length)return;const week=date?.value||localDateKey(new Date()),now=new Date().toISOString(),current=await allRecords(profileId);if(!isCurrentProfile())return;
  const candidates=lastDraft.map(item=>({kind:"plansemanal",profileId,data:{day:item.day,meal:item.meal,dish:item.dish,recipeId:item.recipeId,recipeSnapshot:item.recipeSnapshot||null,nutritionSnapshot:buildPlannedNutritionSnapshot({data:item.recipeSnapshot||{}},item.servings),servings:item.servings,weekOf:week,plannedBy:"smart-weekly-menu",estimatedCost:item.estimatedCost}}));
  const filtered=filterDuplicateWeeklyPlans(current,candidates,profileId);
  for(const candidate of filtered.accepted){if(!isCurrentProfile())return;await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),...candidate,createdAt:now,updatedAt:now,source:"local"},profileId);if(!isCurrentProfile())return;}
  await renderBoard();if(!isCurrentProfile())return;loadHistory("plansemanal");
  toast(filtered.accepted.length?("Se guardaron "+filtered.accepted.length+" comidas nuevas"+(filtered.duplicates.length?"; se omitieron "+filtered.duplicates.length+" duplicadas.":"." )+" El inventario permanece intacto."):"Este borrador ya estaba en el menú; no se crearon comidas duplicadas.");
  }finally{savingSmartDraft=false;if(saveButton)saveButton.disabled=!lastDraft.length;}
 });
 $("#smartWeekShopping")?.addEventListener("click",async()=>{
  if(!isCurrentProfile())return;const current=await allRecords(profileId);if(!isCurrentProfile())return;const gaps=buildSmartShoppingList({records:current,plans:lastDraft.map((x,i)=>({id:"draft-"+i,kind:"plansemanal",profileId,data:{day:x.day,meal:x.meal,dish:x.dish,recipeId:x.recipeId,servings:x.servings,recipeSnapshot:x.recipeSnapshot||null}})),recipes,profileId,now:new Date()});
  await addShopping(gaps);
 });
 $("#buildEmergencyWeekly")?.addEventListener("click",async()=>{
  if(!isCurrentProfile())return;const current=await allRecords(profileId);if(!isCurrentProfile())return;const count=Math.max(1,Math.min(30,Number($("#emergencyWeekServings")?.value)||1)),equivalences=current.filter(r=>r.kind==="equivalenciasAlimentos"&&r.data?.confirmed===true);
  const choices=buildEmergencyWeeklyMeals({recipes,inventory:current.filter(r=>r.kind==="inventario"),servings:count,equivalences}),host=$("#emergencyWeeklyResults");
  if(host)host.innerHTML=choices.length?choices.map(x=>'<div class="list-item"><div><b>'+esc(x.name)+'</b><small>'+x.servings+' porciones · '+x.ingredients.map(i=>esc(i.name)+" "+Math.ceil(i.requiredGrams)+" g").join(" · ")+'</small></div></div>').join(""):'<div class="empty-inline">No hay recetas que puedan prepararse con cantidades verificadas. Revisa equivalencias y existencias.</div>';
 });
 let addingManualPlan=false;
 $("#menuAdd")?.addEventListener("click",async()=>{
  if(addingManualPlan)return;
  const recipe=recipes.find(r=>r.id===$("#menuRecipe")?.value),servings=Math.max(1,Number($("#menuServings")?.value)||1);
  if(!recipe){toast("Selecciona una receta guardada.");return;}
  addingManualPlan=true;const addButton=$("#menuAdd");if(addButton)addButton.disabled=true;
  try{
   const now=new Date().toISOString(),current=await allRecords(profileId);if(!isCurrentProfile())return;const candidate={kind:"plansemanal",profileId,data:{day:$("#menuDay").value,meal:$("#menuMeal").value,dish:recipe.data.name,recipeId:recipe.id,recipeSnapshot:{...recipe.data},nutritionSnapshot:buildPlannedNutritionSnapshot(recipe,servings),servings,weekOf:date?.value||localDateKey(new Date())}};
   const filtered=filterDuplicateWeeklyPlans(current,[candidate],profileId);
   if(!filtered.accepted.length){toast("Esta receta ya está agregada en ese día y comida de la semana.");return;}
   if(!isCurrentProfile())return;await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),...candidate,createdAt:now,updatedAt:now,source:"local"},profileId);if(!isCurrentProfile())return;
   await renderBoard();if(!isCurrentProfile())return;loadHistory("plansemanal");toast("Comida agregada al menú.");
  }finally{addingManualPlan=false;if(addButton)addButton.disabled=false;}
 });
 $("#weeklyMenuBoard")?.parentElement?.addEventListener("click",e=>{const filter=e.target.closest("[data-menu-filter]");if(filter){menuFilter=filter.dataset.menuFilter||"all";renderBoard();}});
 const completingPlans=new Set();
 const savingPlanEdits=new Set();
 $("#weeklyMenuBoard")?.addEventListener("click",async e=>{
  const editButton=e.target.closest("[data-menu-edit]");
  if(editButton){editingPlanId=editButton.dataset.menuEdit;await renderBoard();return;}
  if(e.target.closest("[data-menu-edit-cancel]")){editingPlanId=null;await renderBoard();return;}
  const saveEdit=e.target.closest("[data-menu-edit-save]");
  if(saveEdit){
   const planId=saveEdit.dataset.menuEditSave;
   if(savingPlanEdits.has(planId))return;
   savingPlanEdits.add(planId);saveEdit.disabled=true;
   try{
    if(!isCurrentProfile())return;const current=await allRecords(profileId);if(!isCurrentProfile())return;const plan=current.find(r=>r.id===planId&&r.kind==="plansemanal");
    if(!plan){toast("La comida planeada ya no está disponible.");editingPlanId=null;await renderBoard();return;}
    if(findPlannedMealConsumption(current,planId)){toast("Esta comida ya tiene un registro real de consumo y no puede editarse.");editingPlanId=null;await renderBoard();return;}
    const recipe=current.find(r=>r.id===plan.data?.recipeId&&r.kind==="recetas");
    const updated=updateWeeklyPlanDraft(plan,{
     day:$("#weeklyMenuBoard [data-menu-edit-day]")?.value,
     meal:$("#weeklyMenuBoard [data-menu-edit-meal]")?.value,
     servings:$("#weeklyMenuBoard [data-menu-edit-servings]")?.value
    },recipe);
    if(!updated){toast("Revisa el día, tipo de comida y porciones (1–30).");return;}
    const collision=filterDuplicateWeeklyPlans(current.filter(r=>r.id!==planId),[updated],profileId);
    if(!collision.accepted.length){toast("Ya existe esa misma receta en el día y comida seleccionados.");return;}
    if(!isCurrentProfile())return;await saveRecord({...updated,profileId,updatedAt:new Date().toISOString()},profileId);if(!isCurrentProfile())return;
    editingPlanId=null;toast("Comida planeada actualizada. Se conservaron sus datos originales.");await renderBoard();if(!isCurrentProfile())return;loadHistory("plansemanal");
   }catch(error){console.error("NIÚMI: no se pudo editar la comida planeada",error);toast("No se pudieron guardar los cambios.");}
   finally{savingPlanEdits.delete(planId);}
   return;
  }
  const completeButton=e.target.closest("[data-menu-complete]");
  if(completeButton){
   const planId=completeButton.dataset.menuComplete;if(completingPlans.has(planId))return;
   completingPlans.add(planId);completeButton.disabled=true;
   try{
    if(!isCurrentProfile())return;const current=await allRecords(profileId);if(!isCurrentProfile())return;const plan=current.find(r=>r.id===planId&&r.kind==="plansemanal");
    if(!plan){toast("La comida planeada ya no está disponible.");await renderBoard();return;}
    const planned=plan.data||{};
    const existingConsumption=findPlannedMealConsumption(current,planId);
    if(existingConsumption){
     if(!planned.nutritionRecordId||!planned.completedAt){if(!isCurrentProfile())return;await saveRecord({...plan,profileId,data:{...planned,completedAt:existingConsumption.createdAt||new Date().toISOString(),nutritionRecordId:existingConsumption.id,status:"completed"},updatedAt:new Date().toISOString()},profileId);if(!isCurrentProfile())return;}
     toast("El consumo ya existía; se recuperó el vínculo sin duplicarlo.");await renderBoard();if(!isCurrentProfile())return;loadHistory("nutricion");loadHistory("plansemanal");refreshDashboard();return;
    }
    // Legacy completion flags are not proof of consumption. If no linked nutrition record exists, allow the user to register it now.
    const servings=Math.max(1,Number(planned.servings)||1),recipe=current.find(r=>r.id===planned.recipeId&&r.kind==="recetas"),snapshot=planned.nutritionSnapshot||null,recipeData=planned.recipeSnapshot||recipe?.data||null;
    const nutrition={food:planned.dish||"Comida planeada",meal:planned.meal||"Comida",portion:servings+" porción(es)",preparation:"Comida registrada desde el menú semanal",time:new Date().toTimeString().slice(0,5),notes:"Registro creado desde una comida planeada. Se utilizaron únicamente los datos nutricionales guardados; los valores ausentes no se estimaron."};
    const keys=["calories","protein","carbs","fat","cost"];
    if(snapshot){
     for(const key of keys){const value=snapshot[key];if(value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value)))nutrition[key]=String(Number(Number(value).toFixed(2)));}
    }else if(recipeData){
     const base=Math.max(1,Number(recipeData.servings)||1),factor=servings/base;
     for(const key of keys){const value=recipeData[key];if(value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value)))nutrition[key]=String(Number((Number(value)*factor).toFixed(2)));}
    }else{
     nutrition.notes+=" Esta planificación no conserva una receta ni una copia de nutrientes, por lo que el registro queda sin macros.";
    }
    const timestamp=new Date().toISOString(),nutritionId="planned-meal:"+planId;
    nutrition.plannedMealId=planId;
    if(!isCurrentProfile())return;await saveRecord({id:nutritionId,kind:"nutricion",profileId,data:nutrition,createdAt:timestamp,updatedAt:timestamp,source:"planned-meal"},profileId);if(!isCurrentProfile())return;
    await saveRecord({...plan,profileId,data:{...planned,completedAt:timestamp,nutritionRecordId:nutritionId,status:"completed"},updatedAt:timestamp,source:plan.source||"local"},profileId);if(!isCurrentProfile())return;
    toast("Consumo registrado desde el menú semanal.");await renderBoard();if(!isCurrentProfile())return;loadHistory("nutricion");loadHistory("plansemanal");refreshDashboard();
   }catch(error){console.error("NIÚMI: no se pudo registrar la comida planeada",error);toast("No se pudo registrar. La comida sigue pendiente.");}
   finally{completingPlans.delete(planId);}
   return;
  }
  const removeButton=e.target.closest("[data-menu-delete]");
  if(removeButton){if(!isCurrentProfile())return;await deleteRecord(removeButton.dataset.menuDelete,"plansemanal",profileId);if(!isCurrentProfile())return;await renderBoard();}
 });
 let recipeShoppingSyncInProgress=false;
 $("#recipeToShopping")?.addEventListener("click",async()=>{
  if(recipeShoppingSyncInProgress||!isCurrentProfile())return;
  recipeShoppingSyncInProgress=true;
  const button=$("#recipeToShopping");if(button)button.disabled=true;
  try{
   if(!isCurrentProfile())return;const recipe=recipes.find(r=>r.id===$("#shoppingRecipe")?.value),servings=Math.max(1,Number($("#shoppingServings")?.value)||1);
   if(!recipe||String(recipe.profileId||"owner")!==String(profileId)||!Array.isArray(recipe.data.ingredients)||!recipe.data.ingredients.length){toast("Selecciona una receta con ingredientes guardados de este perfil.");return;}
   const factor=servings/(Number(recipe.data.servings)||1),now=new Date().toISOString(),originKey="recipe:"+recipe.id,records=await allRecords(profileId);if(profileId!==activeProfileId)return;
   const equivalences=records.filter(row=>row.kind==="equivalenciasAlimentos"&&row.data?.confirmed===true);
   const candidates=recipe.data.ingredients.map(ing=>{const resolved=resolveRecipeIngredientGrams(ing,equivalences),grams=resolved.ok?resolved.grams*factor:null;return {item:ing.name,category:"Otro",quantity:grams!==null?Number(grams.toFixed(2))+" g":"Cantidad por definir",status:"Pendiente",priority:"Media",fromRecipe:recipe.data.name,...(resolved.ok&&resolved.method==="user-confirmed"?{equivalenceId:resolved.equivalenceId,quantityResolution:"equivalencia confirmada"}:{})};});
   const reconciled=reconcileShoppingItems(records,candidates,originKey,profileId);
   for(const update of reconciled.updates){if(!isCurrentProfile())return;await saveRecord({...update.record,data:update.data,updatedAt:now},profileId);if(!isCurrentProfile())return;}
   for(const data of reconciled.additions){if(profileId!==activeProfileId)return;await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),kind:"listaCompras",profileId,data,createdAt:now,updatedAt:now,source:"recipe-to-shopping"},profileId);if(!isCurrentProfile())return;}
   if(!isCurrentProfile())return;$("#shoppingFeedback").textContent="Lista de "+recipe.data.name+": "+reconciled.additions.length+" ingredientes nuevos, "+reconciled.updates.length+" cantidades actualizadas y "+reconciled.preserved.length+" artículos comprados/no disponibles protegidos.";toast("Lista de compras sincronizada.");
  }catch(error){console.error("NIÚMI: no se pudo sincronizar la lista desde la receta",error);toast("No se pudo sincronizar la lista. Tus registros anteriores se conservaron.");}
  finally{recipeShoppingSyncInProgress=false;if(button)button.disabled=false;}
 });
 await renderBoard();if(!isCurrentProfile())return;
 await refreshFoodFlowSummary("weekly");
}
let routineDraft=[];
async function initRoutineLibrary(){
 const profileId=activeProfileId;routineDraft=[];
 const draw=async()=>{const all=await allRecords(profileId);if(profileId!==activeProfileId)return;const lib=all.filter(r=>r.kind==="exerciseLibrary"),list=$("#exerciseLibraryList"),sel=$("#routineExercise");if(list)list.innerHTML=lib.length?lib.map(r=>'<div class="list-item"><div><b>'+esc(r.data.name)+'</b><small>'+esc(r.data.muscle||"Sin grupo")+' · '+esc(r.data.equipment||"Sin equipo")+'</small><small>'+esc(r.data.instructions||"Sin notas")+'</small></div><button class="mini-btn danger" data-lib-delete="'+esc(r.id)+'">Eliminar</button></div>').join(""):'<div class="empty-inline">Agrega tus primeros ejercicios.</div>';if(sel)sel.innerHTML='<option value="">Selecciona de tu biblioteca…</option>'+lib.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.data.name)+'</option>').join("");const routines=all.filter(r=>r.kind==="rutinas"),saved=$("#savedRoutines");if(saved)saved.innerHTML=routines.length?routines.map(r=>'<div class="list-item"><div><b>'+esc(r.data.name||"Rutina")+'</b><small>'+esc(r.data.goal||"General")+' · '+esc(r.data.frequency||"—")+' días/semana · '+(r.data.exercises||[]).length+' ejercicios</small><small>'+(r.data.exercises||[]).map(x=>esc(x.name)).join(" · ")+'</small></div></div>').join(""):'<div class="empty-inline">Aún no hay rutinas estructuradas.</div>';};
 $("#saveLibraryExercise")?.addEventListener("click",async()=>{if(profileId!==activeProfileId){toast("El perfil cambió. Vuelve a abrir Rutinas.");return;}const name=$("#libExerciseName").value.trim();if(!name){toast("Escribe el nombre del ejercicio.");return;}await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),kind:"exerciseLibrary",data:{name,muscle:$("#libMuscle").value.trim(),equipment:$("#libEquipment").value.trim(),instructions:$("#libInstructions").value.trim()},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),source:"local"},profileId);if(profileId!==activeProfileId)return;["#libExerciseName","#libMuscle","#libEquipment","#libInstructions"].forEach(q=>$(q).value="");await draw();toast("Ejercicio guardado en tu biblioteca.");});
 $("#exerciseLibraryList")?.addEventListener("click",async e=>{const b=e.target.closest("[data-lib-delete]");if(!b)return;if(profileId!==activeProfileId){toast("El perfil cambió. Vuelve a abrir Rutinas.");return;}await deleteRecord(b.dataset.libDelete,"exerciseLibrary");if(profileId===activeProfileId)await draw();});
 $("#routineAddExercise")?.addEventListener("click",async()=>{if(profileId!==activeProfileId){toast("El perfil cambió. Vuelve a abrir Rutinas.");return;}const all=await allRecords(profileId);if(profileId!==activeProfileId)return;const r=all.find(x=>x.id===$("#routineExercise").value);if(!r){toast("Selecciona un ejercicio de tu biblioteca.");return;}routineDraft.push({name:r.data.name,sets:Math.max(1,Number($("#routineSets").value)||1),reps:$("#routineReps").value.trim(),rest:Math.max(0,Number($("#routineRest").value)||0),load:$("#routineLoad").value===""?"":Number($("#routineLoad").value)});$("#routineDraftList").innerHTML=routineDraft.map((x,i)=>'<div class="list-item"><div><b>'+esc(x.name)+'</b><small>'+x.sets+' series · '+esc(x.reps||"Reps por definir")+' · '+x.rest+' seg descanso'+(x.load!==""?" · "+x.load+" kg":"")+'</small></div><button class="mini-btn" data-routine-remove="'+i+'">Quitar</button></div>').join("");});
 $("#routineDraftList")?.addEventListener("click",e=>{const b=e.target.closest("[data-routine-remove]");if(b&&profileId===activeProfileId){routineDraft.splice(Number(b.dataset.routineRemove),1);$("#routineDraftList").innerHTML=routineDraft.length?routineDraft.map((x,i)=>'<div class="list-item"><b>'+esc(x.name)+'</b><small>'+x.sets+' series · '+esc(x.reps||"Reps por definir")+' · '+x.rest+' seg</small><button class="mini-btn" data-routine-remove="'+i+'">Quitar</button></div>').join(""):"Aún no agregas ejercicios."; }});
 $("#saveStructuredRoutine")?.addEventListener("click",async()=>{if(profileId!==activeProfileId){toast("El perfil cambió. Vuelve a abrir Rutinas.");return;}const name=$("#routineName").value.trim();if(!name||!routineDraft.length){toast("Escribe un nombre y agrega al menos un ejercicio.");return;}await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),kind:"rutinas",data:{name,goal:$("#routineGoal").value,frequency:Math.min(7,Math.max(1,Number($("#routineFrequency").value)||1)),exercises:routineDraft.map(x=>({...x}))},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),source:"local"},profileId);if(profileId!==activeProfileId)return;routineDraft=[];$("#routineName").value="";$("#routineDraftList").textContent="Aún no agregas ejercicios.";await draw();loadHistory("rutinas");toast("Rutina completa guardada.");});
 await draw();
}
function nutritionTools(){return `<article class="module-card"><h3>Patrones y estrategias alimentarias</h3><p>Esta sección te ayuda a comparar formas de organizar tu alimentación y métodos prácticos; no es un menú ni una dieta activa.</p><p>Explora patrones reconocidos y estrategias personalizadas a partir de tu Perfil y evaluación. Puedes combinar opciones compatibles; NIÚMI no activa una dieta sin tu elección.</p><div id="dietaryStrategySummary" class="notice">Completa tu evaluación para comparar alternativas basadas en evidencia.</div><div class="btn-row"><button class="btn btn-outline" type="button" data-page="perfil">Configurar preferencias alimentarias</button></div></article><article class="module-card"><h3>Objetivos nutricionales adaptados</h3><p>Aquí se calculan tus referencias diarias de calorías y macronutrientes. Primero confirma tu evaluación y después solicita una propuesta; los resultados son estimaciones orientativas.</p><p>Las propuestas utilizan tu evaluación personal confirmada. No hay un mínimo calórico universal ni se generan macros a partir del peso total sin contexto.</p><div id="nutritionAssessmentStatus" class="notice">Revisando tu evaluación personal…</div><div class="btn-row"><button class="btn btn-outline" type="button" data-page="perfil">Revisar evaluación</button><button class="btn btn-gold" type="button" id="calculateNutrition" disabled>Calcular nueva propuesta</button></div><div id="nutritionTargets" class="notice">Aún no hay una meta nutricional confirmada.</div><h4>Historial de metas anteriores</h4><div id="nutritionTargetHistory" class="list-stack"><div class="empty-inline">No hay metas anteriores archivadas.</div></div><p class="medical-note">La evaluación puede detener el cálculo ante embarazo, lactancia, antecedentes de trastorno alimentario, condiciones clínicas relevantes, respuestas de seguridad desconocidas o datos incompletos. La estimación no sustituye valoración profesional.</p></article><article class="module-card"><h3>Resumen de lo que has consumido hoy</h3><p>Esta sección suma los nutrientes de las comidas y bebidas que guardaste hoy. Los datos desconocidos se muestran como pendientes, no como cero.</p><div id="nutritionToday" class="notice">Cargando consumo de hoy…</div></article>`}
async function loadNutritionTools(){const profileId=activeProfileId;const [responses,config,target,history]=await Promise.all([getPref("assessmentResponses",profileId),getPref("personalizationConfig",profileId),getPref("nutritionTargets",profileId),getPref("nutritionTargetHistory",profileId)]);if(profileId!==activeProfileId)return;const [dietaryDraft,dietarySelection]=await Promise.all([getPref("dietaryRecommendationDraft",profileId),getPref("dietarySelectionDraft",profileId)]);if(profileId!==activeProfileId)return;const dietaryHost=$("#dietaryStrategySummary");if(dietaryHost){if(dietaryDraft?.patterns?.length){const selectedPattern=dietaryDraft.patterns.find(x=>x.id===dietarySelection?.patternId);const selectedStrategies=(dietarySelection?.strategyIds||[]).map(id=>dietaryDraft.strategies?.find(x=>x.id===id)?.name).filter(Boolean);dietaryHost.innerHTML=`<b>${dietaryDraft.patterns.length} patrones disponibles para explorar</b><p>${dietaryDraft.patterns.slice(0,3).map(x=>esc(x.name)).join(" · ")}</p><p>${dietaryDraft.safety?.reviewRequired?"Requiere completar seguridad o revisión profesional.":"Opciones orientativas guardadas desde tu evaluación."}</p>${dietarySelection?`<div class="notice"><b>Tu selección guardada como borrador</b><p>${selectedPattern?esc(selectedPattern.name):"Sin patrón seleccionado"}${selectedStrategies.length?" · "+selectedStrategies.map(esc).join(", "):""}</p><small>Pendiente de confirmación. No activa un plan ni modifica tus objetivos.</small></div>`:""}<small>La selección se revisa en Perfil y evaluación; aquí todavía no hay un plan activo.</small>`;}else{dietaryHost.textContent="Completa tu evaluación en Perfil para comparar alternativas."}}const status=$("#nutritionAssessmentStatus"),button=$("#calculateNutrition");if(button)button.disabled=config?.confirmed!==true;if(status){status.textContent=config?.confirmed===true?"Evaluación confirmada. Puedes generar una propuesta nueva para este perfil.":config?.evaluation?.status==="professional_review_required"?"La evaluación indica que necesitas revisión profesional; no se calcularán metas automáticas.":"Completa y confirma la evaluación en Perfil antes de generar metas nutricionales.";}const usableTarget = isNutritionTargetUsable(target, { profileId: activeProfileId, personalizationConfig: config });if(usableTarget)showNutritionTargets(target);else{const el=$("#nutritionTargets");if(el)el.textContent=target?"La meta anterior quedó pendiente: confirma una evaluación actual y genera una nueva propuesta para volver a utilizarla.":"Aún no hay una meta nutricional vigente para este perfil.";}const hist=$("#nutritionTargetHistory");if(hist){const rows=Array.isArray(history)?history.slice(-10).reverse():[];hist.innerHTML=rows.length?rows.map((x,i)=>`<div class="list-item"><div><b>Meta anterior ${rows.length-i}</b><small>${Number(x.calories)||"—"} kcal · P ${Number(x.protein)||"—"} g · C ${Number(x.carbs)||"—"} g · G ${Number(x.fat)||"—"} g</small><small>${x.archivedAt?new Date(x.archivedAt).toLocaleString("es-MX"):"Fecha no disponible"}</small></div></div>`).join(""):'<div class="empty-inline">No hay metas anteriores archivadas.</div>';}const dailyNutrition=summarizeDailyNutrition(await allRecords(profileId),{profileId,now:new Date()});if(profileId!==activeProfileId)return;const meals=dailyNutrition.meals,totals=dailyNutrition.totals;const todayEl=$("#nutritionToday");if(todayEl)todayEl.innerHTML=meals.length?`<div class="module-tiles">${[["Energía","calories","kcal"],["Proteína","protein","g"],["Carbohidratos","carbs","g"],["Grasas","fat","g"],["Fibra","fiber","g"],["Sodio","sodium","mg"]].map(([label,key,unit])=>`<div class="tile"><span>${label}</span><b>${totals[key]?`${totals[key].estimated?"≈":""}${Math.round(totals[key].value)} ${unit}`:"Sin datos"}</b><small>${totals[key]?`${totals[key].known} de ${meals.length} registros con dato${totals[key].estimated?` · ${totals[key].estimated} estimada(s)`:""}`:"No se registró este nutriente"}</small></div>`).join("")}</div>`+(dailyNutrition.pendingBeverageCount?'<p class="field-hint" role="alert">'+dailyNutrition.pendingBeverageCount+' bebida(s) endulzada(s) sin estimación confirmada: sus nutrientes quedan pendientes y el día no está completo.</p>':""):'Aún no hay comidas ni bebidas con nutrientes registrados hoy.';await refreshFoodFlowSummary("nutrition");}
function showNutritionTargets(target){const el=$("#nutritionTargets");if(!el)return;const warnings=Array.isArray(target.warnings)?target.warnings:[];el.innerHTML=`<div class="module-tiles"><div class="tile"><span>Energía diaria estimada</span><b>${Math.round(target.calories)} kcal</b></div><div class="tile"><span>Proteína estimada</span><b>≈ ${Math.round(target.protein)} g</b></div><div class="tile"><span>Carbohidratos estimados</span><b>≈ ${Math.round(target.carbs)} g</b></div><div class="tile"><span>Grasas estimadas</span><b>≈ ${Math.round(target.fat)} g</b></div><div class="tile"><span>IMC orientativo</span><b>${target.bmi??"—"}</b></div><div class="tile"><span>Peso de referencia para proteína</span><b>${target.referenceWeight??"—"} kg</b></div></div><small>${esc(target.method||"Estimación basada en evaluación confirmada")} · ${esc(target.macroMethod||"Macronutrientes orientativos; revisar antes de adoptar")} · ${target.updatedAt?new Date(target.updatedAt).toLocaleString("es-MX"):"Fecha no disponible"}</small>${scientificWhyMarkup(["nutrition-protein-daily","nutrition-protein-meal","nutrition-carbs-load"],esc)}${warnings.length?`<div class="notice warn"><b>Consideraciones</b><ul>${warnings.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></div>`:""}`;}
async function calculateNutrition(){const profileId=activeProfileId,assessmentResponses=await getPref("assessmentResponses",profileId);if(profileId!==activeProfileId)return;const personalizationConfig=await getPref("personalizationConfig",profileId);if(profileId!==activeProfileId)return;const result=buildAdaptiveNutritionTargets({assessmentResponses:assessmentResponses||{},personalizationConfig:personalizationConfig||{}});if(!result.ok){const status=$("#nutritionAssessmentStatus");if(status)status.textContent=result.message;toast(result.message);return;}const previous=await getPref("nutritionTargets",profileId);if(profileId!==activeProfileId)return;const historyValue=await getPref("nutritionTargetHistory",profileId);if(profileId!==activeProfileId)return;const history=Array.isArray(historyValue)?historyValue:[];if(previous&&Number.isFinite(Number(previous.calories)))history.push({...previous,archivedAt:new Date().toISOString(),profileId});const target={...result.target,profileId,source:"confirmed-assessment"};await setPref("nutritionTargetHistory",history,profileId);if(profileId!==activeProfileId)return;await setPref("nutritionTargets",target,profileId);if(profileId!==activeProfileId)return;showNutritionTargets(target);await loadNutritionTools();toast("Propuesta nutricional guardada en el perfil que inició el cálculo.");}
async function loadRankDirectory(profileId=activeProfileId){
 const host=$("#rankParticipantsList"),count=$("#rankParticipantsCount");
 if(!host)return;
 if(!currentUser){host.innerHTML='<div class="empty-inline">Inicia sesión para consultar los alias de participantes.</div>';if(count)count.textContent="0";return}
 try{
  await initializeFirebase();
  if(profileId!==activeProfileId||!host.isConnected)return;
  const snapshot=await getDocs(collection(cloud,"rankAliases"));
  if(profileId!==activeProfileId||!host.isConnected)return;
  const aliases=snapshot.docs.map(item=>item.data()).filter(item=>typeof item.alias==="string"&&/^[A-Za-z0-9_-]{3,20}$/.test(item.alias)).sort((x,y)=>x.alias.localeCompare(y.alias,"es"));
  if(count)count.textContent=String(aliases.length);
  host.innerHTML=aliases.length?aliases.map((item,index)=>`<div class="rank-participant"><span class="rank-participant-number">${String(index+1).padStart(2,"0")}</span><span class="rank-participant-avatar">${esc(item.alias.slice(0,1).toUpperCase())}</span><b>${esc(item.alias)}</b><span class="rank-participant-status">PARTICIPANTE</span></div>`).join(""):'<div class="empty-inline">Aún no hay alias públicos registrados.</div>';
 }catch(error){
  if(profileId!==activeProfileId||!host.isConnected)return;
  if(count)count.textContent="—";
  host.innerHTML='<div class="empty-inline">El directorio público aún no está disponible. Comprueba que las reglas RANK estén publicadas en Firebase y que tu membresía esté activa.</div>';
 }
}
async function publishRankAlias(alias,profileId){
 if(!currentUser)throw new Error("Inicia sesión con una cuenta NIÚMI para publicar tu alias.");
 if(!currentUser.emailVerified)throw new Error("Verifica el correo de tu cuenta antes de publicar el alias.");
 await initializeFirebase();
 if(!cloud||!currentUser?.uid)throw new Error("La conexión segura con Firebase no está disponible.");
 if(!/^[a-zA-Z0-9_-]{1,64}$/.test(String(profileId)))throw new Error("El perfil activo no puede registrarse en RANK.");
 const aliasKey=alias.toLowerCase(),uid=currentUser.uid;
 let finalAlias=alias,previousAliasKeyForCleanup="";
 const publicRef=doc(cloud,"rankAliases",aliasKey);
 const identityRef=doc(cloud,"users",uid,"rankProfiles",profileId);
 const ownerRef=doc(cloud,"rankAliases",aliasKey,"privateOwners","owner");
 const [publicSnapshot,identitySnapshot,ownerSnapshot]=await Promise.all([
  getDoc(publicRef),getDoc(identityRef),getDoc(ownerRef).catch(error=>{
   if(error?.code==="permission-denied")return null;
   throw error;
  })
 ]);
 const previous=identitySnapshot.exists()?identitySnapshot.data():null;
 if(publicSnapshot.exists()&&(!ownerSnapshot||!ownerSnapshot.exists())){
  const legacy=publicSnapshot.data();
  if(typeof legacy.ownerToken==="string"&&typeof legacy.profileId==="string"){
   await setDoc(publicRef,{alias:legacy.alias,aliasKey,createdAt:legacy.createdAt});
   throw new Error("Este alias antiguo sigue reservado. Por seguridad retiramos sus credenciales públicas; elige otro alias. La recuperación del alias requiere una migración asistida.");
  }
  throw new Error("Ese alias ya está ocupado. Elige otro.");
 }
 if(publicSnapshot.exists()&&(!previous||ownerSnapshot.data().uid!==uid||
    ownerSnapshot.data().profileId!==profileId||ownerSnapshot.data().ownerToken!==previous.ownerToken||
    ownerSnapshot.data().aliasKey!==aliasKey)) {
  throw new Error("Ese alias ya está ocupado. Elige otro.");
 }
 const ownerToken=previous?.ownerToken||crypto.randomUUID();
 const registeredAlias=publicSnapshot.exists()?publicSnapshot.data().alias:alias;
 finalAlias=registeredAlias;
 previousAliasKeyForCleanup=previous?.aliasKey||"";
 // Stage 1: update only the private profile identity. This keeps the rule
 // evaluation independent from the public reservation writes.
 await setDoc(identityRef,{alias:registeredAlias,aliasKey,ownerToken,profileId,updatedAt:serverTimestamp()});
 // Stage 2: establish private ownership, then publish display-only fields.
 // The owner document is written first because the public rule verifies it.
 await setDoc(ownerRef,{uid,profileId,aliasKey,ownerToken,updatedAt:serverTimestamp()});
 if(!publicSnapshot.exists()){
  await setDoc(publicRef,{alias:registeredAlias,aliasKey,createdAt:publicSnapshot.exists()?publicSnapshot.data().createdAt:serverTimestamp()});
 }
 // Stage 3: retire the previous reservation after the new alias is active.
 // A failed cleanup leaves the old alias reserved rather than claimable.
 if(previousAliasKeyForCleanup&&previousAliasKeyForCleanup!==aliasKey){
  const oldPublicRef=doc(cloud,"rankAliases",previousAliasKeyForCleanup);
  const oldOwnerRef=doc(cloud,"rankAliases",previousAliasKeyForCleanup,"privateOwners","owner");
  try{
   const cleanup=writeBatch(cloud);
   cleanup.delete(oldPublicRef);
   cleanup.delete(oldOwnerRef);
   await cleanup.commit();
  }catch(cleanupError){
   console.warn("RANK previous alias cleanup pending:",cleanupError);
  }
 }
 return finalAlias;
}
function bindRankIdentityControls(){
 if(document.documentElement.dataset.rankIdentityDelegated==="1")return;
 document.documentElement.dataset.rankIdentityDelegated="1";
 document.addEventListener("click",async event=>{
  const button=event.target?.closest?.("#saveRankAlias");
  if(!button)return;
  const input=$("#rankAliasInput"),status=$("#rankAliasStatus");
  if(!input)return;
  if(button.disabled)return;
  const profileId=activeProfileId,alias=sanitizeRankAlias(input.value);
  const showStatus=message=>{if(status)status.textContent=message;toast(message)};
  if(!alias.valid){showStatus(alias.reason==="length"?"El alias debe tener entre 3 y 20 caracteres.":"Usa letras sin acentos, números, guion o guion bajo.");input.focus();return}
  button.disabled=true;showStatus("Guardando alias en el perfil activo…");
  try{
   await setPref("rankSettings",{alias:alias.alias,updatedAt:new Date().toISOString()},profileId);
   if(profileId!==activeProfileId)return;
   const publishedAlias=await publishRankAlias(alias.alias,profileId);
   if(profileId!==activeProfileId)return;
   if(publishedAlias!==alias.alias){input.value=publishedAlias;await setPref("rankSettings",{alias:publishedAlias,updatedAt:new Date().toISOString()},profileId);}
   showStatus("Alias publicado. Los demás miembros de NIÚMI podrán identificarte únicamente con este alias.");
   await loadRankDirectory(profileId);
  }catch(error){
   const message="No se pudo publicar el alias: "+String(error?.message||error);
   if(status)status.textContent=message;
   toast(message);
  }finally{button.disabled=false}
 },true);
}

function gamificationPage(){return `<div class="page-head"><div><p class="eyebrow">NIÚMI · COMPETITIVE WELLNESS</p><h2>RANK</h2><p>Compite con constancia. Avanza de rango sin poner tu salud en juego.</p></div><span class="pill rank-live-pill">RANK · SEASON SYSTEM</span></div><div id="gamificationContent"><div class="empty-inline">Preparando tu perfil competitivo…</div></div>`;}
const DEFAULT_RANK_WORKER_URL="https://niumi-rank.erickgm55.workers.dev";
function normalizeRankWorkerUrl(value){
 const raw=String(value||"").trim();if(!raw)return "";
 let url;try{url=new URL(raw)}catch{throw new Error("Escribe la URL HTTPS del Worker RANK.")}
 if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/"||!/^niumi-rank[0-9]*\.[a-z0-9-]+\.workers\.dev$/i.test(url.hostname))throw new Error("Solo se admite el Worker niumi-rank en un subdominio workers.dev de Cloudflare.");
 return url.origin;
}
async function callRankWorker(action,profileId){
 const settings=await getPref("rankSettings",profileId||activeProfileId),endpoint=normalizeRankWorkerUrl(settings?.workerUrl||DEFAULT_RANK_WORKER_URL);
 if(!endpoint)throw new Error("Configura primero la URL del Worker RANK.");
 if(!currentUser)throw new Error("Inicia sesión en NIÚMI.");
 const token=await currentUser.getIdToken();
 const payload={action};if(profileId)payload.profileId=profileId;
 const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(payload)});
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.detail||result.error||"El Worker RANK no respondió correctamente.");
 return result;
}
function renderRankCommunity(community){
 const host=$("#rankCommunityGoals");if(!host)return;
 if(!community){host.innerHTML='<div class="empty-inline">Las metas compartidas aparecerán al conectar las clasificaciones.</div>';return}
 const pct=value=>Math.max(0,Math.min(100,Number(value)||0)),fmt=value=>Number(value||0).toLocaleString("es-MX");
 host.innerHTML='<div class="rank-community-meta"><span>'+fmt(community.participants)+' participantes con puntuación actualizada</span><small>Solo alias y totales agregados</small></div>'+
  '<article class="rank-community-goal"><div><b>Meta semanal de la comunidad</b><strong>'+fmt(community.weeklyXp)+' / '+fmt(community.weeklyGoal)+' XP</strong></div><div class="progress"><i style="width:'+pct(community.weeklyProgress)+'%"></i></div><small>'+pct(community.weeklyProgress)+'% completado</small></article>'+
  '<article class="rank-community-goal"><div><b>Meta de temporada</b><strong>'+fmt(community.seasonXp)+' / '+fmt(community.seasonGoal)+' XP</strong></div><div class="progress"><i style="width:'+pct(community.seasonProgress)+'%"></i></div><small>'+pct(community.seasonProgress)+'% completado</small></article>'+
  '<p class="medical-note">Los totales incluyen a los participantes que han actualizado su puntuación. Pueden variar mientras otros perfiles sincronizan su avance.</p>';
}
function renderRankBoard(host,rows){
 if(!host)return;
 if(!Array.isArray(rows)||!rows.length){host.innerHTML='<div class="empty-inline">Aún no hay puntuaciones disponibles. Los participantes deben actualizar su RANK.</div>';return}
 host.innerHTML=rows.slice(0,100).map(item=>{const updated=Date.parse(item.updatedAt),updatedLabel=Number.isFinite(updated)?new Date(updated).toLocaleString("es-MX",{dateStyle:"short",timeStyle:"short"}):"Sin fecha";return '<div class="rank-score-row"><span class="rank-score-position">#'+Number(item.position||0)+'</span><b>'+esc(item.alias)+'</b><span>'+Number(item.xp||0).toLocaleString("es-MX")+' XP</span><small>'+esc(item.tier||"Rookie")+'</small><small class="rank-score-updated" title="Última actualización de puntuación">Actualizado: '+esc(updatedLabel)+'</small></div>'}).join("");
}
async function refreshRankLeaderboards(refreshOwn=false){
 const profileId=activeProfileId,status=$("#rankWorkerStatus"),buttons=[$("#refreshRankScore"),$("#loadRankLeaderboards")];
 buttons.forEach(button=>{if(button)button.disabled=true});
 if(status)status.textContent=refreshOwn?"Recalculando tu puntuación con tus registros del perfil…":"Consultando clasificaciones…";
 try{
  if(refreshOwn){
   if(syncBusy)throw new Error("Espera a que termine la sincronización antes de actualizar tu puntuación RANK.");
   const pendingRecords=(await getAllOutbox()).some(op=>isCurrentProfileOutbox(op,profileId,legacyProfilesArchive.length>0)&&op.entity==="record");
   if(profileId!==activeProfileId)return;
   if(pendingRecords)throw new Error("Tienes registros pendientes de sincronizar. Conéctate y sincroniza tus cambios antes de recalcular RANK.");
   if(!navigator.onLine)throw new Error("Conéctate a internet y sincroniza tus registros antes de actualizar RANK.");
  }
  const refreshResult=refreshOwn?await callRankWorker("rank-refresh",profileId):null;
  if(profileId!==activeProfileId)return;
  const result=await callRankWorker("rank-leaderboards");
  if(profileId!==activeProfileId)return;
  const boards=result.leaderboards||{};
  renderRankBoard($("#rankBoardGlobal"),boards.global);
  renderRankBoard($("#rankBoardWeekly"),boards.weekly);
  renderRankBoard($("#rankBoardSeason"),boards.season);
  renderRankCommunity(result.community);
  if(status){
   if(!refreshOwn)status.textContent="Clasificaciones actualizadas.";
   else if(refreshResult?.cached===true){
    const remaining=Math.max(0,Math.ceil(Number(refreshResult.cooldownRemainingSeconds)||0));
    status.textContent=remaining>0
     ? "Tu puntuación reciente se reutilizó. Podrás recalcularla en "+remaining+" s."
     : "Tu puntuación reciente se reutilizó.";
   }else status.textContent="Puntuación recalculada. Las clasificaciones muestran los datos disponibles de participantes.";
  }
 }catch(error){if(status)status.textContent=String(error?.message||error);renderRankCommunity(null);for(const id of ["rankBoardGlobal","rankBoardWeekly","rankBoardSeason"]){const host=$("#"+id);if(host)host.innerHTML='<div class="empty-inline">Clasificación no disponible.</div>'}}
 finally{buttons.forEach(button=>{if(button)button.disabled=false})}
}
function bindRankWorkerControls(){
 const input=$("#rankWorkerUrl"),save=$("#saveRankWorkerUrl"),refresh=$("#refreshRankScore"),load=$("#loadRankLeaderboards"),status=$("#rankWorkerStatus");
 if(!save||save.dataset.bound==="1")return;
 save.dataset.bound="1";
 save.addEventListener("click",async()=>{
  const profileId=activeProfileId;
  try{const workerUrl=normalizeRankWorkerUrl(input?.value);if(!workerUrl)throw new Error("Pega la URL HTTPS del Worker RANK.");const current=await getPref("rankSettings",profileId)||{};await setPref("rankSettings",{...current,workerUrl},profileId);if(profileId!==activeProfileId)return;if(input)input.value=workerUrl;if(status)status.textContent="Conexión guardada para este perfil. Comprueba el servicio con «Actualizar clasificaciones».";toast("Conexión de RANK guardada.");}
  catch(error){if(status)status.textContent=String(error?.message||error);toast("No se pudo guardar la conexión RANK.")}
 });
 if(refresh&&!refresh.dataset.bound){refresh.dataset.bound="1";refresh.addEventListener("click",()=>refreshRankLeaderboards(true))}
 if(load&&!load.dataset.bound){load.dataset.bound="1";load.addEventListener("click",()=>refreshRankLeaderboards(false))}
}
async function renderGamificationPage(){
 const host=$("#gamificationContent");if(!host)return;
 const profileId=activeProfileId,[all,storedRankSettings]=await Promise.all([allRecords(profileId),getPref("rankSettings",profileId)]);
 if(profileId!==activeProfileId||!host.isConnected)return;
 let rankSettings=storedRankSettings||{},identityLoadStatus="";
 // Firestore is the source of truth for competitive identity. Local preferences
 // are only a cache and may be empty after a new login or on another device.
 if(currentUser){
  try{
   await initializeFirebase();
   if(profileId!==activeProfileId||!host.isConnected)return;
   const identityRef=doc(cloud,"users",currentUser.uid,"rankProfiles",profileId);
   const identitySnapshot=await getDoc(identityRef);
   if(profileId!==activeProfileId||!host.isConnected)return;
   if(identitySnapshot.exists()){
    const identity=identitySnapshot.data(),verifiedAlias=sanitizeRankAlias(identity.alias||"");
    if(verifiedAlias.valid&&identity.profileId===profileId&&typeof identity.ownerToken==="string"&&identity.ownerToken.length>=16){
     rankSettings={...rankSettings,alias:verifiedAlias.alias};
     await setPref("rankSettings",rankSettings,profileId);
    }else identityLoadStatus="La identidad RANK guardada necesita revisión.";
   }else{
    rankSettings={...rankSettings,alias:""};
    identityLoadStatus="Este perfil de esta cuenta todavía no tiene una identidad RANK vinculada. El directorio muestra alias públicos de toda la comunidad.";
   }
  }catch(error){
   identityLoadStatus="No se pudo verificar tu identidad RANK: "+String(error?.message||error);
  }
 }
 const g=buildRankSnapshot(all,{now:new Date(),profileId});
 const savedAlias=sanitizeRankAlias(rankSettings?.alias||"");let savedWorkerUrl=DEFAULT_RANK_WORKER_URL;try{savedWorkerUrl=normalizeRankWorkerUrl(rankSettings?.workerUrl||DEFAULT_RANK_WORKER_URL)}catch{}
 const pct=Math.round(g.tier.progress),season=g.season;
 const tier=g.tier,number=value=>Number(value||0).toLocaleString("es-MX");
 host.innerHTML=`<section class="rank-hero module-card">
  <div class="rank-hero-copy"><p class="eyebrow">YOUR CURRENT RANK</p><div class="rank-tier-line"><span class="rank-tier-mark">R</span><div><h3>${esc(tier.name)}</h3><p>RANK LEVEL · ${tier.name.toUpperCase()}</p></div></div><div class="rank-xp-total">${number(g.xp)} <small>XP TOTAL</small></div>
  <div class="game-level-meta"><b>Progreso al siguiente rango</b><span>${tier.next?number(tier.xpToNext)+" XP restantes":"Rango máximo alcanzado"}</span></div><div class="progress rank-progress"><i style="width:${pct}%"></i></div>
  </div><div class="rank-season-chip"><span>SEASON</span><b>${String(season.number).padStart(2,"0")}</b><small>${season.daysRemaining} días restantes</small></div>
 </section>
 <div class="rank-stats-grid"><article class="tile"><span>XP semanal</span><b>${number(g.weeklyXp)}</b><small>Semana actual</small></article><article class="tile"><span>XP de temporada</span><b>${number(g.seasonXp)}</b><small>Season ${season.number}</small></article><article class="tile"><span>Logros</span><b>${g.unlockedBadges} / ${g.totalBadges}</b><small>Desbloqueados</small></article></div>
 <section class="module-card rank-section"><div class="panel-head"><div><p class="eyebrow">LEADERBOARDS</p><h3>Clasificaciones</h3></div><span class="pill">GLOBAL · WEEKLY · SEASON</span></div>
  <div class="rank-worker-setup"><label class="field" for="rankWorkerUrl"><span>Conexión segura del Worker RANK</span><input id="rankWorkerUrl" type="url" inputmode="url" autocomplete="url" placeholder="https://niumi-rank.tucuenta.workers.dev/" value="${esc(savedWorkerUrl)}"><small>Se configura una vez por perfil. Solo se aceptan Workers de Cloudflare con nombre niumi-rank.</small></label><button class="btn btn-outline" id="saveRankWorkerUrl" type="button">Guardar conexión</button></div>
  <div class="rank-worker-actions"><button class="btn btn-gold" id="refreshRankScore" type="button">Actualizar mi puntuación</button><button class="btn btn-outline" id="loadRankLeaderboards" type="button">Actualizar clasificaciones</button></div>
  <p class="field-hint" id="rankWorkerStatus" role="status" aria-live="polite">La puntuación se calcula en el Worker a partir de registros del perfil autenticado. No se aceptan XP enviados desde el navegador.</p>
  <div class="rank-board-grid rank-board-results"><article class="rank-board-card"><span class="rank-board-icon">∞</span><b>Global</b><small>XP acumulada</small><div id="rankBoardGlobal" class="rank-board-list"><div class="empty-inline">Conecta el Worker para consultar la tabla.</div></div></article><article class="rank-board-card"><span class="rank-board-icon">7D</span><b>Weekly</b><small>XP de la semana</small><div id="rankBoardWeekly" class="rank-board-list"><div class="empty-inline">Conecta el Worker para consultar la tabla.</div></div></article><article class="rank-board-card"><span class="rank-board-icon">S${season.number}</span><b>Season</b><small>Temporada de 28 días</small><div id="rankBoardSeason" class="rank-board-list"><div class="empty-inline">Conecta el Worker para consultar la tabla.</div></div></article></div>
  <section class="rank-community-panel"><div class="panel-head"><div><p class="eyebrow">COMMUNITY GOALS</p><h3>Metas compartidas</h3></div><span class="pill">TODOS LOS PARTICIPANTES</span></div><div id="rankCommunityGoals"><div class="empty-inline">Conecta el Worker para consultar el avance colectivo.</div></div></section>
  <p class="medical-note">Los registros son autodeclarados: el servidor evita inyectar XP directamente, pero no puede comprobar que una actividad autodeclarada ocurrió físicamente. La tabla se actualiza cuando cada participante solicita recalcular su puntuación.</p>
 </section>
 <section class="module-card rank-section rank-identity-section"><div class="panel-head"><div><p class="eyebrow">YOUR COMPETITIVE IDENTITY</p><h3>Tu alias de RANK</h3></div><span class="pill">IDENTIDAD PÚBLICA</span></div>
  <div class="rank-identity-form"><label class="field" for="rankAliasInput"><span>Alias (3–20 caracteres)</span><input id="rankAliasInput" type="text" minlength="3" maxlength="20" autocomplete="nickname" autocapitalize="off" spellcheck="false" placeholder="Ej. ERICK_07" value="${savedAlias.valid?esc(savedAlias.alias):""}"><small>Usa letras sin acentos, números, guion o guion bajo. No uses tu nombre real, correo ni datos personales. Si tu alias es anterior a la actualización de privacidad, seguirá reservado; al guardarlo se retirarán sus credenciales públicas y tendrás que elegir un alias nuevo.</small></label><button class="btn btn-gold" id="saveRankAlias" type="button">Guardar alias</button></div>
  <div class="field-hint" id="rankAliasStatus" role="status" aria-live="polite">${identityLoadStatus?esc(identityLoadStatus):(savedAlias.valid?"Alias vinculado a este perfil.":"Todavía no has elegido un alias en este perfil.")}</div>
  <p class="medical-note">La identidad competitiva se separa del nombre del perfil y del correo. Tu alias público identifica tu perfil sin revelar datos personales.</p>
 </section>
 <section class="module-card rank-section"><div class="panel-head"><div><p class="eyebrow">RANK COMMUNITY</p><h3>Participantes</h3></div><span class="pill" id="rankParticipantsCount">—</span></div>
  <div id="rankParticipantsList" class="rank-participants-list"><div class="empty-inline">Cargando alias públicos…</div></div>
  <p class="medical-note">Todos los perfiles participantes aparecen con su alias. Esta lista no muestra nombres reales, correos, datos médicos ni puntuaciones.</p>
 </section>
 <section class="module-card game-section"><div class="panel-head"><div><p class="eyebrow">DAILY MISSIONS</p><h3>Misiones de hoy</h3></div><span class="pill">${g.missions.filter(m=>m.done).length} / ${g.missions.length}</span></div><div class="game-missions">${g.missions.map(m=>`<article class="game-mission ${m.done?"is-done":""}"><span class="game-mission-check">${m.done?"✓":"○"}</span><div><b>${esc(m.title)}</b><small>${esc(m.detail)}</small></div><strong>+${m.points} XP</strong></article>`).join("")}</div><p class="medical-note">No hay penalizaciones por descanso, pausas ni días sin registros. La puntuación reconoce hábitos saludables, no restricciones alimentarias ni cambios de peso.</p></section>
 <section class="module-card game-section"><div class="panel-head"><div><p class="eyebrow">ACHIEVEMENTS</p><h3>Logros desbloqueables</h3></div><span class="pill">${g.unlockedBadges} desbloqueadas</span></div><div class="game-badges">${g.badges.map(b=>`<article class="game-badge ${b.unlocked?"unlocked":"locked"}"><span class="badge-art"><svg><use href="#i-${b.icon}"/></svg></span><b>${esc(b.title)}</b><small>${esc(b.detail)}</small><em>${b.unlocked?"Desbloqueada":"Por descubrir"}</em></article>`).join("")}</div></section>
 <section class="module-card game-section"><div class="panel-head"><div><p class="eyebrow">XP HISTORY</p><h3>Últimos movimientos</h3></div></div><div class="list-stack">${g.awards.slice(-12).reverse().map(item=>`<div class="list-item"><div><b>${esc(item.label)}</b><small>${new Date(item.day+"T12:00:00").toLocaleDateString("es-MX")}</small></div><strong class="game-award">+${item.points} XP</strong></div>`).join("")||'<div class="empty-inline">Tus primeros XP aparecerán al registrar una actividad de bienestar.</div>'}</div></section>`;
 bindRankWorkerControls();
 refreshRankLeaderboards(false);
 loadRankDirectory(profileId);
}

function trainingExecutionPanelMarkup(entry,draft){
 const exercises=draft.exercises.map(item=>{const levelLimit=({principiante:1,intermedio:2,avanzado:3})[draft.level]||1;const currentDifficulty=getExercise(item.catalogExerciseId)?.difficulty??levelLimit;const candidates=EXERCISE_CATALOG.filter(exercise=>(!item.pattern||exercise.pattern===item.pattern)&&(exercise.difficulty??2)<=Math.min(levelLimit,currentDifficulty)).sort((a,b)=>a.name.localeCompare(b.name,"es"));const selector=`<label class="field">Ejercicio (mismo patrón)<select data-execution-exercise="${item.index}"><option value="">Conservar ejercicio de rutina</option>${candidates.map(exercise=>`<option value="${esc(exercise.id)}"${exercise.id===item.catalogExerciseId?" selected":""}>${esc(exercise.name)}</option>`).join("")}</select></label>`;return `<article class="list-item training-exercise-row"><div class="record-copy"><b>${esc(item.index+1+". "+item.name)}</b>${selector}<small>${item.catalogExerciseId?"Catálogo NIÚMI · "+esc(item.pattern||"Patrón disponible")+" · "+esc(item.primaryMuscles.join(", ")):"Sin correspondencia inequívoca en catálogo; se conserva el nombre de la rutina."}</small><small>Plan: ${item.plannedSets==null?"series por definir":esc(item.plannedSets)+" series"} · ${item.measure==="seconds"?(item.plannedReps?esc(item.plannedReps):"duración por definir"):(item.plannedReps?esc(item.plannedReps):"repeticiones por definir")} · ${item.plannedRest==null?"descanso por definir":esc(item.plannedRest)+" s"}${item.plannedLoad==null?"":" · "+esc(item.plannedLoad)+" kg"}</small>${item.technique.length?`<details><summary>Técnica del catálogo</summary><ul>${item.technique.map(cue=>`<li>${esc(cue)}</li>`).join("")}</ul></details>`:""}<label class="field"><input type="checkbox" data-exercise-done="${item.index}"> Marcar como realizado</label><div class="form-grid"><div class="field"><label>Series realizadas</label><input type="number" min="0.5" step="0.5" data-actual-sets="${item.index}" placeholder="Sin dato"></div>${item.measure==="seconds"?`<div class="field"><label>Segundos realizados</label><input type="number" min="1" max="3600" step="1" data-actual-seconds="${item.index}" placeholder="Ej. 30, 25, 20"></div>`:`<div class="field"><label>Repeticiones realizadas</label><input type="text" data-actual-reps="${item.index}" placeholder="Ej. 10, 10, 8"></div>`}${item.measure==="seconds"?"":item.loadType==="peso_corporal"?`<div class="field"><label>Carga adicional (kg)</label><input type="number" min="0" max="1000" step="any" data-actual-added-load="${item.index}" placeholder="Opcional"></div>`:item.loadType==="resistencia"||item.loadType==="asistencia"?`<div class="field"><label>${esc(item.loadLabel||"Nivel")}</label><select data-actual-resistance="${item.index}"><option value="">Sin especificar</option>${(item.loadType==="asistencia"?["Alta","Media","Baja"]:["Ligera","Media","Fuerte","Muy fuerte"]).map(value=>`<option>${value}</option>`).join("")}</select></div>`:`<div class="field"><label>${esc(item.loadLabel||"Carga real (kg)")}</label><input type="number" min="0" step="any" data-actual-load="${item.index}" placeholder="Sin dato"></div>`}</div></div></article>`;}).join("");
 return `<article class="module-card" id="trainingExecutionCard"><p class="eyebrow">REGISTRO DE EJECUCIÓN REAL</p><h3>${esc(draft.routineName)}</h3><p>${esc(draft.sessionTitle)}</p><div class="notice">${esc(draft.message)} Los campos vacíos permanecerán como datos desconocidos.</div><div class="list-stack">${exercises}</div><div class="btn-row"><button class="btn btn-gold" id="saveTrainingExecution" type="button">Guardar ejercicios realizados y finalizar sesión</button><button class="btn btn-outline" id="cancelTrainingExecution" type="button">Cerrar sin guardar</button></div><div class="field-hint" id="trainingExecutionStatus" aria-live="polite"></div></article>`;
}
async function openTrainingExecution(agendaId){
 const entry=await getRecord(agendaId),host=$("#trainingExecutionPanel");
 if(!entry||!host){toast("No se encontró la sesión en el perfil activo.");return;}
 let draft=buildTrainingExecutionDraft({entry,profileId:activeProfileId});
 if(draft.status!=="ready"){toast(draft.message);return;}
 host.innerHTML=trainingExecutionPanelMarkup(entry,draft);host.scrollIntoView({behavior:scrollBehavior(),block:"start"});
 host.onchange=event=>{const select=event.target.closest?.("[data-execution-exercise]");if(!select?.value)return;try{const changedIndex=Number(select.dataset.executionExercise);const preserved=[...host.querySelectorAll("[data-exercise-done],[data-actual-sets],[data-actual-reps],[data-actual-load],[data-actual-added-load],[data-actual-resistance],[data-actual-seconds]")].map(control=>({key:control.getAttribute("data-exercise-done")!=null?"done":control.hasAttribute("data-actual-sets")?"sets":control.hasAttribute("data-actual-reps")?"reps":control.hasAttribute("data-actual-added-load")?"addedLoad":control.hasAttribute("data-actual-resistance")?"resistance":control.hasAttribute("data-actual-seconds")?"seconds":"load",index:Number(control.dataset.exerciseDone??control.dataset.actualSets??control.dataset.actualReps??control.dataset.actualLoad??control.dataset.actualAddedLoad??control.dataset.actualResistance??control.dataset.actualSeconds),value:control.type==="checkbox"?control.checked:control.value}));draft=replaceTrainingExecutionExercise({execution:draft,index:changedIndex,exerciseId:select.value});host.innerHTML=trainingExecutionPanelMarkup(entry,draft);for(const item of preserved){if(item.index===changedIndex)continue;const selector=item.key==="done"?"[data-exercise-done]":item.key==="sets"?"[data-actual-sets]":item.key==="reps"?"[data-actual-reps]":item.key==="addedLoad"?"[data-actual-added-load]":item.key==="resistance"?"[data-actual-resistance]":item.key==="seconds"?"[data-actual-seconds]":"[data-actual-load]";const control=host.querySelector(`${selector}[data-${item.key==="done"?"exercise-done":item.key==="addedLoad"?"actual-added-load":item.key==="resistance"?"actual-resistance":item.key==="seconds"?"actual-seconds":"actual-"+item.key}="${item.index}"]`);if(control){if(control.type==="checkbox")control.checked=item.value;else control.value=item.value;}}}catch(error){toast(error.message);}};
 host.onclick=async event=>{
  if(event.target.closest("#cancelTrainingExecution")){host.innerHTML="";return;}
  if(!event.target.closest("#saveTrainingExecution"))return;
  const button=event.target.closest("#saveTrainingExecution");button.disabled=true;
  const status=$("#trainingExecutionStatus");
  const syncAgendaExecutionToToday=async(agendaEntry,exerciseRecord)=>{
   const todayKey=localTrainingDateKey(new Date());
   const agendaCompleted=buildAgendaDailyExercises({agendaEntry,exerciseRecord,today:todayKey});
   if(!agendaCompleted.length)return;
   const refreshedRecords=await allRecords(activeProfileId),dailyId="training-day-"+activeProfileId+"-"+todayKey;
   const existingDaily=refreshedRecords.find(item=>item.kind==="training-session"&&item.id===dailyId);
   const daily=createDailyTrainingSessionRecord({profileId:activeProfileId,date:todayKey,existing:existingDaily,plannedExercises:agendaCompleted,now:new Date()});
   await saveRecord(daily,activeProfileId);
  };
  try{
   const latest=await getRecord(agendaId);
   if(!latest||(latest.profileId||"owner")!==activeProfileId)throw new Error("La sesión ya no pertenece al perfil activo.");
   const all=await allRecords(),existing=findExistingAgendaExerciseRecord(all,agendaId,activeProfileId);
   if(existing){
    const updated=completeAgendaTrainingEntry({entry:latest,exerciseRecord:existing,profileId:activeProfileId,now:new Date()});
    await saveRecord(updated);
    await syncAgendaExecutionToToday(latest,existing);
    if(status)status.textContent="Esta sesión ya tenía un registro real. Se evitó duplicarlo y se sincronizó su estado como Realizado.";
    loadHistory("agenda");loadHistory("ejercicio");refreshDashboard();return;
   }
   const execution={...draft,exercises:draft.exercises.map(item=>{
    const index=item.index;
    return {...item,completed:host.querySelector('[data-exercise-done="'+index+'"]')?.checked===true,
     actualSets:host.querySelector('[data-actual-sets="'+index+'"]')?.value??"",
     actualReps:host.querySelector('[data-actual-reps="'+index+'"]')?.value??"",
     actualLoad:host.querySelector('[data-actual-load="'+index+'"]')?.value??"",
     actualAddedLoad:host.querySelector('[data-actual-added-load="'+index+'"]')?.value??"",
     actualResistance:host.querySelector('[data-actual-resistance="'+index+'"]')?.value??"",
     actualSeconds:host.querySelector('[data-actual-seconds="'+index+'"]')?.value??""};
   })};
   const record=createExerciseSessionRecord({entry:latest,execution,profileId:activeProfileId,now:new Date()});
   await saveRecord(record);
   const completed=completeAgendaTrainingEntry({entry:latest,exerciseRecord:record,profileId:activeProfileId,now:new Date()});
   await saveRecord(completed);
   await syncAgendaExecutionToToday(latest,record);
   if(status)status.textContent=record.data.exercises.length+" ejercicio(s) guardado(s) como realizados. La sesión quedó marcada como Realizado.";
   loadHistory("agenda");loadHistory("ejercicio");loadModuleInsights("agenda");refreshDashboard();
   toast("Entrenamiento registrado. No se modificó la rutina original.");
  }catch(error){if(status)status.textContent=error.message;toast(error.message);button.disabled=false;}
 }; 
}

function weeklyTrainingAgendaPanel(){return `<article class="module-card"><p class="eyebrow">PLANIFICACIÓN CON TU APROBACIÓN</p><h3>Propuesta de entrenamientos de esta semana</h3><p>NIÚMI revisa tu objetivo, disponibilidad, Agenda y registros recientes de recuperación. Primero verás una propuesta; no se guarda nada hasta que confirmes.</p><div id="weeklyTrainingAgendaStatus" class="notice">Genera una propuesta para revisar los días disponibles.</div><div class="btn-row"><button class="btn btn-outline" id="generateWeeklyTrainingAgenda" type="button">Generar propuesta</button><button class="btn btn-gold" id="confirmWeeklyTrainingAgenda" type="button" disabled>Confirmar y agregar a Agenda</button></div><div id="weeklyTrainingAgendaPreview" class="list-stack" aria-live="polite"></div><div id="trainingExecutionPanel"></div><p class="field-hint">Las sesiones se crean como Pendiente. La hora y el contenido específico quedan a tu elección. Puedes editarlas o cancelarlas desde el historial de Agenda.</p></article>`;}
function bindWeeklyTrainingAgenda(){
 const profileId=activeProfileId;let draft=null,routines=[];
 const status=$("#weeklyTrainingAgendaStatus"),preview=$("#weeklyTrainingAgendaPreview"),confirmButton=$("#confirmWeeklyTrainingAgenda");
 const generate=$("#generateWeeklyTrainingAgenda");
 if(!generate||generate.dataset.bound==="1")return;
 generate.dataset.bound="1";
 const render=proposal=>{
  draft=proposal;
  if(status)status.textContent=proposal.message;
  if(preview)preview.innerHTML=proposal.sessions.length?proposal.sessions.map((session,index)=>{
   const date=new Date(session.date+"T12:00:00");
   const options='<option value="">Sin rutina asignada</option>'+routines.map(routine=>'<option value="'+esc(routine.id)+'">'+esc(routine.data.name||"Rutina")+' · '+esc(routine.data.goal||"General")+' · '+(routine.data.exercises||[]).length+' ejercicios</option>').join("");
   return '<div class="list-item weekly-training-session"><div><b>'+esc(date.toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"long"}))+'</b><small>'+esc(session.title)+' · '+esc(session.status)+'</small><div class="field"><label for="weeklyRoutine-'+index+'">Rutina guardada para esta sesión</label><select id="weeklyRoutine-'+index+'" data-session-routine="'+index+'">'+options+'</select></div><div class="field-hint" data-routine-detail="'+index+'">Selecciona una rutina para revisar sus ejercicios y parámetros guardados.</div><small>La asignación copia los ejercicios y parámetros guardados. No modifica la rutina original.</small></div></div>';
  }).join(""):'<div class="empty-inline">No hay sesiones propuestas. Revisa el mensaje anterior.</div>';
  if(confirmButton)confirmButton.disabled=proposal.status!=="ready"||!proposal.sessions.length;
 };
 preview?.addEventListener("change",event=>{
  const selector=event.target.closest("[data-session-routine]");
  if(!selector)return;
  const routine=routines.find(item=>item.id===selector.value),detail=preview.querySelector('[data-routine-detail="'+selector.dataset.sessionRoutine+'"]');
  if(!detail)return;
  detail.innerHTML=routine?'<b>'+esc(routine.data.name||"Rutina")+'</b><br>'+routine.data.exercises.map(item=>esc(item.name)+' · '+(item.sets==null||item.sets===""?"Series por definir":esc(item.sets)+" series")+' · '+(item.reps?esc(item.reps):"Repeticiones por definir")+' · '+(item.rest==null||item.rest===""?"Descanso por definir":esc(item.rest)+" s")+(item.load==null||item.load===""?"":" · "+esc(item.load)+" kg")).join("<br>"):"Selecciona una rutina para revisar sus ejercicios y parámetros guardados.";
 });
 generate.addEventListener("click",async()=>{
  generate.disabled=true;if(confirmButton)confirmButton.disabled=true;
  try{
   const records=await allRecords(profileId);if(profileId!==activeProfileId)return;const config=await getPref("personalizationConfig",profileId)||{};if(profileId!==activeProfileId)return;const preferences=config.confirmed===true?(await getPref("assessmentResponses",profileId)||{}):{};if(profileId!==activeProfileId)return;
   routines=records.filter(record=>record.kind==="rutinas"&&Array.isArray(record.data?.exercises)&&record.data.exercises.length);
   const assessment=config.confirmed===true?config.evaluation:null;
   render(buildWeeklyTrainingAgendaDraft({records,profileId,assessment,preferences,now:new Date()}));
   if(status&&draft?.status==="ready"&&!routines.length)status.textContent+=" No hay rutinas estructuradas guardadas; puedes agregar las sesiones sin asignar una.";
  }catch(error){draft=null;if(status)status.textContent="No se pudo generar la propuesta: "+error.message;}
  finally{generate.disabled=false;}
 });
 confirmButton?.addEventListener("click",async()=>{
  if(!draft||draft.status!=="ready")return;
  confirmButton.disabled=true;
  try{
   const records=await allRecords(profileId);if(profileId!==activeProfileId)return;const entries=materializeWeeklyTrainingAgendaDraft({draft,records,profileId,now:new Date()});
   if(!entries.length){if(status)status.textContent="No se agregó ninguna sesión: los días propuestos ya tienen actividad o una entrada de Agenda activa. Genera una propuesta nueva.";draft=null;return;}
   const assigned=entries.map((entry,index)=>{
    const proposalIndex=draft.sessions.findIndex(session=>session.date===entry.data.date),selector=preview?.querySelector('[data-session-routine="'+proposalIndex+'"]'),routineId=selector?.value||"";
    if(!routineId)return entry;
    const routine=records.find(item=>item.id===routineId&&item.kind==="rutinas");
    return attachRoutineToAgendaEntry({entry,routine,profileId});
   });
   for(const entry of assigned){if(profileId!==activeProfileId)throw new Error("El perfil cambió. No se guardaron sesiones en otro perfil.");await saveRecord(entry,profileId);}
   const linked=assigned.filter(entry=>entry.data.routineId).length;
   draft=null;
   if(status)status.textContent=assigned.length+" sesión(es) agregada(s) como Pendiente a la Agenda de este perfil. "+linked+" con rutina asignada. Puedes editar hora, ejercicios y estado sin alterar la rutina original.";
   if(preview)preview.innerHTML=assigned.map(entry=>'<div class="list-item"><div><b>'+esc(entry.data.date)+'</b><small>'+esc(entry.data.title)+' · Pendiente'+(entry.data.routineName?' · '+esc(entry.data.routineName):' · Sin rutina asignada')+'</small><small>'+(entry.data.routineSnapshot?.exercises?.length||0)+' ejercicios vinculados</small></div></div>').join("");
   loadHistory("agenda");loadModuleInsights("agenda");refreshDashboard();
   toast(assigned.length+" sesión(es) agregada(s) a Agenda.");
  }catch(error){if(status)status.textContent="No se pudieron guardar las sesiones: "+error.message;toast(error.message);}
  finally{confirmButton.disabled=true;}
 });
}
function dailyReviewPage(){return `<div class="page-head"><div><p class="eyebrow">NIÚMI · CIERRE CONSCIENTE</p><h2>Revisión diaria</h2><p>Consulta lo que quedó registrado y detecta qué información falta. Tu disposición para entrenar se toma de la pregunta breve de Inicio, sin pedirte registrarla otra vez.</p></div><span class="pill">RESUMEN DEL DÍA</span></div><section class="module-card daily-review-card"><div class="daily-review-toolbar"><div class="field"><label for="dailyReviewDate">Día que quieres revisar</label><input id="dailyReviewDate" type="date" value="${localDateKey(new Date())}"></div><div class="daily-review-counts" id="dailyReviewCounts" aria-live="polite"></div></div><div id="dailyReviewSummary" class="daily-review-areas"><div class="empty-inline">Preparando tu revisión…</div></div><div id="dailyReviewFacts" class="daily-review-facts"></div><p class="daily-review-note">La disposición para entrenar se consulta desde Inicio. No se crea una segunda bitácora ni se duplican registros personales.</p></section>`;}
async function renderDailyReview(){
 const dateInput=$("#dailyReviewDate");if(!dateInput)return;
 const date=dateInput.value||localDateKey(new Date()),records=await allRecords();
 const model=buildDailyReview({records,profileId:activeProfileId,date,now:new Date()});
 const statusLabel={registered:"Registrado",pending:"Pendiente",no_data:"Sin dato"};
 const statusClass={registered:"is-registered",pending:"is-pending",no_data:"is-unknown"};
 const counts=$("#dailyReviewCounts"),summary=$("#dailyReviewSummary"),facts=$("#dailyReviewFacts");
 if(counts)counts.innerHTML=`<span>${model.counts.registered} registrados</span><span>${model.counts.pending} pendientes</span><span>${model.counts.noData} sin dato</span>`;
 if(summary)summary.innerHTML=model.areas.map(area=>`<article class="daily-review-area ${statusClass[area.status]}"><div><b>${esc(area.label)}</b><span>${statusLabel[area.status]}</span></div><p>${esc(area.detail)}</p></article>`).join("");
 const calories=model.nutrition.meals?model.nutrition.caloriesKnownEntries===0?"Sin datos nutricionales":model.nutrition.caloriesComplete?Math.round(model.nutrition.caloriesKnown).toLocaleString("es-MX")+" kcal":"Datos parciales · "+Math.round(model.nutrition.caloriesKnown).toLocaleString("es-MX")+" kcal conocidas":"—";
 const protein=model.nutrition.meals?model.nutrition.proteinKnownEntries===0?"Sin datos nutricionales":model.nutrition.proteinComplete?Math.round(model.nutrition.proteinKnown)+" g":"Datos parciales · "+Math.round(model.nutrition.proteinKnown)+" g conocidos":"—";
 const water=model.hydration.entries?model.hydration.knownEntries?Math.round(model.hydration.ml).toLocaleString("es-MX")+" ml"+(model.hydration.missingEntries?" · cantidades incompletas":""):"Sin cantidades registradas":"—";
 const sleep=model.sleep?.hours===null||!model.sleep?"—":model.sleep.hours+" h";
 const recovery=model.recovery?["Fatiga "+(model.recovery.fatigue??"—"),"Dolor "+(model.recovery.soreness??"—"),"Recuperación "+(model.recovery.quality??"—")].join(" · "):"—";
 if(facts)facts.innerHTML=`<div><span>Calorías</span><b>${calories}</b></div><div><span>Proteína</span><b>${protein}</b></div><div><span>Agua</span><b>${water}</b></div><div><span>Sesiones</span><b>${model.movement.sessions||"—"}</b></div><div><span>Sueño</span><b>${sleep}</b></div><div><span>Recuperación</span><b>${esc(recovery)}</b></div>`;
}
function bindDailyReview(){
  const date=$("#dailyReviewDate");
  date?.addEventListener("change",renderDailyReview);
  renderDailyReview();
 }
function naturalFoodReviewPanel(){return `<article class="module-card" id="naturalFoodReview"><p class="eyebrow">LECTURA PREVIA · MEDIDAS CASERAS APROXIMADAS</p><h3>Revisión de tu descripción</h3><p>Aquí puedes comprobar qué alimentos y cantidades interpretó NIÚMI antes de calcular. Corrige la descripción si algo no coincide. Al escribir tu comida, revisa aquí los ingredientes detectados. Si ya dijiste la cantidad en piezas o rebanadas, no necesitas gramos: se usa una equivalencia casera estándar aproximada y puedes ajustarla si pesaste. Esta lectura no guarda automáticamente.</p><div id="naturalFoodReviewOutput" class="list-stack"><div class="empty-inline">Escribe una descripción para revisarla.</div></div><p class="field-hint">Las cantidades desconocidas permanecen vacías: eliges la medida casera (piezas, rebanadas…) o los gramos. Lo calculado con medida estándar se marca aproximado.</p></article>`;}
function invalidatePendingMealNutritionCalculation(){
 const stale=pendingMealNutritionCalculation;pendingMealNutritionCalculation=null;
 if(!stale)return;
 const form=$("#recordForm");
 if(form){
  const current=Object.fromEntries(["calories","protein","carbs","fat","fiber","sodium"].map(key=>[key,form.elements.namedItem(key)?.value??""]));
  const cleared=clearStaleCalculatedTotals(current,stale);
  for(const key of ["calories","protein","carbs","fat","fiber","sodium"]){const field=form.elements.namedItem(key);if(field&&cleared[key]===""&&current[key]!=="")field.value="";}
 }
 const output=$("#naturalFoodCalculationResult");
 if(output)output.textContent="Cálculo invalidado: cambió la descripción, la ficha o los gramos. Vuelve a calcular para guardar totales confirmados.";
}
async function renderNaturalFoodReview(value,{autoCalculate=true}={}){
 const host=$("#naturalFoodReviewOutput");if(!host)return;
 pendingNaturalMealCalculator=null;pendingNaturalMealAutoCalculate=autoCalculate;
 const profileId=activeProfileId,result=parseNaturalFoodDescription(value);
 if(pendingMealNutritionCalculation&&!isMealNutritionCalculationCurrent(pendingMealNutritionCalculation,{profileId,description:String(value||"")}))invalidatePendingMealNutritionCalculation();
 host.dataset.description=String(value||"");
 if(result.status==="empty"){host.innerHTML='<div class="empty-inline">Escribe una descripción para revisarla.</div>';return;}
 const rows=result.items.map(item=>'<div class="list-item"><div class="record-copy"><b>'+esc(item.name)+'</b><small>'+(item.quantityStatus==="explicit"?'Cantidad indicada: '+esc(item.quantity)+' '+esc(item.unit||""):'Cantidad pendiente · no se ha supuesto ninguna')+'</small>'+(item.details?'<small>'+(item.details.volumeMl!==null?"Volumen: "+esc(item.details.volumeMl)+" ml"+(item.details.volumeEstimated?" (estimado: 250 ml por vaso)":""):"Volumen pendiente")+" · "+(item.details.sweetenerType==="sugar"?"Azúcar":item.details.sweetenerType==="honey"?"Miel":item.details.sweetenerType==="non_sugar_sweetener"?"Edulcorante":item.details.sweetening==="unsweetened"?"Sin endulzar":"Endulzante sin confirmar")+(item.details.sweetenerAmount!==null?": "+esc(item.details.sweetenerAmount)+" g":"")+"</small>"+(item.details.glassCount>0?'<label class="field">Volumen total de la bebida (ml) · puedes ajustar 250 o 300 ml por vaso<input id="naturalFoodBeverageVolume" type="number" min="1" max="20000" step="1" inputmode="numeric" value="'+esc(String(item.details.volumeMl||item.details.glassCount*250))+'"></label>':"")+(item.details.nutrition.status==="calculated"?'<small>Estimación confirmada por azúcar: '+esc(item.details.nutrition.calories)+' kcal · '+esc(item.details.nutrition.carbs)+' g de carbohidratos</small>':""):"")+'</div></div>').join("");
 const questions=result.questions.map(item=>'<div class="list-item"><div><b>'+esc(item.item)+'</b><small>'+esc(item.reason)+'</small></div></div>').join("");
 const unrecognizedWarning=result.hasUnrecognized?'<div class="notice" role="alert"><b>Registro parcial:</b> no se reconoció con seguridad: '+result.unrecognized.map(item=>esc(item.text)).join(", ")+'. No se incluyó en el cálculo ni se omitió en silencio; confírmalo, quítalo de la descripción o registra sus nutrientes a mano antes de guardar un total como completo.</div>':"";
 host.innerHTML=(rows||'<div class="empty-inline">No se reconocieron ingredientes con seguridad.</div>')+unrecognizedWarning+(questions?'<p class="eyebrow">DATOS PENDIENTES</p>'+questions:'')+'<div class="notice">Cargando tu catálogo personal para confirmar cada ingrediente…</div>';
 try{
  const records=await allRecords(profileId);
  if(profileId!==activeProfileId||!host.isConnected||host.dataset.description!==String(value||""))return;
  const catalog=records.filter(record=>record.kind==="alimentos").map(record=>({id:record.id,data:{...record.data,id:record.id}}));
  const equivalences=records.filter(record=>record.kind==="equivalenciasAlimentos"&&record.data?.confirmed===true);
  const ingredients=result.items.filter(item=>item.id!=="beverage");
  const beverageItem=result.items.find(item=>item.id==="beverage");
  if(beverageItem?.details?.volumeMl>0){host.insertAdjacentHTML("beforeend",'<div class="notice"><b>Hidratación detectada:</b> '+esc(beverageItem.name)+' · '+esc(beverageItem.details.volumeMl)+' ml'+(beverageItem.details.volumeEstimated?" estimados (250 ml por vaso)":"")+'. Al guardar esta comida, NIÚMI enviará esta bebida al módulo Hidratación en un registro vinculado. El volumen estimado podrá corregirse allí.</div>');}
  if(!ingredients.length){host.insertAdjacentHTML("beforeend",'<div class="notice">No hay ingredientes sólidos para calcular. La bebida detectada se enviará a Hidratación al guardar.</div>');return;}
  const memoryFor=item=>{
   const candidates=equivalences.filter(record=>record.data?.memoryType==="foodCatalogIdentity"&&record.data?.identity?.foodId===item.id&&record.data?.identity?.foodName===item.name&&record.data?.identity?.preparation===(item.identity?.preparation||"unspecified"));
   for(const memory of candidates){const resolved=resolveFoodCatalogMemory({profileId,foodIdentity:memory.data.identity,memories:[memory],catalog});if(resolved.status==="confirmed")return resolved;if(resolved.status==="invalidated")return null;}
   return null;
  };
  const savedMemories=ingredients.map(memoryFor);
  const optionsFor=(item,memory)=>{
   // Tu ficha personal manda; la semilla genérica solo aparece como
   // respaldo cuando no hay personal compatible, y nunca preseleccionada.
   const compatible=compatibleCatalogEntriesWithSeedFallback({foodId:item.id,foodName:item.name,preparation:item.identity?.preparation||"unspecified"},catalog);
   const defaultEntry=memory?.entry||compatible.find(food=>food.id==="seed-egg-standard")||(compatible.length===1?compatible[0]:null);
   return '<option value="">'+(compatible.length?"Selecciona una ficha compatible…":"No hay fichas compatibles en el catálogo")+"</option>"+compatible.map(food=>'<option value="'+esc(food.id)+'" '+(defaultEntry?.id===food.id?"selected":"")+'>'+esc(food.data?.food||food.food||"Alimento sin nombre")+(food.data?.brand||food.brand?' · '+esc(food.data?.brand||food.brand):"")+(food.data?.state||food.data?.preparation||food.state||food.preparation?' · '+esc(food.data?.state||food.data?.preparation||food.state||food.preparation):"")+(food.catalogSource==="seed-generic"?" · semilla genérica aprox. (editable)":"")+"</option>").join("");
  };
  const equivalenceHints=ingredients.map(item=>{if(item.quantityStatus!=="explicit"||!item.unit)return null;const resolved=resolveHouseholdQuantity({foodId:item.id,foodName:item.name,quantity:item.quantity,unit:item.unit,equivalences,profileId});return resolved.ok?resolved:null;});
  const controls=ingredients.map((item,index)=>{
   const hint=equivalenceHints[index],memory=savedMemories[index];
   const measures=householdMeasuresFor({foodId:item.id,foodName:item.name});
   const quantityText=item.quantityStatus==="explicit"?(hint?.label?"Detecté "+esc(hint.label)+".":"Cantidad indicada: "+esc(item.quantity)+" "+esc(item.unit||"")+"."):"Cantidad no indicada: elige la medida casera o los gramos.";
   const weightText=item.grams?"Peso indicado en la descripción: "+esc(item.grams)+" g. Puedes corregirlo si no es el peso consumido.":hint?(hint.method==="user-confirmed"?"Tu equivalencia confirmada: "+esc(hint.grams)+" g en total. No necesitas gramos; ajústalos solo si pesaste otra cosa.":"Equivalencia casera estándar aproximada: "+esc(hint.gramsPerUnit)+" g por "+esc(hint.unit)+(hint.gramsRange?" (rango típico "+esc(hint.gramsRange[0])+"–"+esc(hint.gramsRange[1])+" g en total)":"")+". No necesitas gramos; ajústalos solo si pesaste."):"Elige cuántas piezas/rebanadas fueron, o escribe los gramos si pesaste.";
   const measureControls=item.quantityStatus==="explicit"?"":'<div class="form-grid"><div class="field"><label>Cantidad</label><input class="natural-food-measure-quantity" type="number" min="0.1" max="1000" step="any" inputmode="decimal" placeholder="Ej. 1"></div><div class="field"><label>Medida casera</label><select class="natural-food-measure-unit">'+measures.map(measure=>'<option value="'+esc(measure.unit)+'">'+esc(measure.unit)+' (≈'+esc(measure.gramsPerUnit)+' g aprox.)</option>').join("")+'<option value="g">gramos (pesé)</option></select></div></div>';
   return '<div class="list-item natural-food-confirm-row" data-natural-index="'+index+'"><div class="record-copy"><b>'+esc(item.name)+'</b><small>'+quantityText+'</small><small>'+weightText+'</small>'+(memory?'<small>Ficha recordada y verificada para este perfil · '+esc(memory.memory.data.confirmedAt)+'</small>':'')+'<div class="field"><label>Ficha nutricional del catálogo</label><select class="natural-food-catalog-choice">'+optionsFor(item,memory)+'</select></div><label class="field"><input class="natural-food-remember" type="checkbox" '+(memory?"checked":"")+'> Recordar esta ficha para este perfil</label><div class="field"><label>Marca (opcional; para salchicha se toma de la ficha seleccionada)</label><input class="natural-food-brand" type="text" autocomplete="off" placeholder="Marca exacta del empaque" value="'+esc(memory?.memory.data.identity.brand||"")+'"></div>'+measureControls+'<div class="field"><label>Peso consumido (g, opcional: solo si pesaste y quieres ajustar la equivalencia)</label><input class="natural-food-grams" type="number" min="0.1" max="100000" step="any" inputmode="decimal" '+(item.grams?'value="'+esc(String(item.grams))+'" ':"")+'placeholder="'+(hint?esc(String(hint.grams))+" g aprox. calculados":"Opcional si usas medida casera")+'"></div><label class="field"><input class="natural-food-remember-equivalence" type="checkbox"> Recordar mi equivalencia si ajusto los gramos (g por medida, para este perfil)</label></div></div>';
  }).join("");
  host.innerHTML=(rows||"")+unrecognizedWarning+(questions?'<p class="eyebrow">DATOS PENDIENTES</p>'+questions:"")+'<p class="field-hint">Confirma cada ingrediente con una ficha del catálogo y su cantidad en medida casera (piezas, rebanadas) o en gramos si pesaste. La equivalencia estándar es aproximada y editable; tu equivalencia confirmada gana. Si no tienes ficha personal, se ofrece la semilla genérica aproximada como respaldo. La salchicha semilla no tiene marca: la pieza estándar permite calcular aproximado, pero no se recuerda como identidad confirmada hasta que indiques la marca en tu ficha.</p>'+controls+'<div class="btn-row"><button class="btn btn-gold" id="calculateNaturalFoodMeal" type="button">Calcular nutrientes</button></div><div id="naturalFoodCalculationResult" class="notice">Aún no se ha realizado el cálculo.</div>';
  host.querySelectorAll(".natural-food-confirm-row").forEach(row=>{
   const select=row.querySelector(".natural-food-catalog-choice"),remember=row.querySelector(".natural-food-remember");
   select?.addEventListener("change",()=>{remember.checked=false;pendingNaturalMealAutoCalculate=true;invalidatePendingMealNutritionCalculation();});
   row.querySelector(".natural-food-grams")?.addEventListener("input",()=>{pendingNaturalMealAutoCalculate=true;invalidatePendingMealNutritionCalculation();});
   row.querySelector(".natural-food-measure-quantity")?.addEventListener("input",()=>{pendingNaturalMealAutoCalculate=true;invalidatePendingMealNutritionCalculation();});
   row.querySelector(".natural-food-measure-unit")?.addEventListener("change",()=>{pendingNaturalMealAutoCalculate=true;invalidatePendingMealNutritionCalculation();});
  });
  const button=$("#calculateNaturalFoodMeal");
  const calculateConfirmedMeal=async()=>{
   if(profileId!==activeProfileId||host.dataset.description!==String(value||""))return;
   const currentRecords=await allRecords(profileId);
   if(profileId!==activeProfileId||host.dataset.description!==String(value||""))return;
   const personalCatalog=currentRecords.filter(record=>record.kind==="alimentos").map(record=>({id:record.id,data:{...record.data,id:record.id}}));
   const currentCatalog=[...personalCatalog,...SEED_FOOD_CATALOG];
   const rows=[...host.querySelectorAll(".natural-food-confirm-row")];
   const selected=rows.map((row,index)=>{
    const measureQuantity=row.querySelector(".natural-food-measure-quantity")?.value;
    const measureUnit=row.querySelector(".natural-food-measure-unit")?.value;
    const manualGrams=row.querySelector(".natural-food-grams")?.value;
    const useMeasure=ingredients[index]?.quantityStatus!=="explicit"&&measureUnit&&measureUnit!=="g"&&Number(measureQuantity)>0;
    return {foodId:row.querySelector(".natural-food-catalog-choice")?.value||"",identityFoodId:ingredients[index]?.id||null,profileId,grams:manualGrams||(ingredients[index]?.quantityStatus!=="explicit"&&measureUnit==="g"&&Number(measureQuantity)>0?measureQuantity:undefined),quantity:useMeasure?Number(measureQuantity):ingredients[index]?.quantity??undefined,unit:useMeasure?measureUnit:ingredients[index]?.unit??undefined,brand:row.querySelector(".natural-food-brand")?.value.trim()||currentCatalog.find(entry=>entry.id===row.querySelector(".natural-food-catalog-choice")?.value)?.data?.brand||"",preparation:ingredients[index]?.identity?.preparation||"unspecified",foodName:ingredients[index]?.name||""};
   });
   const output=$("#naturalFoodCalculationResult");if(!output)return;
   if(result.hasUnrecognized){output.textContent="Cálculo parcial bloqueado: hay alimentos no reconocidos ("+result.unrecognized.map(item=>item.text).join(", ")+"). Confírmalos o quítalos de la descripción; el total de solo los reconocidos no se guardará como comida completa.";return;}
   const identityErrors=selected.map((item,index)=>{const record=currentCatalog.find(entry=>entry.id===item.foodId);if(!record)return ingredients[index]?.name+" necesita una ficha compatible.";return foodIdentityMatchesForSelection({foodId:ingredients[index]?.id,foodName:item.foodName,brand:item.brand,preparation:item.preparation},record.data)?null:ingredients[index]?.name+" no coincide con el alimento, la marca o la preparación de la ficha seleccionada.";}).filter(Boolean);
   if(identityErrors.length){output.textContent="Confirma la identidad antes de calcular: "+identityErrors.join(" ");return;}
   for(let index=0;index<selected.length;index++){
    if(!rows[index].querySelector(".natural-food-remember")?.checked)continue;
    if(profileId!==activeProfileId){output.textContent="El perfil cambió. No se guardó ni aplicó ninguna memoria.";return;}
    const item=selected[index];
    const chosen=currentCatalog.find(entry=>entry.id===item.foodId);
    if(isSeedGenericEntry(chosen)){
     // La semilla genérica nunca se recuerda como identidad confirmada sin
     // preparación resuelta (y sin marca en la salchicha): primero se
     // materializa como ficha personal editable de este perfil.
     if(item.preparation==="unspecified"){output.textContent="No se puede recordar: la preparación sigue sin resolverse.";return;}
     if(ingredients[index].id==="sausage"&&!item.brand){output.textContent="No se puede recordar la salchicha semilla: es genérica y falta la marca del producto. Puedes calcular con ella o crear tu ficha con marca.";return;}
     let personal=personalCatalog.find(entry=>entry.data?.seedFoodId===item.foodId);
     if(!personal){
      const now=new Date().toISOString();
      personal={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),data:createPersonalFoodDataFromSeed(item.foodId)};
      await saveRecord({id:personal.id,kind:"alimentos",profileId,data:personal.data,createdAt:now,updatedAt:now,source:"seed-catalog"},profileId);
      if(profileId!==activeProfileId){output.textContent="El perfil cambió. Se canceló la operación.";return;}
      personalCatalog.push(personal);currentCatalog.push(personal);
     }
     item.foodId=personal.id;
    }
    const saved=await saveFoodCatalogMemory({profileId,getActiveProfileId:()=>activeProfileId,allRecords,saveRecord,foodIdentity:{foodId:ingredients[index].id,foodName:item.foodName,brand:item.brand,preparation:item.preparation},catalogFoodId:item.foodId});
    if(profileId!==activeProfileId){output.textContent="El perfil cambió. Se canceló la operación.";return;}
    if(!saved.ok){output.textContent=saved.code==="IDENTITY_PREPARATION_UNRESOLVED"?"No se puede recordar: la preparación sigue sin resolverse.":saved.code==="IDENTITY_BRAND_UNRESOLVED"?"No se puede recordar: falta la marca del producto.":"No se pudo guardar la ficha recordada ("+saved.code+").";return;}
   }
   if(profileId!==activeProfileId)return;
   // Equivalencia personal: si pesó y ajustó los gramos de una cantidad en
   // medida casera y pidió recordarla, se guarda para este perfil y gana
   // sobre la estándar en adelante. Sin ese sí explícito no se guarda nada.
   let equivalenceRecords=currentRecords.filter(record=>record.kind==="equivalenciasAlimentos"&&record.data?.confirmed===true);
   for(let index=0;index<selected.length;index++){
    if(!rows[index].querySelector(".natural-food-remember-equivalence")?.checked)continue;
    const item=selected[index],manualGrams=Number(rows[index].querySelector(".natural-food-grams")?.value);
    if(!(manualGrams>0)||!(Number(item.quantity)>0)||!item.unit||item.unit==="g")continue;
    if(profileId!==activeProfileId){output.textContent="El perfil cambió. No se guardó ninguna equivalencia.";return;}
    const created=createPersonalHouseholdEquivalence({profileId,foodId:item.identityFoodId,foodName:item.foodName,unit:item.unit,gramsPerUnit:manualGrams/Number(item.quantity),brand:item.brand});
    if(!created.ok)continue;
    const existing=equivalenceRecords.find(record=>record.data?.memoryType==="householdMeasure"&&record.data?.foodId===created.value.foodId&&record.data?.unit===created.value.unit&&String(record.data?.brand||"").trim().toLocaleLowerCase("es-MX")===String(created.value.brand||"").trim().toLocaleLowerCase("es-MX")&&String(record.data?.profileId||"owner")===String(profileId));
    const now=new Date().toISOString();
    const record={id:existing?.id||(crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())),kind:"equivalenciasAlimentos",profileId,data:{...created.value,confirmedAt:now},createdAt:existing?.createdAt||now,updatedAt:now,source:"household-measure"};
    await saveRecord(record,profileId);
    if(profileId!==activeProfileId){output.textContent="El perfil cambió. Se canceló la operación.";return;}
    equivalenceRecords=[...equivalenceRecords.filter(row=>row.id!==record.id),record];
   }
   const nutrition=calculateNaturalFoodNutrition({ingredients:selected,catalog:currentCatalog,equivalences:equivalenceRecords});
   if(profileId!==activeProfileId)return;
   if(nutrition.status!=="calculated"){const messages=nutrition.pending.map(item=>item.status==="nutrition_unavailable"?"Ficha incompleta o sin fuente verificable.":"Selecciona una ficha y la cantidad en medida casera o gramos.").filter((message,index,array)=>array.indexOf(message)===index);output.textContent="Cálculo pendiente: "+messages.join(" ");return;}
   pendingMealNutritionCalculation=createMealNutritionCalculation({profileId,description:String(value||""),nutrition});
   output.innerHTML='<b>Total de la comida'+(nutrition.approximate?" (aproximado, con medidas caseras estándar)":"")+'</b><p>'+nutrition.totals.calories+' kcal · Proteína '+nutrition.totals.protein+' g · Carbohidratos '+nutrition.totals.carbs+' g · Grasas '+nutrition.totals.fat+' g · Fibra '+(nutrition.totals.fiber===null?"sin dato":nutrition.totals.fiber+" g")+' · Sodio '+(nutrition.totals.sodium===null?"sin dato":nutrition.totals.sodium+" mg")+'</p>'+nutrition.items.map(item=>'<small>'+esc(item.foodName)+': '+(item.quantityLabel?esc(item.quantityLabel):item.grams+' g')+' · '+item.nutrients.calories+' kcal · P '+item.nutrients.protein+' g · C '+item.nutrients.carbs+' g · G '+item.nutrients.fat+' g · Fibra '+(item.nutrients.fiber===null?"sin dato":item.nutrients.fiber+" g")+' · Sodio '+(item.nutrients.sodium===null?"sin dato":item.nutrients.sodium+" mg")+(item.approximate?" · aproximado":"")+' · Fuente: '+esc(item.source)+'</small>').join("<br>")+'<p class="field-hint">Totales y desglose por ingrediente se guardarán con el registro y se sumarán al consumo de hoy. Si cambias la descripción, la ficha, la cantidad o los gramos, vuelve a calcular. Si editas los totales a mano, se guardan tus valores y se descarta el desglose calculado.</p>';
   const form=$("#recordForm");for(const [key,value] of Object.entries({calories:nutrition.totals.calories,protein:nutrition.totals.protein,carbs:nutrition.totals.carbs,fat:nutrition.totals.fat,fiber:nutrition.totals.fiber??"",sodium:nutrition.totals.sodium??""})){const field=form?.elements.namedItem(key);if(field)field.value=value===""?"":String(value);}
   return pendingMealNutritionCalculation;
  };
  pendingNaturalMealCalculator=calculateConfirmedMeal;
  if(button)button.addEventListener("click",()=>{calculateConfirmedMeal();});
  // Calcula automáticamente cuando la descripción aporta cantidades explícitas
  // y cada ingrediente tiene una única ficha compatible o una referencia estándar segura.
  const canAutoCalculate=autoCalculate&&rows.length===ingredients.length&&rows.every((row,index)=>{
   const chosen=row.querySelector(".natural-food-catalog-choice")?.value;
   const hasQuantity=ingredients[index]?.quantityStatus==="explicit"||Number(row.querySelector(".natural-food-measure-quantity")?.value)>0||Number(row.querySelector(".natural-food-grams")?.value)>0;
   return !!chosen&&hasQuantity;
  });
  if(canAutoCalculate)await calculateConfirmedMeal();
 }catch(error){if(profileId===activeProfileId&&host.isConnected&&host.dataset.description===String(value||""))host.insertAdjacentHTML("beforeend",'<div class="notice">No se pudo consultar el catálogo personal. No se calcularon nutrientes.</div>');}
}
function pageTemplate(key){if(key==="ejercicio")return trainingCustomSessionPage();if(key.startsWith("training")&&key.endsWith("Page"))return trainingSectionPage(key);if(key==="checkin")return dailyReviewPage();if(key==="gamificacion")return gamificationPage();if(key==="fito")return `<div class="page-head"><div><p class="eyebrow">✧ · ASISTENTE PERSONAL</p><h2>Fito</h2><p>Tu espacio de orientación para comprender tus registros y organizar próximos pasos.</p></div><span class="pill">CUENTA PERSONAL</span></div>${fitoPanel()}`;let c=configs[key];if(!c)return genericPage(key);let form=c.fields.length?`<article class="module-card"><h3>${key==="nutricion"?"Registrar una comida o bebida":"Nuevo registro"}</h3>${key==="nutricion"?'<p>Describe lo que comiste o bebiste. NIÚMI revisará los ingredientes y te permitirá confirmar cantidades y nutrientes antes de guardar.</p>':""}<form id="recordForm" data-kind="${key}"><div class="form-grid">${c.fields.map(fieldHTML).join("")}</div><div class="btn-row"><button class="btn btn-gold" type="submit">Guardar registro</button><button class="btn btn-outline" type="reset">Limpiar</button></div></form></article>`:"";let flow=key==="plansemanal"?foodFlowPanel("weekly"):key==="nutricion"?naturalFoodReviewPanel()+foodFlowPanel("nutrition"):"";let extra=key==="fito"?fitoPanel():key==="reportes"?reportsPanel():key==="privacidad"?privacyPanel():key==="ajustes"?settingsPanel():key==="perfil"?profilePanel():key==="nutricion"?nutritionTools():key==="progreso"?progressPanel():key==="alimentos"?foodCatalogPanel():key==="recetas"?recipeTools():key==="ejercicio"?exerciseInsights(form):key==="hidratacion"?hydrationTools():key==="dispositivos"?devicesPanel():key==="plansemanal"?weeklyMenuPanel():key==="listaCompras"?smartShoppingPanel():key==="rutinas"?routineLibraryPanel():key==="agenda"?weeklyTrainingAgendaPanel():key==="fito"?fitoPanel():key==="familia"?familyAdminPanel():key==="fuentes"?curatedLibraryMarkup(esc):key==="sueno"?`<article class="module-card"><h3>Sueño y recuperación</h3><p>La referencia general es dormir al menos 7 horas con horarios regulares; tu registro manda sobre cualquier promedio.</p>${scientificWhyMarkup(["sleep-duration","sleep-regularity","sleep-meal-timing"],esc)}</article>`:"";
return `<div class="page-head"><div><p class="eyebrow">${c.icon} · ${esc(labels[key]).toUpperCase()}</p><h2>${esc(labels[key])}</h2><p>${esc(c.desc)}</p></div><span class="pill">CUENTA PERSONAL</span></div><div id="moduleInsights" class="module-insights"><div class="empty-inline">Preparando resumen…</div></div>${c.hint?`<div class="notice">${esc(c.hint)}</div>`:""}${flow}${extra}<div class="page-grid">${key==="ejercicio"?"":form}<article class="module-card"><h3>Historial de ${esc(labels[key].toLowerCase())}</h3><div class="history-tools"><input class="history-search" id="search-${key}" placeholder="Buscar en este historial…"><input class="history-date" id="date-${key}" type="date" aria-label="Filtrar por fecha"></div><div id="history-${key}" class="list-stack"><div class="empty-inline">Aún no hay registros.</div></div></article></div>`}
function foodCatalogPanel(){return `<article class="module-card"><h3>Importar alimentos desde CSV o TSV</h3><p>Importa etiquetas nutrimentales y catálogos propios desde un archivo de tu dispositivo. No se consulta ninguna API. Revisa la vista previa antes de guardar.</p><div class="field"><label for="foodCsvFile">Archivo CSV o TSV</label><input id="foodCsvFile" type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values"></div><div class="notice" id="foodCsvStatus">Elige un archivo con encabezados como Alimento, Marca, Porción, kcal, Proteína, Carbohidratos y Grasas. También acepta Fibra, Sodio, Fuente y URL.</div><div id="foodCsvPreview" class="list-stack"><div class="empty-inline">La vista previa aparecerá aquí.</div></div><div class="btn-row"><button class="btn btn-gold" id="foodCsvImport" type="button" disabled>Guardar alimentos seleccionados</button></div><p class="muted">Los duplicados probables aparecen desmarcados y requieren selección expresa. Las filas inválidas no se pueden guardar. Nunca se actualizan ni eliminan registros existentes.</p></article><article class="module-card"><h3>Índice mexicano offline</h3><p>Busca alimentos comunes de México sin conexión. El índice local contiene nombres y categorías; además incluye una selección pequeña de alimentos con datos USDA documentados. Los alimentos sin análisis conservan nutrientes pendientes.</p><div class="form-grid"><div class="field"><label for="mexicanFoodSearch">Buscar alimento</label><input id="mexicanFoodSearch" type="search" placeholder="Ej. nopal, tortilla, frijol"></div><div class="field"><label for="mexicanFoodCategory">Categoría</label><select id="mexicanFoodCategory"><option value="">Todas las categorías</option><option>Cereales y derivados</option><option>Leguminosas</option><option>Verduras</option><option>Frutas</option><option>Huevo y derivados</option><option>Carnes y aves</option><option>Lácteos</option></select></div></div><small class="muted">Versión del índice: 1.0.0. No se usan datos inventados para cálculos.</small><div id="mexicanFoodIndexResults" class="list-stack">Cargando índice…</div></article><article class="module-card"><h3>Calculadora de porciones</h3><p>Escala los nutrientes de una porción de referencia según la cantidad que vas a consumir. Solo calcula datos que hayas capturado en el catálogo.</p><div class="form-grid"><div class="field full"><label for="foodScaleSelect">Alimento</label><select id="foodScaleSelect"><option value="">Selecciona un alimento guardado…</option></select></div><div class="field"><label for="foodScaleBase">Porción de referencia (g)</label><input id="foodScaleBase" type="number" min="0.1" step="any" value="100"></div><div class="field"><label for="foodScaleAmount">Cantidad consumida (g)</label><input id="foodScaleAmount" type="number" min="0.1" step="any" value="100"></div></div><div class="btn-row"><button class="btn btn-gold" id="scaleFood" type="button">Calcular porción</button></div><div id="foodScaleResult" class="notice">El resultado aparecerá aquí.</div></article><article class="module-card"><h3>Tu catálogo personal</h3><p>Guarda alimentos con datos de etiqueta o fuentes confiables. Después puedes enviarlos al registro de comidas.</p><div id="foodCatalog" class="list-stack"><div class="empty-inline">Cargando alimentos guardados…</div></div></article><article class="module-card"><h3>Calidad de los datos nutricionales</h3><p class="muted">Para calcular por gramos, captura los nutrientes correspondientes exactamente a la porción indicada. Ejemplo: si la etiqueta informa por 30 g, escribe 30 g y sus valores; NIÚMI normaliza el cálculo sin alterar la etiqueta original.</p><p>Revisa porciones, nutrientes y posibles duplicados. Esta auditoría no modifica ni elimina alimentos.</p><div id="foodCatalogAudit" class="list-stack"><div class="empty-inline">Preparando auditoría…</div></div></article>`}
function renderMexicanFoodIndex(){
 const host=$("#mexicanFoodIndexResults");if(!host)return;
 const query=$("#mexicanFoodSearch")?.value||"",filters={category:$("#mexicanFoodCategory")?.value||""};
 const foods=searchFoodIndex(query,filters);
 host.innerHTML=foods.length?foods.map(food=>'<div class="list-item"><div class="record-copy"><b>'+esc(food.name)+'</b><small>'+esc(food.category)+'</small><small>'+(food.fdcId?'USDA Foundation Foods · FDC #'+esc(food.fdcId)+' · '+esc(food.state)+' · por 100 g · fuente verificada':'Solo referencia de nombre · nutrientes pendientes de verificación')+'</small></div><button class="btn btn-outline" type="button" data-add-mexican-food="'+esc(food.id)+'">Agregar a mi catálogo</button></div>').join(""):'<p class="muted">No encontré alimentos con esos filtros.</p>';
}
function bindMexicanFoodIndex(){
 const auditHost=$("#foodCatalogAudit");if(auditHost&&!auditHost.dataset.editBound){auditHost.dataset.editBound="1";auditHost.addEventListener("click",event=>{const button=event.target.closest("[data-edit-food-catalog]");if(!button)return;editRecord(button.dataset.editFoodCatalog,"alimentos");});}
 $("#mexicanFoodSearch")?.addEventListener("input",renderMexicanFoodIndex);
 $("#mexicanFoodCategory")?.addEventListener("change",renderMexicanFoodIndex);
 $("#mexicanFoodIndexResults")?.addEventListener("click",async event=>{
  const button=event.target.closest("[data-add-mexican-food]");if(!button)return;
  if(localDataBlocked){toast("Los datos locales están protegidos para otra cuenta.");return}
  const foodId=button.dataset.addMexicanFood,draft=foodId.startsWith("usda-")?createUsdaFoodRecord(foodId):createPersonalFoodDraft(foodId),existing=(await allRecords()).filter(record=>record.kind==="alimentos");
  const duplicate=existing.find(record=>(draft.sourceFoodId&&record.data?.sourceFoodId===draft.sourceFoodId)||(!draft.sourceFoodId&&String(record.data?.food||"").trim().toLocaleLowerCase("es-MX")===draft.food.toLocaleLowerCase("es-MX")&&!String(record.data?.brand||"").trim()));
  if(duplicate){toast("Ese alimento ya existe en tu catálogo personal. No se creó un duplicado.");return}
  const now=new Date().toISOString();
  await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),kind:"alimentos",data:draft,createdAt:now,updatedAt:now,source:"local"});
  toast(draft.sourceFoodId?"Alimento USDA agregado con fuente y valores por 100 g. Revisa que coincida con su preparación.":"Alimento agregado. Completa porción, nutrientes y fuente antes de usarlo en cálculos.");
  await Promise.all([loadHistory("alimentos"),loadFoodCatalog(),loadFoodCatalogAudit(),loadModuleInsights("alimentos")]);
 });
 renderMexicanFoodIndex();
}
let pendingFoodCsvRows=[];
function renderFoodCsvPreview(rows,errors=[]){
 const host=$("#foodCsvPreview"),status=$("#foodCsvStatus"),button=$("#foodCsvImport");
 if(!host||!status||!button)return;
 pendingFoodCsvRows=rows;
 const valid=rows.filter(row=>row.valid).length,invalid=rows.length-valid,duplicates=rows.filter(row=>row.valid&&row.duplicate).length;
 status.textContent=errors.length?errors.join(" "):`Archivo revisado: ${rows.length} filas · ${valid} válidas · ${invalid} con errores · ${duplicates} posibles duplicados. Los duplicados se omiten hasta que los marques expresamente.`;
 host.innerHTML=rows.length?rows.map((row,index)=>{
  const d=row.data||{},warning=row.duplicate?" · Posible duplicado (requiere confirmación)":row.valid?"":" · No se puede importar";
  const details=[d.brand,d.portion,d.calories!==""?d.calories+" kcal":"kcal sin dato",d.protein!==""?"P "+d.protein+" g":"P sin dato",d.carbs!==""?"C "+d.carbs+" g":"C sin dato",d.fat!==""?"G "+d.fat+" g":"G sin dato"].filter(Boolean).join(" · ");
  const issues=(row.issues||[]).map(issue=>"<small>"+esc(issue)+"</small>").join("");
  return '<label class="list-item"><div class="record-copy"><b>Fila '+row.rowNumber+' · '+esc(d.food||"Sin nombre")+esc(warning)+'</b><small>'+esc(details)+'</small>'+issues+'</div><input type="checkbox" data-food-csv-row="'+index+'" '+(row.valid&&!row.duplicate?"checked":"")+' '+(!row.valid?"disabled":"")+' aria-label="Seleccionar '+esc(d.food||"fila")+'"></label>';
 }).join(""):'<div class="empty-inline">No hay filas para mostrar. '+esc(errors.join(" "))+'</div>';
 button.disabled=!rows.some(row=>row.valid);
}
async function prepareFoodCsvImport(file){
 if(!file){renderFoodCsvPreview([],["Selecciona un archivo CSV o TSV."]);return}
 if(file.size>5*1024*1024)throw new Error("El archivo supera 5 MB. Divide el catálogo en archivos más pequeños.");
 const parsed=normalizeImportedFoodRows(await file.text());
 if(parsed.errors.length){renderFoodCsvPreview([],parsed.errors);return}
 const existing=await allRecords();
 const rows=markImportedFoodDuplicates(parsed.rows,existing);
 renderFoodCsvPreview(rows);
}
async function commitFoodCsvImport(){
 if(localDataBlocked)throw new Error("Los datos locales están protegidos para otra cuenta. No se importó nada.");
 const selected=[...document.querySelectorAll("[data-food-csv-row]:checked")].map(el=>Number(el.dataset.foodCsvRow));
 const rows=selected.map(index=>pendingFoodCsvRows[index]).filter(row=>row?.valid);
 if(!rows.length)throw new Error("Selecciona al menos una fila válida para importar.");
 const confirmedDuplicates=rows.filter(row=>row.duplicate).length;
 if(confirmedDuplicates&&!confirm(`Seleccionaste ${confirmedDuplicates} posible(s) duplicado(s). Se guardarán como registros separados; no se modificará el alimento existente. ¿Continuar?`))return;
 const button=$("#foodCsvImport");if(button)button.disabled=true;
 let imported=0;
 try{
  const now=new Date().toISOString();
  for(const row of rows){
   await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),kind:"alimentos",data:{...row.data},createdAt:now,updatedAt:now,source:"local"});
   imported++;
  }
  pendingFoodCsvRows=[];
  const host=$("#foodCsvPreview");if(host)host.innerHTML='<div class="notice">Importación completada: '+imported+' alimentos guardados en el perfil activo.</div>';
  const status=$("#foodCsvStatus");if(status)status.textContent="Importación finalizada. Los registros originales permanecen intactos.";
  toast(imported+" alimentos importados.");
  await Promise.all([loadHistory("alimentos"),loadFoodCatalog(),loadFoodCatalogAudit(),loadModuleInsights("alimentos")]);
 }catch(error){
  const status=$("#foodCsvStatus");if(status)status.textContent=`Importación parcial: ${imported} registros guardados. Puedes volver a seleccionar el mismo archivo; revisa los duplicados antes de reintentar. Error: ${error.message}`;
  throw error;
 }finally{if(button)button.disabled=!pendingFoodCsvRows.length}
}
function bindFoodCsvImport(){
 const input=$("#foodCsvFile"),button=$("#foodCsvImport");
 if(input)input.onchange=event=>prepareFoodCsvImport(event.target.files?.[0]).catch(error=>{renderFoodCsvPreview([], [error.message]);toast(error.message)});
 if(button)button.onclick=()=>commitFoodCsvImport().catch(error=>toast(error.message));
}
async function loadFoodCatalogAudit(){
 const host=$("#foodCatalogAudit");if(!host)return;
 const report=auditFoodCatalog(await allRecords());
 const severityLabel={error:"Error",warning:"Revisar",info:"Información"};
 const cards=report.foods.map(food=>{
  const issues=food.issues.map(issue=>'<small>'+esc(severityLabel[issue.severity]||"Revisar")+' · '+esc(issue.field)+': '+esc(issue.code)+'</small>').join("");
  const portion=food.portion.measurable?food.portion.amount+' '+food.portion.unit:"Porción no verificable";
  const sourceLabel={label:"Etiqueta",official_database:"Base oficial",manual:"Captura manual",import:"Importación"}[food.sourceType]||"Fuente sin clasificar";
  const basis=food.per100g?" · "+food.per100g.calories+" kcal/100 g":food.per100ml?" · "+food.per100ml.calories+" kcal/100 ml":"";
  const trace=food.traceability==="documented"?"Fuente documentada":food.traceability==="reference-needed"?"Falta referencia de fuente":food.traceability==="missing"?"Sin fuente":"Tipo de fuente pendiente";
  return '<div class="list-item"><div class="record-copy"><b>'+esc(food.name||"Alimento sin nombre")+'</b><small>'+esc(food.brand||"Sin marca")+' · '+esc(portion)+' · '+(food.completeMacros?"Macros completos":"Macros incompletos")+esc(basis)+'</small><small>'+esc(sourceLabel)+' · '+esc(trace)+(food.sourceDate?" · "+esc(food.sourceDate):"")+'</small>'+issues+'</div><button class="btn btn-outline" type="button" data-edit-food-catalog="'+esc(food.id||"")+'">Editar ficha</button></div>';
 }).join("");
 const duplicates=report.possibleDuplicates.map(group=>'<div class="list-item"><div class="record-copy"><b>Posible duplicado · '+group.count+' registros</b><small>'+esc(group.names.join(" / "))+'</small><small>No se fusionaron ni modificaron.</small></div></div>').join("");
 host.innerHTML='<div class="insight-grid"><div class="insight-card"><small>Alimentos revisados</small><strong>'+report.total+'</strong></div><div class="insight-card"><small>Macros completos y porción en masa</small><strong>'+report.complete+'</strong></div><div class="insight-card"><small>Con datos incompletos</small><strong>'+report.incomplete+'</strong></div><div class="insight-card"><small>Posibles duplicados</small><strong>'+report.possibleDuplicateGroups+'</strong></div><div class="insight-card"><small>Fuentes documentadas</small><strong>'+report.traceable+'</strong></div><div class="insight-card"><small>Referencias pendientes</small><strong>'+report.sourceReferenceNeeded+'</strong></div></div>'+
 (duplicates?'<h4>Coincidencias por revisar</h4>'+duplicates:"")+
 (cards?'<h4>Revisión por alimento</h4>'+cards:'<p class="muted">Aún no hay alimentos en tu catálogo.</p>')+
 '<p class="muted">Los nutrientes vacíos siguen siendo desconocidos; las porciones en ml no se convierten a gramos sin densidad confirmada.</p>';
}
let recipeDraft=[],recipeBuilderFoods=[],recipeBuilderInventory=[];async function initRecipeBuilder(){recipeDraft=[];const bindOnce=(element,event,handler)=>{if(!element)return;const key=`recipe${event}Bound`;if(element.dataset[key]==="1")return;element.dataset[key]="1";element.addEventListener(event,handler)};recipeBuilderFoods=(await allRecords()).filter(r=>r.kind==="alimentos");const sel=$("#recipeFoodSelect");if(!sel)return;const eqSelect=$("#foodEquivalenceSelect");if(eqSelect)eqSelect.innerHTML='<option value="">Selecciona del catálogo…</option>'+recipeBuilderFoods.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.data.food||"Alimento")+'</option>').join("");const subA=$("#subOriginal"),subB=$("#subReplacement"),foodOptions=recipeBuilderFoods.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.data.food||"Alimento")+'</option>').join("");if(subA)subA.innerHTML='<option value="">Selecciona…</option>'+foodOptions;if(subB)subB.innerHTML='<option value="">Selecciona…</option>'+foodOptions;const stockHost=$("#emergencyStockChoices");recipeBuilderInventory=(await allRecords()).filter(r=>r.kind==="inventario"&&r.data.status==="Disponible");if(stockHost){stockHost.innerHTML=recipeBuilderInventory.map(r=>'<label class="field stock-choice"><input type="checkbox" value="'+esc(r.id)+'" data-emergency-stock> '+esc(r.data.product||"Alimento")+' · '+esc(r.data.quantity||"")+" "+esc(r.data.unit||"")+(r.data.storage?" · "+esc(r.data.storage):"")+'</label>').join("")||'<p class="muted">Registra existencias disponibles en Inventario para crear un menú de emergencia.</p>';}bindOnce($("#compareSubstitution"),"click",()=>{const a=recipeBuilderFoods.find(x=>x.id===subA?.value),b=recipeBuilderFoods.find(x=>x.id===subB?.value),grams=Number($("#subGrams")?.value)||0,host=$("#substitutionResult");if(!a||!b||a.id===b.id||grams<=0){toast("Selecciona dos alimentos distintos y una cantidad válida.");return}const result=compareSubstitution({...a,grams},b),fmt=(v,u)=>v===null?"Sin dato":v.toFixed(1)+" "+u;host.innerHTML='<b>'+esc(result.original.name)+' → '+esc(result.replacement.name)+'</b><p>Por '+grams+' g · kcal: '+fmt(result.original.calories,"")+' → '+fmt(result.replacement.calories,"")+'</p><p>Proteína: '+fmt(result.original.protein,"g")+' → '+fmt(result.replacement.protein,"g")+' ('+fmt(result.delta.protein,"g")+' cambio)</p><p>Carbohidratos: '+fmt(result.original.carbs,"g")+' → '+fmt(result.replacement.carbs,"g")+'</p><p>Grasas: '+fmt(result.original.fat,"g")+' → '+fmt(result.replacement.fat,"g")+'</p><p>Costo: '+fmt(result.original.cost,"MXN")+' → '+fmt(result.replacement.cost,"MXN")+' · diferencia '+fmt(result.costDelta,"MXN")+'</p>'+(recipeDraft.some(item=>item.name.toLocaleLowerCase("es-MX")===String(a.data.food||"").toLocaleLowerCase("es-MX"))?'<button class="btn btn-gold" type="button" id="applySubstitutionToDraft">Aplicar al borrador de receta</button>':"");});
const renderSubstitutionSuggestions=()=>{
 const host=$("#substitutionSuggestions"),original=recipeBuilderFoods.find(x=>x.id===subA?.value),grams=Number($("#subGrams")?.value)||0;
 if(!host)return;
 if(!original||!(grams>0)){host.innerHTML="Selecciona un ingrediente y una cantidad para buscar alternativas disponibles.";return}
 const options=suggestRecipeSubstitutions({original,foods:recipeBuilderFoods,inventory:recipeBuilderInventory,grams});
 host.innerHTML=options.length?'<b>Alternativas con existencias suficientes</b>'+options.map(x=>'<div class="list-item"><div><b>'+esc(x.name)+'</b><small>'+x.grams+' g · P '+x.replacement.protein.toFixed(1)+' g · '+x.replacement.calories.toFixed(1)+' kcal · similitud nutricional orientativa '+x.nutrientSimilarity+'% · '+(x.costDelta===null?'costo sin datos':'cambio de costo '+x.costDelta.toFixed(2)+' MXN')+'</small></div><button class="btn btn-outline" type="button" data-use-substitution="'+esc(x.foodId)+'">Comparar</button></div>').join(""):'<p>No hay alternativas verificables con cantidad suficiente en tu inventario y datos nutricionales completos. Puedes comparar manualmente otro alimento del catálogo.</p>';
};
bindOnce(subA,"change",renderSubstitutionSuggestions);
bindOnce($("#subGrams"),"input",renderSubstitutionSuggestions);
bindOnce($("#substitutionSuggestions"),"click",e=>{const b=e.target.closest("[data-use-substitution]");if(!b)return;if(subB)subB.value=b.dataset.useSubstitution;$("#compareSubstitution")?.click();});
renderSubstitutionSuggestions();
bindOnce($("#buildEmergencyMenu"),"click",()=>{const ids=[...document.querySelectorAll("[data-emergency-stock]:checked")].map(x=>x.value),inventoryFoods=recipeBuilderInventory.map(r=>({id:r.id,data:{food:r.data.product}})),options=buildEmergencyMeals({foods:inventoryFoods,availableIds:ids}),host=$("#emergencyMenuResults");host.innerHTML=options.length?options.map(x=>'<div class="list-item"><div><b>'+esc(x.name)+'</b><small>'+esc(x.ingredients.join(" · "))+'</small></div></div>').join(""):'<div class="empty-inline">Con los alimentos marcados no hay suficientes combinaciones en la biblioteca actual. Agrega más alimentos disponibles o amplía tu catálogo.</div>';});sel.innerHTML='<option value="">Selecciona un alimento…</option>'+recipeBuilderFoods.map(r=>`<option value="${esc(r.id)}">${esc(r.data.food||"Alimento")}</option>`).join("");const draw=()=>{const list=$("#recipeIngredientList"),tot=$("#recipeTotals");list.innerHTML=recipeDraft.length?recipeDraft.map((x,i)=>`<div class="list-item"><div><b>${esc(x.name)}</b><small>${esc(x.quantityLabel||x.grams+" g")} · ${x.calories===null?"kcal sin datos":x.calories.toFixed(1)+" kcal"} · P ${x.protein===null?"—":x.protein.toFixed(1)+" g"} · C ${x.carbs===null?"—":x.carbs.toFixed(1)+" g"} · G ${x.fat===null?"—":x.fat.toFixed(1)+" g"}</small></div><button class="btn btn-outline" data-remove-recipe="${i}" type="button">Quitar</button></div>`).join(""):'<div class="empty-inline">Aún no agregas ingredientes.</div>';const sumField=k=>recipeDraft.every(x=>x[k]!==null&&x[k]!==undefined&&x[k]!==""&&Number.isFinite(Number(x[k])))?recipeDraft.reduce((a,x)=>a+Number(x[k]),0):null;const t={calories:sumField("calories"),protein:sumField("protein"),carbs:sumField("carbs"),fat:sumField("fat"),cost:sumField("cost")};const servings=Math.max(1,Number($("#recipeServings")?.value)||1);tot.innerHTML=`<b>Receta completa</b><p>${t.calories===null?"kcal sin datos":t.calories.toFixed(0)+" kcal"} · Proteína ${t.protein===null?"—":t.protein.toFixed(1)+" g"} · Carbohidratos ${t.carbs===null?"—":t.carbs.toFixed(1)+" g"} · Grasas ${t.fat===null?"—":t.fat.toFixed(1)+" g"} · Costo ${t.cost===null?"sin datos":t.cost.toFixed(2)+" MXN"}</p><small>Por porción (${servings}): ${t.calories===null?"kcal —":(t.calories/servings).toFixed(0)+" kcal"} · P ${t.protein===null?"—":(t.protein/servings).toFixed(1)+" g"} · C ${t.carbs===null?"—":(t.carbs/servings).toFixed(1)+" g"} · G ${t.fat===null?"—":(t.fat/servings).toFixed(1)+" g"} · Costo ${t.cost===null?"—":(t.cost/servings).toFixed(2)+" MXN"}</small><div id="recipeStockAnalysis" class="notice">Comprobando existencias disponibles…</div>`;refreshRecipeStockAnalysis()};let stockAnalysisRun=0;const refreshRecipeStockAnalysis=async()=>{const run=++stockAnalysisRun,host=$("#recipeStockAnalysis");if(!host)return;if(!recipeDraft.length){host.textContent="Agrega ingredientes para comprobar si alcanzan las existencias.";return}host.textContent="Comprobando existencias disponibles…";const records=await allRecords();if(run!==stockAnalysisRun)return;const inventory=records.filter(r=>r.kind==="inventario"),recipe={id:"draft",data:{name:$("#recipeName")?.value||"Receta en preparación",servings:Math.max(1,Number($("#recipeServings")?.value)||1),ingredients:recipeDraft.map(x=>({name:x.name,grams:x.grams}))}},analysis=analyzeRecipeAvailability({recipe,inventory});const fmt=v=>Math.ceil(v)+" g";host.innerHTML="<b>Disponibilidad para "+analysis.requestedServings+" porción(es)</b>"+analysis.ingredients.map(x=>"<p>"+esc(x.name)+": "+(x.status==="unknown"?"Cantidad no verificable; configura la equivalencia.":x.status==="sufficient"?"Suficiente · "+fmt(x.available)+" disponibles de "+fmt(x.required):"Faltan "+fmt(x.missing)+" · "+fmt(x.available)+" disponibles de "+fmt(x.required))+"</p>").join("")+(analysis.canPrepare?"<p><b>La receta puede prepararse con las existencias registradas.</b></p>":analysis.hasUnknown?"<p>No se puede confirmar si alcanza el inventario hasta configurar las equivalencias pendientes.</p>":"<p>Las existencias actuales no alcanzan para esta cantidad.</p>")+(analysis.maxServings===null?"":"<p>Porciones máximas estimadas: "+analysis.maxServings+"</p>")};bindOnce($("#recipeAddIngredient"),"click",async()=>{const r=await getRecord(sel.value),quantity=Number($("#recipeGrams").value),unit=$("#recipeUnit")?.value||"g";if(!r||!(quantity>0)){toast("Elige un ingrediente y una cantidad válida.");return}const all=await allRecords(),equivalences=all.filter(x=>x.kind==="equivalenciasAlimentos"),resolved=resolveFoodQuantityToGrams({foodName:r.data.food,quantity,unit,equivalences});if(!resolved.ok){toast(resolved.code==="EQUIVALENCE_NOT_FOUND"?"Falta confirmar cuántos gramos tiene esa unidad para este alimento. Registra la equivalencia antes de añadirlo.":"Revisa la cantidad y la unidad.");return}const scaled=scaleFood(r,resolved.grams);if(["calories","protein","carbs","fat"].some(k=>scaled[k]===null)){toast("El alimento no tiene una porción nutricional de referencia en gramos. No se calcularán macros inventados.");return}recipeDraft.push({name:r.data.food||"Alimento",grams:resolved.grams,quantityLabel:quantity+" "+unit,quantityUnit:unit,quantityValue:quantity,equivalenceId:resolved.equivalenceId||null,calories:scaled.calories,protein:scaled.protein,carbs:scaled.carbs,fat:scaled.fat,cost:scaled.cost});draw()});bindOnce($("#recipeIngredientList"),"click",e=>{const b=e.target.closest("[data-remove-recipe]");if(b){recipeDraft.splice(Number(b.dataset.removeRecipe),1);draw()}});bindOnce($("#recipeServings"),"input",draw);bindOnce($("#recipeSave"),"click",async()=>{if(!recipeDraft.length){toast("Agrega al menos un ingrediente.");return}const name=$("#recipeName").value.trim();if(!name){toast("Escribe el nombre de la receta.");return}const sumField=k=>recipeDraft.length&&recipeDraft.every(x=>x[k]!==null&&x[k]!==undefined&&x[k]!==""&&Number.isFinite(Number(x[k])))?recipeDraft.reduce((a,x)=>a+Number(x[k]),0):null,totals={calories:sumField("calories"),protein:sumField("protein"),carbs:sumField("carbs"),fat:sumField("fat"),cost:sumField("cost")},servings=Math.max(1,Number($("#recipeServings").value)||1);await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),kind:"recetas",data:{name,servings,...totals,ingredients:recipeDraft.map(x=>({...x}))},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),source:"local"});recipeDraft=[];$("#recipeName").value="";draw();loadRecipeHints();toast("Receta calculada y guardada.")});draw();bindOnce($("#substitutionResult"),"click",e=>{if(!e.target.closest("#applySubstitutionToDraft"))return;const original=recipeBuilderFoods.find(x=>x.id===subA?.value),replacement=recipeBuilderFoods.find(x=>x.id===subB?.value),index=recipeDraft.findIndex(item=>item.name.toLocaleLowerCase("es-MX")===String(original?.data?.food||"").toLocaleLowerCase("es-MX"));if(index<0||!replacement){toast("El ingrediente original ya no está en el borrador.");return}try{const applied=applyRecipeSubstitution({ingredients:recipeDraft,index,replacement,servings:Number($("#recipeServings")?.value)||1});recipeDraft=applied.ingredients;draw();$("#substitutionResult").textContent="Sustitución aplicada. Se recalcularon los nutrientes y el costo con el catálogo de tu perfil. El inventario no se modificó.";}catch(error){toast(error.message||"No se pudo aplicar la sustitución.");}});const renderFoodEquivalences=async()=>{
 const profileId=activeProfileId,host=$("#foodEquivalenceList");if(!host)return;
 const rows=(await allRecords(profileId)).filter(x=>x.kind==="equivalenciasAlimentos"&&x.data?.confirmed===true);
 if(profileId!==activeProfileId)return;
 host.innerHTML=rows.length?rows.map(x=>x.data?.memoryType==="foodCatalogIdentity"
  ? '<div class="list-item"><div><b>Ficha recordada · '+esc(x.data.identity?.foodName||"Alimento")+(x.data.identity?.brand?" · "+esc(x.data.identity.brand):"")+(x.data.identity?.preparation?" · "+esc(x.data.identity.preparation):"")+'</b><small>Perfil activo · ficha '+esc(x.data.catalogFoodId)+' · confirmada '+esc(x.data.confirmedAt||"sin fecha")+'</small></div></div>'
  : '<div class="list-item"><div><b>'+esc(x.data.foodName)+' · '+esc(x.data.unit)+'</b><small>'+esc(x.data.gramsPerUnit)+' g por unidad · confirmada por el usuario</small></div></div>'
 ).join(""):'<div class="empty-inline">Aún no hay equivalencias confirmadas.</div>';
};bindOnce($("#saveFoodEquivalence"),"click",async()=>{const food=recipeBuilderFoods.find(x=>x.id===$("#foodEquivalenceSelect")?.value),unit=$("#foodEquivalenceUnit")?.value,gramsPerUnit=Number($("#foodEquivalenceGrams")?.value),confirmed=$("#foodEquivalenceConfirm")?.checked===true;if(!food){toast("Selecciona un alimento del catálogo.");return}const validated=validateFoodEquivalence({foodName:food.data.food,unit,gramsPerUnit,confirmed});if(!validated.ok){toast(validated.code==="USER_CONFIRMATION_REQUIRED"?"Confirma que el peso fue medido o verificado.":"Revisa la unidad y los gramos indicados.");return}const records=await allRecords(),equivalenceRows=records.filter(x=>x.kind==="equivalenciasAlimentos"),existing=equivalenceRows.find(x=>x.data?.foodKey===validated.value.foodKey&&x.data?.unit===unit),now=new Date().toISOString();await saveRecord({id:existing?.id||(crypto.randomUUID?crypto.randomUUID():String(Date.now())),kind:"equivalenciasAlimentos",data:{...validated.value,confirmedAt:now},createdAt:existing?.createdAt||now,updatedAt:now,source:"local"});if($("#foodEquivalenceApplyInventory")?.checked===true&&(unit==="pieza"||unit==="bolsa")){const inventoryRows=records.filter(x=>x.kind==="inventario"&&(x.data.unit===(unit==="pieza"?"pieza":"paquete"))&&normalizeFoodEquivalenceKey(x.data.product)===validated.value.foodKey);for(const row of inventoryRows)await saveRecord({...row,data:{...row.data,equivalenceValue:gramsPerUnit,equivalenceUnit:"g"},updatedAt:now});}$("#foodEquivalenceGrams").value="";$("#foodEquivalenceConfirm").checked=false;if($("#foodEquivalenceApplyInventory"))$("#foodEquivalenceApplyInventory").checked=false;await renderFoodEquivalences();toast("Equivalencia guardada para este alimento.")});await renderFoodEquivalences();loadRecipeHints()}
function smartMealPlannerPanel(){return `<article class="module-card smart-meal-panel"><div class="smart-meal-heading"><div><p class="eyebrow">NIÚMI · PLAN INTELIGENTE</p><h3>¿Qué te conviene comer hoy?</h3><p>Opciones sencillas que consideran lo que ya registraste, tus objetivos y tu presupuesto.</p></div><span class="smart-meal-mark">✦</span></div><div class="form-grid"><div class="field"><label for="smartMealType">¿Qué comida buscas?</label><select id="smartMealType"><option>Desayuno</option><option>Comida</option><option>Cena</option></select></div><div class="field"><label for="mealWeeklyBudget">Presupuesto semanal (MXN)</label><input id="mealWeeklyBudget" type="number" min="0" max="50000" step="10" placeholder="Ej. 700"></div><div class="field full"><label for="smartMealAvoid">Ingredientes que prefieres evitar (opcional)</label><input id="smartMealAvoid" type="text" maxlength="160" placeholder="Ej. atún, cebolla"></div></div><div class="smart-meal-presets"><span>Presupuesto diario:</span><button type="button" data-meal-budget="50">$50</button><button type="button" data-meal-budget="100">$100</button><button type="button" data-meal-budget="150">$150</button></div><div id="smartMealContext" class="smart-meal-context">Calculando lo que llevas hoy…</div><div class="btn-row"><button class="btn btn-gold" id="smartMealGenerate" type="button">Dame 5 opciones</button></div><div id="smartMealResults" class="smart-meal-results"><div class="empty-inline">Elige desayuno, comida o cena para ver cinco ideas.</div></div><p class="medical-note">Los valores de energía y macronutrientes son estimaciones por porción, no análisis de laboratorio. Ajusta cantidades y verifica etiquetas cuando corresponda. Los costos son orientativos y editables según tu tienda.</p></article>`}
let smartMealRefresh=()=>{};
async function loadSmartMealPlanner(){const profileId=activeProfileId,budgetEl=$("#mealWeeklyBudget"),avoidEl=$("#smartMealAvoid"),typeEl=$("#smartMealType");const saved=await getPref("mealWeeklyBudget",profileId);if(profileId!==activeProfileId)return;if(budgetEl&&saved!==""&&saved!=null)budgetEl.value=saved;const all=await allRecords(profileId),now=new Date(),nutritionSummary=summarizeDailyNutrition(all,{profileId,now}),meals=nutritionSummary.meals,mealCount=meals.filter(r=>r.originalKind!=="hidratacion").length,storedTargets=await getPref("nutritionTargets",profileId)||{},config=await getPref("personalizationConfig",profileId)||{},targets=isNutritionTargetUsable(storedTargets,{profileId,personalizationConfig:config})?storedTargets:{},keys=["calories","protein","carbs","fat"],consumed={};for(const k of keys){const total=nutritionSummary.totals[k];consumed[k]=total&&total.missing===0?total.value:null}const remaining=remainingTargets(targets,consumed),costOverrides=await getPref("smartMealCostOverrides",profileId)||{},hydration=summarizeHydrationRecords(all,{profileId,now}),water=hydration.count?hydration.totalMl:null,waterGoal=Number(await getPref("waterGoal",profileId))||0,weekly=Number(budgetEl?.value||saved)||0,dayBudget=weekly?weekly/7:null,spentToday=meals.reduce((n,r)=>n+(Number(r.data?.cost)||0),0),spentWeek=all.filter(r=>r.kind==="nutricion"&&Date.parse(r.createdAt)<=now.getTime()&&now.getTime()-Date.parse(r.createdAt)<7*86400000).reduce((n,r)=>n+(Number(r.data?.cost)||0),0),remainingBudget=dayBudget===null?null:Math.max(0,dayBudget-spentToday);let missing=meals.length&&keys.some(k=>consumed[k]===null);const context=$("#smartMealContext");if(context){const macroText=keys.slice(0,3).map(k=>remaining[k]===null?({calories:"energía",protein:"proteína",carbs:"carbohidratos"}[k])+(meals.length?" sin datos completos":" pendiente"):({calories:"",protein:"P ",carbs:"C "}[k])+Math.round(remaining[k])+({calories:" kcal",protein:" g",carbs:" g"}[k])+" restantes").join(" · ");context.innerHTML=`<div><b>Tu día hasta ahora</b><span>${mealCount} comidas registradas · ${macroText}</span></div><div><b>Presupuesto</b><span>${dayBudget===null?"Aún no configurado":`${remainingBudget.toFixed(0)} aprox. disponibles hoy · ${spentWeek.toFixed(0)} registrados esta semana`}</span></div><div><b>Hidratación</b><span>${waterGoal?(water===null?`Sin registros hoy · meta ${waterGoal.toLocaleString("es-MX")} ml`:`${water.toLocaleString("es-MX")} / ${waterGoal.toLocaleString("es-MX")} ml · ${Math.max(0,waterGoal-water).toLocaleString("es-MX")} ml por completar`):"Configura tu meta en Hidratación para mostrar el avance."}</span></div>${missing?'<small class="smart-meal-warning">Hay comidas con nutrientes incompletos. NIÚMI no supondrá que los campos vacíos equivalen a cero; esas metas no se usarán para ajustar las opciones.</small>':""}${waterGoal&&water!==null&&waterGoal>water?'<small class="smart-meal-water">Si te apetece, toma un vaso pequeño de 200–250 ml y reparte el resto durante el día. No intentes compensarlo tomando litros de golpe.</small>':""}</div>`}
if(profileId!==activeProfileId)return;const personalConfig=await getPref("personalizationConfig",profileId)||{};if(profileId!==activeProfileId)return;const constraints=personalConfig.confirmed===true?personalConfig.evaluation?.hardConstraints||{}:{};const generate=()=>{const type=typeEl?.value||"Desayuno",budget=remainingBudget===null?Infinity:remainingBudget,shares={Desayuno:.30,Comida:.45,Cena:.25},consumedTypes=new Set(meals.map(r=>r.data?.meal).filter(x=>shares[x])),shareTotal=Object.entries(shares).filter(([k])=>!consumedTypes.has(k)).reduce((n,[,v])=>n+v,0),mealShare=consumedTypes.has(type)?1:(shares[type]||1)/(shareTotal||1),perMeal=Number.isFinite(budget)?budget*mealShare:Infinity,options=rankMealOptions(type,{calories:remaining.calories,protein:remaining.protein,carbs:remaining.carbs},perMeal,avoidEl?.value||"",costOverrides,constraints),host=$("#smartMealResults");if(!host)return;host.innerHTML=options.length?options.map((m,i)=>`<article class="smart-meal-card"><div class="smart-meal-card-top"><span class="smart-meal-number">0${i+1}</span><span class="smart-meal-cost">≈ ${m.cost} / porción</span></div><h4>${esc(m.name)}</h4><div class="smart-meal-macros"><span>${m.kcal} kcal</span><span>P ${m.protein} g</span><span>C ${m.carbs} g</span><span>G ${m.fat} g</span></div><div class="smart-meal-meta"><span>◷ ${m.minutes} min</span><span>${m.withinBudget?"Dentro del presupuesto":"Supera el presupuesto"}</span></div><details><summary>Ingredientes y preparación</summary><p><b>Ingredientes:</b> ${esc(m.ingredients.join(" · "))}</p><p>${esc(m.steps)}</p></details><div class="smart-meal-actions"><button type="button" class="btn btn-gold" data-smart-eat="${m.id}">Ya la comí · registrar</button><button type="button" class="btn btn-outline" data-smart-plan="${m.id}">Agregar a mi plan</button><button type="button" class="mini-btn" data-smart-shop="${m.id}">Lista de compras</button></div></article>`).join(""):'<div class="empty-inline">No encontré opciones con esos filtros. Quita algún ingrediente de la lista de exclusión o revisa el presupuesto.</div>'};smartMealRefresh=generate;if(!$("#smartMealResults")?.dataset.bound){const host=$("#smartMealResults");if(host){host.dataset.bound="1";$("#smartMealGenerate")?.addEventListener("click",()=>smartMealRefresh());$("#smartMealType")?.addEventListener("change",()=>smartMealRefresh());$("#smartMealAvoid")?.addEventListener("change",()=>smartMealRefresh());budgetEl?.addEventListener("change",async()=>{const n=Number(budgetEl.value);if(n<0||n>50000){toast("Usa un presupuesto semanal entre $0 y $50,000.");return}await setPref("mealWeeklyBudget",n,activeProfileId);await loadSmartMealPlanner();smartMealRefresh()});document.querySelectorAll("[data-meal-budget]").forEach(b=>b.addEventListener("click",async()=>{const n=Number(b.dataset.mealBudget)*7;if(budgetEl)budgetEl.value=n;await setPref("mealWeeklyBudget",n);await loadSmartMealPlanner();smartMealRefresh()}));host.addEventListener("change",async e=>{const price=e.target.closest("[data-smart-cost]");if(!price)return;const profileId=activeProfileId,values=await getPref("smartMealCostOverrides",profileId)||{};if(profileId!==activeProfileId)return;values[price.dataset.smartCost]=Math.max(0,Math.min(5000,Number(price.value)||0));await setPref("smartMealCostOverrides",values,profileId);if(profileId===activeProfileId)await loadSmartMealPlanner()});host.addEventListener("click",async e=>{const b=e.target.closest("[data-smart-eat],[data-smart-plan],[data-smart-shop]");if(!b)return;const m=SMART_MEALS.find(x=>x.id===b.dataset.smartEat||x.id===b.dataset.smartPlan||x.id===b.dataset.smartShop);if(!m)return;const profileId=activeProfileId,now=new Date().toISOString(),id=crypto.randomUUID?crypto.randomUUID():String(Date.now()),savedCosts=await getPref("smartMealCostOverrides",profileId)||{};if(profileId!==activeProfileId)return;const mealCost=Number(savedCosts[m.id]??m.cost);if(b.dataset.smartEat){await saveRecord({id,kind:"nutricion",data:{food:m.name,meal:m.meal,portion:"1 porción",preparation:"Preparado / receta",calories:String(m.kcal),protein:String(m.protein),carbs:String(m.carbs),fat:String(m.fat),cost:String(mealCost),time:new Date().toTimeString().slice(0,5),notes:"Estimación de receta NIÚMI; revisar cantidades reales."},createdAt:now,updatedAt:now,source:"smart-meals"},profileId);toast("Comida registrada. Puedes ajustar los nutrientes si cambiaste las cantidades.");await loadSmartMealPlanner();smartMealRefresh();refreshDashboard();return}if(b.dataset.smartPlan){await saveRecord({id,kind:"plansemanal",data:{day:new Intl.DateTimeFormat("es-MX",{weekday:"long"}).format(new Date()),meal:m.meal,dish:m.name,servings:1,weekOf:localDateKey(new Date()),smartMeal:{...m,cost:mealCost}},createdAt:now,updatedAt:now,source:"smart-meals"},profileId);toast("Agregada a tu plan.");return}const originKey="smart-meal:"+m.id,candidates=m.ingredients.map(item=>({item,category:"Despensa",quantity:"Para "+m.name,cost:"",priority:"Media",status:"Pendiente",store:"",notes:"Generado desde Recetas inteligentes"})),rows=await allRecords(profileId);if(profileId!==activeProfileId)return;const additions=filterNewShoppingItems(rows,candidates,originKey);for(const data of additions){if(profileId!==activeProfileId)return;await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),kind:"listaCompras",data,createdAt:now,updatedAt:now,source:"smart-meals"},profileId);}toast(additions.length?additions.length+" ingredientes nuevos agregados; los repetidos se conservaron.":"Los ingredientes de esta comida ya estaban en tu lista.")})}}generate()}
function recipeTools(){return '<article class="module-card"><h3>Cómo usar esta sección</h3><p>Consulta recetas, calcula porciones con los alimentos de tu catálogo y compara sustituciones. Los cálculos dependen de los datos disponibles y no convierten una receta en una comida consumida.</p></article>'+smartMealPlannerPanel()+`<article class="module-card"><h3>Sustituir un ingrediente</h3><p>Compara porciones equivalentes con los alimentos de tu catálogo. Los valores faltantes se muestran como no disponibles.</p><div class="form-grid"><div class="field"><label for="subOriginal">Ingrediente de la receta</label><select id="subOriginal"><option value="">Selecciona…</option></select></div><div class="field"><label for="subReplacement">Sustituir por</label><select id="subReplacement"><option value="">Selecciona…</option></select></div><div class="field"><label for="subGrams">Cantidad (g)</label><input id="subGrams" type="number" min="1" value="150"></div></div><div class="btn-row"><button class="btn btn-outline" id="compareSubstitution" type="button">Comparar sustitución</button></div><div id="substitutionSuggestions" class="notice">Selecciona un ingrediente para buscar alternativas con existencias.</div><div id="substitutionResult" class="notice">Elige una alternativa para revisar sus diferencias antes de aplicarla.</div></article><article class="module-card"><h3>Menú de emergencia</h3><p>Marca qué alimentos tienes disponibles hoy. NIÚMI no asumirá que el catálogo equivale a tu inventario.</p><div id="emergencyStockChoices" class="form-grid">Cargando catálogo…</div><div class="btn-row"><button class="btn btn-gold" id="buildEmergencyMenu" type="button">Buscar comidas posibles</button></div><div id="emergencyMenuResults" class="list-stack">Marca tus existencias para generar opciones.</div></article><article class="module-card"><h3>Constructor de recetas</h3><p>Calcula los totales sumando ingredientes que ya tengas registrados en tu catálogo. Los resultados dependen de la calidad de los datos capturados.</p><div class="form-grid"><div class="field full"><label for="recipeFoodSelect">Ingrediente del catálogo</label><select id="recipeFoodSelect"><option value="">Selecciona un alimento…</option></select></div><div class="field"><label for="recipeGrams">Cantidad utilizada</label><input id="recipeGrams" type="number" min="0.1" step="any" value="100"></div><div class="field"><label for="recipeUnit">Unidad</label><select id="recipeUnit"><option value="g">Gramos</option><option value="kg">Kilogramos</option><option value="pieza">Pieza</option><option value="taza">Taza</option><option value="cucharada">Cucharada</option><option value="cucharadita">Cucharadita</option><option value="porcion">Porción</option><option value="rebanada">Rebanada</option><option value="hoja">Hoja</option><option value="diente">Diente</option><option value="lata">Lata</option><option value="bolsa">Bolsa</option></select></div><div class="field"><label for="recipeServings">Porciones finales</label><input id="recipeServings" type="number" min="1" step="1" value="2"></div></div><div class="btn-row"><button class="btn btn-outline" id="recipeAddIngredient" type="button">Añadir ingrediente</button></div><div id="recipeIngredientList" class="list-stack"><div class="empty-inline">Aún no agregas ingredientes.</div></div><div class="field"><label for="recipeName">Nombre de la receta</label><input id="recipeName" maxlength="100" placeholder="Ej. Tazón de pollo y arroz"></div><div id="recipeTotals" class="notice">Los totales aparecerán al agregar ingredientes.</div><div class="btn-row"><button class="btn btn-gold" id="recipeSave" type="button">Guardar receta calculada</button></div></article><article class="module-card"><h3>Equivalencias confirmadas por alimento</h3><p>Registra cuánto pesa una pieza, taza, cucharada u otra unidad de un alimento concreto. Usa un peso medido o una etiqueta confiable. NIÚMI solo aplicará la equivalencia al alimento y unidad que confirmes.</p><div class="form-grid"><div class="field"><label for="foodEquivalenceSelect">Alimento</label><select id="foodEquivalenceSelect"><option value="">Selecciona del catálogo…</option></select></div><div class="field"><label for="foodEquivalenceUnit">Unidad</label><select id="foodEquivalenceUnit"><option value="pieza">Pieza</option><option value="taza">Taza</option><option value="cucharada">Cucharada</option><option value="cucharadita">Cucharadita</option><option value="porcion">Porción</option><option value="rebanada">Rebanada</option><option value="hoja">Hoja</option><option value="diente">Diente</option><option value="lata">Lata</option><option value="bolsa">Bolsa</option></select></div><div class="field"><label for="foodEquivalenceGrams">Gramos por unidad</label><input id="foodEquivalenceGrams" type="number" min="0.1" max="100000" step="any" placeholder="Ej. 50"></div><div class="field full"><label><input id="foodEquivalenceConfirm" type="checkbox"> Confirmo que este peso fue medido o verificado para este alimento.</label></div><div class="field full"><label><input id="foodEquivalenceApplyInventory" type="checkbox"> Aplicar también a existencias coincidentes de este alimento (pieza o bolsa/paquete).</label></div></div><div class="btn-row"><button class="btn btn-outline" id="saveFoodEquivalence" type="button">Guardar equivalencia</button></div><div id="foodEquivalenceList" class="list-stack">Cargando equivalencias…</div><p class="medical-note">Estas equivalencias sirven para convertir cantidades de recetas a gramos. No cambian automáticamente las existencias de inventario: allí debes confirmar por separado el contenido de cada pieza o paquete.</p></article><article class="module-card"><h3>Recetas guardadas</h3><div id="recipeCalculator" class="list-stack">Cargando recetas…</div></article>`}

function loadTrainingToday(){
 const profileId=activeProfileId;
 // Lesiones y movilidad está oculto de la navegación; si hay una molestia
 // reciente registrada, su señal vive aquí como aviso breve en la sesión.
 allRecords(profileId).then(records=>{
  if(profileId!==activeProfileId)return;
  const host=$("#trainingInjuryNotice");if(!host)return;
  const cutoff=Date.now()-30*864e5;
  const injury=records.filter(r=>r.kind==="lesiones"&&Date.parse(r.createdAt)>=cutoff)
   .sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  if(!injury)return;
  const area=String(injury.data?.area||"").trim(),intensity=injury.data?.intensity;
  host.textContent="Molestia registrada"+(area?" en "+area:"")+(intensity!==undefined&&intensity!==""?" (intensidad "+intensity+"/10)":"")+" el "+new Date(injury.createdAt).toLocaleDateString("es-MX")+": adapta o evita los ejercicios que la agraven y detente ante dolor agudo.";
  host.hidden=false;
 }).catch(()=>{});
 bindTrainingToday({
  esc,profileId,
  getSetup:()=>getPref("trainingSetup",profileId),
  saveSetup:setup=>setPref("trainingSetup",setup,profileId),
  getRecords:()=>allRecords(profileId),
  toast,
  savePlan:async({session})=>{
   if(profileId!==activeProfileId)throw new Error("El perfil activo cambió; el plan no se guardó en otro perfil.");
   const records=await allRecords(profileId),date=localTrainingDateKey(new Date());
   const existing=records.find(record=>record.kind==="training-session"&&record.id==="training-day-"+profileId+"-"+date);
   const plannedExercises=session.items.map(item=>({exerciseId:item.exercise.id,name:item.exercise.name,pattern:item.exercise.pattern,primaryMuscles:item.exercise.primaryMuscles,equipment:item.exercise.equipment,loadType:item.exercise.loadType,loadLabel:item.exercise.loadLabel,plannedSets:item.prescription.sets,plannedReps:item.prescription.reps?.[0]??null,plannedSeconds:item.prescription.seconds?.[0]??null,plannedLoad:item.suggestion?.loadKg??null,plannedAddedLoad:item.suggestion?.addedLoadKg??null,plannedResistance:item.suggestion?.resistance??null,plannedRir:item.prescription.rir?.[0]??null,status:"planned",sets:[]}));
   const daily=createDailyTrainingSessionRecord({profileId,date,plannedExercises,existing,now:new Date()});
   await saveRecord(daily,profileId);
  },
  saveSession:async({session,exerciseSets})=>{
   if(profileId!==activeProfileId)throw new Error("El perfil activo cambió; la sesión no se guardó en otro perfil.");
   const now=new Date().toISOString();
   const exercises=exerciseSets.map(entry=>{
    const loads=[...new Set(entry.sets.map(set=>set.load).filter(load=>load!=null))];
    return {exerciseId:entry.exerciseId,name:entry.name,sets:entry.sets.length,
     reps:entry.sets.map(set=>set.seconds!=null?set.seconds+"s":set.reps).join(","),load:loads.length===1?loads[0]:null};
   });
   await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),kind:"ejercicio",profileId,
    createdAt:now,updatedAt:now,source:"training-today",
    data:{activity:"Sesión de "+session.label,type:session.goal==="potencia"?"Fuerza":"Fuerza",
     goal:session.goal,level:session.level,focus:session.focus,
     sets:exerciseSets.reduce((sum,entry)=>sum+entry.sets.length,0),
     exercises,exerciseSets,completedExerciseCount:exercises.length,
     notes:"Series marcadas explícitamente como hechas en la sesión de hoy."}},profileId);
   const refreshed=await allRecords(profileId),date=localTrainingDateKey(new Date());
   const existing=refreshed.find(record=>record.kind==="training-session"&&record.id==="training-day-"+profileId+"-"+date);
   const completedPlans=exerciseSets.map(entry=>({exerciseId:entry.exerciseId,name:entry.name,pattern:entry.pattern,status:"completed",sets:entry.sets.map(set=>({...set}))}));
   const daily=createDailyTrainingSessionRecord({profileId,date,plannedExercises:completedPlans,existing,now:new Date()});
   await saveRecord(daily,profileId);
   loadExerciseInsights();loadHistory("ejercicio");
  }
 });
}
async function loadExerciseInsights(){
 const host=$("#exerciseSummary");if(!host)return;
 const records=await allRecords(),summary=buildTrainingProgress({records,profileId:activeProfileId,now:new Date()});
 let trainingSetup={};try{trainingSetup=await getPref("trainingSetup",activeProfileId)||{}}catch{}
 const fmt=value=>value===null?"Sin datos suficientes":Number(value).toLocaleString("es-MX",{maximumFractionDigits:1});
 const volume=summary.week.volume===null?"Sin datos suficientes":fmt(summary.week.volume)+" kg";
 const volumeNote=summary.week.volume===null?"Faltan cargas o repeticiones verificables":summary.week.exercisesWithKnownVolume+" de "+summary.week.exercises+" ejercicios con volumen calculable";
 host.innerHTML=
  '<div class="tile"><span>Sesiones reales · 7 días</span><b>'+summary.week.sessions+'</b></div>'+
  '<div class="tile"><span>Ejercicios registrados · 7 días</span><b>'+summary.week.exercises+'</b></div>'+
  '<div class="tile"><span>Series registradas · 7 días</span><b>'+fmt(summary.week.sets)+'</b><small>'+summary.week.exercisesWithKnownSets+' ejercicios con series conocidas</small></div>'+
  '<div class="tile"><span>Volumen calculable · kg × repeticiones · 7 días</span><b>'+esc(volume)+'</b><small>'+esc(volumeNote)+'</small></div>'+
  '<div class="tile"><span>Sesiones en Agenda</span><b>'+summary.agenda.completed+' realizadas</b><small>'+summary.agenda.scheduled+' pendientes o confirmadas · '+summary.agenda.cancelled+' canceladas</small></div>';
 const dailyHost=$("#trainingDailyHistory");
 if(dailyHost){
  const days=(summary.dailySessions||[]).slice(0,14);
  dailyHost.innerHTML=days.length?'<h4>Sesiones registradas</h4>'+days.map(day=>'<article class="list-item"><div><b>'+esc(new Date(day.date+"T12:00:00").toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"long"}))+'</b><small>'+day.exerciseCount+' ejercicios · '+day.completedSetCount+' series · '+day.sourceCount+' registro(s)</small><p>'+day.exercises.map(item=>esc(item.name)).join(" · ")+'</p></div></article>').join(""):'<p class="muted">Todavía no hay sesiones registradas.</p>';
 }
 host.insertAdjacentHTML("beforeend",muscleMapVisualMarkup(records,activeProfileId,new Date(),trainingSetup));
 const routine=$("#exerciseRoutineAdherence");
 if(routine)routine.innerHTML='<b>'+summary.agenda.completed+' de '+(summary.agenda.completed+summary.agenda.scheduled)+' sesiones activas realizadas</b><small>'+summary.agenda.linked+' sesiones tienen una rutina estructurada vinculada. Las canceladas se excluyen del cumplimiento.</small>';
}
async function loadExerciseRecoveryInsights(){
 const host=$("#exerciseRecoveryInsights");if(!host)return;
 const records=await allRecords(),insights=buildTrainingRecoveryInsights({records,profileId:activeProfileId,now:new Date(),windowDays:90});
 const latest=insights.recovery.latest,sleep=insights.recovery.latestSleep;
 const metric=(value,unit="")=>value===null?"Sin registro":esc(value)+unit;
 const labels={fatigue:"Fatiga alta",soreness:"Dolor muscular alto",stress:"Estrés alto",recovery:"Recuperación percibida baja",sleep:"Sueño menor de 6 h"};
 const repeated=insights.repeatedSignals.map(key=>labels[key]||key);
 const recoveryLine=latest?"Último registro de recuperación ("+new Date(latest.date).toLocaleString("es-MX")+"): fatiga "+metric(latest.fatigue)+"/10 · dolor muscular "+metric(latest.soreness)+"/10 · estrés "+metric(latest.stress)+"/10 · recuperación "+metric(latest.recovery)+"/5.":"No hay un registro de recuperación dentro de las últimas 36 horas.";
 const sleepLine=sleep?"Último sueño ("+new Date(sleep.date).toLocaleString("es-MX")+"): "+metric(sleep.hours," h")+" · calidad "+metric(sleep.quality)+"/5.":"No hay un registro de sueño dentro de las últimas 36 horas.";
 let status=insights.status==="repeated_signals"?"Señales repetidas: "+repeated.map(esc).join(", "):insights.status==="single_recent_signal"?"Señal aislada reciente.":insights.status==="no_recovery_data"?"Sin datos de recuperación.":"Sin señales desfavorables repetidas.";
  const historyMarkup='<section class="recovery-history" data-window="28"><div class="recovery-trend-heading"><b>Evolución de recuperación</b><small>Promedios por periodo · perfil activo</small></div><div class="recovery-history-filters" role="group" aria-label="Periodo de evolución"><button type="button" data-recovery-window="7" aria-pressed="false">7 días</button><button type="button" data-recovery-window="28" aria-pressed="true" class="active">28 días</button><button type="button" data-recovery-window="90" aria-pressed="false">90 días</button></div><div class="recovery-history-metrics">'+Object.entries(insights.historyByWindow[28]).map(([key,periods])=>{const trend=insights.weeklyTrends[key],bounds={fatigue:[1,10],soreness:[1,10],stress:[1,10],recovery:[1,5],sleepHours:[0,24],sleepQuality:[1,5]}[key],range=bounds[1]-bounds[0];return '<article class="recovery-history-metric" data-recovery-metric="'+key+'"><b>'+esc(trend.label)+' · '+trend.unit+'</b><div class="recovery-history-bars" role="img" aria-label="Gráfica de '+esc(trend.label)+' en los últimos 28 días">'+periods.map(period=>{const height=period.average===null?0:Math.max(4,Math.round((period.average-bounds[0])/range*100));return '<div class="recovery-history-bar-slot" title="'+esc(period.label)+': '+(period.average===null?'sin datos':period.average+trend.unit+', '+period.count+' registros')+'"><span class="recovery-history-bar" style="height:'+height+'%" data-empty="'+(period.average===null)+'"></span><small>'+esc(period.label)+'</small></div>';}).join('')+'</div><div class="recovery-history-values">'+periods.map(period=>'<span>'+esc(period.label)+': <b>'+(period.average===null?'—':period.average+trend.unit)+'</b> · '+period.count+' dato(s)</span>').join('')+'</div></article>';}).join('')+'</div><p class="recovery-trend-note">Cada punto resume solo mediciones existentes. Los periodos vacíos no se interpolan ni se convierten en cero. Las gráficas describen registros; no diagnostican.</p></section>';
  const renderRecoveryWindow=windowDays=>{const section=host.querySelector(".recovery-history");if(!section)return;const source=insights.historyByWindow[windowDays];section.dataset.window=String(windowDays);section.querySelectorAll("[data-recovery-window]").forEach(button=>{const active=Number(button.dataset.recoveryWindow)===windowDays;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));});section.querySelectorAll("[data-recovery-metric]").forEach(card=>{const key=card.dataset.recoveryMetric,trend=insights.weeklyTrends[key],periods=source[key],bounds={fatigue:[1,10],soreness:[1,10],stress:[1,10],recovery:[1,5],sleepHours:[0,24],sleepQuality:[1,5]}[key],range=bounds[1]-bounds[0],bars=card.querySelector(".recovery-history-bars"),values=card.querySelector(".recovery-history-values");bars.setAttribute("aria-label","Gráfica de "+trend.label+" en los últimos "+windowDays+" días");bars.innerHTML=periods.map(period=>{const height=period.average===null?0:Math.max(4,Math.round((period.average-bounds[0])/range*100));return '<div class="recovery-history-bar-slot" title="'+esc(period.label)+': '+(period.average===null?'sin datos':period.average+trend.unit+', '+period.count+' registros')+'"><span class="recovery-history-bar" style="height:'+height+'%" data-empty="'+(period.average===null)+'"></span><small>'+esc(period.label)+'</small></div>';}).join("");values.innerHTML=periods.map(period=>'<span>'+esc(period.label)+': <b>'+(period.average===null?'—':period.average+trend.unit)+'</b> · '+period.count+' dato(s)</span>').join("");});};
 host.innerHTML='<div class="module-tiles"><div class="tile"><span>Sesiones reales · 7 días</span><b>'+insights.training.sessions7d+'</b></div><div class="tile"><span>Sesiones reales · 28 días</span><b>'+insights.training.sessions28d+'</b></div><div class="tile"><span>Registros recuperación · 28 días</span><b>'+insights.recovery.entries28d+'</b></div><div class="tile"><span>Registros sueño · 28 días</span><b>'+insights.recovery.sleepEntries28d+'</b></div></div><div class="notice"><b>'+esc(status)+'</b><p>'+esc(insights.message)+'</p><p>'+recoveryLine+'</p><p>'+sleepLine+'</p><small>'+insights.context.trainingSessionsNearRecoveryEntries+' sesiones reales tienen un registro de sueño/recuperación a 24 h. '+esc(insights.context.description)+'</small></div><small class="muted">'+esc(insights.note)+'</small>';
 host.insertAdjacentHTML("beforeend",scientificWhyMarkup(["training-frequency","training-hypertrophy-volume","training-effort-rir","sleep-duration"],esc));
  host.insertAdjacentHTML("beforeend",historyMarkup);
}
async function loadExerciseTrend(){
 const host=$("#exerciseTrend");if(!host)return;
 const name=$("#exerciseTrendName")?.value.trim()||"";
 if(!name){host.innerHTML='<p>Escribe el nombre de un ejercicio para revisar su historial.</p>';return;}
 const records=await allRecords(),trend=buildTrainingProgress({records,profileId:activeProfileId,now:new Date(),exerciseName:name,windowDays:90});
 if(!trend.history.length){host.innerHTML='<p>No hay registros reales de <b>'+esc(name)+'</b> en este perfil y periodo.</p><p class="muted">Comprueba el nombre o amplía el periodo. No se incluyen ejercicios solamente planificados.</p>';return;}
 let comparison;
 if(trend.comparison.status==="comparable"){
  const change=trend.comparison.change,changeText=(change>0?"+":"")+change.toLocaleString("es-MX",{maximumFractionDigits:2});
  const pct=trend.comparison.changePercent===null?"":" ("+(trend.comparison.changePercent>0?"+":"")+trend.comparison.changePercent.toFixed(1)+"%)";
  comparison='<div class="notice">Última carga: <b>'+esc(trend.comparison.latest.load)+' kg</b> · anterior: '+esc(trend.comparison.previous.load)+' kg · cambio: <b>'+esc(changeText)+' kg</b>'+pct+'. Esquema de repeticiones coincidente ('+esc(trend.comparison.latest.reps||"no especificado")+').</div>';
 }else if(trend.comparison.status==="different_rep_scheme"){
  comparison='<div class="notice">Última carga registrada: '+esc(trend.comparison.latest.load)+' kg. No se compara con la sesión anterior porque el esquema de repeticiones fue distinto.</div>';
 }else comparison='<div class="notice">Aún no hay dos cargas registradas comparables para calcular un cambio.</div>';
 const rows=trend.history.slice().reverse().map(item=>{
  const date=new Date(item.date).toLocaleDateString("es-MX");
  const load=item.load===null?"No registrada":esc(item.load)+" kg";
  const sets=item.sets===null?"No registradas":esc(item.sets);
  const reps=item.reps===null?"No registradas":esc(item.reps);
  const volume=item.volume===null?"No calculable":esc(item.volume.toLocaleString("es-MX",{maximumFractionDigits:1}))+" kg";
  return '<div class="list-item"><div class="record-copy"><b>'+date+'</b><small>Carga: '+load+' · Series: '+sets+' · Repeticiones: '+reps+'</small><small>Volumen: '+volume+'</small></div></div>';
 }).join("");
 host.innerHTML=
  '<div class="module-tiles"><div class="tile"><span>Mejor carga registrada</span><b>'+(trend.bestLoad===null?"Sin dato":esc(trend.bestLoad)+" kg")+'</b></div><div class="tile"><span>Sesiones con este ejercicio</span><b>'+trend.history.length+'</b></div></div>'+
  comparison+'<h4>Historial de ejecución</h4><div class="list-stack">'+rows+'</div><small class="muted">'+esc(trend.note)+'</small>';
}

function exerciseInsights(historyForm=""){return `
<section class="training-hub" aria-label="Entrenar">
  <header class="training-home">
    <div class="training-home-heading"><p class="eyebrow">NIÚMI · CENTRO DE ENTRENAMIENTO</p><h2>ENTRENAR</h2><p>Elige cómo quieres entrenar hoy.</p></div>
    <div class="training-launch-grid">
      <a class="training-launch-card" href="#trainingRoutineBuilder"><span class="training-launch-icon" aria-hidden="true">✧</span><strong>Genera una rutina</strong><span>Rutinas personalizadas mediante Perfil y Evaluación.</span></a>
      <a class="training-launch-card" href="#trainingToday"><span class="training-launch-icon" aria-hidden="true">♧</span><strong>Entrenamiento libre</strong><span>Elige ejercicios y construye una sesión manualmente.</span></a>
      <a class="training-launch-card" href="#" data-page="rutinas"><span class="training-launch-icon" aria-hidden="true">▦</span><strong>Mis rutinas</strong><span>Consulta, repite y modifica tus rutinas guardadas.</span></a>
      <a class="training-launch-card" href="#trainingProgress"><span class="training-launch-icon" aria-hidden="true">↗</span><strong>Progreso</strong><span>Historial, cargas, volumen y evolución.</span></a>
    </div>
  </header>
  <nav class="training-hub-nav" aria-label="Apartados de ejercicio">
    <a href="#trainingToday">Sesión de hoy</a><a href="#trainingRoutineBuilder">Generar rutina</a><a href="#trainingProgress">Progreso</a><a href="#trainingRecovery">Recuperación</a><a href="#trainingHistory">Historial</a>
  </nav>
  <details class="module-card training-hub-section training-hub-primary" id="trainingTodayDisclosure">
    <summary><span><b>Sesión de hoy</b><small>Abre para consultar y registrar tu entrenamiento de hoy.</small></span><span class="training-hub-chevron" aria-hidden="true">⌄</span></summary>
    <div class="training-hub-content">
      <section id="trainingToday" class="training-hub-primary-content">
        ${trainingTodayMarkup(esc).replace('id="trainingToday"','id="trainingTodayCard"')}
      </section>
    </div>
  </details>
      <section class="training-manual-add" aria-labelledby="trainingManualAddTitle">
      <h4 id="trainingManualAddTitle">Agregar ejercicio manualmente</h4>
      <p class="muted">Busca en el catálogo y añade el ejercicio a esta sesión.</p>
      <div class="field training-filter-field"><label for="trainingMuscleFilter">Grupo muscular o articulación</label>
        <select id="trainingMuscleFilter" class="training-filter-native"><option value="">Todas las categorías (excepto cardio)</option></select>
      </div>
      <div class="field"><label for="trainingExercisePicker">Ejercicio del catálogo</label>
        <select id="trainingExercisePicker"><option value="">Selecciona un ejercicio</option></select>
      </div>
      <div id="trainingManualPrescription" class="form-grid" aria-live="polite">
        <label class="field"><span>Series</span><input id="trainingManualSets" type="number" min="1" max="30" step="1" value="3" inputmode="numeric"></label>
        <label class="field"><span>Repeticiones</span><input id="trainingManualReps" type="number" min="1" max="1000" step="1" value="10" inputmode="numeric"></label>
      </div>
      <p class="muted" id="trainingManualLoadHint">Selecciona un ejercicio para configurar su carga.</p>
      <button class="btn btn-outline" id="trainingAddExercise" type="button" disabled>＋ Agregar a la sesión</button>
      <p class="muted" id="trainingAddExerciseStatus" role="status" aria-live="polite"></p>
    </section>

  <details class="module-card training-hub-section" id="trainingRoutineBuilder">
    <summary><span><b>Genera una rutina</b><small>Rutina personalizada según Perfil y Evaluación, equipo y tiempo disponible.</small></span><span class="training-hub-chevron" aria-hidden="true">⌄</span></summary>
    <div class="training-hub-content">
      <div class="form-grid"><div class="field"><label for="routineEquipment">Equipo disponible</label><select id="routineEquipment"><option value="none">Peso corporal / sin equipo</option><option value="bands">Bandas elásticas</option><option value="dumbbells">Mancuernas y kettlebell</option><option value="gym">Gimnasio completo (máquinas, poleas, barras y accesorios)</option></select></div>
      <div class="field"><label for="routineMinutes">Tiempo disponible</label><select id="routineMinutes"><option>30</option><option>45</option><option>60</option><option selected>90</option><option>120</option></select></div>
      <div class="field"><label for="routineExperience">Experiencia</label><select id="routineExperience"><option value="beginner">Principiante</option><option value="intermediate">Intermedio</option><option value="advanced">Avanzado</option></select></div></div>
      <div class="btn-row"><button class="btn btn-gold" id="generateRoutineDraft" type="button">Crear rutina</button></div><div id="routineDraftOutput" class="notice">Elige tu equipo y el tiempo que tienes.</div>
    </div>
  </details>
  <details class="module-card training-hub-section" id="trainingProgress">
    <summary><span><b>Progreso</b><small>Sesiones, series, volumen, evolución de cargas y mapa muscular.</small></span><span class="training-hub-chevron" aria-hidden="true">⌄</span></summary>
    <div class="training-hub-content">
      <p>Solo se muestran resultados derivados de entrenamientos registrados.</p>
      <div id="exerciseSummary" class="module-tiles"><div class="tile"><span>Sesiones</span><b>Calculando…</b></div></div>
      <div id="trainingDailyHistory" class="training-daily-history" aria-live="polite"><p class="muted">Cargando sesiones registradas…</p></div>
      <div id="exerciseRoutineAdherence" class="notice"></div>
      <div class="field"><label for="exerciseTrendName">Ejercicio para revisar progresión de carga</label><input id="exerciseTrendName" placeholder="Ej. sentadilla, press, remo"></div>
      <div class="btn-row"><button class="btn btn-outline" id="showExerciseTrend" type="button">Ver evolución</button></div>
      <div id="exerciseTrend" class="trend-panel" data-advanced-only>Escribe el nombre de un ejercicio que hayas registrado y usa el mismo nombre en tus sesiones.</div>
      <p class="medical-note">El resumen describe tus registros; no prescribe cargas ni sustituye una valoración profesional.</p>
    </div>
  </details>
  <details class="module-card training-hub-section" id="trainingRecovery">
    <summary><span><b>Recuperación</b><small>Contexto de sueño, fatiga y recuperación reciente.</small></span><span class="training-hub-chevron" aria-hidden="true">⌄</span></summary>
    <div class="training-hub-content"><p>Describe coincidencias temporales; no diagnostica ni aumenta cargas automáticamente.</p><div id="exerciseRecoveryInsights" class="notice">Calculando contexto de recuperación…</div></div>
  </details>
  <details class="module-card training-hub-section" id="trainingHistory">
    <summary><span><b>Historial y registros</b><small>Consulta y registra entrenamientos anteriores.</small></span><span class="training-hub-chevron" aria-hidden="true">⌄</span></summary>
    <div class="training-hub-content"><p>Registra aquí una actividad que ya realizaste. El formulario conserva el guardado y la validación habituales.</p>${historyForm}</div>
  </details>
</section>`}
function trainingSectionPage(key){
 const sectionIds={trainingTodayPage:"#trainingTodayDisclosure",trainingRoutinePage:"#trainingRoutineBuilder",trainingProgressPage:"#trainingProgress",trainingRecoveryPage:"#trainingRecovery",trainingHistoryPage:"#trainingHistory"};
 const root=document.createElement("div");root.innerHTML=exerciseInsights("");
 const section=root.querySelector(sectionIds[key]);if(!section)return '<article class="module-card"><p>No se pudo cargar esta sección de entrenamiento.</p></article>';
 section.classList.add("training-section-page");
 return section.outerHTML;
}
function trainingCustomSessionPage(){
 const root=document.createElement("div");root.innerHTML=exerciseInsights("");
 const manual=root.querySelector(".training-manual-add");
 if(!manual)return '<article class="module-card"><p>No se pudo cargar el selector de ejercicios.</p></article>';
 manual.querySelector("#trainingManualAddTitle")?.remove();
 manual.classList.add("training-section-page");
 return '<div class="page-head"><div><p class="eyebrow">NIÚMI · ENTRENAMIENTO</p><h2>Sesión personalizada</h2><p>Selecciona ejercicios del catálogo y configura tu sesión.</p></div><span class="pill">CUENTA PERSONAL</span></div>'+manual.outerHTML+'<div class="training-custom-session-engine" hidden aria-hidden="true">'+trainingTodayMarkup(esc)+'</div>';
}
function bindHydrationSweeteningFields(form){
 if(!form)return;
 const sweetening=form.elements.namedItem("sweetening"),amount=form.elements.namedItem("sweetenerGrams");
 if(!sweetening||!amount)return;
 const field=amount.closest(".field"),label=field?.querySelector("label");
 let hint=field?.querySelector(".hydration-sweetening-hint");
 if(field&&!hint){hint=document.createElement("small");hint.className="hydration-sweetening-hint field-hint";field.append(hint);}
 const sync=()=>{
  const mode=sweetening.value,usesSweetener=["Con azúcar","Con miel","Con edulcorante"].includes(mode);
  if(field)field.hidden=!usesSweetener;
  if(label)label.textContent=mode==="Con azúcar"?"Cantidad de azúcar (g, opcional)":mode==="Con miel"?"Cantidad de miel (g, opcional)":mode==="Con edulcorante"?"Cantidad de edulcorante (g, opcional)":"Cantidad de endulzante (g, opcional)";
  if(hint)hint.textContent=mode==="Con azúcar"?"Si indicas los gramos, NIÚMI estima 4 kcal por gramo de azúcar.":mode==="Con miel"?"La cantidad queda registrada; no se estiman calorías sin una ficha nutricional verificada.":mode==="Con edulcorante"?"No se asignan calorías automáticamente: depende del producto y su composición.":"";
  if(!usesSweetener)amount.value="";
 };
 if(!sweetening.dataset.hydrationBound){sweetening.addEventListener("change",sync);sweetening.dataset.hydrationBound="1";}
 sync();
}
function hydrationTools(){return `<article class="module-card"><h3>Meta personal de hidratación</h3><p>NIÚMI no asigna una cantidad universal. Si tienes restricción de líquidos o una condición renal, cardiaca o hepática, sigue la indicación de tu profesional.</p><div id="hydrationAssessmentStatus" class="notice">Consultando tu evaluación personal…</div><div class="field"><label for="waterGoal">Tu referencia diaria (ml, opcional)</label><input id="waterGoal" type="number" min="1" max="10000" step="50" placeholder="Sin meta configurada"></div><div class="btn-row"><button class="btn btn-gold" id="saveWaterGoal" type="button">Guardar mi referencia</button></div><div id="waterTodaySummary" class="notice">Cargando consumo de hoy…</div><small>Una referencia manual no equivale a una prescripción. El consumo total de agua también incluye alimentos y otras bebidas.</small></article>`}
async function loadHydrationTools(){const profileId=activeProfileId,stored=await getPref("waterGoal",profileId);if(profileId!==activeProfileId)return;const goal=Number(stored)||0,e=$("#waterGoal");if(e)e.value=goal||"";const config=await getPref("personalizationConfig",profileId);if(profileId!==activeProfileId)return;const assessment=config?.confirmed===true?config.evaluation:null,info=$("#hydrationAssessmentStatus");if(info){const h=assessment?.hydration;info.textContent=h?.status==="restricted"?h.reason:h?.reason||"Completa y confirma la evaluación personal para revisar si existen factores que requieran precaución. No se calculará una meta automática sin datos suficientes.";}const records=await allRecords(profileId);if(profileId!==activeProfileId)return;const summary=summarizeHydrationRecords(records,{profileId,now:new Date()}),el=$("#waterTodaySummary");if(el){const total=summary.totalMl.toLocaleString("es-MX"),goalText=goal?" de "+goal.toLocaleString("es-MX")+" ml ("+Math.min(100,Math.round(summary.totalMl/goal*100))+"%)":"";const breakdown=summary.byDrink.filter(item=>item.amountMl>0).map(item=>esc(item.drink)+": "+item.amountMl.toLocaleString("es-MX")+" ml").join(" · ");const pendingNote=(summary.unestimatedCount?"<br><small>"+summary.unestimatedCount+" bebida(s) endulzada(s) sin estimación nutricional confirmada (pendiente, no cero).</small>":"")+(summary.invalidAmountCount?"<br><small>"+summary.invalidAmountCount+" registro(s) sin cantidad válida en ml; no se contaron como 0 ml completos.</small>":"");const estimate=summary.estimatedCount?"<br><small>Azúcar declarada: "+summary.estimatedSugarGrams.toLocaleString("es-MX")+" g · "+summary.estimatedCalories.toLocaleString("es-MX")+" kcal estimadas (ya incluidas en Nutrición).</small>":"";el.innerHTML="Hoy llevas <b>"+total+" ml</b>"+goalText+"."+ (breakdown?"<br><small>"+breakdown+"</small>":"") + estimate + pendingNote + (summary.count?"<br><small>"+summary.count+" registros de bebidas.</small>":"");}const btn=$("#saveWaterGoal");if(btn)btn.onclick=async()=>{if(profileId!==activeProfileId){toast("El perfil cambió. Vuelve a abrir Hidratación antes de guardar.");return;}const n=Number($("#waterGoal").value);if(!Number.isFinite(n)||n<1||n>10000){toast("Usa una referencia entre 1 y 10,000 ml.");return}await setPref("waterGoal",n,profileId);if(profileId!==activeProfileId)return;toast("Referencia personal guardada.");await loadHydrationTools();}}

async function loadRecipeHints(){
 const host=$("#recipeCalculator");if(!host)return;
 const recipes=(await allRecords()).filter(r=>r.kind==="recetas"&&Number(r.data?.servings)>0).sort((a,b)=>String(b.updatedAt||b.createdAt||"").localeCompare(String(a.updatedAt||a.createdAt||"")));
 if(!recipes.length){host.innerHTML='<div class="empty-inline">Aún no hay recetas guardadas. Cuando guardes una receta calculada, aparecerá aquí.</div>';return}
 const number=(value,digits=1)=>Number.isFinite(Number(value))?Number(value).toFixed(digits):"—";
 const mealOptions='<option>Desayuno</option><option>Colación</option><option>Comida</option><option>Cena</option>';
 host.innerHTML=recipes.map((record,index)=>{
  const data=record.data||{},servings=Math.max(1,Number(data.servings)||1),ingredients=Array.isArray(data.ingredients)?data.ingredients:[];
  const macro=(key,label,unit)=>data[key]===null||data[key]===undefined||data[key]===""?'<span class="recipe-metric"><small>'+label+'</small><b>Sin dato</b></span>':'<span class="recipe-metric"><small>'+label+'</small><b>'+number(Number(data[key])/servings,key==="calories"?0:1)+' '+unit+'</b></span>';
  const cost=data.cost===null||data.cost===undefined||data.cost===""?'<span class="recipe-metric"><small>Costo / porción</small><b>Sin dato</b></span>':'<span class="recipe-metric"><small>Costo / porción</small><b>$'+number(Number(data.cost)/servings,2)+' MXN</b></span>';
  const ingredientList=ingredients.length?'<ul class="recipe-ingredient-list">'+ingredients.map(item=>'<li><span>'+esc(item.name||"Ingrediente")+'</span><b>'+esc(item.quantityLabel||((item.grams||"")+" g"))+'</b></li>').join("")+'</ul>':'<p class="recipe-no-data">Esta receta no tiene ingredientes detallados guardados.</p>';
  const details='<details class="recipe-details"><summary>Ver ingredientes y cantidades <span>'+ingredients.length+'</span></summary>'+ingredientList+'</details>';
  return '<article class="recipe-library-card" data-saved-recipe="'+esc(record.id)+'"><div class="recipe-library-top"><span class="recipe-library-index">RECETA '+String(recipes.length-index).padStart(2,"0")+'</span><span class="recipe-serving-tag">'+servings+' porciones en receta</span></div><h4>'+esc(data.name||"Receta sin nombre")+'</h4><div class="recipe-metrics-grid">'+macro("calories","Energía","kcal")+macro("protein","Proteína","g")+macro("carbs","Carbohidratos","g")+macro("fat","Grasas","g")+cost+'</div>'+details+'<div class="recipe-quick-actions"><label>Tiempo de comida<select data-recipe-meal>'+mealOptions+'</select></label><label>Porciones<input data-recipe-servings type="number" min="1" max="100" step="1" value="1"></label><div class="recipe-action-buttons"><button class="btn btn-gold" type="button" data-recipe-record>Registrar consumo</button><button class="btn btn-outline" type="button" data-recipe-plan>Añadir al menú semanal</button></div></div></article>';
 }).join("");
 host.onclick=async event=>{
  const button=event.target.closest("[data-recipe-record],[data-recipe-plan]");if(!button)return;
  const card=button.closest("[data-saved-recipe]"),recipe=recipes.find(item=>item.id===card?.dataset.savedRecipe);if(!recipe)return;
  const data=recipe.data||{},portionCount=Math.max(1,Math.min(100,Number(card.querySelector("[data-recipe-servings]")?.value)||1)),meal=card.querySelector("[data-recipe-meal]")?.value||"Comida",baseServings=Math.max(1,Number(data.servings)||1),now=new Date(),timestamp=now.toISOString(),id=crypto.randomUUID?crypto.randomUUID():String(Date.now());
  const perServing={};for(const key of ["calories","protein","carbs","fat","cost"]){const value=data[key];if(value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value)))perServing[key]=Number(value)/baseServings*portionCount;}
  if(button.hasAttribute("data-recipe-record")){
   const nutrition={food:data.name||"Receta guardada",meal,portion:portionCount+" porción(es)",preparation:"Receta guardada en NIÚMI",time:now.toTimeString().slice(0,5),notes:"Registro creado desde la biblioteca de recetas. Los nutrientes se copiaron de los valores guardados y se escalaron según las porciones seleccionadas.",...Object.fromEntries(Object.entries(perServing).filter(([key])=>key!=="cost").map(([key,value])=>[key,String(Number(value.toFixed(2)))]))};
   if(perServing.cost!==undefined)nutrition.cost=String(Number(perServing.cost.toFixed(2)));
   await saveRecord({id,kind:"nutricion",data:nutrition,createdAt:timestamp,updatedAt:timestamp,source:"saved-recipe"});
   toast("Consumo registrado con "+portionCount+" porción(es).");refreshDashboard();loadHistory("nutricion");return;
  }
  const monday=new Date(now);monday.setHours(0,0,0,0);monday.setDate(monday.getDate()-((monday.getDay()+6)%7));
  const day=now.toLocaleDateString("es-MX",{weekday:"long"}),dayLabel=day.charAt(0).toLocaleUpperCase("es-MX")+day.slice(1);
  const weekOf=localDateKey(monday),current=await allRecords();
  const candidate={kind:"plansemanal",profileId:activeProfileId,data:{
   day:dayLabel,meal,dish:data.name||"Receta guardada",recipeId:recipe.id,
   recipeSnapshot:{...data,ingredients:ingredients.map(item=>({...item}))},
   servings:portionCount,weekOf,
   nutritionSnapshot:buildPlannedNutritionSnapshot(recipe,portionCount),
   ingredients:ingredients.map(item=>({...item}))
  }};
  const filtered=filterDuplicateWeeklyPlans(current,[candidate],activeProfileId);
  if(!filtered.accepted.length){toast("Esta receta ya está agregada en ese día y comida de la semana.");return;}
  await saveRecord({id, ...candidate,createdAt:timestamp,updatedAt:timestamp,source:"saved-recipe"});
  toast("Receta añadida al menú de esta semana. El inventario permanece intacto.");loadHistory("plansemanal");
 };
}
function devicesPanel(){return `<article class="module-card"><h3>Apple Salud y Xiaomi Mi Fitness</h3><p>NIÚMI puede incorporar datos exportados desde Apple Salud. La sincronización directa y continua requiere una app iOS nativa con HealthKit; esta versión web no puede leer HealthKit directamente.</p><div class="notice"><b>Conexión recomendada: Smart Band → Mi Fitness → Apple Salud → NIÚMI</b><ol><li>En Mi Fitness abre Perfil → Datos de terceros → Salud y activa las categorías que quieras compartir.</li><li>En iPhone abre Salud → tu perfil → Apps y servicios → Mi Fitness y permite las categorías deseadas.</li><li>Sincroniza la Smart Band desde Mi Fitness y comprueba que los datos aparezcan en Apple Salud.</li><li>En Apple Salud exporta todos tus datos. Descomprime el ZIP en Archivos y selecciona el archivo <code>export.xml</code> aquí abajo.</li></ol></div><div class="field"><label for="appleHealthFile">Exportación de Apple Salud (export.xml)</label><input id="appleHealthFile" type="file" accept=".xml,text/xml,application/xml"></div><div id="appleHealthPreview" class="notice" aria-live="polite">Todavía no has seleccionado una exportación.</div><div class="btn-row"><button class="btn btn-gold" id="appleHealthImport" disabled>Importar datos seleccionados</button></div><p class="field-hint">Importa actividad diaria (pasos, distancia y energía), frecuencia cardiaca, peso, estatura, grasa corporal, sueño y entrenamientos cuando estén presentes. Los datos se adaptan a los módulos correspondientes y se guardan en el perfil activo de este dispositivo. La importación no es automática y no incluye todos los tipos de Salud.</p></article><article class="module-card"><h3>Dispositivos vinculados</h3><p>Consulta los navegadores que han iniciado sesión y elimina registros antiguos de esta lista. <b>Quitar un registro no cierra ni revoca la sesión Firebase de ese dispositivo.</b></p><div class="btn-row"><button class="btn btn-outline" id="refreshDevices">Actualizar lista</button></div><div id="deviceList" class="list-stack">Cargando dispositivos…</div></article>`}
async function loadDevices(){const el=$("#deviceList");if(!el)return;if(!currentUser){el.innerHTML='<div class="empty-inline">Inicia sesión para consultar tus dispositivos.</div>';return}try{const snap=await getDocs(collection(cloud,"users",currentUser.uid,"devices"));el.innerHTML=snap.empty?'<div class="empty-inline">No hay dispositivos registrados.</div>':snap.docs.map(d=>{const x=d.data();return `<div class="list-item"><div class="record-copy"><b>${esc(x.label||"Dispositivo")}${x.id===deviceId()?" · Este dispositivo":""}</b><small>${esc(x.platform||"")} · Último acceso: ${x.lastSeen&&Number.isFinite(new Date(x.lastSeen).getTime())?new Date(x.lastSeen).toLocaleString("es-MX"):"Sin fecha"}</small></div><button class="mini-btn danger" data-remove-device="${esc(d.id)}">Quitar registro</button></div>`}).join("")}catch(e){el.innerHTML='<div class="notice warn">No se pudo consultar la lista. Verifica las reglas de Firestore.</div>'}}
async function removeDeviceRegistry(id){if(!currentUser||!id)return;if(id===deviceId()){toast("No puedes quitar el registro del dispositivo que está usando esta sesión.");return}if(!confirm("¿Quitar este registro de la lista? Esto NO revoca la sesión ni desconecta remotamente ese dispositivo."))return;await deleteDoc(doc(cloud,"users",currentUser.uid,"devices",id));await loadDevices();toast("Registro del dispositivo eliminado.")}

function genericPage(key){return `<div class="page-head"><div><p class="eyebrow">MÓDULO NIÚMI</p><h2>${esc(labels[key]||key)}</h2><p>Herramientas previstas para el desarrollo progresivo de NIÚMI.</p></div></div><div class="module-tiles">${Object.keys(labels).filter(k=>k!=="inicio"&&k!==key).slice(0,9).map(k=>`<button class="tile" data-page="${k}"><span>✧</span><b>${esc(labels[k])}</b><small>Explorar módulo</small></button>`).join("")}</div>`}
function fitoPanel(){return `<div class="notice warn">Fito usa el motor local si no hay Worker conectado. Para Fito IA remoto, la app identifica el perfil explícitamente. En esta versión solo se autoriza el perfil propietario; los perfiles familiares no se confunden con la cuenta Firebase y permanecen en modo local. No sustituye a profesionales.</div><article class="module-card"><h3>¿En qué te ayudo hoy?</h3><p class="muted">Fito puede relacionar tus registros personales de nutrición, actividad, sueño, hidratación y progreso, y mantener continuidad entre conversaciones.</p><div class="module-tiles fito-roles"><button class="tile" type="button" data-fito-prompt="Actúa como mi orientador: revisa mis registros de hoy y dime qué acción razonable puedo hacer ahora. No cambies mis metas."><span>ORIENTADOR</span><b>Qué conviene hacer</b></button><button class="tile" type="button" data-fito-prompt="Actúa como planificador: organiza comidas y actividad para los próximos días usando mis registros, preferencias e inventario disponible. No inventes precios ni nutrientes."><span>PLANIFICADOR</span><b>Organizar mi semana</b></button><button class="tile" type="button" data-fito-prompt="Actúa como analista: interpreta mis tendencias de nutrición, actividad, sueño y progreso, separando datos reales de datos faltantes."><span>ANALISTA</span><b>Entender mis tendencias</b></button><button class="tile" type="button" data-fito-prompt="Actúa como acompañante: ayúdame a retomar mis hábitos sin regaños, presión ni motivación artificial."><span>ACOMPAÑANTE</span><b>Recuperar constancia</b></button></div><div class="btn-row fito-prompts"><button class="btn btn-outline" type="button" data-fito-prompt="Resume mi semana">Resumen semanal</button><button class="btn btn-outline" type="button" data-fito-prompt="¿Cómo voy con mi hidratación?">Hidratación</button><button class="btn btn-outline" type="button" data-fito-prompt="Revisa mi entrenamiento">Entrenamiento</button></div><div class="chat-box" id="chatBox" aria-live="polite"><div class="bubble">Hola, soy Fito. Puedo ayudarte a interpretar tus registros y organizar próximos pasos. ¿Qué te gustaría revisar?</div></div><p class="field-hint" id="fitoChatStatus" aria-live="polite">Conversación privada del perfil activo.</p><form id="chatForm" class="chat-compose"><input class="chat-input" id="chatText" placeholder="Escribe tu pregunta…" maxlength="1000" autocomplete="off"><button class="btn btn-gold" id="fitoSend">Enviar</button></form></article><article class="module-card"><h3>Memoria de Fito</h3><p class="muted">Esta memoria pertenece al perfil activo. Guarda objetivos, preferencias, hábitos, dificultades y acuerdos que quieras que Fito tenga presentes. Revísala y aprueba tú cada cambio.</p><div class="field"><label for="fitoMemory">Notas importantes para Fito</label><textarea id="fitoMemory" rows="5" maxlength="5000" placeholder="Ej. Mi objetivo es mejorar hábitos; prefiero recomendaciones prácticas y comidas mexicanas…"></textarea></div><div class="btn-row"><button class="btn btn-outline" id="fitoSaveMemory" type="button">Guardar memoria personal</button><button class="btn btn-outline" id="fitoClearMemory" type="button">Borrar memoria</button></div><p class="field-hint" id="fitoMemoryStatus">La memoria estructurada se combina con tus conversaciones anteriores.</p></article><article class="module-card"><h3>Conectar Fito IA</h3><p class="muted">Pega la URL HTTPS de tu Worker de Cloudflare. Sin endpoint configurado, Fito continúa usando el motor local. No introduzcas claves API aquí.</p><div class="field"><label for="fitoEndpoint">URL del servicio Fito</label><input id="fitoEndpoint" type="url" placeholder="https://niumi-fito2.tucuenta.workers.dev"></div><div class="btn-row"><button class="btn btn-outline" id="fitoSaveEndpoint" type="button">Guardar conexión</button><button class="btn btn-outline" id="fitoTestEndpoint" type="button">Probar conexión</button><button class="btn btn-outline" id="fitoRevokeConsent" type="button">Desactivar Fito IA en la nube</button></div><p class="field-hint" id="fitoEndpointStatus">La IA externa permanece desconectada hasta configurar un Worker.</p></article><article class="module-card"><h3>Alcance y seguridad</h3><p>Fito distingue datos registrados de inferencias. No diagnostica ni prescribe tratamientos, medicamentos o suplementos. Las recomendaciones y cambios de objetivos requieren tu aprobación. Ante síntomas urgentes, busca atención médica.</p></article>`}
function reportsPanel(){return `<div class="notice">Los reportes se generan con los registros disponibles en esta cuenta/dispositivo. Son descriptivos: no diagnostican ni completan datos que no hayas capturado.</div><article class="module-card"><div class="form-grid"><div class="field"><label for="reportRange">Periodo</label><select id="reportRange"><option value="7">Últimos 7 días</option><option value="30" selected>Últimos 30 días</option><option value="90">Últimos 90 días</option><option value="all">Todo el historial</option></select></div></div><div class="module-tiles"><div class="tile"><span>◒</span><b id="reportMeals">0</b><small>Comidas registradas</small></div><div class="tile"><span>⌁</span><b id="reportExercise">0</b><small>Sesiones registradas</small></div><div class="tile"><span>◌</span><b id="reportWater">0 ml</b><small>Líquidos registrados</small></div><div class="tile"><span>☾</span><b id="reportSleep">—</b><small>Promedio de sueño</small></div></div><h3>Actividad por día</h3><div id="reportActivityChart" class="report-chart" aria-live="polite"></div><h3>Tendencias registradas</h3><div id="reportInsights" class="list-stack"></div></article><div class="btn-row"><button class="btn btn-gold" id="exportAll" ${vaultDescriptor||localDataBlocked?"disabled":""}>Exportar respaldo JSON</button><button class="btn btn-outline" id="exportCSV" ${vaultDescriptor||localDataBlocked?"disabled":""}>Exportar registros CSV</button><button class="btn btn-outline" id="importJSON">Restaurar respaldo JSON</button><input id="importFile" type="file" accept="application/json,.json" hidden></div>`}
function privacyPanel(){
  const vaultState=!vaultDescriptor?"No configurada":!vaultSessionKey?"Credencial creada · bloqueada":vaultRuntime?"Activa · migración verificada":"Desbloqueada · migración pendiente";
  const syncState=vaultDescriptor?"Pausada · bóveda local activa; Firestore sin E2EE":syncAllowed?"Habilitada · membresía validada; Firestore sin E2EE":currentMembership?.status==="active"?"Pausada · sincronización no habilitada":"No disponible · requiere membresía activa";
  const localState=vaultRuntime?"Cifrado local activo":vaultDescriptor?"Bóveda configurada · acceso bloqueado":"IndexedDB local · sin cifrado de bóveda";
  const migrationCopy=vaultRuntime?"La bóveda está activa y la migración se verificó. Las copias heredadas en texto claro siguen conservadas hasta que decidas eliminarlas.":vaultDescriptor?"Desbloquea la bóveda para preparar o continuar la migración. Crear una credencial por sí sola no cifra tus registros.":"La bóveda es opcional. Sin ella, los datos permanecen en IndexedDB y dependen de la protección del dispositivo y del navegador.";
  return `<section class="privacy-hero">
    <div class="privacy-hero-icon" aria-hidden="true"><svg class="ui-icon"><use href="#i-shield"/></svg></div>
    <div><p class="eyebrow">CENTRO DE CONTROL</p><h3>Tu privacidad, bajo tu control</h3><p>Consulta qué está protegido, qué sigue pendiente y qué acciones puedes realizar.</p></div>
    <span class="privacy-state ${vaultRuntime?"is-good":vaultDescriptor?"is-warn":"is-neutral"}">${vaultState}</span>
  </section>
  <section class="privacy-section">
    <div class="privacy-section-head"><div><p class="eyebrow">01 · ALMACENAMIENTO</p><h3>Bóveda local</h3><p>El cifrado de esta bóveda protege los datos guardados en este navegador cuando la migración está verificada y la bóveda está desbloqueada.</p></div></div>
    <div class="privacy-callout ${vaultRuntime?"is-good":"is-info"}"><b>Estado actual</b><span>${migrationCopy}</span></div>
    <div class="privacy-status-grid">
      <div class="privacy-status-card"><small>Credencial</small><b>${vaultState}</b></div>
      <div class="privacy-status-card"><small>Datos locales</small><b>${localState}</b></div>
      <div class="privacy-status-card"><small>Copias heredadas</small><b>${vaultPlaintextPurged?"Eliminadas":vaultRuntime?"Conservadas":"Estado no verificado"}</b></div>
    </div>
    <div class="privacy-actions">
      <button class="btn btn-gold" id="vaultCreate" ${vaultDescriptor?"disabled":""}>Crear bóveda</button>
      <button class="btn btn-outline" id="vaultUnlock" ${!vaultDescriptor?"disabled":""}>Desbloquear</button>
      <button class="btn btn-outline" id="vaultRecover" ${!vaultDescriptor?"disabled":""}>Recuperar con clave</button>
      <button class="btn btn-outline" id="vaultLock" ${!vaultSessionKey?"disabled":""}>Bloquear</button>
      <button class="btn btn-outline" id="vaultRemember" ${!vaultSessionKey?"disabled":""}>Recordar este dispositivo · 30 días</button>
      <button class="btn btn-outline" id="vaultForgetDevice">Desactivar recuerdo</button>
      <button class="btn btn-outline" id="vaultRotateRecovery" ${!vaultSessionKey?"disabled":""}>Renovar clave de recuperación</button>
      <button class="btn btn-outline" id="vaultRotateDataKey" ${!(vaultRuntime instanceof FamilyVaultRuntime)||activeProfileId!=="owner"?"disabled":""}>Rotar clave de cifrado familiar</button>
      <button class="btn btn-outline" id="vaultClaimOwnerIdentity" ${!(vaultRuntime instanceof FamilyVaultRuntime)||vaultRuntime.state!=="ready"||activeProfileId!=="owner"||!currentUser?.emailVerified||currentMembership?.status!=="active"||currentMembership?.role!=="admin"||!navigator.onLine?"disabled":""}>Vincular cuenta propietaria</button>
    </div>
    <p class="privacy-help" id="vaultCredentialStatus" aria-live="polite">${vaultState}</p>
    <p class="privacy-help" id="vaultRememberStatus">El recuerdo de este dispositivo está desactivado.</p>
  </section>
  <section class="privacy-section">
    <div class="privacy-section-head"><div><p class="eyebrow">02 · MIGRACIÓN</p><h3>Verificar y proteger tus datos</h3><p>La migración copia registros, preferencias y cola de sincronización a almacenes cifrados separados. Los originales se conservan hasta que confirmes su eliminación.</p></div></div>
    <div class="privacy-callout is-info"><b>Antes de empezar</b><span>Guarda la clave de recuperación. Si hay perfiles familiares heredados, cada integrante debe exportar sus datos antes de eliminar las copias originales.</span></div>
    <div class="privacy-actions"><button class="btn btn-outline" id="vaultStageMigration" ${!vaultSessionKey||vaultRuntime?"disabled":""}>Preparar y verificar migración</button><button class="btn btn-danger" id="vaultPurgePlaintext" ${!vaultRuntime||vaultPlaintextPurged?"disabled":""}>${vaultPlaintextPurged?"Copias originales eliminadas":"Eliminar copias originales"}</button></div>
    <p class="privacy-help" id="vaultMigrationStatus" aria-live="polite">${vaultPlaintextPurged?"No hay copias originales en texto claro.":vaultRuntime?"Migración cifrada verificada y activa; los originales se conservan.":"Todavía no hay una migración local verificada."}</p>
    <p class="privacy-footnote">La eliminación de originales es irreversible. Hazla solo después de comprobar un respaldo cifrado y guardar la clave de recuperación.</p>
  </section>
  <section class="privacy-section">
    <div class="privacy-section-head"><div><p class="eyebrow">03 · RESPALDOS</p><h3>Exportar o restaurar</h3><p>Los respaldos descargados contienen información personal. Guárdalos en un lugar privado.</p></div></div>
    <div class="privacy-actions"><button class="btn btn-outline" id="privacyExport" ${vaultDescriptor||localDataBlocked?"disabled":""}>Descargar respaldo JSON</button><button class="btn btn-gold" id="privacyExportEncrypted" ${(vaultDescriptor&&!vaultRuntime)||localDataBlocked?"disabled":""}>Descargar respaldo cifrado personal</button><button class="btn btn-outline" id="privacyExportFamilyEncrypted" ${!(vaultRuntime instanceof FamilyVaultRuntime)||activeProfileId!=="owner"||localDataBlocked?"disabled":""}>Respaldar todos los perfiles</button></div>
    <div class="privacy-callout is-info"><b>Restaurar un respaldo cifrado</b><span>Primero se descifra y valida sin modificar los datos actuales. El reemplazo solo se habilita después de validar el archivo.</span></div>
    <div class="field"><label for="vaultRestoreFile">Archivo de respaldo cifrado</label><input id="vaultRestoreFile" type="file" accept=".json,application/json" ${!vaultSessionKey||!vaultRuntime?"disabled":""}></div>
    <div class="privacy-actions"><button class="btn btn-outline" id="vaultRestorePreview" ${!vaultSessionKey||!vaultRuntime?"disabled":""}>Validar respaldo</button><button class="btn btn-danger" id="vaultRestoreApply" disabled>Reemplazar datos de la bóveda</button><button class="btn btn-outline" id="vaultRestoreRollback" type="button" disabled>Revertir última restauración</button></div>
    <p class="privacy-help" id="vaultRestoreStatus" aria-live="polite">Necesitas una bóveda desbloqueada y un respaldo cifrado válido.</p>
  </section>
  <section class="privacy-section">
    <div class="privacy-section-head"><div><p class="eyebrow">04 · ESTADO DE SEGURIDAD</p><h3>Qué está protegido realmente</h3><p>Los estados se describen según la configuración que la aplicación puede comprobar; no se asume que una regla o servicio esté publicado por el solo hecho de existir en el repositorio.</p></div></div>
    <div class="privacy-facts">
      <div><span>Sincronización en la nube</span><b>${syncState}</b></div>
      <div><span>Cifrado de extremo a extremo en Firestore</span><b>No disponible en esta versión</b></div>
      <div><span>Respaldo cifrado</span><b>Disponible · contraseña elegida al exportar</b></div>
      <div><span>Consentimiento de Fito IA</span><b>El servidor debe validarlo antes de procesar solicitudes</b></div>
      <div><span>Revocación de membresía</span><b>Reglas en el repositorio · publicación en Firebase no verificada aquí</b></div>
      <div><span>Roles del grupo</span><b>Administrador e integrante · sin permisos profesionales</b></div>
    </div>
    <div class="privacy-callout is-warn"><b>Importante</b><span>La bóveda local no cifra Firestore. La seguridad de los datos en la nube depende de las reglas publicadas en Firebase y de la configuración de la cuenta. NIÚMI no es un expediente clínico certificado.</span></div>
  </section>
  <section class="privacy-section">
    <div class="privacy-section-head"><div><p class="eyebrow">05 · TUS DATOS Y TU CUENTA</p><h3>Control de tus datos</h3><p>Puedes borrar los datos guardados en este dispositivo sin borrar los documentos que ya existan en Firestore.</p></div></div>
    ${localDataBlocked?'<div class="privacy-callout is-warn"><b>Datos locales protegidos</b><span>Esta sesión no tiene permiso para modificar o eliminar datos vinculados a otra cuenta.</span></div>':""}
    <div class="privacy-actions"><button class="btn btn-danger" id="privacyClear" ${localDataBlocked?"disabled":""}>Borrar todos los datos de este dispositivo</button><button class="btn btn-outline" id="privacySignout">Cerrar sesión aquí</button><button class="btn btn-outline" id="privacyVerifyEmail">Enviar verificación de correo</button></div>
    <p class="privacy-footnote">El borrado local incluye registros, preferencias, colas de sincronización, datos cifrados y credenciales de bóveda de este navegador. No elimina tu cuenta ni los datos de Firebase; estos podrían volver a descargarse al sincronizar.</p>
    <p class="privacy-help">Cuenta Firebase: ${currentUser?esc(currentUser.email||"Conectada"):"Sin iniciar sesión"} · Correo: ${currentUser?(currentUser.emailVerified?"Verificado":"Pendiente de verificación"):"No disponible"}.</p>
  </section>`;
}

let progressTrendDays=90,progressTrendMetric="";
function progressTrendChartMarkup(trend){
 if(!trend||trend.status!=="trend_available")return '<div class="progress-chart-empty">Aún no hay tres mediciones distribuidas en al menos 14 días para construir una tendencia fiable.</div>';
 const pts=trend.points||[],vals=pts.map(p=>p.value),min=Math.min(...vals),max=Math.max(...vals),span=Math.max(1,max-min),w=640,h=220,pad=28;
 const coords=pts.map((p,i)=>({x:pad+(pts.length===1?0:i/(pts.length-1))*(w-pad*2),y:h-pad-((p.value-min)/span)*(h-pad*2),...p}));
 const line=coords.map(p=>p.x.toFixed(1)+","+p.y.toFixed(1)).join(" ");
 const dots=coords.map(p=>'<circle cx="'+p.x.toFixed(1)+'" cy="'+p.y.toFixed(1)+'" r="5"><title>'+esc(p.value)+' · '+esc(new Date(p.timestamp).toLocaleDateString("es-MX"))+'</title></circle>').join("");
 const first=pts[0],last=pts[pts.length-1],delta=Number((last.value-first.value).toFixed(1));
 return '<div class="progress-chart-wrap"><svg class="progress-line-chart" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Evolución de '+esc(trend.metric)+' en '+pts.length+' mediciones"><line x1="'+pad+'" y1="'+(h-pad)+'" x2="'+(w-pad)+'" y2="'+(h-pad)+'"/><line x1="'+pad+'" y1="'+pad+'" x2="'+pad+'" y2="'+(h-pad)+'"/><polyline points="'+line+'"/>'+dots+'</svg><div class="progress-chart-axis"><span>'+esc(new Date(first.timestamp).toLocaleDateString("es-MX"))+'</span><span>'+esc(new Date(last.timestamp).toLocaleDateString("es-MX"))+'</span></div><div class="progress-chart-reading"><b>'+esc(last.value)+' </b><span>último valor</span><strong class="'+(delta<0?"is-down":delta>0?"is-up":"")+'">'+(delta>0?"+":"")+delta+' '+(delta<0?"↓":delta>0?"↑":"→")+'</strong><small>'+pts.length+' mediciones reales · '+progressTrendDays+' días</small></div></div>';
}
function renderProgressTrendChart(records,profileId){
 const host=$("#progressTrendChart");if(!host)return;
 const available=[...new Set(records.filter(r=>r.kind==="progreso").map(r=>String(r.data?.measure||"").trim()).filter(Boolean))];
 if(!available.length){host.innerHTML='<div class="progress-chart-empty">Registra una medición corporal para comenzar a ver su evolución.</div>';return;}
 if(!available.includes(progressTrendMetric))progressTrendMetric=available.find(x=>/peso/i.test(x))||available[0];
 const buttons=[30,90,180].map(days=>'<button type="button" class="progress-chart-period '+(progressTrendDays===days?"active":"")+'" data-progress-days="'+days+'" aria-pressed="'+(progressTrendDays===days)+'">'+days+' días</button>').join("");
 const options=available.map(name=>'<option value="'+esc(name)+'" '+(name===progressTrendMetric?"selected":"")+'>'+esc(name)+'</option>').join("");
 const trend=buildProgressTrend(records,{metric:progressTrendMetric,windowDays:progressTrendDays,now:new Date()});
 host.innerHTML='<div class="progress-chart-controls"><label>Indicador<select id="progressTrendMetric">'+options+'</select></label><div class="progress-chart-periods" role="group" aria-label="Periodo">'+buttons+'</div></div>'+progressTrendChartMarkup(trend);
 host.querySelector("#progressTrendMetric")?.addEventListener("change",e=>{progressTrendMetric=e.target.value;renderProgressTrendChart(records,profileId)});
 host.querySelectorAll("[data-progress-days]").forEach(b=>b.addEventListener("click",()=>{progressTrendDays=Number(b.dataset.progressDays);renderProgressTrendChart(records,profileId)}));
}
function muscleMapVisualMarkup(records,profileId,now=new Date(),setup={}) {
 const goal=String(setup?.goal||"salud");
 const level=String(setup?.level||"principiante");
 const map=buildMuscleMap({records,profileId,now,goal,level});
 return muscleMapMarkup(map,esc);
}
function progressPanel(){return `<section class="progress-page-intro"><p>Observa tus cambios y descubre tu progreso. No necesitas revisar todo a la vez.</p></section><article class="module-card progress-summary-card"><h2>Resumen de tu evolución</h2><p class="muted">Tus registros más recientes, reunidos en un solo lugar.</p><div id="progressSmartSummary" class="module-tiles progress-metrics"><div class="tile"><span>Días activos</span><b>Calculando…</b></div></div></article><article class="module-card progress-visual-section"><h3>Gráfica de evolución</h3><p class="muted">Elige el indicador y el periodo. Solo se dibujan mediciones reales del perfil activo.</p><div id="progressTrendChart"><p class="muted">Preparando gráfica…</p></div></article><details class="module-card progress-section" open><summary>Comparar mi progreso</summary><p class="muted">Compara las últimas cuatro semanas con las cuatro anteriores.</p><div id="progressFourWeek"><p class="muted">Calculando con tus registros…</p></div></details><details class="module-card progress-section"><summary>Detalle de tendencias</summary><p class="muted">Las tendencias aparecen cuando hay suficientes mediciones para comparar.</p><div id="progressTrendSummary" class="notice">Todavía hacen falta mediciones repetidas.</div></details><details class="module-card progress-section"><summary>Constancia y logros</summary><p class="muted">Cada paso cuenta. Los días sin registro no borran lo que ya construiste.</p><div id="progressAchievements" class="module-tiles">Preparando resumen…</div></details>`}
function settingsPanel(){return `<article class="module-card"><h3>Preferencias de experiencia</h3><p>El modo sencillo reduce la cantidad de indicadores visibles. El modo avanzado muestra más detalle.</p><div class="field"><label for="experienceMode">Modo de uso</label><select id="experienceMode"><option value="simple">Sencillo</option><option value="advanced">Avanzado</option></select></div><button class="btn btn-outline" id="saveExperienceMode" type="button">Guardar modo</button></article><article class="module-card"><h3>Preferencias y mantenimiento</h3><div class="btn-row"><button class="btn btn-gold" id="exportAll">Exportar respaldo JSON</button><button class="btn btn-outline" id="importJSON">Restaurar respaldo JSON</button><input id="importFile" type="file" accept="application/json,.json" hidden><button class="btn btn-outline" id="clearDemo">Borrar todos los registros locales</button></div><p>Antes de borrar, exporta tus datos si deseas conservarlos. Esta acción no puede deshacerse.</p><div class="notice">La sincronización Firebase requiere una membresía activa y reglas publicadas. Las notificaciones push, Apple Health y Health Connect todavía no están conectadas.</div></article>`}
function profilePanel(){return assessmentPanelMarkup()}
function localDateKey(value){const d=value instanceof Date?value:new Date(value);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
async function loadProgressSmartSummary(){const profileId=activeProfileId;const all=await allRecords(profileId);if(profileId!==activeProfileId)return;const fourWeekHost=$("#progressFourWeek");if(fourWeekHost){let profile,assessment,config;try{[profile,assessment,config]=await Promise.all([getPref("profile",profileId),getPref("assessmentResponses",profileId),getPref("personalizationConfig",profileId)])}catch{return}if(profileId!==activeProfileId)return;const goal=(config?.confirmed===true?assessment?.primaryGoal:null)||profile?.goal||null;fourWeekHost.innerHTML=fourWeekComparisonMarkup(buildFourWeekComparison({records:all,profileId,goal}),esc)}const host=$("#progressSmartSummary"),trend=$("#progressTrendSummary"),ach=$("#progressAchievements");if(!host)return;const now=new Date(),consistency=buildConsistencySummary(all,{windowDays:7,now}),exercise=all.filter(r=>r.kind==="ejercicio"),sleep=all.filter(r=>r.kind==="sueno"&&Number(r.data.hours)>0),measurements=all.filter(r=>r.kind==="progreso"&&String(r.data?.measure||"").trim()),weight=measurements.filter(r=>/peso/i.test(String(r.data.measure||""))),metrics=[...new Set(measurements.map(r=>String(r.data.measure).trim()))],trends=metrics.map(metric=>buildProgressTrend(all,{metric,now}));host.innerHTML=[["Días activos",consistency.activeDays+" / 7"],["Sesiones registradas",String(exercise.length)],["Registros de sueño",String(sleep.length)],["Mediciones de peso",String(weight.length)],["Indicadores medidos",String(metrics.length)]].map(([a,b])=>'<div class="tile"><span>'+a+'</span><b>'+b+'</b></div>').join("");renderProgressTrendChart(all,profileId);if(trend){const available=trends.filter(item=>item.status==="trend_available");trend.textContent=available.length?available.map(item=>item.metric+": cambio "+(item.change>0?"+":"")+item.change.toFixed(1)+"; tendencia "+(item.direction==="down"?"descendente":item.direction==="up"?"ascendente":"estable")+" ("+item.count+" mediciones)").join(" · "):"Aún faltan al menos tres mediciones comparables distribuidas en 14 días por indicador. Una lectura aislada o dos puntos cercanos no se presentan como tendencia."}if(ach){const milestones=[{label:"Primer paso",done:all.length>=1,detail:"Primer registro guardado"},{label:"Semana activa",done:consistency.activeDays>=3,detail:"Actividad en 3 días de 7"},{label:"Constancia creciente",done:consistency.activeDays>=5,detail:"Actividad en 5 días de 7"},{label:"Volviste a empezar",done:consistency.activeDays>0,detail:"Cada regreso cuenta"}];ach.innerHTML=milestones.map(m=>'<div class="tile"><span>'+m.label+'</span><b>'+(m.done?"Logro disponible":"Por descubrir")+'</b><small>'+m.detail+'</small></div>').join("")}}async function loadExperienceMode(){const mode=await getPref("experienceMode")||"simple",select=$("#experienceMode"),presentation=buildExperiencePresentation(mode);if(select)select.value=mode;document.body.dataset.experienceMode=presentation.mode;document.body.dataset.showSecondaryMetrics=String(presentation.showSecondaryMetrics);document.body.dataset.compactForms=String(presentation.compactForms);document.body.dataset.showProgressGraphs=String(presentation.showProgressGraphs);document.body.dataset.preserveAllModules=String(presentation.preserveAllModules);}
async function loadModuleInsights(key){
 const host=$("#moduleInsights"); if(!host)return;
 const all=(await allRecords()).filter(r=>r.kind===key).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 const now=new Date(),weekAgo=new Date(now);weekAgo.setDate(now.getDate()-6);
 const week=all.filter(r=>new Date(r.createdAt)>=weekAgo);
 let detail="Registros acumulados",metric=String(all.length),secondary=`${week.length} en los últimos 7 días`;
 if(key==="listaCompras"){const status=r=>String(r.data?.status||"Pendiente").trim().toLocaleLowerCase("es-MX");const pending=all.filter(r=>status(r)==="pendiente").length,bought=all.filter(r=>status(r)==="comprado").length,unavailable=all.filter(r=>status(r)==="no disponible").length,noLongerNeeded=all.filter(r=>status(r)==="ya no se necesita").length;detail="Artículos pendientes";metric=String(pending);secondary=`${bought} comprados · ${unavailable} no disponibles · ${noLongerNeeded} ya no necesarios · ${all.length} total`; }
 else if(key==="objetivos"){const done=all.filter(r=>/completado/i.test(r.data.status||"")).length;detail="Objetivos completados";metric=String(done);secondary=`${all.length} objetivos registrados`;}
 else if(key==="presupuesto"){const total=week.filter(r=>/gasto/i.test(r.data.type||"")).reduce((n,r)=>n+(Number(r.data.amount)||0),0);detail="Gasto registrado esta semana";metric=`$${total.toFixed(2)} MXN`;secondary=`${week.length} movimientos esta semana`;}
 else if(key==="ejercicio"){const mins=week.reduce((n,r)=>n+(Number(r.data.duration)||0),0);detail="Minutos de actividad esta semana";metric=String(mins);secondary=`${week.length} sesiones en 7 días`;}
 else if(key==="hidratacion"){const ml=week.reduce((n,r)=>n+(Number(r.data.amount)||0),0);detail="Líquidos registrados esta semana";metric=`${Math.round(ml).toLocaleString("es-MX")} ml`;secondary=`${week.length} registros en 7 días`;}
 else if(key==="nutricion"){detail="Comidas registradas esta semana";metric=String(week.length);secondary="Los campos nutricionales vacíos no se interpretan como cero";}
 const latest=all[0];host.innerHTML=`<article class="module-card insight-card"><div><p class="eyebrow">RESUMEN DE TU ACTIVIDAD</p><h3>${esc(detail)}</h3><strong class="insight-value">${esc(metric)}</strong><p class="muted">${esc(secondary)}</p></div><div class="insight-foot">${latest?`Último registro: ${new Date(latest.createdAt).toLocaleDateString("es-MX")}`:"Aún no hay registros en este módulo."}</div></article>`;
}
const scrollBehavior=()=>window.matchMedia?.("(prefers-reduced-motion: reduce)").matches?"auto":"smooth";
let sidebarOpener=null;
function setSidebarOpen(open){
  const sidebar=$("#sidebar");
  if(!sidebar)return;
  const mobile=window.matchMedia("(max-width:700px)").matches;
  const wasOpen=sidebar.classList.contains("open");
  const drawerMode=mobile||wasOpen||open;
  if(!drawerMode)return;
  const backdrop=$("#sidebarBackdrop");
  if(open){
    const active=document.activeElement;
    sidebarOpener=active?.matches?.("#menuToggle")?active:$("#menuToggle");
  }
  const keepCompactRail=mobile&&document.body.classList.contains("sidebar-collapsed");
  sidebar.hidden=!open&&!keepCompactRail;
  sidebar.classList.toggle("open",open);
  if(backdrop)backdrop.hidden=!open;
  document.body.classList.toggle("sidebar-open",open);
  ["#menuToggle"].forEach(sel=>{
    const button=$(sel);
    if(!button)return;
    button.setAttribute("aria-expanded",String(open));
    if(sel==="#menuToggle")button.setAttribute("aria-label",open?"Cerrar menú":"Abrir menú");
  });
  if(open){
    const first=sidebar.querySelector(".nav-item:not([disabled])");
    (first||sidebar).focus({preventScroll:true});
  }else if(wasOpen){
    const target=sidebarOpener;
    sidebarOpener=null;
    if(target?.isConnected&&!target.disabled)target.focus({preventScroll:true});
    else $("#menuToggle")?.focus({preventScroll:true});
  }
}
function syncSidebarForBreakpoint(){
  const sidebar=$("#sidebar");if(!sidebar)return;
  const mobile=window.matchMedia("(max-width:700px)").matches;
  const backdrop=$("#sidebarBackdrop");
  if(!mobile){
    sidebar.hidden=false;sidebar.classList.remove("open");
    if(backdrop)backdrop.hidden=true;
    document.body.classList.remove("sidebar-open");
    $("#menuToggle")?.setAttribute("aria-expanded","false");
  }else if(!sidebar.classList.contains("open")){
    const keepCompactRail=document.body.classList.contains("sidebar-collapsed");
    sidebar.hidden=!keepCompactRail;
    if(backdrop)backdrop.hidden=true;
    document.body.classList.remove("sidebar-open");
  }
}
function handleSidebarKeydown(event){
  const sidebar=$("#sidebar");
  if(!sidebar?.classList.contains("open")||!window.matchMedia("(max-width:700px)").matches)return;
  if(event.key==="Escape"){
    event.preventDefault();
    setSidebarOpen(false);
    return;
  }
  if(event.key!=="Tab")return;
  const items=[...sidebar.querySelectorAll('a[href],button:not([disabled]),summary,input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
    .filter(el=>el.getAttribute("aria-hidden")!=="true"&&el.getClientRects().length>0);
  if(!items.length){
    event.preventDefault();
    sidebar.focus({preventScroll:true});
    return;
  }
  const first=items[0],last=items[items.length-1],active=document.activeElement;
  if(!sidebar.contains(active)){
    event.preventDefault();
    (event.shiftKey?last:first).focus({preventScroll:true});
  }else if(event.shiftKey&&active===first){
    event.preventDefault();
    last.focus({preventScroll:true});
  }else if(!event.shiftKey&&active===last){
    event.preventDefault();
    first.focus({preventScroll:true});
  }
}
let currentPageKey="inicio";let activeTrainingTarget="";
function navigate(key,{historyMode="push",moveFocus=true,collapseSidebar=false}={}){if(!labels[key])key="inicio";if(window.matchMedia("(max-width:700px)").matches&&collapseSidebar){document.body.classList.add("sidebar-collapsed");const toggle=$("#sidebarCollapseToggle");toggle?.setAttribute("aria-pressed","true");toggle?.setAttribute("aria-label","Expandir menú");if(toggle)toggle.title="Expandir menú";try{localStorage.setItem("niumi-sidebar-collapsed-v2","1")}catch{}$$(".nav-hub").forEach(hub=>hub.open=false)}setSidebarOpen(false);try{const cleanUrl=location.pathname+location.search.replace(/([?&])invite=[^&]*&?/,(m,p)=>p==="?"?"?":"");if(historyMode==="push"&&key!==currentPageKey)history.pushState({niumiPage:key},"",cleanUrl);else if(historyMode==="replace")history.replaceState({niumiPage:key},"",cleanUrl)}catch{}currentPageKey=key;$("#pageTitle").textContent=labels[key];document.title=labels[key]+" · NIÚMI";document.querySelector(".hero")?.classList.toggle("hidden",key!=="inicio");$("#page-inicio").classList.toggle("hidden",key!=="inicio");$("#dynamicPage").classList.toggle("hidden",key==="inicio");if(key!=="inicio"){$("#dynamicPage").innerHTML=pageTemplate(key);bindPage(key);loadHistory(key);loadModuleInsights(key);if(key==="alimentos")loadFoodCatalogAudit()}document.querySelectorAll("[data-page]").forEach(b=>{const on=b.dataset.page===key&&(!b.dataset.trainingTarget||b.dataset.trainingTarget===activeTrainingTarget);b.classList.toggle("active",on);if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});$$(".nav-hub").forEach(hub=>{const on=!!hub.querySelector('[data-page="'+key+'"]');hub.classList.toggle("has-active",on);const compactMobile=window.matchMedia("(max-width:700px)").matches&&document.body.classList.contains("sidebar-collapsed");if(compactMobile)hub.open=false;else if(on)hub.open=true});window.scrollTo({top:0,behavior:scrollBehavior()});if(moveFocus)$("#content")?.focus({preventScroll:true});if(key==="inicio")refreshDashboard()}
function refreshCurrentPage(){if(authBooting)return;const active=document.querySelector("[data-page].active");const key=active?.dataset.page;if(key&&key!=="inicio")navigate(key,{historyMode:"none",moveFocus:false})}
async function fitoLocalReply(message){
 const q=message.toLowerCase(),records=await allRecords(),today=localDateKey(new Date()),since=Date.now()-7*86400000,week=records.filter(r=>Date.parse(r.createdAt)>=since),fmt=n=>Number(n).toLocaleString("es-MX",{maximumFractionDigits:1});
   if(/suicid|hacerme daño|quitarme la vida|no quiero vivir|me quiero morir/.test(q))return "Lamento que estés pasando por esto. No puedo ofrecer atención de crisis. Si estás en peligro inmediato, llama al 911 o acude a urgencias. Si puedes, avisa ahora a alguien de confianza y no te quedes a solas.";
 if(/dolor de pecho|falta de aire intensa|desmayo|sangrado abundante/.test(q))return "Eso puede requerir atención urgente. No intentes resolverlo con una aplicación: llama al 911 o busca atención médica de inmediato.";
  if(/conversaci[oó]n anterior|qué hablamos|que hablamos|última conversación|ultima conversacion|qué me dijiste|que me dijiste|retomar donde/.test(q)){
    const history=await fitoConversationHistory(5);
    if(!history.length)return "Todavía no hay conversaciones anteriores guardadas en este perfil."; 
    const recent=history.slice(-6).map(item=>(item.role==="user"?"Tú: ":"Fito: ")+item.content).join("\n");
    return "Estas son las últimas partes de nuestra conversación guardada en este perfil:\n"+recent+"\n\nPuedo continuar desde aquí. Si te refieres a otro tema, dime una palabra clave.";
  }
  if(/memoria|qué recuerdas|que recuerdas|qué sabes de mí|que sabes de mi|mi perfil/.test(q)){
    const memory=String(await getPref("fitoMemory")||"").trim(),profile=await getPref("profile")||{},config=await getPref("personalizationConfig")||{},responses=config.confirmed===true?(await getPref("assessmentResponses")||{}):{},assessment=config.confirmed===true?config.evaluation:null,parts=[];
    if(memory)parts.push("La nota que guardaste para este perfil es: "+memory);
    if(responses.primaryGoal||profile.goal)parts.push("Objetivo declarado: "+(responses.primaryGoal||profile.goal));
    if(responses.experience)parts.push("Experiencia con ejercicio: "+responses.experience);
    if(responses.dailyActivity)parts.push("Actividad habitual: "+responses.dailyActivity);
    if(Array.isArray(responses.dislikes)&&responses.dislikes.length)parts.push("Alimentos que prefieres evitar: "+responses.dislikes.join(", "));
    if(assessment?.exercise?.status)parts.push("Orientación de actividad confirmada: "+(assessment.exercise.status==="review_required"?"requiere revisión antes de sugerir ejercicio":assessment.exercise.level==="beginner"?"nivel inicial y bajo impacto":"adaptada a la experiencia reportada"));
    return parts.length?"Esto es lo que tengo guardado en el perfil activo:\n"+parts.join("\n")+"\n\nPuedes corregir o actualizar estos datos en Perfil y evaluación o en Memoria de Fito.":"Aún no hay una nota personal ni respuestas de evaluación disponibles para este perfil.";
  }
 if(/analiza mis datos|analiza mi semana|planifica mi semana|ayudame a planificar|acompañame|orientame hoy|orientame/.test(q)){const personalization=await getPref("personalizationConfig")||{},responses=personalization.confirmed===true?(await getPref("assessmentResponses")||{}):{},fito=buildFitoContext({records,profileId:activeProfileId,role:/analiza/.test(q)?"analista":/planifica|planificar/.test(q)?"planificador":/acompañame/.test(q)?"acompanante":"orientador",assessment:personalization.confirmed===true?personalization.evaluation:null,preferences:responses,now:new Date()}),s=fito.summary;return "Fito · "+fito.role+"\\nEn este perfil, durante los últimos 7 días hay "+s.meals+" registros de comida, "+s.exercise+" de actividad y "+s.hydration+" de hidratación."+(s.averageSleep===null?" No hay suficientes registros de sueño.":" El promedio de sueño registrado es "+s.averageSleep+" horas.")+(fito.safety.requiresReview?" La evaluación requiere revisión antes de recomendar ejercicio.":" La orientación de actividad sigue siendo general y depende de cómo te sientas.")+"\\n"+fito.guidance+" Los datos faltantes no se consideran ceros.";}
 if(/semana|resumen|progreso general/.test(q)){const meals=week.filter(r=>r.kind==="nutricion").length,ex=week.filter(r=>r.kind==="ejercicio").length,water=week.filter(r=>r.kind==="hidratacion").reduce((n,r)=>n+(Number(r.data.amount)||0),0),sleep=week.filter(r=>r.kind==="sueno"&&Number(r.data.hours)>0),avg=sleep.length?sleep.reduce((n,r)=>n+Number(r.data.hours),0)/sleep.length:null;return `En los últimos 7 días encuentro: ${meals} registros de comidas, ${ex} sesiones de ejercicio y ${fmt(water)} ml de líquidos anotados. ${avg!==null?`En ${sleep.length} registros de sueño, el promedio fue ${fmt(avg)} horas.`:"No hay suficientes registros de sueño para calcular un promedio."} Esto describe lo que capturaste, no necesariamente todo lo que hiciste. ¿Quieres revisar un módulo en particular?`;}
 if(/prote[ií]na|comida|calor[ií]a|nutrici/.test(q)){const meals=records.filter(r=>r.kind==="nutricion"&&localDateKey(r.createdAt)===today),known=meals.filter(r=>r.data.protein!==""&&r.data.protein!==undefined&&Number.isFinite(Number(r.data.protein))),protein=known.reduce((n,r)=>n+Number(r.data.protein),0);return `Hoy tienes ${meals.length} registros de comida. En ${known.length} de ellos anotaste proteína; la suma capturada es ${fmt(protein)} g. Los registros sin dato nutricional no se cuentan como cero. Puedes completar etiquetas o fuentes confiables en Base de alimentos.`;}
  if(/ejercicio|entrenamiento|rutina|fuerza|carga|qué actividad|que actividad/.test(q)){
    const config=await getPref("personalizationConfig")||{},assessment=config.confirmed===true?config.evaluation:null;
    if(assessment?.exercise?.status==="review_required")return "Tu evaluación confirmada indica que primero debemos revisar síntomas, restricciones o limitaciones. No voy a proponerte una rutina hasta aclarar ese punto. Si hay síntomas nuevos o intensos, busca valoración profesional."; 
    if(assessment?.exercise?.level==="beginner"&&Array.isArray(assessment.exercise.recommendations)&&assessment.exercise.recommendations.length)return "Según tu evaluación confirmada, conviene comenzar de forma gradual y de bajo impacto:\n"+assessment.exercise.recommendations.map(item=>"• "+item).join("\n")+"\n\nEsta orientación es general y no sustituye una valoración funcional."; 
    const sessions=records.filter(r=>r.kind==="ejercicio"&&Date.parse(r.createdAt)>=since),mins=sessions.reduce((n,r)=>n+(Number(r.data.duration)||0),0);return "En los últimos 7 días aparecen "+sessions.length+" registros de ejercicio y "+fmt(mins)+" minutos anotados. Revisa que cada sesión tenga actividad, duración y esfuerzo percibido si deseas comparar semanas. No puedo indicar progresiones clínicas ni evaluar lesiones.";
  }
 if(/hidrat|agua|líquido/.test(q)){const rows=records.filter(r=>r.kind==="hidratacion"&&Date.parse(r.createdAt)>=since),ml=rows.reduce((n,r)=>n+(Number(r.data.amount)||0),0),days=new Set(rows.map(r=>localDateKey(r.createdAt))).size;return `En los últimos 7 días anotaste ${fmt(ml)} ml de líquidos en ${rows.length} registros, distribuidos en ${days} días. Es un total registrado, no una medición completa de tu hidratación. Las necesidades varían según actividad, clima y condiciones de salud.`;}
 if(/sueño|dormir|descanso|fatiga/.test(q)){const rows=records.filter(r=>r.kind==="sueno"&&Number(r.data.hours)>0&&Date.parse(r.createdAt)>=since),avg=rows.length?rows.reduce((n,r)=>n+Number(r.data.hours),0)/rows.length:null;return avg!==null?`En ${rows.length} registros de los últimos 7 días, tu promedio anotado fue ${fmt(avg)} horas de sueño. Observa también horarios y calidad; una semana aislada no permite concluir un problema.`:"No encuentro registros de sueño con duración en los últimos 7 días. Puedes empezar en Sueño y recuperación.";}
 if(/peso|cintura|medici|progreso/.test(q)){const rows=records.filter(r=>r.kind==="progreso").sort((a,b)=>Date.parse(a.data.date||a.createdAt)-Date.parse(b.data.date||b.createdAt));if(!rows.length)return "Aún no encuentro mediciones en Progreso. Registra el indicador, valor, unidad y fecha para poder describir su evolución.";const last=rows[rows.length-1];return `Tu medición más reciente registrada es “${last.data.measure||"Indicador"}”: ${last.data.value||"sin valor"} ${last.data.unit||""}, con fecha ${last.data.date||new Date(last.createdAt).toLocaleDateString("es-MX")}. Para comparar tendencias conviene usar el mismo método y condiciones de medición.`;}
 if(/ansiedad|depres|crisis|angustia|triste/.test(q))return "Puedo escucharte y ayudarte a ordenar tus ideas, pero no soy terapeuta ni puedo evaluar tu salud mental. Si te sientes en riesgo, busca apoyo inmediato de una persona de confianza o un profesional. Si quieres, podemos identificar qué te está pesando y un paso pequeño y seguro para este momento.";
 return "Puedo resumir tus registros de la última semana y ayudarte a organizarlos. Prueba con: “resume mi semana”, “revisa mi entrenamiento”, “¿cómo voy con mi hidratación?”, “¿cuánto sueño registré?” o “revisa mi progreso”. Mis respuestas usan reglas locales, no un modelo de IA.";
}
async function fitoConversationHistory(limit=16){const rows=(await allRecords()).filter(r=>r.kind==="fitoDiario"&&r.data?.question&&r.data?.action).sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt));return rows.slice(-limit).flatMap(r=>[{role:"user",content:String(r.data.question).slice(0,1000)},{role:"assistant",content:String(r.data.action).slice(0,3000)}]);}
async function renderFitoHistory(){const box=$("#chatBox");if(!box)return;const rows=(await allRecords()).filter(r=>r.kind==="fitoDiario"&&r.data?.question&&r.data?.action).sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)).slice(-20);if(!rows.length)return;box.innerHTML=rows.map(r=>`<div class="bubble user">${esc(r.data.question)}</div><div class="bubble">${esc(r.data.action)}</div>`).join("");box.scrollTop=box.scrollHeight;}
async function getFitoRemotePreference(key){
  if(vaultDescriptor||activeProfileId!=="owner"||!currentUser||!currentMembership||currentMembership.status!=="active")return "";
  const ref=doc(cloud,"users",currentUser.uid,"preferences",`profile:${activeProfileId}:${key}`);
  const snap=await getDoc(ref);
  return snap.exists()?snap.data().value??"":"";
}
async function setFitoRemotePreference(key,value){
  if(vaultDescriptor)throw new Error("Fito IA remoto está pausado mientras la bóveda cifrada está activa. El contexto familiar permanece local hasta implementar sincronización E2EE por perfil.");
  if(activeProfileId!=="owner")throw new Error("Fito IA remoto solo está habilitado para el perfil propietario. Los perfiles familiares permanecen en modo local hasta contar con autorización individual.");
  if(!currentUser||!currentMembership||currentMembership.status!=="active")throw new Error("Necesitas una membresía activa para guardar la configuración privada de Fito.");
  const ref=doc(cloud,"users",currentUser.uid,"preferences",`profile:${activeProfileId}:${key}`);
  await setDoc(ref,{value,updatedAt:new Date().toISOString()});
}
async function fitoReply(message){
  try{
    if(vaultDescriptor)return fitoLocalReply(message);
    if(activeProfileId!=="owner")return fitoLocalReply(message);
    // Remote Fito may only analyze the cloud snapshot after NIÚMI has confirmed
    // that this account/profile is eligible for synchronization. Otherwise the
    // remote context could be stale or omit recent local-only records.
    if(!syncAllowed)return fitoLocalReply(message);
    const pendingFitoSync=(await getAllOutbox()).filter(op=>isCurrentProfileOutbox(op,activeProfileId,legacyProfilesArchive.length>0));
    if(pendingFitoSync.length)return fitoLocalReply(message);
    if(!currentUser)throw new Error("Inicia sesión con tu cuenta NIÚMI para utilizar Fito IA. El modo local sigue disponible sin cuenta.");
    if(!currentMembership||currentMembership.status!=="active")throw new Error("Tu cuenta no tiene una membresía activa.");
    const endpoint=await getFitoRemotePreference("_fitoEndpoint");
    if(!endpoint)return fitoLocalReply(message);
    if(!isAllowedFitoEndpoint(endpoint))throw new Error("La URL debe ser tu Worker propio niumi-fito o niumi-fito seguido de números en workers.dev. No se enviará tu token a otros dominios.");
    const consentRef=doc(cloud,"users",currentUser.uid,"consents","fitoIA");
    const consentSnap=await getDoc(consentRef);
    if(!consentSnap.exists()||consentSnap.data().enabled!==true)throw new Error("Antes de enviar datos a Cloudflare, configura Fito y acepta expresamente el aviso de privacidad.");
    const idToken=await currentUser.getIdToken();
    // No se lee ni se envía almacenamiento local. El perfil se identifica explícitamente;
    // el Worker valida que la cuenta tenga autorización para ese perfil.
    const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json","Authorization":`Bearer ${idToken}`},body:JSON.stringify({message,profileId:activeProfileId})});
    if(!response.ok)throw new Error(`Servicio Fito respondió ${response.status}`);
    const data=await response.json();
    if(typeof data.reply!=="string"||!data.reply.trim())throw new Error("Respuesta no válida del servicio");
    return data.reply;
  }catch(e){
    console.warn("Fito IA no disponible:",e);
    return `No pude conectar con Fito IA (${e.message}). No enviaré el contexto a otro proveedor. Te respondo con el modo local: ${await fitoLocalReply(message)}`;
  }
}
async function setFitoCloudConsent(enabled){
  if(vaultDescriptor)throw new Error("El consentimiento remoto de Fito está pausado mientras la bóveda cifrada está activa. No se enviarán preguntas ni contexto a Cloudflare.");
  const value=!!enabled;
  if(!currentUser||!currentMembership||currentMembership.status!=="active")throw new Error("Inicia sesión con una cuenta que tenga membresía activa.");
  const ref=doc(cloud,"users",currentUser.uid,"consents","fitoIA");
  try{
    await setDoc(ref,{enabled:value,updatedAt:new Date().toISOString(),updatedBy:currentUser.uid});
  }catch(error){
    throw new Error(value?"El consentimiento no pudo guardarse en Firestore. Fito IA seguirá bloqueado hasta confirmarlo.":"No se pudo confirmar la revocación en Firestore. Conéctate y vuelve a intentarlo.");
  }
}
function bindFitoSettings(){
  const input=$("#fitoEndpoint"),status=$("#fitoEndpointStatus"),memory=$("#fitoMemory"),memoryStatus=$("#fitoMemoryStatus");
  const controls=["#fitoSaveEndpoint","#fitoTestEndpoint","#fitoRevokeConsent","#fitoSaveMemory","#fitoClearMemory"];
  if(vaultDescriptor){
    if(input)input.disabled=true;
    for(const id of ["#fitoSaveEndpoint","#fitoTestEndpoint","#fitoRevokeConsent"]){const control=$(id);if(control)control.disabled=true;}
    if(status)status.textContent="Fito funciona en modo local. La conexión remota está pausada mientras la bóveda cifrada está activa; no se enviarán preguntas ni contexto a Cloudflare hasta contar con sincronización E2EE por perfil.";
    if(memoryStatus)memoryStatus.textContent="La memoria de Fito permanece dentro del almacenamiento cifrado local de este perfil.";
    if(memory)memory.disabled=false;
    for(const id of ["#fitoSaveMemory","#fitoClearMemory"]){const control=$(id);if(control)control.disabled=false;}
    Promise.resolve(getPref("fitoMemory")).then(value=>{if(memory)memory.value=value||"";}).catch(()=>{});
    renderFitoHistory();
    $("#fitoSaveMemory")?.addEventListener("click",async()=>{try{await setPref("fitoMemory",String(memory?.value||"").trim());if(memoryStatus)memoryStatus.textContent="Memoria local cifrada guardada para este perfil.";toast("Memoria de Fito guardada localmente.");}catch(error){if(memoryStatus)memoryStatus.textContent=error.message;toast(error.message);}});
    $("#fitoClearMemory")?.addEventListener("click",async()=>{if(!confirm("¿Borrar la memoria local de Fito de este perfil? El historial no se modifica."))return;try{await setPref("fitoMemory","");if(memory)memory.value="";if(memoryStatus)memoryStatus.textContent="Memoria local borrada de este perfil.";toast("Memoria local borrada.");}catch(error){if(memoryStatus)memoryStatus.textContent=error.message;toast(error.message);}});
    return;
  }
  if(activeProfileId!=="owner"){
    if(input)input.disabled=true;
    for(const id of ["#fitoSaveEndpoint","#fitoTestEndpoint","#fitoRevokeConsent"]){const control=$(id);if(control)control.disabled=true;}
    if(memory)memory.disabled=false;
    for(const id of ["#fitoSaveMemory","#fitoClearMemory"]){const control=$(id);if(control)control.disabled=false;}
    if(status)status.textContent="Fito IA remoto no está autorizado para este perfil familiar. Se utilizará únicamente el motor local y sus datos separados.";
    if(memoryStatus)memoryStatus.textContent="La memoria se guarda localmente y pertenece solo a este perfil.";
    getPref("fitoMemory").then(value=>{if(memory)memory.value=value||"";}).catch(()=>{});
    renderFitoHistory();
    $("#fitoSaveMemory")?.addEventListener("click",async()=>{try{await setPref("fitoMemory",String(memory?.value||"").trim());if(memoryStatus)memoryStatus.textContent="Memoria local guardada para este perfil.";toast("Memoria de Fito guardada localmente.");}catch(error){if(memoryStatus)memoryStatus.textContent=error.message;toast(error.message);}});
    $("#fitoClearMemory")?.addEventListener("click",async()=>{if(!confirm("¿Borrar la memoria local de Fito de este perfil? El historial no se modifica."))return;try{await setPref("fitoMemory","");if(memory)memory.value="";if(memoryStatus)memoryStatus.textContent="Memoria local borrada de este perfil.";toast("Memoria local borrada.");}catch(error){if(memoryStatus)memoryStatus.textContent=error.message;toast(error.message);}});
    return;
  }
  if(!currentUser||currentMembership?.status!=="active"){
    if(input)input.disabled=true;
    if(memory)memory.disabled=true;
    for(const id of controls){const control=$(id);if(control)control.disabled=true}
    if(status)status.textContent="Inicia sesión con una cuenta autorizada para configurar Fito IA.";
    if(memoryStatus)memoryStatus.textContent="La memoria privada requiere una membresía activa.";
    return;
  }
  if(input)input.disabled=false;
  if(memory)memory.disabled=false;
  for(const id of controls){const control=$(id);if(control)control.disabled=false}
  Promise.all([getFitoRemotePreference("_fitoEndpoint"),getFitoRemotePreference("fitoMemory"),getDoc(doc(cloud,"users",currentUser.uid,"consents","fitoIA"))]).then(([endpoint,memoryValue,consentSnap])=>{
    if(input)input.value=endpoint||"";
    if(memory)memory.value=memoryValue||"";
    if(status){
      const enabled=consentSnap.exists()&&consentSnap.data().enabled===true;
      status.textContent=enabled?"Fito IA en la nube está autorizado para el perfil propietario. La cuenta Firebase autentica la sesión, pero no sustituye la identidad del perfil.":"Configura tu Worker y acepta el aviso de privacidad para activar Fito IA en la nube.";
    }
    if(memoryStatus)memoryStatus.textContent="La memoria se guarda en las preferencias privadas del perfil propietario.";
  }).catch(error=>{if(status)status.textContent=`No se pudo cargar la configuración privada de Fito: ${error.message}`});
  renderFitoHistory();
  $("#fitoSaveMemory")?.addEventListener("click",async()=>{
    try{await setFitoRemotePreference("fitoMemory",String(memory?.value||"").trim());if(memoryStatus)memoryStatus.textContent="Memoria guardada en Firestore para el perfil propietario.";toast("Memoria de Fito guardada.");}
    catch(error){if(memoryStatus)memoryStatus.textContent=error.message;toast(error.message)}
  });
  $("#fitoClearMemory")?.addEventListener("click",async()=>{
    if(!confirm("¿Borrar la memoria privada de Fito guardada en tu cuenta? El historial local no se modifica."))return;
    try{await setFitoRemotePreference("fitoMemory","");if(memory)memory.value="";if(memoryStatus)memoryStatus.textContent="Memoria privada borrada de Firestore.";toast("Memoria borrada.");}
    catch(error){if(memoryStatus)memoryStatus.textContent=error.message;toast(error.message)}
  });
  $("#fitoSaveEndpoint")?.addEventListener("click",async()=>{
    try{
      const value=input.value.trim();
      if(value&&!isAllowedFitoEndpoint(value)){toast("Usa la URL HTTPS de tu Worker propio niumi-fito o niumi-fito seguido de números en workers.dev.");return}
      if(value){
        const accepted=confirm(`AVISO DE PRIVACIDAD DE FITO IA\n\nTu pregunta y tu token de acceso de Firebase se enviarán a este servidor: ${new URL(value).origin}. Configura únicamente un Worker que controles en tu propia cuenta de Cloudflare.\n\nEl Worker autenticado consultará desde Firestore únicamente el perfil propietario explícito (profileId: owner), sus preferencias, memoria, hasta 16 mensajes recientes y hasta 80 registros asociados. Los perfiles familiares locales no se envían ni se mezclan con este contexto. Los datos locales de este dispositivo no se leen ni se envían.\n\n¿Confirmas que controlas ese servidor y aceptas el envío de datos para el perfil propietario?`);
        if(!accepted){const previous=await getFitoRemotePreference("_fitoEndpoint");input.value=previous||"";status.textContent=previous?"Se conserva la conexión anterior.":"Conexión no activada: falta tu consentimiento.";return}
        await setFitoCloudConsent(true);
        await setFitoRemotePreference("_fitoEndpoint",value);
        status.textContent="Endpoint guardado. Consentimiento registrado en Firestore para esta cuenta.";
      }else{
        await setFitoCloudConsent(false);
        await setFitoRemotePreference("_fitoEndpoint","");
        status.textContent="Fito IA desconectado; se usará el modo local.";
      }
      toast("Configuración de Fito guardada.");
    }catch(error){status.textContent=error.message;toast(error.message)}
  });
  $("#fitoRevokeConsent")?.addEventListener("click",async()=>{
    try{
      await setFitoCloudConsent(false);
      await setFitoRemotePreference("_fitoEndpoint","");
      if(input)input.value="";
      status.textContent="Fito IA desactivado y consentimiento revocado en Firestore.";
      toast("Fito IA en la nube desactivado.");
    }catch(error){status.textContent=error.message;toast(error.message)}
  });
  $("#fitoTestEndpoint")?.addEventListener("click",async()=>{
    const value=input.value.trim();
    if(!value){status.textContent="Primero escribe la URL del Worker.";return}
    if(!isAllowedFitoEndpoint(value)){status.textContent="Solo se acepta tu Worker propio niumi-fito o niumi-fito seguido de números en workers.dev.";return}
    status.textContent="Probando conexión…";
    try{const response=await fetch(value,{method:"GET"});if(!response.ok)throw new Error(`HTTP ${response.status}`);const data=await response.json();status.textContent=`Worker accesible${data.model?` · ${data.model}`:""}. La prueba no envía datos personales.`}
    catch(error){status.textContent=`No se pudo verificar: ${error.message}`}
  });
}

let pendingAppleHealthRecords=[];
async function prepareAppleHealthImport(file){
  const preview=$("#appleHealthPreview"),button=$("#appleHealthImport");
  pendingAppleHealthRecords=[];
  if(button)button.disabled=true;
  if(!file){if(preview)preview.textContent="Selecciona el archivo export.xml.";return}
  if(file.size>150*1024*1024)throw new Error("El archivo supera 150 MB.");
  const parsed=parseAppleHealthExport(await file.text());
  if(parsed.length>5000)throw new Error(`La exportación contiene ${parsed.length} registros compatibles. Divide la exportación o selecciona un periodo más pequeño; el límite por importación es 5,000.`);
  pendingAppleHealthRecords=parsed;
  const counts=parsed.reduce((a,r)=>(a[r.kind]=(a[r.kind]||0)+1,a),{});
  if(preview)preview.textContent=`Se encontraron ${parsed.length} registros compatibles: ${Object.entries(counts).map(([k,v])=>`${k}: ${v}`).join(" · ")||"ninguno"}. Se omitirán duplicados ya importados.`;
  if(button)button.disabled=!parsed.length;
}
async function commitAppleHealthImport(){
  if(localDataBlocked)throw new Error("Los datos locales están protegidos para otra cuenta. No se importó nada.");
  if(!pendingAppleHealthRecords.length)throw new Error("Primero selecciona y valida export.xml.");
  const button=$("#appleHealthImport");if(button)button.disabled=true;
  let imported=0,duplicates=0;
  try{
    for(const record of pendingAppleHealthRecords){
      const existing=await getRecord(record.id);
      if(existing){duplicates++;continue}
      await saveRecord(record);imported++;
    }
    pendingAppleHealthRecords=[];
    const preview=$("#appleHealthPreview");
    if(preview)preview.textContent=`Importación terminada: ${imported} nuevos registros y ${duplicates} duplicados omitidos.`;
    toast(`Apple Salud: ${imported} registros importados.`);
    loadHistory("dispositivos");refreshDashboard();
  }catch(error){
    const preview=$("#appleHealthPreview");
    if(preview)preview.textContent=`Importación interrumpida después de guardar ${imported} registros nuevos. Los registros ya guardados se reconocerán como duplicados al reintentar. Pulsa Importar datos seleccionados para continuar. Error: ${error.message}`;
    throw error;
  }finally{
    if(button)button.disabled=pendingAppleHealthRecords.length===0;
  }
}
function bindInventoryEquivalenceFields(form){
 if(!form||form.dataset.inventoryEquivalenceBound==="1")return;
 form.dataset.inventoryEquivalenceBound="1";
 const unit=form.elements.namedItem("unit"),value=form.elements.namedItem("equivalenceValue"),equivalenceUnit=form.elements.namedItem("equivalenceUnit"),density=form.elements.namedItem("densityGPerMl");
 if(!unit||!value||!equivalenceUnit||!density)return;
 const sync=()=>{
  const selected=unit.value,eq=equivalenceUnit.value,discrete=selected==="pieza"||selected==="paquete",volume=selected==="ml"||selected==="L"||(discrete&&(eq==="ml"||eq==="L"));
  value.closest(".field").hidden=!discrete;
  equivalenceUnit.closest(".field").hidden=!discrete;
  density.closest(".field").hidden=!volume;
 };
 unit.addEventListener("change",sync);
 equivalenceUnit.addEventListener("change",sync);
 sync();
}
function bindGenerateRoutineDraft(){const button=$("#generateRoutineDraft");if(!button||button.dataset.bound)return;button.dataset.bound="1";button.addEventListener("click",async()=>{const config=await getPref("personalizationConfig")||{},responses=await getPref("assessmentResponses")||{},assessment=config.confirmed===true?config.evaluation:null,all=await allRecords(),recoveryRecord=all.filter(r=>r.kind==="recuperacion").sort((x,y)=>String(y.createdAt).localeCompare(String(x.createdAt)))[0],sleepRecord=all.filter(r=>r.kind==="sueno").sort((x,y)=>String(y.createdAt).localeCompare(String(x.createdAt)))[0],recovery={...(recoveryRecord?.data||{}),sleepHours:isRecordFresh(sleepRecord,{now:new Date(),maxAgeHours:36})?Number(sleepRecord?.data?.hours)||null:null,sleepRecordedAt:sleepRecord?.createdAt||null,recordedAt:recoveryRecord?.createdAt||null},draft=buildAdaptiveRoutine({equipment:$("#routineEquipment").value,minutes:Number($("#routineMinutes").value),experience:$("#routineExperience").value,goal:assessment?.exercise?.goal||"general",assessment,recovery,preferences:config.confirmed===true?responses:{},now:new Date()});if(draft.status==="draft"){const catalogDraft=buildCatalogRoutine({equipment:$("#routineEquipment").value,minutes:Number($("#routineMinutes").value),experience:$("#routineExperience").value,goal:assessment?.exercise?.goal||"general",catalog:EXERCISE_CATALOG});draft.items=catalogDraft.items;draft.message=catalogDraft.message;}const host=$("#routineDraftOutput");host.innerHTML=draft.status==="review_required"?'<b>Necesitas revisar tu evaluación antes de generar una rutina.</b><p>'+esc(draft.message)+'</p>':'<b>'+(draft.status==="recovery"?"Opción suave de recuperación":"Sesión sugerida")+' · '+draft.duration+' minutos</b><p>'+esc(draft.message)+'</p>'+draft.items.map(x=>'<div class="list-item"><div><b>'+esc(x.name)+'</b><small>'+x.sets+' series · '+esc(x.reps)+' · descanso '+esc(x.rest)+'</small></div></div>').join("")+'<button class="btn btn-outline" type="button" id="saveRoutineDraft">Guardar este borrador</button>';const save=$("#saveRoutineDraft");if(save)save.onclick=async()=>{const now=new Date().toISOString();await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),kind:"rutinas",data:{name:"Rutina sugerida "+draft.duration+" min",equipment:draft.equipment,goal:draft.goal,duration:draft.duration,items:draft.items,exercises:draft.items.map(item=>({...item,rest:Number.isFinite(Number.parseInt(item.rest,10))?Number.parseInt(item.rest,10):null})),source:"daily-guidance"},createdAt:now,updatedAt:now,source:"local"});const date=localTrainingDateKey(new Date());const existing=(await allRecords(activeProfileId)).find(record=>record.kind==="training-session"&&record.id==="training-day-"+activeProfileId+"-"+date);const plannedExercises=draft.items.map(item=>{const exercise=EXERCISE_CATALOG.find(candidate=>candidate.id===item.exerciseId||candidate.name===item.name);if(!exercise)return null;return {exerciseId:exercise.id,name:exercise.name,pattern:exercise.pattern,primaryMuscles:exercise.primaryMuscles,equipment:exercise.equipment,loadType:exercise.loadType,loadLabel:exercise.loadLabel,plannedSets:Number(item.sets)||2,plannedReps:item.seconds?null:Number.parseInt(item.reps,10)||8,plannedSeconds:item.seconds||null,plannedRir:2,status:"planned",sets:[]};}).filter(Boolean);if(plannedExercises.length){const daily=createDailyTrainingSessionRecord({profileId:activeProfileId,date,plannedExercises,existing,now:new Date()});await saveRecord(daily,activeProfileId);}toast("Rutina guardada en Mis rutinas y añadida a Sesión de hoy como planificada.");};});}
function bindPage(key){if(key==="gamificacion"){bindRankIdentityControls();bindRankWorkerControls();renderGamificationPage();return}if(key==="checkin"){bindDailyReview();return}if(key==="ejercicio"){loadTrainingToday();loadExerciseInsights();loadExerciseRecoveryInsights();bindGenerateRoutineDraft();}if(key==="trainingTodayPage")loadTrainingToday();if(key==="trainingProgressPage")loadExerciseInsights();if(key==="trainingRecoveryPage")loadExerciseRecoveryInsights();if(key==="trainingRoutinePage")bindGenerateRoutineDraft();if(key==="ejercicio"||key==="trainingProgressPage"){const trendButton=$("#showExerciseTrend");if(trendButton&&!trendButton.dataset.bound){trendButton.dataset.bound="1";trendButton.addEventListener("click",loadExerciseTrend);$("#exerciseTrendName")?.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();loadExerciseTrend();}});}}if(key==="agenda")bindWeeklyTrainingAgenda();if(key==="inventario")bindInventoryEquivalenceFields($("#recordForm"));if(key==="nutricion")loadNutritionTools();if(key==="perfil")bindAssessmentPanel({getPref,setPref,getProfileId:()=>activeProfileId,toast});if(key==="progreso"){loadProgressSmartSummary();}if(key==="ajustes"){loadExperienceMode();$("#saveExperienceMode")?.addEventListener("click",async()=>{const mode=$("#experienceMode").value;await setPref("experienceMode",mode);const presentation=buildExperiencePresentation(mode);document.body.dataset.experienceMode=presentation.mode;document.body.dataset.showSecondaryMetrics=String(presentation.showSecondaryMetrics);document.body.dataset.compactForms=String(presentation.compactForms);document.body.dataset.showProgressGraphs=String(presentation.showProgressGraphs);document.body.dataset.preserveAllModules=String(presentation.preserveAllModules);toast("Modo de uso guardado para este perfil.");});}if(key==="fito")bindFitoSettings();if(key==="privacidad")bindPrivacyControls();if(key==="familia")bindFamilyAdmin();let s=$("#search-"+key),d=$("#date-"+key);if(s)s.addEventListener("input",()=>loadHistory(key));if(d)d.addEventListener("change",()=>loadHistory(key));let form=$("#recordForm");if(key==="hidratacion")bindHydrationSweeteningFields(form);if(form){const requiredByKind={nutricion:["food"],alimentos:["food"],recetas:["name"],ejercicio:["activity"],hidratacion:["amount"],sueno:["hours"],habitos:["habit"],digestiva:["symptom"],suplementos:["product"],medicamentos:["medicine"],laboratorios:["test"],cardiovascular:["systolic"],mental:["mood"],deportivo:["test"],lesiones:["area"],sustancias:["substance"],compras:["product"],profesionales:["name"],dispositivos:["device"],ciencia:["topic"],progreso:["measure","value"],plansemanal:["day"],rutinas:["name"],objetivos:["goal"],recuperacion:["fatigue"],listaCompras:["item"],presupuesto:["concept"],agenda:["title"],checkin:["energy"],fitoDiario:["question"],fuentes:["title"]};for(const name of requiredByKind[key]||[]){const c=form.elements.namedItem(name);if(c){c.required=true;c.setAttribute("aria-required","true")}}form.addEventListener("submit",async e=>{e.preventDefault();if(form.dataset.busy)return;form.dataset.busy="1";const submitBtn=form.querySelector('button[type="submit"]');if(submitBtn){submitBtn.disabled=true;submitBtn.setAttribute("aria-busy","true")}try{let data=Object.fromEntries(new FormData(form).entries());if(key==="nutricion"&&!pendingMealNutritionCalculation&&pendingNaturalMealCalculator&&pendingNaturalMealAutoCalculate&&document.querySelector(".natural-food-catalog-choice")?.value){await pendingNaturalMealCalculator();data=Object.fromEntries(new FormData(form).entries());}if(!validateForm(form))return;if(key==="ajustes"){await setPref("settings",data);for(const [k,v] of Object.entries(data))await setPref(k,v);toast("Preferencias guardadas y sincronizadas cuando hay una cuenta conectada.");return}if(key==="perfil"){await setPref("profile",data);if(data.displayName)await setPref("displayName",data.displayName);toast("Perfil guardado localmente.");$("#heroTitle").innerHTML=data.displayName?`Qué gusto verte,<br><em>${esc(data.displayName)}.</em>`:"Tu bienestar,<br><em>a tu ritmo.</em>";return}let rec,wasEditing=!!editingId;if(editingId){let existing=await getRecord(editingId);if(!existing){editingId=null;toast("Ese registro ya no está disponible para editar.");return}/* Fusionar sobre lo existente: el formulario manda en sus campos (incluidos vacíos explícitos) y los vínculos no-formulario sobreviven; lo estructurado (ingredients/exercises array) no se destruye con el string del formulario. */data={...existing.data,...data};for(const [field,value] of Object.entries(existing.data||{})){if(value&&typeof value==="object"&&typeof data[field]==="string")data[field]=value}if(key==="agenda"&&/entrenamiento/i.test(String(data.type||""))&&existing?.data?.routineSnapshot)data={...data,routineId:existing.data.routineId,routineName:existing.data.routineName,routineGoal:existing.data.routineGoal,routineSnapshot:existing.data.routineSnapshot};if(key==="listaCompras"&&existing?.kind==="listaCompras")data=mergeShoppingItemEdit(existing.data,data);if(key==="nutricion")data=attachMealNutritionCalculation(data,pendingMealNutritionCalculation,{profileId:activeProfileId,description:data.food});if(key==="hidratacion")data=attachHydrationNutritionEstimate(data);rec={...existing,data,updatedAt:new Date().toISOString()}}else{if(key==="nutricion")data=attachMealNutritionCalculation(data,pendingMealNutritionCalculation,{profileId:activeProfileId,description:data.food});if(key==="hidratacion")data=attachHydrationNutritionEstimate(data);rec={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),kind:key,data,createdAt:new Date().toISOString(),source:"local"}}let previousHydrationRecordId=null,hydrationDetails=null,hydrationVolume=null;
if(key==="nutricion"){
 previousHydrationRecordId=rec.data.hydrationRecordId||null;
 const beverage=parseNaturalFoodDescription(data.food).items.find(item=>item.id==="beverage");
 hydrationDetails=beverage?.details||null;
 const volumeInput=$("#naturalFoodBeverageVolume");
 hydrationVolume=volumeInput?Number(volumeInput.value):Number(hydrationDetails?.volumeMl);
 const validHydration=!!hydrationDetails&&Number.isFinite(hydrationVolume)&&hydrationVolume>0&&hydrationVolume<=20000;
 if(validHydration)rec.data={...rec.data,hydrationRecordId:previousHydrationRecordId||(crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()))};
 else {const {...mealData}=rec.data;delete mealData.hydrationRecordId;rec.data=mealData;}
}
if(key==="nutricion"){
 let hydrationRecord=null,deleteHydrationIds=[];
 if(rec.data.hydrationRecordId&&hydrationDetails){
  const hydrationId=rec.data.hydrationRecordId,existingHydration=await getRecord(hydrationId),details=hydrationDetails,now=new Date().toISOString();
  const sweetening=details.sweetening==="unsweetened"?"Sin endulzar":details.sweetenerType==="sugar"?"Con azúcar":details.sweetenerType==="honey"?"Con miel":details.sweetenerType==="non_sugar_sweetener"?"Con edulcorante":"No sé / no recuerdo";
  const hydrationData=attachHydrationNutritionEstimate({drink:details.type==="plain-water"?"Agua natural":details.type==="mineral-water"?"Agua mineral":"Agua de sabor",flavor:details.name==="Agua de jamaica"?"Jamaica":details.name.replace(/^Agua de /,""),sweetening,sweetenerGrams:details.sweetenerAmount??"",amount:String(hydrationVolume),notes:"Enviado automáticamente desde el registro de comida. "+(details.volumeEstimated?"Volumen estimado por vaso; puedes editarlo.":"Volumen indicado o ajustado antes de guardar."),sourceMealRecordId:rec.id,volumeEstimated:!!details.volumeEstimated,glassCount:details.glassCount??null});
  hydrationRecord={id:hydrationId,kind:"hidratacion",profileId:activeProfileId,data:hydrationData,createdAt:existingHydration?.createdAt||now,updatedAt:now,source:"nutrition-description"};
 }else if(previousHydrationRecordId){deleteHydrationIds.push(previousHydrationRecordId);}
 await saveMealHydrationRecordsAtomically(hydrationRecord?[rec,hydrationRecord]:[rec],{deleteIds:deleteHydrationIds});
}else{await saveRecord(rec);}
if(wasEditing){editingId=null;form.querySelector('button[type="submit"]').textContent="Guardar registro"}form.reset();if(key==="nutricion"){pendingMealNutritionCalculation=null;renderNaturalFoodReview("",{autoCalculate:false});}toast(wasEditing?"Registro actualizado.":"Registro guardado en este dispositivo.");loadHistory(key);loadModuleInsights(key);refreshDashboard();if(key==="nutricion")loadNutritionTools();if(key==="alimentos"){loadFoodCatalog();bindFoodCsvImport();}if(key==="progreso")loadProgressSmartSummary();if(key==="ejercicio"||key==="trainingProgressPage")loadExerciseInsights();if(key==="hidratacion")loadHydrationTools();if(key==="recetas")initRecipeBuilder()}catch(err){toast("No se pudo guardar: "+(err?.message||err))}finally{delete form.dataset.busy;if(submitBtn){submitBtn.disabled=false;submitBtn.removeAttribute("aria-busy")}}});}let chat=$("#chatForm");if(chat){document.querySelectorAll("[data-fito-prompt]").forEach(b=>b.addEventListener("click",()=>{const input=$("#chatText");input.value=b.dataset.fitoPrompt;$("#chatForm").requestSubmit()}));}if(chat)chat.addEventListener("submit",async e=>{e.preventDefault();let input=$("#chatText"),v=input.value.trim(),send=$("#fitoSend"),status=$("#fitoChatStatus");if(!v||send?.disabled)return;let box=$("#chatBox");const userBubble=document.createElement("div");userBubble.className="bubble user";userBubble.textContent=v;box.append(userBubble);const pending=document.createElement("div");pending.className="bubble fito-pending";pending.textContent="Fito está analizando tus registros…";box.append(pending);box.scrollTop=box.scrollHeight;if(send)send.disabled=true;if(input)input.disabled=true;if(status)status.textContent="Consultando tu contexto personal…";const fitoProfileId=activeProfileId;try{const answer=await fitoReply(v);if(activeProfileId!==fitoProfileId){pending.textContent="El perfil cambió durante la consulta; la conversación no se guardó en otro perfil.";return;}pending.remove();const answerBubble=document.createElement("div");answerBubble.className="bubble";answerBubble.textContent=answer;box.append(answerBubble);await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),kind:"fitoDiario",profileId:fitoProfileId,data:{topic:"Conversación",question:v,action:answer},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),source:"local"},fitoProfileId);if(status)status.textContent="Conversación guardada en tu historial privado.";}catch(err){pending.textContent="No pude completar la consulta. Inténtalo de nuevo.";if(status)status.textContent=`Error: ${err.message}`;}finally{if(send)send.disabled=false;if(input){input.disabled=false;input.value="";input.focus()}box.scrollTop=box.scrollHeight;}});if(key==="dispositivos"){$("#refreshDevices")?.addEventListener("click",loadDevices);$("#deviceList")?.addEventListener("click",e=>{const b=e.target.closest("[data-remove-device]");if(b)removeDeviceRegistry(b.dataset.removeDevice).catch(err=>toast("No se pudo quitar: "+err.message))});$("#appleHealthFile")?.addEventListener("change",e=>prepareAppleHealthImport(e.target.files?.[0]).catch(err=>{const p=$("#appleHealthPreview");if(p)p.textContent=err.message;toast(err.message)}));$("#appleHealthImport")?.addEventListener("click",()=>commitAppleHealthImport().catch(err=>toast(err.message)));loadDevices()}if(key==="reportes"){bindExportButtons();renderReports();$("#reportRange")?.addEventListener("change",renderReports)}if(key==="ajustes")bindExportButtons();if(key==="nutricion"){loadNutritionTools();const foodInput=$("#recordForm")?.elements.namedItem("food");if(foodInput){foodInput.addEventListener("input",()=>renderNaturalFoodReview(foodInput.value));renderNaturalFoodReview(foodInput.value);}let calc=$("#calculateNutrition");if(calc)calc.addEventListener("click",calculateNutrition)}if(key==="privacidad"){}if(key==="perfil")loadProfile();if(key==="alimentos"){loadFoodCatalog();bindMexicanFoodIndex();bindFoodCsvImport();}if(key==="ejercicio")loadExerciseInsights();if(key==="hidratacion")loadHydrationTools();if(key==="recetas"){initRecipeBuilder();loadSmartMealPlanner()}if(key==="plansemanal")initWeeklyMenu();if(key==="listaCompras")loadSmartShopping();if(key==="rutinas")initRoutineLibrary()}
function getRecord(id){if(localDataBlocked)return Promise.resolve(undefined);if(activeRecipientStorageContext.isActive){const grant=activeRecipientStorageContext.current;return activeRecipientStorageContext.resolve(grant.profileId).getRecord(id).then(r=>r&&((r.profileId||grant.profileId)===grant.profileId)?r:undefined);}if(vaultDescriptor)return encryptedStorage().getRecord(id).then(r=>r&&((r.profileId||"owner")===activeProfileId)?r:undefined);return new Promise((res,rej)=>{let r=txStore(STORE).get(id);r.onsuccess=()=>res(r.result&&((r.result.profileId||"owner")===activeProfileId)?r.result:undefined);r.onerror=()=>rej(r.error)})}
async function editRecord(id,key){
 let r=await getRecord(id),form=$("#recordForm");if(!r||!form)return;
 editingId=id;
 // El cálculo y el panel de otra comida no sobreviven a la edición: solo el
 // snapshot propio del registro (si sigue vigente) queda como pendiente, y
 // el panel se re-renderiza con su descripción sin auto-calcular al guardar
 // si la persona no toca descripción, ficha ni gramos.
 pendingMealNutritionCalculation=key==="nutricion"?pendingCalculationForEditedMeal(r.data,{profileId:activeProfileId}):null;
 pendingNaturalMealCalculator=null;pendingNaturalMealAutoCalculate=false;
 form.reset();
 Object.entries(r.data||{}).forEach(([k,v])=>{let el=form.elements.namedItem(k);if(el&&v!==null&&v!==undefined&&typeof v!=="object")el.value=v});
 ["unit","equivalenceUnit"].forEach(k=>form.elements.namedItem(k)?.dispatchEvent(new Event("change")));
 if(key==="hidratacion")bindHydrationSweeteningFields(form);
 if(key==="nutricion")renderNaturalFoodReview(form.elements.namedItem("food")?.value||"",{autoCalculate:false});
 form.querySelector('button[type="submit"]').textContent="Actualizar registro";form.scrollIntoView({behavior:scrollBehavior(),block:"center"});toast("Editando registro. Guarda para aplicar los cambios.")
}
async function deleteRecordSilently(id){if(!id)return;if(activeRecipientStorageContext.isActive){const grant=activeRecipientStorageContext.current;await activeRecipientStorageContext.resolve(grant.profileId).deleteRecord(id);refreshSyncIndicator();return}if(vaultDescriptor){await encryptedStorage().deleteRecord(id);refreshSyncIndicator();return}const updatedAt=new Date().toISOString(),op={opId:`record:${id}`,entity:"record",action:"delete",id,profileId:activeProfileId,updatedAt,createdAt:updatedAt};await new Promise((resolve,reject)=>{const tx=db.transaction(familyProfiles.some(p=>p.id!=="owner")?[STORE]:[STORE,OUTBOX],"readwrite");tx.objectStore(STORE).delete(id);if(!familyProfiles.some(p=>p.id!=="owner"))tx.objectStore(OUTBOX).put(op);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});refreshSyncIndicator();if(currentUser)flushOutbox().catch(()=>setCloudStatus("Eliminación guardada · pendiente de sincronizar"));}
async function deleteRecord(id,key){const visible=await getRecord(id);if(!visible){toast("Ese registro no pertenece al perfil activo.");return}if(!confirm("¿Eliminar este registro de este dispositivo?"))return;if(activeRecipientStorageContext.isActive){const grant=activeRecipientStorageContext.current;await activeRecipientStorageContext.resolve(grant.profileId).deleteRecord(id);refreshSyncIndicator();toast("Registro eliminado del perfil compartido en este dispositivo.");await loadHistory(key);await refreshDashboard();if(key==="hidratacion")await loadHydrationTools();if(key==="nutricion")await loadNutritionTools();return}if(vaultDescriptor){await encryptedStorage().deleteRecord(id);refreshSyncIndicator();toast("Registro eliminado del almacenamiento cifrado local.");await loadHistory(key);await refreshDashboard();if(key==="hidratacion")await loadHydrationTools();if(key==="nutricion")await loadNutritionTools();return}const updatedAt=new Date().toISOString(),op={opId:`record:${id}`,entity:"record",action:"delete",id,profileId:activeProfileId,updatedAt,createdAt:updatedAt};await new Promise((resolve,reject)=>{const tx=db.transaction(familyProfiles.some(p=>p.id!=="owner")?[STORE]:[STORE,OUTBOX],"readwrite");tx.objectStore(STORE).delete(id);if(!familyProfiles.some(p=>p.id!=="owner"))tx.objectStore(OUTBOX).put(op);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});refreshSyncIndicator();if(currentUser)flushOutbox().catch(()=>setCloudStatus("Eliminación guardada · pendiente de sincronizar"));toast("Registro eliminado de este dispositivo.");loadHistory(key);refreshDashboard();if(key==="hidratacion")loadHydrationTools();if(key==="nutricion")loadNutritionTools();}
function validateForm(form){
 const limits={age:[16,110],height:[80,250],weight:[20,400],targetWeight:[20,400],calories:[0,15000],protein:[0,1000],carbs:[0,1500],fat:[0,1000],amount:[0,100000],duration:[0,1440],sets:[0,100],rpe:[1,10],hunger:[1,10],satiety:[1,10],energy:[1,10],stress:[1,10],fatigue:[1,10],soreness:[1,10],quality:[1,5],recovery:[1,5],servings:[1,1000],minutes:[0,1440],rest:[0,3600],frequency:[0,14],hours:[0,24],year:[1900,new Date().getFullYear()+1],cost:[0,10000000],sweetenerGrams:[0,1000]};
 const isHydrationForm=!!(form.elements?.namedItem?.("sweetening")&&form.elements?.namedItem?.("drink"));
 if(isHydrationForm){const amountEl=form.elements.namedItem("amount");if(!amountEl||amountEl.value===""||!(Number(amountEl.value)>0)){amountEl?.focus();toast("Indica la cantidad de bebida en ml (mayor que 0); no se presupone ningún vaso.");return false;}}
 for(const el of form.querySelectorAll("input[type=number]")){if(el.value==="")continue;const n=Number(el.value),key=el.name,range=limits[key];if(!Number.isFinite(n)||n<0||(range&&(n<range[0]||n>range[1]))){el.setAttribute("aria-invalid","true");el.focus();const label=form.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()||key;toast(range?`Revisa «${label}»: el valor debe estar entre ${range[0]} y ${range[1]}.`:"Revisa el valor numérico; no se permiten cantidades negativas.");return false}else el.removeAttribute("aria-invalid")}
 const source=form.elements?.namedItem?.("url"),sourceValue=String(source?.value||"").trim();
 if(source&&sourceValue&&!/^10\.\d{4,9}\/\S+$/i.test(sourceValue)&&!/^https:\/\/\S+$/i.test(sourceValue)){source.focus();toast("Revisa la fuente: escribe un DOI (10.xxxx/…) o una URL https://…");return false}
 return true;
}
async function loadProfile(){let p=await getPref("profile")||{};Object.entries(p).forEach(([k,v])=>{let el=document.querySelector(`[name="${k}"]`);if(el)el.value=v})}
const historyLoadTokens=new Map();
async function loadHistory(key){let el=$("#history-"+key);if(!el)return;const token=(historyLoadTokens.get(key)||0)+1;historyLoadTokens.set(key,token);el.setAttribute("aria-busy","true");try{await loadHistoryInner(key,el,token)}catch(error){if(historyLoadTokens.get(key)!==token||!el.isConnected)return;el.innerHTML='<div class="empty-state" role="alert"><b>No se pudo cargar el historial</b><p>'+esc(error?.message||"Ocurrió un error al leer tus registros en este dispositivo.")+'</p><button class="btn btn-gold" type="button" data-retry-history="'+esc(key)+'">Reintentar</button></div>'}finally{if(historyLoadTokens.get(key)===token)el.removeAttribute("aria-busy")}}
async function loadHistoryInner(key,el,token){let search=$("#search-"+key)?.value.trim().toLowerCase()||"",date=$("#date-"+key)?.value||"";let recs=(await allRecords()).filter(r=>r.kind===key);if(historyLoadTokens.get(key)!==token||!el.isConnected)return;recs=recs.filter(r=>!date||localDateKey(r.createdAt)===date).filter(r=>!search||JSON.stringify(r.data).toLowerCase().includes(search)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,100);if(!recs.length){const emptyCopy={nutricion:["Aún no registras comidas","Escribe tu primera comida en lenguaje natural y NIÚMI la revisa contigo.","Registrar mi primera comida"],ejercicio:["Aún no registras entrenamiento","Arma tu sesión de hoy o registra la que ya hiciste.","Registrar entrenamiento"],progreso:["Aún no hay mediciones","Registra peso o cintura para ver tu evolución y la comparativa de 4 semanas.","Registrar medición"],habitos:["Aún no registras hábitos","Define un hábito y márcalo con un toque desde Hoy.","Registrar hábito"]}[key]||["Aún no hay registros","Cuando guardes el primero, aparecerá aquí.","Crear el primer registro"];el.innerHTML='<div class="empty-state"><b>'+esc(emptyCopy[0])+'</b><p>'+esc(emptyCopy[1])+'</p><button class="btn btn-gold" type="button" data-focus-form>'+esc(emptyCopy[2])+'</button></div>';return}el.innerHTML=recs.map(r=>{let vals=Object.values(r.data).filter(v=>v&&typeof v!=="object");let title=vals[0]||labels[key];let sub=vals.slice(1,3).join(" · ");const canStart=key==="agenda"&&/entrenamiento/i.test(String(r.data?.type||""))&&r.data?.routineSnapshot?.exercises?.length&&!r.data?.sourceExerciseRecordId;return `<div class="list-item"><div class="record-copy"><b>${esc(title)}</b><small>${esc(sub||new Date(r.createdAt).toLocaleString("es-MX"))}</small>${key==="ciencia"||key==="fuentes"?`<small>${esc(r.data?.evidence||r.data?.type||"Tipo de evidencia sin declarar")} · declarado por ti · no verificado</small>`:""}<small>Creado: ${new Date(r.createdAt).toLocaleString("es-MX")}${r.updatedAt?` · Modificado: ${new Date(r.updatedAt).toLocaleString("es-MX")}`:""}</small>${r.data?.routineName?`<small>Rutina: ${esc(r.data.routineName)} · ${r.data.routineSnapshot?.exercises?.length||0} ejercicios</small>`:""}${key==="listaCompras"?`<small>Cantidad: ${esc(r.data?.quantity||"Sin cantidad")}</small><small>Estado de compra: ${esc(r.data?.status||"Pendiente")}</small>${r.data?.receiptStatus==="Recibido"?`<small>Recepción: confirmada · ${esc(r.data?.receivedAt||"")}</small>`:r.data?.status==="Comprado"?`<details class="shopping-receipt"><summary>Sumar a inventario (opcional)</summary><form data-shopping-receipt="${esc(r.id)}"><div class="form-grid"><label class="field">Cantidad realmente recibida<input name="quantity" type="number" min="0.001" step="any" required></label><label class="field">Unidad<select name="unit" required><option value="">Selecciona…</option><option>g</option><option>kg</option><option>ml</option><option>L</option><option>pieza</option><option>paquete</option></select></label><label class="field">Guardar en<select name="storage" required><option value="">Selecciona…</option><option>Refrigerador</option><option>Congelador</option><option>Despensa</option></select></label><label class="field">Caducidad (opcional)<input name="expiry" type="date"></label></div><button class="mini-btn" type="submit">Confirmar recepción</button><small>Solo entra a inventario lo que confirmes aquí; nunca se copia la cantidad planeada en silencio.</small></form></details>`:""}${r.data?.originKey?`<small>Origen: ${esc(r.data.originKey.startsWith("weekly-menu:")?"Menú semanal":r.data.originKey.startsWith("recipe:")?"Receta":"Generado automáticamente")}</small>`:"<small>Artículo agregado manualmente</small>"}`:r.data?.status?`<small>Estado: ${esc(r.data.status)}</small>`:""}</div><div class="record-actions">${key==="listaCompras"?`<button class="mini-btn" type="button" data-shopping-toggle="${esc(r.id)}" aria-pressed="${r.data?.status==="Comprado"}" aria-label="${r.data?.status==="Comprado"?"Marcar pendiente":"Marcar comprado"}: ${esc(r.data?.item||"artículo")}">${r.data?.status==="Comprado"?"✓ Comprado":"Marcar comprado"}</button>`:""}${canStart?`<button class="mini-btn" data-start-training="${esc(r.id)}">Iniciar sesión</button>`:""}<button class="mini-btn" data-edit="${esc(r.id)}" aria-label="Editar registro">Editar</button><button class="mini-btn danger" data-delete="${esc(r.id)}" aria-label="Eliminar registro">Eliminar</button></div></div>`}).join("");el.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>editRecord(b.dataset.edit,key));el.querySelectorAll("[data-delete]").forEach(b=>b.onclick=()=>deleteRecord(b.dataset.delete,key));el.querySelectorAll("[data-start-training]").forEach(b=>b.onclick=()=>openTrainingExecution(b.dataset.startTraining));
el.querySelectorAll("[data-shopping-toggle]").forEach(button=>button.addEventListener("click",async()=>{
 const profileId=activeProfileId,rows=await allRecords(profileId);if(profileId!==activeProfileId)return;
 const record=rows.find(row=>row.id===button.dataset.shoppingToggle&&row.kind==="listaCompras");if(!record)return;
 const bought=record.data?.status==="Comprado";
 await saveRecord({...record,data:{...record.data,status:bought?"Pendiente":"Comprado"},updatedAt:new Date().toISOString()},profileId);
 toast(bought?"Marcado pendiente.":"✓ Comprado. Si quieres, súmalo a inventario confirmando cantidad y caducidad.");
 loadHistory("listaCompras");loadSmartShopping();
}));
el.querySelectorAll("[data-shopping-receipt]").forEach(form=>form.addEventListener("submit",async event=>{
 event.preventDefault();
 const button=form.querySelector('[type="submit"]');if(button)button.disabled=true;
 try{
  const profileId=activeProfileId;
  const rows=await allRecords(profileId);if(profileId!==activeProfileId)return;
  const shopping=rows.find(row=>row.id===form.dataset.shoppingReceipt&&row.kind==="listaCompras");
  if(!shopping){toast("El artículo de compra ya no está disponible.");return;}
  const values=Object.fromEntries(new FormData(form).entries());
  const result=prepareShoppingReceipt({shoppingRecord:shopping,inventoryRecords:rows.filter(row=>row.kind==="inventario"),quantity:values.quantity,unit:values.unit,storage:values.storage,expiry:values.expiry||"",now:new Date().toISOString()});
  if(!result.ok){
   const messages={PURCHASE_NOT_CONFIRMED:"Primero marca el artículo como Comprado.",RECEIVED_QUANTITY_INVALID:"Indica una cantidad recibida mayor que cero.",RECEIVED_UNIT_INVALID:"Selecciona una unidad válida.",RECEIVED_STORAGE_INVALID:"Selecciona dónde guardar el producto.",RECEIVED_EXPIRY_INVALID:"La fecha de caducidad no es válida.",RECEIVED_EXPIRY_PAST:"Esa caducidad ya pasó: no se registra como disponible. Revisa la fecha.",RECEIPT_LINK_ALREADY_EXISTS:"El artículo ya tiene una recepción vinculada.",SHOPPING_ITEM_NAME_REQUIRED:"El artículo no tiene nombre."};
   toast(messages[result.error]||"No se pudo preparar la recepción.");return;
  }
  if(profileId!==activeProfileId)return;
  if(!result.alreadyReceived)await saveRecord({...result.inventoryRecord,profileId:result.inventoryRecord.profileId||profileId},profileId);
  if(profileId!==activeProfileId)return;
  await saveRecord({...result.shoppingRecord,profileId:result.shoppingRecord.profileId||profileId},profileId);
  toast(result.alreadyReceived?"Se recuperó el vínculo de recepción sin duplicar inventario.":"Recepción registrada. La existencia ya está disponible en inventario.");
  await loadHistory(key);await refreshDashboard();
 }catch(error){console.error("NIÚMI: error al registrar recepción",error);toast("No se pudo completar la recepción. Puedes reintentar sin duplicar existencias.");}
 finally{if(button)button.disabled=false;}
}));}
let homeTrendWindow=28;
function renderHomeWellbeingTrends(records,profileId){
 const host=$("#homeWellbeingTrends");if(!host)return;
 const model=buildWellbeingTrends({records,profileId,now:new Date(),windowDays:homeTrendWindow});
 const guidance=buildWellbeingRecommendations({trends:model,profileId,now:new Date()});
 const windowButtons=[7,28,90].map(days=>'<button type="button" class="home-trend-filter '+(days===homeTrendWindow?'active':'')+'" data-home-trend-window="'+days+'" aria-pressed="'+String(days===homeTrendWindow)+'">'+days+' días</button>').join("");
 const metricCards=model.metrics.map(item=>{
  let detail=item.currentCount+" "+item.unit+" en el periodo · "+item.previousCount+" en el anterior";
  if(item.id==="sleep")detail=item.currentAverageHours===null?"Promedio actual no disponible":item.currentAverageHours+" h promedio actual"+(item.sleepComparisonAvailable?" · "+(item.averageDeltaHours>0?"+":"")+item.averageDeltaHours+" h frente al periodo anterior":" · sin comparación suficiente");
  const deltaLabel={no_data:"Sin registros en ambos periodos",none_current:"Sin registros en el periodo actual",new_records:"Hay registros actuales; no había en el periodo anterior",same:"Mismo número de registros",more_records:"Más registros que en el periodo anterior",fewer_records:"Menos registros que en el periodo anterior"}[item.direction];
  return '<article class="home-trend-metric"><b>'+esc(item.label)+'</b><strong>'+item.currentCount+'</strong><span>'+esc(detail)+'</span><small>'+esc(deltaLabel)+'</small></article>';
 }).join("");
 const weight=model.weight.currentCount>=2?'<div class="home-trend-weight"><b>Evolución de peso registrada</b><span>'+model.weight.first.value+' → '+model.weight.last.value+' kg</span><small>Cambio entre la primera y última medición del periodo: '+(model.weight.change>0?"+":"")+(model.weight.change===null?"—":model.weight.change)+" kg</small></div>":'<div class="home-trend-weight"><b>Evolución de peso</b><span>Datos insuficientes</span><small>Se necesitan al menos dos mediciones válidas en el periodo.</small></div>';
 host.innerHTML='<div class="home-trend-toolbar"><div class="home-trend-filters" role="group" aria-label="Periodo de comparación">'+windowButtons+'</div><small>Periodo actual frente al periodo anterior de igual duración</small></div><div class="home-trend-grid">'+metricCards+'</div>'+weight+'<section class="home-trend-guidance" aria-labelledby="homeTrendGuidanceTitle"><h4 id="homeTrendGuidanceTitle">Qué puedes hacer con estos datos</h4><div class="home-trend-guidance-list">'+guidance.items.map(item=>'<article class="home-trend-guidance-item"><b>'+esc(item.title)+'</b><p>'+esc(item.message)+'</p><small>'+esc(item.limitation)+'</small></article>').join('')+'</div><p class="home-trend-note">'+esc(guidance.note)+'</p></section>'+'<p class="home-trend-note">'+esc(model.note)+'</p>';
 host.querySelectorAll("[data-home-trend-window]").forEach(button=>button.addEventListener("click",()=>{homeTrendWindow=Number(button.dataset.homeTrendWindow);renderHomeWellbeingTrends(records,profileId);}));
}
function renderHomeExperience({records,snapshot,profileId,focuses}){
 const model=buildHomeExperience({records,snapshot,profileId,focuses});
 const metrics=$("#homeFocusMetrics");
 if(metrics)metrics.innerHTML=model.metrics.length?model.metrics.map(item=>'<button class="home-focus-metric" type="button" data-known="'+String(item.known)+'" data-open="'+esc(item.page)+'"><span>'+esc(item.label)+'</span><strong>'+esc(item.value)+'</strong><small>'+esc(item.detail)+'</small></button>').join(""):'<div class="empty-inline">Sin indicadores visibles. Toca Editar para mostrar los que quieras.</div>';
 const categories=$("#homeHealthCategories");
 if(categories)categories.innerHTML=model.categories.map(item=>'<button class="home-health-category" type="button" data-open="'+esc(item.page)+'"><b>'+esc(item.label)+'</b><span>'+esc(item.description)+'</span><small>'+item.count+' registro(s) en este perfil · Abrir →</small></button>').join("");
 const history=$("#homeAllHealthList");
 if(history)history.innerHTML=model.chronological.length?model.chronological.map(item=>'<div class="home-all-health-row"><div><b>'+esc(item.label)+'</b><small>'+esc(item.detail)+'</small></div><time>'+esc(item.date)+'</time></div>').join(""):'<div class="empty-inline">Aún no hay registros en este perfil.</div>';
 renderHomeWellbeingTrends(records,profileId);
 const edit=$("#editHomeFocus"),picker=$("#homeFocusPicker"),choices=$("#homeFocusChoices"),save=$("#saveHomeFocus");
 if(choices&&picker?.hidden!==false){const ordered=[...model.focuses.map(id=>HOME_FOCUS_OPTIONS.find(x=>x.id===id)).filter(Boolean),...HOME_FOCUS_OPTIONS.filter(x=>!model.focuses.includes(x.id))];choices.innerHTML=ordered.map(item=>'<label class="home-focus-choice"><input type="checkbox" value="'+esc(item.id)+'" '+(model.focuses.includes(item.id)?"checked":"")+'> '+esc(item.label)+'</label>').join("");}
 if(edit&&!edit.dataset.bound){edit.dataset.bound="1";edit.onclick=()=>{const opening=picker?.hidden!==false;if(picker)picker.hidden=!opening;edit.setAttribute("aria-expanded",String(opening));edit.textContent=opening?"Cerrar":"Editar";};}
 if(save&&!save.dataset.bound){save.dataset.bound="1";save.onclick=async()=>{const selected=[...(choices?.querySelectorAll('input[type="checkbox"]:checked')||[])].map(input=>input.value);try{await setPref("homeFocuses",normalizeHomeFocuses(selected));if(picker)picker.hidden=true;if(edit){edit.setAttribute("aria-expanded","false");edit.textContent="Editar";edit.focus({preventScroll:true});}await refreshDashboard();toast(selected.length?"Tus enfoques se actualizaron.":"Indicadores ocultos. Puedes volver a mostrarlos en Editar.");}catch(error){toast(error.message||"No se pudieron guardar tus enfoques.");}};}
}

// Hábitos y suplementos de un toque: definiciones del perfil en preferencias,
// marcas como registros normales. Solo se registra lo que la persona ya
// decidió; NIÚMI no recomienda suplementos ni dosis.
let oneTapState={profileId:null,definitions:[],records:[]};
function oneTapEditorMarkup(definitions,records,profileId){
 const defs=normalizeOneTapDefinitions(definitions);
 const definedNames=new Set(defs.map(def=>def.kind+":"+def.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim()));
 const suggestions=existingOneTapNames(records,profileId).filter(item=>!definedNames.has(item.kind+":"+item.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim()));
 const dayNames=["D","L","M","X","J","V","S"];
 return `<details class="one-tap-editor"><summary>Configurar hábitos y suplementos</summary>
 ${suggestions.length?`<p class="one-tap-note">Ya registraste estos nombres; puedes reutilizarlos:</p><div class="one-tap-suggestions">${suggestions.map(item=>`<button type="button" class="one-tap-suggest" data-one-tap-add-existing="${esc(item.kind)}" data-name="${esc(item.name)}">+ ${esc(item.name)}</button>`).join("")}</div>`:""}
 <form id="oneTapForm" class="one-tap-form">
  <label>Nombre<input name="name" required maxlength="80" placeholder="Ej. Caminar 20 min"></label>
  <label>Tipo<select name="kind"><option value="habitos">Hábito</option><option value="suplementos">Suplemento que ya tomo</option></select></label>
  <label>Momento<select name="moment"><option value="manana">Mañana</option><option value="mediodia">Mediodía</option><option value="tarde">Tarde</option><option value="noche">Noche</option></select></label>
  <label>Hora (opcional)<input name="time" type="time"></label>
  <fieldset class="one-tap-days"><legend>Días</legend>${dayNames.map((label,day)=>`<label><input type="checkbox" name="day" value="${day}" checked> ${label}</label>`).join("")}</fieldset>
  <button class="btn btn-outline" type="submit">Agregar</button>
 </form>
 ${defs.length?`<ul class="one-tap-defs">${defs.map(def=>`<li><span>${esc(def.name)} <small>${def.kind==="suplementos"?"Suplemento":"Hábito"} · ${esc(def.time||def.moment)}</small></span><button type="button" class="link-btn" data-one-tap-remove="${esc(def.id)}">Quitar</button></li>`).join("")}</ul><p class="one-tap-note">Quitar una definición no borra tus registros ni tus rachas pasadas.</p>`:""}
 </details>`;
}
function renderOneTapToday(definitions,records,profileId,now=new Date()){
 const host=$("#oneTapToday");if(!host)return;
 oneTapState={profileId,definitions:normalizeOneTapDefinitions(definitions),records};
 const today=buildOneTapToday({definitions,records,profileId,now});
 host.innerHTML=`<h3 class="one-tap-title">Hábitos y suplementos de hoy</h3>`+oneTapMarkup(today,esc)+oneTapEditorMarkup(definitions,records,profileId);
 if(host.dataset.bound)return;host.dataset.bound="1";
 host.addEventListener("click",async event=>{
  const chip=event.target.closest("[data-one-tap]");
  const existing=event.target.closest("[data-one-tap-add-existing]");
  const remove=event.target.closest("[data-one-tap-remove]");
  if(chip)await toggleOneTap(chip.dataset.oneTap);
  else if(existing)await addOneTapDefinition({kind:existing.dataset.oneTapAddExisting,name:existing.dataset.name,moment:"manana",days:[0,1,2,3,4,5,6]});
  else if(remove)await removeOneTapDefinition(remove.dataset.oneTapRemove);
 });
 host.addEventListener("submit",async event=>{
  if(event.target.id!=="oneTapForm")return;event.preventDefault();
  const form=event.target,data=new FormData(form);
  const days=data.getAll("day").map(Number);
  if(!days.length){toast("Elige al menos un día.");return}
  await addOneTapDefinition({kind:data.get("kind"),name:String(data.get("name")||"").trim(),moment:data.get("moment"),time:data.get("time")||"",days});
 });
}
async function addOneTapDefinition(input){
 const profileId=activeProfileId;
 const definitions=normalizeOneTapDefinitions(await getPref("oneTapDefinitions",profileId));
 if(profileId!==activeProfileId)return;
 const slug=String(input.name||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim().replace(/\s+/g," ");
 const moment=input.moment||"manana";
 const definition={...input,moment,id:input.kind+":"+slug+":"+moment,since:localDateKey(new Date()),active:true};
 if(definitions.some(def=>def.id===definition.id||(def.kind===definition.kind&&def.moment===moment&&def.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim()===slug))){toast("Eso ya está en tu lista de un toque en ese momento.");return;}
 await setPref("oneTapDefinitions",[...definitions,definition],profileId);
 if(profileId!==activeProfileId)return;
 toast("Agregado a tu lista de hoy.");refreshDashboard();
}
async function removeOneTapDefinition(id){
 const profileId=activeProfileId;
 if(!confirm("¿Quitar esta definición de un toque? Tus registros se conservan."))return;
 const definitions=normalizeOneTapDefinitions(await getPref("oneTapDefinitions",profileId));
 if(profileId!==activeProfileId)return;
 await setPref("oneTapDefinitions",definitions.filter(def=>def.id!==id),profileId);
 if(profileId!==activeProfileId)return;
 refreshDashboard();
}
async function deleteOneTapRecord(id,profileId){
 if(vaultDescriptor){await encryptedStorage().deleteRecord(id);refreshSyncIndicator();return}
 const updatedAt=new Date().toISOString();
 await new Promise((resolve,reject)=>{
  const tx=db.transaction(familyProfiles.some(p=>p.id!=="owner")?[STORE]:[STORE,OUTBOX],"readwrite");
  tx.objectStore(STORE).delete(id);
  if(tx.objectStoreNames.contains(OUTBOX))tx.objectStore(OUTBOX).put({opId:`record:${id}`,entity:"record",action:"delete",id,profileId,updatedAt,createdAt:updatedAt});
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
 });
 refreshSyncIndicator();
 if(currentUser)flushOutbox().catch(()=>setCloudStatus("Eliminación guardada · pendiente de sincronizar"));
}
const oneTapToggleInProgress=new Set();
async function toggleOneTap(id){
 // Doble toque rápido no crea dos marcas: la segunda espera a la primera.
 if(oneTapToggleInProgress.has(id))return;
 oneTapToggleInProgress.add(id);
 try{
 const profileId=activeProfileId,now=new Date(),todayKey=localDateKey(now);
 const [definitions,records]=await Promise.all([getPref("oneTapDefinitions",profileId),allRecords(profileId)]);
 if(profileId!==activeProfileId)return;
 const definition=normalizeOneTapDefinitions(definitions).find(def=>def.id===id);
 if(!definition)return;
 const item=buildOneTapToday({definitions,records,profileId,now}).items.find(entry=>entry.id===id);
 // Chip obsoleto (otro día, definición inactiva o no programada hoy) no marca.
 if(!item){toast("Eso no está programado para hoy.");return;}
 try{
  if(item.done){
   const todays=records.filter(record=>record.kind===definition.kind&&record.data?.oneTap&&record.data?.definitionId===id&&(record.data?.date||localDateKey(record.createdAt))===todayKey);
   if(!todays.length){
    // Hecho por registro manual: desmarcar aquí no borra ese registro.
    toast("Hoy ya está registrado a mano en "+(definition.kind==="habitos"?"Hábitos":"Suplementos")+"; edítalo o elimínalo ahí si fue un error.");
    return;
   }
   if(!confirm(`¿Desmarcar «${definition.name}» de hoy?`))return;
   if(profileId!==activeProfileId)return;
   for(const record of todays){if(profileId!==activeProfileId)return;await deleteOneTapRecord(record.id,profileId)}
   toast("Desmarcado. Sin problema.");
  }else{
   const data=definition.kind==="habitos"
    ?{habit:definition.name,completed:"Sí",oneTap:true,definitionId:id,date:todayKey}
    :{product:definition.name,oneTap:true,definitionId:id,date:todayKey,notes:"Marca de un toque; producto y dosis definidos por la persona."};
   await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),kind:definition.kind,profileId,data,createdAt:now.toISOString(),source:"local"},profileId);
   toast(`«${definition.name}» marcado hoy.`);
  }
  if(profileId===activeProfileId)refreshDashboard();
 }catch(error){toast("No se pudo guardar: "+(error?.message||error))}
 }finally{oneTapToggleInProgress.delete(id);}
}

function renderTrainingReadiness(records,profileId,today){
 const host=$("#trainingReadinessHome");if(!host)return;
 const todays=(records||[]).filter(r=>(r.profileId||"owner")===profileId&&r.kind==="mental"&&String(r.data?.trainingReadinessDate||r.data?.date||"").slice(0,10)===today).sort((a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt)));
 const current=todays.find(r=>r.data?.trainingReadiness)||null;
 const form=$("#trainingReadinessForm"),status=$("#trainingReadinessStatus"),choice=$("#trainingReadinessChoice"),notes=$("#trainingReadinessNotes");
 if(choice)choice.value=current?.data?.trainingReadiness||"";
 if(notes)notes.value=current?.data?.trainingReadinessNotes||"";
 if(status)status.textContent=current?"Respuesta guardada hoy. Puedes actualizarla cuando quieras.":"Respuesta opcional; no cambia tu rutina ni tus objetivos.";
 if(form&&!form.dataset.bound){form.dataset.bound="1";form.addEventListener("submit",async event=>{
  event.preventDefault();const selected=form.elements.namedItem("trainingReadiness")?.value;
  if(!selected){toast("Elige cómo te sientes hoy.");return}
  const date=localDateKey(new Date()),profile=activeProfileId;
  try{
   const allRecordsNow=await allRecords(profile);
   const existing=allRecordsNow.filter(r=>(r.profileId||"owner")===profile&&r.kind==="mental"&&String(r.data?.trainingReadinessDate||r.data?.date||"").slice(0,10)===date).sort((a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt)))[0];
   if(profile!==activeProfileId)return;
   const now=new Date().toISOString(),data={...(existing?.data||{}),trainingReadiness:selected,trainingReadinessDate:date,trainingReadinessNotes:String(form.elements.namedItem("trainingReadinessNotes")?.value||"").trim(),context:"Disposición para entrenar"};
   await saveRecord({...(existing||{}),id:existing?.id|| (crypto.randomUUID?crypto.randomUUID():String(Date.now())),kind:"mental",profileId:profile,data,createdAt:existing?.createdAt||now,updatedAt:now,source:existing?.source||"home-training-readiness"},profile);
   if(profile!==activeProfileId)return;
   toast("Tu disposición para entrenar quedó guardada en Bienestar emocional.");await refreshDashboard();
  }catch(error){toast("No se pudo guardar la respuesta: "+(error?.message||error))}
 });}
}
let dashboardRefreshSequence=0;
async function refreshDashboard(){
 try{await refreshDashboardInner();}
 catch(error){
  console.warn("NIÚMI dashboard:",error);
  const home=$("#page-inicio");
  if(home&&!home.innerHTML.trim())home.innerHTML=homeInitialMarkup;
  const actionHost=$("#dailyNextAction");
  if(actionHost&&actionHost.textContent.includes("Preparando tu siguiente paso")){
   actionHost.innerHTML='<span class="daily-action-type">Registra lo que falta para conectar tu día</span><p>Aún no hay registros suficientes. Sin esos datos NIÚMI no inventa valores: registra una comida, agua o tu descanso y el hilo se arma solo.</p><button class="btn btn-primary-action" type="button" data-open="nutricion">Registrar comida →</button>';
  }
 }
}
async function refreshDashboardInner(){
 const homeHost=$("#page-inicio");
 if(homeHost&&!homeHost.innerHTML.trim())homeHost.innerHTML=homeInitialMarkup;
 if(!db)return;
 const refreshId=++dashboardRefreshSequence,profileId=activeProfileId,now=new Date();
 const [all,rawWaterGoal,targets,assessment,assessmentResponses,experienceMode,smartMealCostOverrides,homeFocuses,oneTapDefinitions]=await Promise.all([
  allRecords(),getPref("waterGoal"),getPref("nutritionTargets"),getPref("personalizationConfig"),
  getPref("assessmentResponses"),getPref("experienceMode"),getPref("smartMealCostOverrides"),getPref("homeFocuses"),getPref("oneTapDefinitions")
 ]);
 if(refreshId!==dashboardRefreshSequence||profileId!==activeProfileId)return;
 const today=localDateKey(now);
 renderTrainingReadiness(all,profileId,today);
 const waterGoal=Number(rawWaterGoal)||null;
 const recovery=all.filter(r=>(r.profileId||"owner")===profileId&&r.kind==="recuperacion").sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0];
 const targetsUsable=isNutritionTargetUsable(targets,{profileId,personalizationConfig:assessment||{}});const activeTargets=targetsUsable?targets:null;const integrated=buildIntegratedWellbeing({records:all,profileId,nutritionTargets:{confirmed:targetsUsable&&activeTargets?.source==="confirmed-assessment",target:activeTargets},waterGoal,assessment:assessment?.confirmed===true?assessment.evaluation:null,recovery:recovery?{...recovery.data,recordedAt:recovery.createdAt}:null,preferences:{...(assessment?.confirmed===true?assessmentResponses||{}:{}),profileId,experienceMode:experienceMode||"simple"},now});
 const snapshot=integrated.snapshot,action=integrated.nextAction;
 const trainingSummary=buildTrainingProgress({records:all,profileId,now});
 const recoveryInsights=buildTrainingRecoveryInsights({records:all,profileId,now});
 const trainingRecoveryGuidance=buildTrainingRecoveryGuidance(recoveryInsights);
 const dashboard=buildDashboardControlModel({snapshot,training:trainingSummary,recovery:{...recoveryInsights,trainingGuidance:trainingRecoveryGuidance}});
 const water=snapshot.water.consumed,mealCount=snapshot.meals.count,exerciseCount=snapshot.exercise.sessionsToday;
 const set=(id,value)=>{const el=$("#"+id);if(el)el.textContent=value};
 const dashWaterEl=$("#dashWater");if(dashWaterEl)dashWaterEl.textContent=water===null?(snapshot.water.known>0?snapshot.water.known.toLocaleString("es-MX")+" ml conocidos":"—"):water.toLocaleString("es-MX")+" ml";
 set("dashWaterLabel",dashboard.water.status==="incomplete"?"Registro incompleto":dashboard.water.status==="no_record"?"Sin registro hoy":dashboard.water.status==="target_unconfigured"?"Sin referencia personal":"Avance de tu referencia personal");
 const dashMealsEl=$("#dashMeals");if(dashMealsEl)dashMealsEl.innerHTML=mealCount+' <small>registros</small>';
 set("dashMealsDetail",mealCount===0?"Sin comidas registradas hoy":mealCount===1?"1 comida registrada hoy":mealCount+" comidas registradas hoy");
 const dashExerciseEl=$("#dashExercise");if(dashExerciseEl)dashExerciseEl.innerHTML=exerciseCount+' <small>sesiones</small>';
 const daysSince=snapshot.exercise.daysSince;
 const weeklyTraining=integrated.weeklyTraining;
 const weeklyCount=weeklyTraining.completedDays+weeklyTraining.plannedDays;
 const weeklyProgress=weeklyTraining.targetDays===null?null:Math.max(0,Math.min(100,Math.round(weeklyCount/weeklyTraining.targetDays*100)));
 const exerciseBar=$("#exerciseBar");if(exerciseBar){exerciseBar.style.width=weeklyProgress===null?"0%":weeklyProgress+"%";exerciseBar.parentElement.dataset.unconfigured=String(weeklyProgress===null);exerciseBar.parentElement.setAttribute("aria-label",weeklyProgress===null?"Objetivo semanal sin configurar":weeklyCount+" de "+weeklyTraining.targetDays+" sesiones semanales realizadas o programadas");}
 const weeklyLabel=weeklyTraining.targetDays===null?"Objetivo semanal sin configurar":weeklyTraining.status==="target_met"?"Meta semanal cubierta: "+weeklyCount+"/"+weeklyTraining.targetDays:weeklyTraining.status==="availability_unknown"?"Semana: "+weeklyCount+"/"+weeklyTraining.targetDays+" · falta disponibilidad":weeklyTraining.status==="availability_needs_review"?"Semana: "+weeklyCount+"/"+weeklyTraining.targetDays+" · revisa días disponibles":"Semana: "+weeklyCount+"/"+weeklyTraining.targetDays+" · faltan "+weeklyTraining.remainingDays;
 set("dashExerciseDetail",(daysSince===null?"Sin actividad registrada":daysSince===0?"Última sesión registrada hoy":daysSince===1?"Última sesión: ayer":"Última sesión hace "+daysSince+" días")+" · "+weeklyLabel);
 const dashSleepEl=$("#dashSleep");if(dashSleepEl)dashSleepEl.innerHTML=(dashboard.sleep.hours===null?"—":esc(dashboard.sleep.hours))+' <small>horas</small>';
 set("dashSleepCardDetail",dashboard.sleep.status==="no_recent_record"?"Sin registro en las últimas 36 horas":dashboard.sleep.status==="short_rest"?"Registro reciente: menos de 6 horas":"Registro reciente dentro de las últimas 36 horas");
 const updateDashboardBar=(id,percent,label)=>{const bar=$("#"+id);if(!bar)return;const track=bar.parentElement,configured=percent!==null;bar.style.width=configured?percent+"%":"0%";track.dataset.unconfigured=String(!configured);track.setAttribute("aria-label",label);if(configured){track.setAttribute("role","progressbar");track.setAttribute("aria-valuemin","0");track.setAttribute("aria-valuemax","100");track.setAttribute("aria-valuenow",String(percent));}else{track.removeAttribute("role");track.removeAttribute("aria-valuemin");track.removeAttribute("aria-valuemax");track.removeAttribute("aria-valuenow");}};
 set("dashCaloriesProgressLabel",dashboard.calories.percent===null?"Sin datos completos o meta confirmada":dashboard.calories.percent+"% del objetivo");
 set("dashProteinProgressLabel",dashboard.protein.percent===null?"Sin datos completos o meta confirmada":dashboard.protein.percent+"% del objetivo");
 updateDashboardBar("dashCaloriesBar",dashboard.calories.percent,dashboard.calories.percent===null?(dashboard.calories.target===null?"Calorías: meta sin confirmar":dashboard.calories.missingEntries>0?"Calorías: registro incompleto":"Calorías: sin consumo completo registrado"):"Calorías: "+dashboard.calories.percent+"% del objetivo");
 updateDashboardBar("dashProteinBar",dashboard.protein.percent,dashboard.protein.percent===null?(dashboard.protein.target===null?"Proteína: meta sin confirmar":dashboard.protein.missingEntries>0?"Proteína: registro incompleto":"Proteína: sin consumo completo registrado"):"Proteína: "+dashboard.protein.percent+"% del objetivo");
 updateDashboardBar("waterBar",dashboard.water.percent,dashboard.water.percent===null?(dashboard.water.status==="incomplete"?"Hidratación: registro incompleto":dashboard.water.status==="target_unconfigured"?"Hidratación: referencia sin configurar":"Hidratación: sin registro"):"Hidratación: "+dashboard.water.percent+"% de la referencia diaria");
 set("dashRecoveryStatus",dashboard.recovery.label);
 set("dashRecoveryFatigue",dashboard.recovery.fatigue===null?"—":dashboard.recovery.fatigue+"/10");
 set("dashRecoverySoreness",dashboard.recovery.soreness===null?"—":dashboard.recovery.soreness+"/10");
 set("dashRecoveryQuality",dashboard.recovery.quality===null?"—":dashboard.recovery.quality+"/5");
 set("dashRecoveryStress",dashboard.recovery.stress===null?"—":dashboard.recovery.stress+"/10");
 set("dashTrainingSessions",dashboard.training.sessions7d===null?"—":String(dashboard.training.sessions7d));
 set("dashTrainingContext",recoveryInsights.training.lastSessionAt===null?"Sin sesiones reales registradas en los últimos 28 días.":"Última sesión registrada: "+new Date(recoveryInsights.training.lastSessionAt).toLocaleString("es-MX")+" · "+(recoveryInsights.training.hoursSinceLastSession<1?"hace menos de 1 hora":Math.floor(recoveryInsights.training.hoursSinceLastSession)+" h atrás"));
 set("dashTrainingVolume",dashboard.training.volume7d===null?"No calculable":Math.round(dashboard.training.volume7d).toLocaleString("es-MX")+" kg");

 set("dashRecoveryDetail",dashboard.recovery.trainingGuidance.message+" "+dashboard.recovery.trainingGuidance.nextStep);
 const trendHost=$("#dashRecoveryTrends");
 if(trendHost){const order=["fatigue","soreness","stress","recovery","sleepHours","sleepQuality"],labels={favorable:"Mejora numérica",unfavorable:"Cambio desfavorable",stable:"Sin cambio relevante",insufficient:"Datos insuficientes"};trendHost.innerHTML='<div class="recovery-trend-heading"><b>Tendencias semanales</b><small>Últimos 7 días frente a los 7 anteriores</small></div><div class="recovery-trend-grid">'+order.map(key=>{const item=dashboard.recovery.weeklyTrends[key];if(!item)return "";const value=item.currentAverage===null?"—":item.currentAverage+item.unit,change=item.comparable?(item.delta>0?"+":"")+item.delta+item.unit:"";return '<article class="recovery-trend-item"><span>'+esc(item.label)+'</span><b>'+value+'</b><small>'+labels[item.direction]+(change?" · "+esc(change):"")+'</small><small>'+item.currentCount+' dato(s) recientes · '+item.previousCount+' anteriores</small></article>';}).join("")+'</div><p class="recovery-trend-note">La comparación requiere al menos dos mediciones válidas en cada periodo. Son cambios descriptivos, no diagnósticos.</p>';}
 const reviewHome=buildDailyReviewDashboard({records:all,profileId,now});
 const reviewHost=$("#dailyReviewHome");
 if(reviewHost){
  const statusText={registered:"Registrado",pending:"Pendiente",no_data:"Sin dato"};
  const actionById=new Map(reviewHome.actions.map(item=>[item.id,item]));
  const rows=reviewHome.review.areas.map(area=>{
   const action=actionById.get(area.id);
   return '<article class="home-review-row '+(area.status==="registered"?"is-registered":area.status==="pending"?"is-pending":"is-unknown")+'"><div class="home-review-copy"><b>'+esc(area.label)+'</b><span>'+statusText[area.status]+'</span><small>'+esc(area.detail)+'</small></div>'+(action?'<button class="home-review-link" type="button" data-open="'+esc(action.page)+'">'+esc(action.button)+' →</button>':'<span class="home-review-done">Listo</span>')+'</article>';
  }).join("");
  reviewHost.innerHTML='<div class="home-review-summary"><div><strong>'+reviewHome.done+' / '+reviewHome.total+'</strong><span>áreas registradas</span></div><div class="home-review-progress"><i style="width:'+reviewHome.percent+'%"></i></div><small>'+reviewHome.percent+'% de seguimiento registrado · '+reviewHome.counts.pending+' pendientes · '+reviewHome.counts.noData+' sin dato</small></div><div class="home-review-list">'+rows+'</div><div class="home-review-footer"><p>'+(reviewHome.complete?"Tu revisión está completa. Puedes volver cuando quieras.":"Completa solo lo que corresponda. Un dato ausente no significa que hayas fallado.")+'</p><button class="btn btn-gold" type="button" data-open="checkin">Abrir cierre del día →</button></div>';
 }

 const weekStart=new Date(now);weekStart.setHours(0,0,0,0);weekStart.setDate(weekStart.getDate()-((weekStart.getDay()+6)%7));
 const weekKey=localDateKey(weekStart);
 const weeklyFood=buildWeeklyFoodSummary({records:all,weekOf:weekKey,profileId,now});
 const weekPlans=weeklyFood.plans,weekDone=weeklyFood.completed,weekPending=weeklyFood.pending;
 const weekHost=$("#weeklyMealsHome");
 if(weekHost){
  const pct=weeklyFood.percent;
  const dailyMeals=weeklyFood.completedToday;
  const byDay=["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"].map(day=>({day,items:weekPlans.filter(r=>String(r.data.day||"").toLocaleLowerCase("es-MX")===day.toLocaleLowerCase("es-MX"))}));
  const daysHtml=byDay.filter(x=>x.items.length).map(x=>'<div class="home-weekly-day"><b>'+x.day+'</b><span>'+x.items.filter(r=>weeklyFood.completedIds.has(r.id)).length+'/'+x.items.length+' consumidas</span></div>').join("");
  const numeric=(value)=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value));
  const comparisons=weeklyFood.completed.map(({plan,actual})=>{
   const snapshot=plan.data?.nutritionSnapshot||plan.data?.recipeSnapshot||null,planned={};
   for(const key of ["calories","protein","carbs","fat"]){
    if(snapshot&&numeric(snapshot[key]))planned[key]=Number(snapshot[key]);
    else if(snapshot&&numeric(snapshot[key+"PerServing"]))planned[key]=Number(snapshot[key+"PerServing"])*Math.max(1,Number(plan.data?.servings)||1);
   }
   return {planned,actual:actual.data||{}};
  });
  const metricRows=[["calories","Calorías","kcal",0],["protein","Proteína","g",1],["carbs","Carbohidratos","g",1],["fat","Grasas","g",1]].map(([key,label,unit,digits])=>{
   const pairs=comparisons.filter(row=>numeric(row.planned[key])&&numeric(row.actual[key]));
   if(!pairs.length)return '<div class="home-weekly-delta is-unknown"><span>'+label+'</span><b>Sin datos comparables</b></div>';
   const plannedTotal=pairs.reduce((sum,row)=>sum+Number(row.planned[key]),0),actualTotal=pairs.reduce((sum,row)=>sum+Number(row.actual[key]),0),delta=actualTotal-plannedTotal,abs=Math.abs(delta),direction=abs<Math.pow(10,-digits)/2?"En línea":delta>0?"Por encima":"Por debajo";
   return '<div class="home-weekly-delta '+(abs<Math.pow(10,-digits)/2?"is-even":delta>0?"is-over":"is-under")+'"><span>'+label+'</span><b>'+direction+' · '+(delta>0?"+":delta<0?"−":"")+abs.toFixed(digits)+' '+unit+'</b><small>Planeado '+plannedTotal.toFixed(digits)+' · Consumido '+actualTotal.toFixed(digits)+' ('+pairs.length+' comidas)</small></div>';
  }).join("");
  const comparable=comparisons.filter(row=>["calories","protein","carbs","fat"].some(key=>numeric(row.planned[key])&&numeric(row.actual[key]))).length;
  const reconciliation='<div class="home-weekly-reconcile"><b>Planeado frente a consumido</b><small>'+comparable+' comidas con nutrientes comparables · solo registros reales vinculados</small><div class="home-weekly-deltas">'+metricRows+'</div></div>';
  const progressLabel=weekPlans.length?weekDone.length+" de "+weekPlans.length+" comidas planeadas con consumo registrado":"Sin comidas planeadas";
  weekHost.innerHTML=weekPlans.length?'<div class="home-weekly-summary"><div><strong>'+weekDone.length+' / '+weekPlans.length+'</strong><span>comidas con consumo registrado esta semana</span></div><b>'+pct+'%</b></div><div class="home-weekly-track" role="progressbar" aria-label="'+progressLabel+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'"><i style="width:'+pct+'%"></i></div><div class="home-weekly-stats"><span><b>'+weekPending+'</b> pendientes o sin registro vinculado</span><span><b>'+dailyMeals.length+'</b> consumidas hoy</span></div><div class="home-weekly-days">'+daysHtml+'</div>'+reconciliation+'<small class="home-weekly-note">Una comida solo cuenta como consumida si existe un registro nutricional real del mismo perfil vinculado al plan. Los valores faltantes no se estiman.</small>':'<div class="empty-inline">Aún no hay comidas planeadas para esta semana. Puedes organizar tu menú y darle seguimiento aquí.</div>';
 }
 const caloriesDetail=snapshot.calories.target===null?"Meta pendiente de confirmar":snapshot.calories.consumed!==null?Math.round(snapshot.calories.consumed)+" kcal registradas de "+Math.round(snapshot.calories.target):snapshot.calories.missingEntries>0?snapshot.calories.known+" kcal conocidas; faltan datos en "+snapshot.calories.missingEntries+" registro(s)":"Sin comidas con calorías registradas";
 const proteinDetail=snapshot.protein.target===null?"Meta pendiente de confirmar":snapshot.protein.consumed!==null?Math.round(snapshot.protein.consumed)+" g registrados de "+Math.round(snapshot.protein.target):snapshot.protein.missingEntries>0?snapshot.protein.known+" g conocidos; faltan datos en "+snapshot.protein.missingEntries+" registro(s)":"Sin comidas con proteína registrada";
 set("dashCaloriesRemaining",snapshot.calories.remaining===null?"—":Math.round(snapshot.calories.remaining)+" kcal");
 set("dashCaloriesDetail",caloriesDetail);
 set("dashProteinRemaining",snapshot.protein.remaining===null?"—":Math.round(snapshot.protein.remaining)+" g");
 set("dashProteinDetail",proteinDetail);
 set("dashWaterProgress",dashboard.water.status==="incomplete"?dashboard.water.known.toLocaleString("es-MX")+" ml conocidos · faltan datos en "+dashboard.water.missingEntries+" registro(s)":water===null?"Sin registro de hoy":dashboard.water.target!==null?water.toLocaleString("es-MX")+" / "+dashboard.water.target.toLocaleString("es-MX")+" ml":water.toLocaleString("es-MX")+" ml registrados");
 set("dashWaterDetail",dashboard.water.status==="incomplete"?"Completa los registros de hidratación si conoces las cantidades.":dashboard.water.status==="no_record"?"Registra el agua que consumas para ver el seguimiento.":dashboard.water.status==="target_unconfigured"?"No hay una referencia personal positiva configurada.":dashboard.water.remaining===0?"Referencia diaria alcanzada":"Faltan "+Math.round(dashboard.water.remaining)+" ml para tu referencia diaria.");
 set("dashSleepStatus",dashboard.sleep.hours===null?"Sin registro":dashboard.sleep.hours+" h");
 set("dashSleepDetail",(dashboard.sleep.status==="no_recent_record"?"No hay un registro válido de las últimas 36 horas.":dashboard.sleep.status==="short_rest"?"Registro reciente: menos de 6 horas de sueño.":"Registro reciente disponible.")+" "+(dashboard.sleep.quality===null?"Calidad del sueño sin registrar.":"Calidad registrada: "+dashboard.sleep.quality+"/5."));
 const actionHost=$("#dailyNextAction");
 if(actionHost){
  // Hilo diario: sueño, comida y entrenamiento conectados. La seguridad de
  // la evaluación manda; en lo demás, la recomendación principal del hilo
  // ocupa Siguiente acción y las secundarias van en lista corta, sin
  // bloques nuevos ni metas cambiadas en silencio.
  const thread=buildDailyThread({records:all,profileId,snapshot,now});
  const oneTapToday=buildOneTapToday({definitions:oneTapDefinitions,records:all,profileId,now});
  renderOneTapToday(oneTapDefinitions,all,profileId,now);
  const useThread=action.type!=="safety"&&thread.primary;
  const dest=useThread?thread.primary.page:action.type==="planned_training"?"agenda":action.action==="meal"?"recetas":action.action==="exercise"?"ejercicio":action.action==="review"?"perfil":action.action==="checkin"?"checkin":action.action==="water"?"hidratacion":"sueno";
  const label=useThread?thread.primary.button:action.type==="planned_training"?"Abrir entrenamiento en Agenda":action.action==="meal"?"Ver ideas de comida":action.action==="exercise"?"Ver opciones de movimiento":action.action==="review"?"Revisar evaluación":action.action==="checkin"?"Hacer revisión diaria":action.action==="water"?"Registrar hidratación":"Registrar descanso";
  const decisionContext=buildDailyDecisionContext(snapshot,action,{records:all.filter(r=>(r.profileId||"owner")===profileId),recovery:recovery?{...recovery.data,recordedAt:recovery.createdAt}:null,now});
  const coverageHtml='<small class="daily-action-coverage">Contexto disponible: '+esc(decisionContext.coverageLabel)+' · '+esc(thread.note)+'</small>';
  if(useThread){
   const secondaryItems=[...thread.secondary];
   const oneTapSecondary=oneTapThreadSecondary(oneTapToday);
   if(oneTapSecondary&&secondaryItems.length<2)secondaryItems.push(oneTapSecondary);
   const secondaryHtml=secondaryItems.length?'<div class="daily-action-evidence"><b>También hoy</b><ul>'+secondaryItems.map(item=>'<li><b>'+esc(item.title)+'.</b> '+esc(item.action)+'</li>').join("")+'</ul></div>':"";
   const ruleIds=[...new Set([...thread.primary.ruleIds,...thread.secondary.flatMap(item=>item.ruleIds)])];
   actionHost.innerHTML='<span class="daily-action-type">'+esc(thread.primary.title)+'</span><p>'+esc(thread.primary.action)+'</p><p class="muted">'+esc(thread.primary.why)+'</p>'+secondaryHtml+scientificWhyMarkup(ruleIds,esc)+coverageHtml+'<button class="btn btn-primary-action" type="button" data-open="'+esc(dest)+'">'+esc(label)+' →</button>';
  }else{
   const evidenceHtml=decisionContext.evidence.length?'<div class="daily-action-evidence"><b>Por qué aparece esta recomendación</b><ul>'+decisionContext.evidence.map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul></div>':"";
   actionHost.innerHTML='<span class="daily-action-type">'+esc(action.title)+'</span><p>'+esc(action.message)+'</p>'+evidenceHtml+scientificWhyMarkup([primaryRuleForSurface("hoy",{sleepHours:dashboard?.sleep?.hours}).rule.id],esc)+coverageHtml+'<button class="btn btn-primary-action" type="button" data-open="'+dest+'">'+label+' →</button>';
  }
 }
 const nextMealHost=$("#nextMealRecommendation");
 if(nextMealHost){
  const guidance=buildNextMealGuidance({records:all,profileId:activeProfileId,targets,assessment,costOverrides:smartMealCostOverrides||{},now});
  const messages={targets_unconfirmed:"Confirma tus objetivos nutricionales en la evaluación para comparar tus registros con una referencia personal.",no_meals:"Registra al menos una comida de hoy con sus calorías y proteína para personalizar la siguiente sugerencia.",incomplete_data:"Hay comidas de hoy sin calorías o proteína registradas. Completa esos datos si los conoces; NIÚMI no rellenará los espacios con estimaciones.",all_meals_logged:"Ya registraste desayuno, comida y cena. Puedes consultar otras ideas en tu biblioteca de recetas.",no_options:"No hay opciones compatibles con los filtros y restricciones actuales. Revisa tu evaluación o la biblioteca de recetas.",invalid_date:"No se pudo determinar la fecha actual para preparar una sugerencia."};
  if(guidance.status==="ready"){
   const consumedCalories=Math.round(guidance.consumed.calories),consumedProtein=guidance.consumed.protein.toFixed(1),remainingCalories=Math.round(guidance.remaining.calories),remainingProtein=guidance.remaining.protein.toFixed(1);
   const options=guidance.options.map(meal=>{const stock=meal.stockMatch;const detail=stock.hasInventory?stock.matchedCount+'/'+stock.totalIngredients+' ingredientes coinciden con la despensa':'Sin existencias registradas para comparar';const missing=stock.hasInventory&&stock.missingIngredients.length?'<small>Faltaría revisar: '+stock.missingIngredients.map(esc).join(', ')+'</small>':'';return '<article class="next-meal-option"><div><b>'+esc(meal.name)+'</b><small>'+(meal.origin==="personal"?"Receta personal · ":"Biblioteca NIÚMI · ")+meal.protein+' g proteína · '+meal.kcal+' kcal · '+(meal.minutes===null?"tiempo no registrado":meal.minutes+" min")+' · '+(meal.cost===null?"costo no registrado":"≈ $"+Number(meal.cost).toFixed(2)+" MXN")+'</small><small>'+detail+'</small>'+missing+'</div></article>';}).join('');
   const threadMeal=buildDailyThread({records:all,profileId,snapshot,now}).adjustments.nextMeal;
   const threadMealNote=threadMeal.prioritizeProtein?'<p class="next-meal-context">Hilo de hoy: '+(threadMeal.afterLegDay?'entrenaste pierna y ':'')+'prioriza unos '+threadMeal.proteinGrams+' g de proteína en esta comida, dentro de tus calorías restantes.</p>':"";
   nextMealHost.innerHTML=threadMealNote+'<div class="next-meal-intake"><span>Registrado hoy</span><b>'+consumedCalories+' kcal · '+consumedProtein+' g proteína</b><small>Restante respecto a tus metas confirmadas: '+remainingCalories+' kcal · '+remainingProtein+' g proteína</small></div><p class="next-meal-context">Ideas para tu próxima comida: <b>'+esc(guidance.mealType.toLocaleLowerCase("es-MX"))+'</b></p><div class="next-meal-options">'+options+'</div><button class="link-btn" type="button" data-open="recetas">Abrir biblioteca de recetas →</button><small class="next-meal-disclaimer">Las cifras de la biblioteca NIÚMI son estimaciones por porción; las recetas personales usan los valores guardados y se calculan por porción. Verifica cantidades y preparación. Esta sugerencia no registra consumo ni modifica metas o planes.</small>';
  }else{
   nextMealHost.innerHTML='<p class="next-meal-empty">'+esc(messages[guidance.status]||"Aún no hay información suficiente para recomendar una siguiente comida.")+'</p><button class="link-btn" type="button" data-open="'+(guidance.status==="targets_unconfirmed"?"perfil":guidance.status==="incomplete_data"?"nutricion":"recetas")+'">'+(guidance.status==="targets_unconfirmed"?"Revisar objetivos →":guidance.status==="incomplete_data"?"Completar registro nutricional →":"Consultar recetas →")+'</button>';
  }
 }
 const game=buildGamificationSnapshot(all,{now,profileId});set("dashGameLevel","Nivel "+game.level);set("dashGameXP",game.xp.toLocaleString("es-MX")+" XP");set("dashGameWeek",game.weekActiveDays+" / "+game.weekGoal);set("dashGameBadges",game.unlockedBadges+" / "+game.totalBadges);const gameBar=$("#dashGameBar");if(gameBar)gameBar.style.width=game.levelProgress+"%";set("dashGameNext",game.xpToNext?game.xpToNext+" XP para el siguiente nivel":"¡Nuevo nivel alcanzado!");
 const consistency=integrated.consistency;set("dashConsistency",consistency.message+(integrated.progress.status==="trend_available"?" · Tendencia de peso: "+(integrated.progress.direction==="down"?"descendente":integrated.progress.direction==="up"?"ascendente":"estable"):" · Tendencia corporal pendiente de más mediciones"));
 renderHomeExperience({records:all.filter(r=>(r.profileId||"owner")===profileId),snapshot,profileId,focuses:homeFocuses});
 const recent=all.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,5);
 const recentListEl=$("#recentList");if(recentListEl)recentListEl.innerHTML=recent.length?recent.map(r=>'<div class="recent-row"><span>'+esc(labels[r.kind]||r.kind)+' · '+esc(Object.values(r.data).find(Boolean)||"Registro")+'</span><small>'+new Date(r.createdAt).toLocaleString("es-MX")+'</small></div>').join(""):'<div class="empty-inline">Tus registros aparecerán aquí cuando comiences.</div>';
}
async function renderReports(){const host=$("#reportActivityChart");if(!host)return;const all=await allRecords(),range=$("#reportRange")?.value||"30",now=Date.now(),cut=range==="all"?0:now-Number(range)*86400000,rows=all.filter(r=>Date.parse(r.createdAt)>=cut&&Date.parse(r.createdAt)<=now),meals=rows.filter(r=>r.kind==="nutricion"),exercise=rows.filter(r=>r.kind==="ejercicio"),waterValues=rows.filter(r=>r.kind==="hidratacion").map(r=>r.data?.amount).filter(v=>v!==""&&v!==null&&v!==undefined&&Number.isFinite(Number(v))).map(Number),water=waterValues.length?waterValues.reduce((n,v)=>n+v,0):null,sleep=rows.filter(r=>r.kind==="sueno"&&Number(r.data.hours)>0),avg=sleep.length?sleep.reduce((n,r)=>n+Number(r.data.hours),0)/sleep.length:null;$("#reportMeals").textContent=meals.length;$("#reportExercise").textContent=exercise.length;$("#reportWater").textContent=water===null?"—":`${Math.round(water).toLocaleString("es-MX")} ml`;$("#reportSleep").textContent=avg===null?"—":`${avg.toFixed(1)} h`;const days=range==="7"?7:7,labelsDays=[];for(let i=days-1;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const key=localDateKey(d);labelsDays.push({key,label:d.toLocaleDateString("es-MX",{weekday:"short"}),count:rows.filter(r=>localDateKey(r.createdAt)===key).length})}const max=Math.max(1,...labelsDays.map(x=>x.count));host.innerHTML=`<div class="report-bars">${labelsDays.map(d=>`<div class="report-bar-col"><b>${d.count}</b><i style="height:${Math.max(4,d.count/max*100)}%"></i><small>${esc(d.label)}</small></div>`).join("")}</div><p class="muted">Registros totales en el periodo: ${rows.length}. La gráfica muestra actividad registrada en los últimos siete días.</p>`;const insights=[];if(!meals.length)insights.push("No hay comidas registradas en el periodo.");else insights.push(`${meals.length} comidas registradas; ${meals.filter(r=>r.data.calories!==""&&r.data.calories!==undefined).length} incluyen calorías anotadas.`);if(!exercise.length)insights.push("No hay sesiones de ejercicio registradas en el periodo.");else insights.push(`${exercise.length} sesiones de ejercicio; ${exercise.reduce((n,r)=>n+(Number(r.data.duration)||0),0)} minutos anotados.`);if(!sleep.length)insights.push("No hay duraciones de sueño suficientes para calcular un promedio.");else insights.push(`Promedio de sueño: ${avg.toFixed(1)} horas en ${sleep.length} registros.`);$("#reportInsights").innerHTML=insights.map(x=>`<div class="list-item"><div class="record-copy">${esc(x)}</div></div>`).join("");}
async function exportFamilyEncryptedBackup(){
  if(!(vaultRuntime instanceof FamilyVaultRuntime)||activeProfileId!=="owner")throw new Error("Solo el perfil principal puede crear un respaldo familiar completo.");
  const masterPin=await askSecret("Confirma el PIN maestro para incluir todos los perfiles en el respaldo familiar cifrado.",{numeric:true});
  if(masterPin===null)return;
  const state=await vaultRuntime.base.getPreference("_familyAccessState");
  const admin=await authenticateFamilyAdmin(state,masterPin);
  await vaultRuntime.base.setPreference("_familyAccessState",admin.state);
  if(!admin.authenticated)throw new Error(admin.reason==="locked"?"Administrador bloqueado temporalmente.":"PIN maestro incorrecto.");
  const pass=await askSecret("Crea una contraseña independiente para el archivo familiar. Usa al menos 12 caracteres.");
  if(pass===null)return;if(pass.length<12)throw new Error("La contraseña debe tener al menos 12 caracteres.");
  if(await askSecret("Repite la contraseña del respaldo familiar.")!==pass)throw new Error("Las contraseñas no coinciden.");
  if(activeProfileId!=="owner")throw new Error("El perfil cambió durante la confirmación; vuelve a iniciar el respaldo familiar desde el perfil principal.");
  const keyring=vaultRuntime.keyring;
  try{
    await keyring.unlockAllForAdministrator();
    const [records,allPreferences,outbox,causalState]=await Promise.all([
      vaultRuntime.base.allRecords(),vaultRuntime.base.allPreferences(),vaultRuntime.base.allOutbox(),
      vaultRuntime.exportCausalStateSnapshot()
    ]);
    const preferences=allPreferences.filter(item=>typeof item.key==="string"&&!item.key.startsWith("_")&&item.key!=="pendingDeletes");
    const envelope=await createFamilyVaultBackupEnvelope({
      familyAccessState:admin.state,records,preferences,outbox,causalState,familyVaultKey:vaultSessionKey,
      keyResolver:id=>keyring.getKey(id),passphrase:pass
    });
    await download("niumi-respaldo-familiar-cifrado.json",JSON.stringify(envelope,null,2),"application/json");
    toast("Respaldo familiar cifrado preparado. Incluye los perfiles y conserva la contraseña por separado.");
  }finally{
    // Restore only the owner key, and only if this exact session is still
    // the unlocked owner session. If the vault was locked meanwhile, the
    // keyring was terminally invalidated and must not be revived here.
    if(vaultRuntime instanceof FamilyVaultRuntime&&vaultRuntime.keyring===keyring&&
       vaultRuntime.state==="ready"&&activeProfileId==="owner"){
      keyring.lock();
      await keyring.unlockProfile("owner");
    }
  }
}
async function exportEncryptedBackup(){if(localDataBlocked)throw new Error("Los datos locales pertenecen a otra cuenta. Inicia sesión con la cuenta propietaria para exportarlos.");const exportProfileId=activeProfileId;const records=await allRecords(exportProfileId),preferences=vaultDescriptor?(await encryptedStorage().allPreferences()).filter(x=>!String(x.key).startsWith("_")&&x.key!=="pendingDeletes"&&isCurrentProfilePreferenceKey(x.key,exportProfileId)).map(x=>({...x,key:x.key.startsWith(`profile:${exportProfileId}:`)?x.key:`profile:${exportProfileId}:${x.key}`})):await new Promise((resolve,reject)=>{const req=db.transaction(PREF,"readonly").objectStore(PREF).getAll();req.onsuccess=()=>resolve((req.result||[]).filter(x=>!String(x.key).startsWith("_")&&x.key!=="pendingDeletes"&&isCurrentProfilePreferenceKey(x.key,exportProfileId)).map(x=>({...x,key:x.key.startsWith(`profile:${exportProfileId}:`)?x.key:`profile:${exportProfileId}:${x.key}`})));req.onerror=()=>reject(req.error)});const outbox=vaultDescriptor?(await encryptedStorage().allOutbox()).filter(op=>isCurrentProfileOutbox(op,exportProfileId,legacyProfilesArchive.length>0)):await new Promise((resolve,reject)=>{const req=db.transaction(OUTBOX,"readonly").objectStore(OUTBOX).getAll();req.onsuccess=()=>resolve((req.result||[]).filter(op=>isCurrentProfileOutbox(op,exportProfileId,legacyProfilesArchive.length>0)));req.onerror=()=>reject(req.error)});const pass=await askSecret("Crea una contraseña para proteger este respaldo cifrado. Usa al menos 12 caracteres y guárdala: NIÚMI no puede recuperarla.");if(pass===null)return;if(pass.length<12)throw new Error("La contraseña debe tener al menos 12 caracteres.");const confirmPass=await askSecret("Escribe nuevamente la contraseña para confirmar.");if(confirmPass!==pass)throw new Error("Las contraseñas no coinciden.");const payload={application:"NIÚMI",version:APP_VERSION,schemaVersion:5,exportedAt:new Date().toISOString(),records,preferences,outbox,notice:"Respaldo personal cifrado. Incluye operaciones pendientes de sincronización. La contraseña no se puede recuperar."};const envelope=await encryptBackupEnvelope(payload,pass);await download("niumi-respaldo-cifrado.json",JSON.stringify(envelope,null,2),"application/json");toast("Respaldo cifrado preparado, incluidas las operaciones pendientes. Conserva la contraseña por separado.")}
async function exportCompleteBackup(){if(localDataBlocked)throw new Error("Los datos locales pertenecen a otra cuenta. Inicia sesión con la cuenta propietaria para exportarlos.");if(vaultDescriptor)throw new Error("La exportación completa en texto claro está deshabilitada con la bóveda configurada. Usa el respaldo cifrado.");const exportProfileId=activeProfileId;const records=await allRecords(exportProfileId),prefs=await new Promise((resolve,reject)=>{const req=db.transaction(PREF,"readonly").objectStore(PREF).getAll();req.onsuccess=()=>resolve((req.result||[]).filter(x=>!String(x.key).startsWith("_")&&x.key!=="pendingDeletes"&&isCurrentProfilePreferenceKey(x.key,exportProfileId)).map(x=>({...x,key:x.key.startsWith(`profile:${exportProfileId}:`)?x.key:`profile:${exportProfileId}:${x.key}`})));req.onerror=()=>reject(req.error)});await download("niumi-respaldo-completo.json",JSON.stringify({application:"NIÚMI",version:APP_VERSION,schemaVersion:3,exportedAt:new Date().toISOString(),records,preferences:prefs,notice:"Respaldo personal. Protégelo: puede contener información privada."},null,2),"application/json");toast("Respaldo completo preparado.")}
async function clearLocalData(){
  if(activeProfileId!=="owner")throw new Error("Solo el perfil principal puede borrar todos los datos de este dispositivo.");
  if(localDataBlocked)throw new Error("No puedes borrar datos locales protegidos para otra cuenta.");
  const phrase="BORRAR TODOS LOS DATOS LOCALES";
  if(prompt("Esta acción es irreversible. Elimina registros, preferencias, copias cifradas, credenciales y bóveda de este navegador. NO elimina tu cuenta ni los datos de Firebase.\n\nPara continuar, escribe exactamente: "+phrase)!==phrase)return;
  const stores=Array.from(db.objectStoreNames);
  if(!stores.length)throw new Error("No se encontraron almacenes locales para limpiar.");
  await new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,"readwrite");
    for(const name of stores)tx.objectStore(name).clear();
    if(currentUser&&stores.includes(PREF))tx.objectStore(PREF).put({key:"_accountUid",value:currentUser.uid,updatedAt:new Date().toISOString()});
    tx.oncomplete=resolve;
    tx.onerror=()=>reject(tx.error||new Error("No se pudieron eliminar todos los datos locales."));
    tx.onabort=()=>reject(tx.error||new Error("El borrado local fue cancelado."));
  });
  try{localStorage.removeItem("niumi_device_id")}catch{}
  vaultLifecycle?.dispose();vaultLifecycle=null;
  vaultRuntime?.lock();vaultRuntime=null;vaultSessionKey=null;vaultDescriptor=null;
  vaultRememberDeviceUntil=null;vaultPlaintextPurged=false;vaultRestorePlan=null;
  familyProfiles=[];legacyProfilesArchive=[];activeProfileId="owner";
  syncAllowed=false;localDataUnclaimed=false;localDataForeign=false;localDataBlocked=false;
  if(cloudUnsub)cloudUnsub();if(prefsUnsub)prefsUnsub();if(membershipUnsub)membershipUnsub();cloudUnsub=null;prefsUnsub=null;membershipUnsub=null;
  purgeTransientProfileState();clearRenderedProfileData();
  hideVaultShield();updateVaultUI();
  toast("Datos y credenciales locales eliminados. Firebase y tu cuenta permanecen intactos.");
  navigate("inicio");
}
function vaultMetaGet(){return new Promise((resolve,reject)=>{const req=db.transaction(VAULT,"readonly").objectStore(VAULT).get("descriptor");req.onsuccess=()=>resolve(req.result?.value||null);req.onerror=()=>reject(req.error)})}
async function verifyPendingVaultOwnership(user){
  const readOwner=()=>new Promise((resolve,reject)=>{const req=txStore(PREF).get("_accountUid");req.onsuccess=()=>resolve(req.result?.value||null);req.onerror=()=>reject(req.error)});
  const readLegacyData=async()=>{
    const [records,prefs]=await Promise.all([
      new Promise((resolve,reject)=>{const req=txStore(STORE).getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)}),
      new Promise((resolve,reject)=>{const req=txStore(PREF).getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)})
    ]);
    return [...records,...prefs.filter(item=>item.key!=="_accountUid"&&item.key!=="pendingDeletes")];
  };
  const writeOwner=uid=>new Promise((resolve,reject)=>{const tx=db.transaction(PREF,"readwrite");tx.objectStore(PREF).put({key:"_accountUid",value:uid,updatedAt:new Date().toISOString()});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("No se pudo vincular el propietario local."))});
  return resolvePendingVaultOwnership({
    userUid:user.uid,readOwner,readLegacyData,writeOwner,
    confirmUnclaimed:()=>confirm("La bóveda está pendiente de migración y este dispositivo no tiene un propietario local registrado. ¿Confirmas que los datos heredados de este dispositivo son tuyos y deseas vincularlos a esta cuenta?")
  });
}
function vaultMetaPut(value){return new Promise((resolve,reject)=>{const tx=db.transaction(VAULT,"readwrite");tx.objectStore(VAULT).put({id:"descriptor",value});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function vaultDeviceUnlockGet(){return new Promise((resolve,reject)=>{const req=db.transaction(VAULT,"readonly").objectStore(VAULT).get("deviceUnlock");req.onsuccess=()=>resolve(req.result?.value||null);req.onerror=()=>reject(req.error)})}
function vaultDeviceUnlockPut(value){return new Promise((resolve,reject)=>{const tx=db.transaction(VAULT,"readwrite");tx.objectStore(VAULT).put({id:"deviceUnlock",value});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function vaultDeviceUnlockDelete(){return new Promise((resolve,reject)=>{const tx=db.transaction(VAULT,"readwrite");tx.objectStore(VAULT).delete("deviceUnlock");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
async function rememberVaultOnDevice(){if(!vaultDescriptor||!vaultSessionKey)throw new Error("Desbloquea primero la bóveda.");const password=await askSecret("Confirma la contraseña de la bóveda para activar el recuerdo durante 30 días.");if(password===null)return;const record=await createDeviceUnlock(vaultDescriptor,password,30);await vaultDeviceUnlockPut(record);vaultRememberDeviceUntil=record.expiresAt;vaultLifecycle?.reset();updateVaultUI();toast("Este dispositivo recordará la bóveda durante 30 días.")}
async function forgetVaultOnDevice(){await vaultDeviceUnlockDelete();vaultRememberDeviceUntil=null;updateVaultUI();toast("Se desactivó el recuerdo de este dispositivo. La bóveda se bloqueará al cerrar o salir de la página.")}
async function getFamilyVaultCutoverStatus(){const req=db.transaction(VAULT,"readonly").objectStore(VAULT).get("familyVaultCutover");return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result?.value||null);req.onerror=()=>reject(req.error)})}
async function runFamilyVaultSyncOnce(){
  if(!FAMILY_VAULT_SYNC_ENABLED){
    return {status:"disabled",uploaded:0,downloaded:0,applied:0,productionSyncActivated:false};
  }
  if(!(vaultRuntime instanceof FamilyVaultRuntime)||vaultRuntime.state!=="ready"){
    throw new Error("Desbloquea primero un perfil de la bóveda familiar.");
  }
  if(!currentUser||!currentUser.emailVerified||currentMembership?.status!=="active"){
    throw new Error("La sincronización familiar requiere una cuenta verificada y membresía activa.");
  }
  if(!navigator.onLine)throw new Error("Conéctate a internet antes de sincronizar.");
  await vaultRuntime.assertOwnerIdentity(currentUser.uid);
  await initializeFirebase();
  const sdk={collection,doc,getDoc,getDocs,runTransaction,query,where,orderBy,startAfter,limit,documentId};
  const coordinator=createFamilyVaultSyncCoordinator({
    enabled:true,runtime:vaultRuntime,firestoreDb:cloud,uid:currentUser.uid,sdk,limit:50
  });
  const session=createFamilyVaultSyncSession({enabled:true,coordinator,runtime:vaultRuntime,limit:50});
  return session.syncOnce();
}
async function restoreOwnerScopedRoutingIfActive(runtime){
  if(!(runtime instanceof FamilyVaultRuntime)||runtime.state!=="ready"||!currentUser?.uid)return false;
  const uid=currentUser.uid,user=currentUser;
  const marker=await new Promise((resolve,reject)=>{
    const tx=db.transaction(VAULT,"readonly"),request=tx.objectStore(VAULT).get("familyVaultOwnerActive:"+uid);
    request.onsuccess=()=>resolve(request.result?.value||null);
    request.onerror=()=>reject(request.error||new Error("No se pudo leer el marcador owner-scoped."));
  });
  if(!marker)return false;
  if(marker.status!=="active"||marker.namespace!=="familyOwnerVault"||marker.ownerUid!==uid)throw new Error("El marcador owner-scoped existe, pero no es un namespace activo válido.");
  const assertContext=()=>{
    if(currentUser!==user||auth?.currentUser?.uid!==uid||vaultRuntime&&vaultRuntime!==runtime||runtime.state!=="ready")throw new Error("La sesión cambió al recuperar el enrutamiento owner-scoped.");
  };
  assertContext();
  const result=await runtime.enableOwnerScopedRouting({authenticatedUid:uid,assertAuthenticatedContext:assertContext});
  assertContext();
  return result.enabled===true;
}
async function createUnlockedVaultRuntime(key){
  const familyStatus=await getFamilyVaultCutoverStatus();
  if(familyStatus){
    if(!["verified-not-activated","active"].includes(familyStatus.status))throw new Error("La migración familiar está en preparación. No se abrirá la bóveda anterior como alternativa.");
    const runtime=new FamilyVaultRuntime({db,deviceId:deviceId()});
    if(familyStatus.status==="verified-not-activated"){
      const masterPin=await askSecret("La migración familiar está verificada. Introduce el PIN maestro para activar el almacenamiento cifrado por perfil.",{numeric:true});
      if(masterPin===null){runtime.lock();return null;}
      await runtime.activate({familyVaultKey:key,masterPin,profileId:"owner",pin:masterPin,authenticatedUid:currentUser?.uid});
    }else{
      const ownerPin=await askSecret("Introduce el PIN maestro para abrir el perfil principal.",{numeric:true});
      if(ownerPin===null){runtime.lock();return null;}
      await runtime.unlockProfile({familyVaultKey:key,profileId:"owner",pin:ownerPin,authenticatedUid:currentUser?.uid});
    }
    await restoreOwnerScopedRoutingIfActive(runtime);
    return runtime;
  }
  const migration=await getVaultMigrationStatus();
  if(migration?.status==="verified-not-activated"||migration?.status==="active"){
    const runtime=new VaultRuntime({db,migrationStatus:getVaultMigrationStatus});
    await runtime.unlock(key);
    return runtime;
  }
  return null;
}
async function restoreRememberedVault(){const record=await vaultDeviceUnlockGet();if(!record)return false;if(record.vaultCreatedAt!==vaultDescriptor?.createdAt||Date.parse(record.expiresAt)<=Date.now()){await vaultDeviceUnlockDelete();return false}try{const key=await unlockVaultWithDeviceRecord(vaultDescriptor,record);vaultSessionKey=key;vaultRememberDeviceUntil=record.expiresAt;vaultRuntime=await createUnlockedVaultRuntime(key);if(!vaultRuntime){vaultSessionKey=null;return false;}return true}catch(error){console.warn("NIÚMI device unlock:",error);vaultRuntime?.lock();vaultRuntime=null;vaultSessionKey=null;await vaultDeviceUnlockDelete();vaultRememberDeviceUntil=null;return false}}

function updateVaultUI(){const status=$("#vaultCredentialStatus");if(status)status.textContent=vaultDescriptor?(vaultSessionKey?(vaultRuntime?"Desbloqueada · migración verificada":"Desbloqueada · pendiente de migración"):"Creada · bloqueada"):"No configurada";const create=$("#vaultCreate"),unlock=$("#vaultUnlock"),recover=$("#vaultRecover"),lock=$("#vaultLock"),rotate=$("#vaultRotateRecovery");if(create)create.disabled=!!vaultDescriptor;if(unlock)unlock.disabled=!vaultDescriptor;if(recover)recover.disabled=!vaultDescriptor;if(lock)lock.disabled=!vaultSessionKey;if(rotate)rotate.disabled=!vaultSessionKey;const remember=$("#vaultRemember"),forget=$("#vaultForgetDevice"),rememberStatus=$("#vaultRememberStatus");if(remember)remember.disabled=!vaultSessionKey;const rotateData=$("#vaultRotateDataKey");if(rotateData)rotateData.disabled=activeRecipientStorageContext.isActive||!(vaultRuntime instanceof FamilyVaultRuntime)||vaultRuntime.state!=="ready"||activeProfileId!=="owner";const claimOwner=$("#vaultClaimOwnerIdentity");if(claimOwner)claimOwner.disabled=activeRecipientStorageContext.isActive||ownerClaimBusy||!(vaultRuntime instanceof FamilyVaultRuntime)||vaultRuntime.state!=="ready"||vaultRuntime.activeProfileId!=="owner"||activeProfileId!=="owner"||!currentUser?.emailVerified||currentMembership?.status!=="active"||currentMembership?.role!=="admin"||!navigator.onLine;if(forget)forget.disabled=!vaultRememberDeviceUntil;if(rememberStatus)rememberStatus.textContent=vaultRememberDeviceUntil&&Date.parse(vaultRememberDeviceUntil)>Date.now()?`Este dispositivo tiene recuerdo activo hasta ${new Date(vaultRememberDeviceUntil).toLocaleDateString("es-MX")}.`:"El recuerdo de este dispositivo está desactivado.";const stage=$("#vaultStageMigration");if(stage){stage.disabled=!vaultSessionKey||!!(vaultRuntime&&!(vaultRuntime instanceof VaultRuntime));stage.textContent=vaultRuntime instanceof VaultRuntime?"Preparar migración familiar cifrada":vaultRuntime instanceof FamilyVaultRuntime?"Migración familiar activa":"Preparar migración cifrada";}const purge=$("#vaultPurgePlaintext");if(purge){const familyRuntime=vaultRuntime instanceof FamilyVaultRuntime;purge.disabled=activeRecipientStorageContext.isActive||!vaultRuntime||familyRuntime||vaultPlaintextPurged;purge.textContent=familyRuntime?"Limpieza pendiente de revisión familiar":vaultPlaintextPurged?"Copias originales eliminadas":"Eliminar copias originales en texto claro"}}
async function createVaultCredential(){if(localDataBlocked)throw new Error("No puedes configurar la bóveda de datos pertenecientes a otra cuenta.");if(vaultDescriptor)throw new Error("Ya existe una bóveda en este dispositivo.");const password=await askSecret("Crea la contraseña independiente de la bóveda. Mínimo 8 caracteres.");if(password===null)return;if([...password].length<8)throw new Error("La contraseña debe tener al menos 8 caracteres.");const confirmPassword=await askSecret("Repite la contraseña de la bóveda.");if(confirmPassword!==password)throw new Error("Las contraseñas no coinciden.");const created=await createVault(password);alert("GUARDA ESTA CLAVE DE RECUPERACIÓN EN UN LUGAR SEGURO. NIÚMI NO LA GUARDARÁ NI PODRÁ MOSTRARLA DE NUEVO.\n\n"+created.recoveryKey);const confirmation=await askSecret("Para continuar, escribe GUARDADA después de copiar la clave de recuperación.");if(confirmation!=="GUARDADA"){created.key=null;throw new Error("No se guardó la clave. La bóveda no se activó.");}await vaultMetaPut(created.vault);vaultDescriptor=created.vault;vaultSessionKey=created.key;updateVaultUI();toast("Credenciales de bóveda creadas. Los datos todavía no están cifrados.");}
async function unlockVaultCredential(){const password=await askSecret("Contraseña independiente de la bóveda.");if(password===null)return;const key=await unlockVaultWithPassword(vaultDescriptor,password);vaultRuntime?.lock();vaultRuntime=null;vaultSessionKey=key;vaultLifecycle?.reset();try{vaultRuntime=await createUnlockedVaultRuntime(key);}catch(error){vaultSessionKey=null;throw error;}await familyInit();if(currentUser)await refreshMembershipAndSync();updateVaultUI();hideVaultShield();await refreshDashboard();refreshCurrentPage();toast(vaultRuntime?"Bóveda desbloqueada y almacenamiento cifrado verificado.":"Credencial desbloqueada. La migración local todavía está pendiente; tus datos heredados no se han modificado.");}
async function recoverVaultCredential(){const recovery=await askSecret("Introduce tu clave de recuperación de 64 caracteres hexadecimales.");if(recovery===null)return;const key=await unlockVaultWithRecovery(vaultDescriptor,recovery.trim());vaultRuntime?.lock();vaultRuntime=null;vaultSessionKey=key;vaultLifecycle?.reset();try{vaultRuntime=await createUnlockedVaultRuntime(key);}catch(error){vaultSessionKey=null;throw error;}await familyInit();if(currentUser)await refreshMembershipAndSync();updateVaultUI();hideVaultShield();await refreshDashboard();refreshCurrentPage();toast(vaultRuntime?"Bóveda recuperada y almacenamiento cifrado verificado.":"Credencial recuperada. La migración local todavía está pendiente; tus datos heredados no se han modificado.");}
async function rotateVaultRecoveryCredential(){if(localDataBlocked)throw new Error("No puedes cambiar las credenciales de una bóveda vinculada a otra cuenta.");if(!vaultSessionKey)throw new Error("Desbloquea la bóveda antes de generar una nueva clave de recuperación.");const password=await askSecret("Confirma la contraseña actual para generar una nueva clave de recuperación.");if(password===null)return;const rotated=await rotateVaultRecoveryKey(vaultDescriptor,password);alert("NUEVA CLAVE DE RECUPERACIÓN. Guárdala ahora en un lugar seguro; sustituye la anterior para abrir esta bóveda.\n\nOjo: la clave de datos no cambia y el recuerdo de este dispositivo, si está activo, sigue vigente. Si alguien copió la clave anterior junto con una copia anterior de la bóveda, podrá seguir descifrando; rotar la clave de datos es un paso pendiente.\n\n"+rotated.recoveryKey);if(await askSecret("Escribe GUARDADA solo después de copiar la nueva clave.")!=="GUARDADA")throw new Error("No se confirmó el resguardo. La clave anterior sigue vigente.");await vaultMetaPut(rotated.vault);vaultDescriptor=rotated.vault;updateVaultUI();toast("Nueva clave de recuperación guardada. La anterior ya no abre esta bóveda; la clave de datos no cambió.");}
async function claimFamilyVaultOwnerIdentity(){
  activeRecipientStorageContext.assertOwner("vincular la identidad propietaria");
  if(ownerClaimBusy)throw new Error("Ya hay una vinculación de propietario en curso.");
  ownerClaimBusy=true;
  updateVaultUI();
  try {
  const runtime=vaultRuntime;
  const user=currentUser;
  const uid=user?.uid;
  const assertClaimContext=()=>{
    if(!navigator.onLine)throw new Error("La vinculación requiere conexión activa.");
    if(!uid||currentUser!==user||auth?.currentUser?.uid!==uid)throw new Error("La cuenta Firebase cambió durante la vinculación.");
    if(!(runtime instanceof FamilyVaultRuntime)||vaultRuntime!==runtime||runtime.state!=="ready"||
       runtime.activeProfileId!=="owner"||activeProfileId!=="owner") {
      throw new Error("La bóveda o el perfil principal cambiaron durante la vinculación.");
    }
    if(!user.emailVerified||currentMembership?.status!=="active"||currentMembership?.role!=="admin") {
      throw new Error("Se requiere una cuenta verificada con membresía administrativa activa.");
    }
  };
  assertClaimContext();
  const confirmation=await askSecret("Esta acción vinculará permanentemente esta bóveda familiar con la cuenta Firebase actual. Para confirmar, escribe VINCULAR PROPIETARIO.");
  if(confirmation===null)return;
  if(confirmation!=="VINCULAR PROPIETARIO")throw new Error("No se confirmó la vinculación del propietario.");
  assertClaimContext();
  const masterPin=await askSecret("Introduce el PIN maestro de Family Vault para autorizar la vinculación.",{numeric:true});
  if(masterPin===null)return;
  assertClaimContext();
  await initializeFirebase();
  assertClaimContext();
  await reload(user);
  assertClaimContext();
  if(!user.emailVerified)throw new Error("El correo de la cuenta Firebase no está verificado.");
  await user.getIdToken(true);
  assertClaimContext();
  const membershipRef=doc(cloud,"groups",NIUMI_GROUP_ID,"members",uid);
  const membershipSnap=await getDoc(membershipRef);
  assertClaimContext();
  if(!membershipSnap.exists()||membershipSnap.data()?.status!=="active"||membershipSnap.data()?.role!=="admin") {
    throw new Error("Firebase no confirmó una membresía administrativa activa. No se vinculó el propietario.");
  }
  const result=await runtime.claimOwnerIdentity({
    authenticatedUid:uid,online:true,confirmed:true,masterPin,
    assertAuthenticatedContext:assertClaimContext
  });
  assertClaimContext();
  updateVaultUI();
  toast(result.status==="already-claimed"
    ?"Esta bóveda ya estaba vinculada a la misma cuenta Firebase."
    :"Identidad propietaria vinculada y guardada dentro del estado cifrado.");
  return result;
  } finally {ownerClaimBusy=false;updateVaultUI();}
}
async function rotateFamilyVaultDataKey(){
  activeRecipientStorageContext.assertOwner("rotar la clave propietaria");
  if(localDataBlocked)throw new Error("No puedes rotar una bóveda vinculada a otra cuenta.");
  if(!(vaultRuntime instanceof FamilyVaultRuntime)||vaultRuntime.state!=="ready"||
     vaultRuntime.activeProfileId!=="owner"||activeProfileId!=="owner") {
    throw new Error("Desbloquea el perfil principal de Family Vault antes de rotar su clave.");
  }
  const password=await askSecret("Crea una contraseña nueva para la bóveda familiar. Mínimo 8 caracteres.");
  if(password===null)return;
  if([...password].length<8)throw new Error("La contraseña debe tener al menos 8 caracteres.");
  if(password.length>1024)throw new Error("La contraseña es demasiado larga.");
  const confirmPassword=await askSecret("Repite la nueva contraseña de la bóveda familiar.");
  if(confirmPassword!==password)throw new Error("Las contraseñas no coinciden.");
  const created=await createVault(password);
  alert("NUEVA CLAVE DE RECUPERACIÓN FAMILIAR. Guárdala ahora; sustituye la anterior para abrir la bóveda después de la rotación.\n\n"+created.recoveryKey);
  if(await askSecret("Escribe GUARDADA solo después de copiar la nueva clave de recuperación.")!=="GUARDADA") {
    created.key=null;
    throw new Error("No se confirmó el resguardo. La bóveda familiar no fue modificada.");
  }
  try {
    const result=await vaultRuntime.rotateDataEncryptionKey({newFamilyVaultKey:created.key,newVaultDescriptor:created.vault});
    vaultDescriptor=created.vault;
    vaultSessionKey=created.key;
    vaultRememberDeviceUntil=null;
    await vaultDeviceUnlockDelete();
    vaultLifecycle?.reset();
    updateVaultUI();
    toast("Clave de cifrado familiar rotada. Todos los perfiles y sus datos se reenvolvieron; la clave de recuperación anterior ya no abre la bóveda.");
    return result;
  } catch(error) { created.key=null; throw error; }
}
function ensureVaultShield(){if(vaultShield)return vaultShield;vaultShield=document.createElement("div");vaultShield.id="vaultPrivacyShield";vaultShield.className="vault-privacy-shield hidden";vaultShield.setAttribute("role","dialog");vaultShield.setAttribute("aria-modal","true");vaultShield.setAttribute("aria-labelledby","vaultShieldTitle");vaultShield.innerHTML=`<div class="vault-shield-card"><span class="vault-shield-mark"><img src="/assets/niumi-icon.svg?v=canonical-n-20261231" alt="NIÚMI"></span><p class="eyebrow">PRIVACIDAD NIÚMI</p><h2 id="vaultShieldTitle">Tu bóveda está bloqueada</h2><p>El contenido privado permanece oculto. Desbloquea la bóveda para continuar.</p><button type="button" id="vaultShieldUnlock" class="primary-btn">Desbloquear bóveda</button></div>`;document.body.appendChild(vaultShield);vaultShield.querySelector("#vaultShieldUnlock").addEventListener("click",()=>unlockVaultCredential().catch(e=>toast(e.message)));return vaultShield;}
function showVaultShield(){if(!vaultDescriptor)return;ensureVaultShield().classList.remove("hidden");document.body.classList.add("vault-locked");}
function hideVaultShield(){vaultShield?.classList.add("hidden");document.body.classList.remove("vault-locked");}
function lockVaultCredential(options={}){if(!vaultDescriptor&&!vaultSessionKey&&!vaultRuntime)return;clearFamilyVaultRecipientContextAndRestoreLocalProfile({context:activeRecipientStorageContext,setActiveProfileId:profileId=>{activeProfileId=profileId;},setCloseButtonDisabled:disabled=>{const button=$("#familyRecipientCloseProfile");if(button)button.disabled=disabled;}});purgeTransientProfileState();clearRenderedProfileData();if(!options.keepRemembered){vaultDeviceUnlockDelete().catch(console.warn);vaultRememberDeviceUntil=null;}vaultRestorePlan=null;vaultRuntime?.lock();vaultRuntime=null;vaultSessionKey=null;familyProfiles=[];legacyProfilesArchive=[];activeProfileId="owner";updateVaultUI();if(vaultDescriptor&&options.shield!==false)showVaultShield();if(!options.quiet)toast("Bóveda bloqueada. El acceso a los datos cifrados queda cerrado.");}
function installVaultLifecycle(){if(vaultVisibilityHandler)document.removeEventListener("visibilitychange",vaultVisibilityHandler);if(vaultPageHideHandler)window.removeEventListener("pagehide",vaultPageHideHandler);vaultLifecycle?.dispose();vaultLifecycle=createVaultLifecycle({lock:()=>lockVaultCredential({quiet:true,shield:false}),onLock:reason=>{if(reason==="signout")hideVaultShield();else showVaultShield();},isRemembered:()=>!!vaultRememberDeviceUntil&&Date.parse(vaultRememberDeviceUntil)>Date.now()});vaultVisibilityHandler=()=>vaultLifecycle?.visibilityChange(document.visibilityState);vaultPageHideHandler=()=>vaultLifecycle?.pageHide();document.addEventListener("visibilitychange",vaultVisibilityHandler);window.addEventListener("pagehide",vaultPageHideHandler);}

async function getVaultMigrationStatus(){const req=db.transaction(VAULT,"readonly").objectStore(VAULT).get("vaultMigration");return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result?.value||null);req.onerror=()=>reject(req.error)})}
async function getVaultPlaintextPurged(){const req=db.transaction(VAULT,"readonly").objectStore(VAULT).get("plaintextPurged");return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result?.value===true);req.onerror=()=>reject(req.error)})}
async function purgePlaintextVaultCopies(){
  activeRecipientStorageContext.assertOwner("eliminar copias originales");
  if(activeProfileId!=="owner")throw new Error("Solo el perfil principal puede eliminar las copias originales.");
  if(vaultRuntime instanceof FamilyVaultRuntime)throw new Error("La eliminación de copias originales se mantiene bloqueada durante la activación familiar. Primero debe completarse una revisión específica de todos los perfiles y respaldos.");
  if(localDataBlocked)throw new Error("No puedes eliminar copias de datos pertenecientes a otra cuenta.");
  if(!vaultDescriptor||!vaultRuntime||!vaultSessionKey)throw new Error("Desbloquea y verifica primero la bóveda.");
  if(vaultPlaintextPurged)throw new Error("Las copias originales ya fueron eliminadas.");
  const pendingProfiles=legacyMigrationProfiles().filter(profile=>profile.id!=="owner"&&!profile.migrationExportedAt);
  if(pendingProfiles.length)throw new Error("No puedes eliminar las copias originales: primero exporta cada perfil familiar heredado con su PIN individual.");
  if(!confirm("Esta acción eliminará de IndexedDB los almacenes originales records, prefs y outbox en texto claro. La bóveda cifrada ya verificada permanecerá activa. Antes confirma que descargaste y comprobaste un respaldo cifrado y guardaste la clave de recuperación."))return;
  if(prompt("Para confirmar la eliminación irreversible, escribe ELIMINAR COPIAS EN TEXTO CLARO.")!=="ELIMINAR COPIAS EN TEXTO CLARO")throw new Error("No se confirmó la eliminación. Las copias originales se conservaron.");
  await new Promise((resolve,reject)=>{
    const tx=db.transaction([STORE,PREF,OUTBOX,VAULT],"readwrite");
    tx.objectStore(STORE).clear();tx.objectStore(PREF).clear();tx.objectStore(OUTBOX).clear();
    tx.objectStore(VAULT).put({id:"plaintextPurged",value:true});
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("No se pudieron eliminar las copias originales."));
    tx.onabort=()=>reject(tx.error||new Error("La eliminación fue cancelada."));
  });
  vaultPlaintextPurged=true;updateVaultUI();
  const status=$("#vaultMigrationStatus");if(status)status.textContent="Copias originales en texto claro eliminadas. Los datos que guardes a partir de ahora permanecerán en la bóveda cifrada.";
  toast("Copias en texto claro eliminadas. Conserva tu respaldo y clave de recuperación.");
  await refreshDashboard();refreshSyncIndicator();
}
async function stageLocalVaultMigration(){
  activeRecipientStorageContext.assertOwner("preparar la migración propietaria");
  if(localDataBlocked)throw new Error("No puedes migrar datos pertenecientes a otra cuenta.");
  if(!vaultSessionKey||!(vaultRuntime instanceof VaultRuntime))throw new Error("Desbloquea la bóveda propietaria antes de preparar la migración familiar.");
  const statusEl=$("#vaultMigrationStatus");
  let familyState=await vaultRuntime.getStorage().getPreference("_familyAccessState");
  if(!familyState||!Array.isArray(familyState.profiles)){
    throw new Error("Primero configura el acceso familiar en Grupo familiar. No se asignarán datos a personas por suposición.");
  }
  const masterPin=await askSecret("Confirma el PIN maestro para preparar y activar la migración cifrada por perfil.",{numeric:true});
  if(masterPin===null)return;
  const admin=await authenticateFamilyAdmin(familyState,masterPin);
  await vaultRuntime.getStorage().setPreference("_familyAccessState",admin.state);
  if(!admin.authenticated)throw new Error(admin.reason==="locked"?"Administrador bloqueado temporalmente.":"PIN maestro incorrecto.");
  // Upgrade older family manifests by creating only missing random data-key
  // descriptors after administrator authentication. No records are moved here.
  const existingDescriptors=familyProfileDescriptorsFromState(admin.state);
  const keyring=new FamilyProfileKeyring({
    familyVaultKey:vaultSessionKey,
    descriptors:Object.fromEntries(Object.entries(existingDescriptors).filter(([,descriptor])=>!!descriptor))
  });
  familyState=await ensureFamilyProfileDataKeys(admin.state,keyring);
  await vaultRuntime.getStorage().setPreference("_familyAccessState",familyState);
  const profiles=[{id:"owner",name:"Perfil principal"},...familyState.profiles.map(profile=>({id:profile.id,name:profile.name}))];
  const descriptors=familyProfileDescriptorsFromState(familyState);
  if(profiles.some(profile=>!descriptors[profile.id]))throw new Error("Falta una clave independiente para uno o más perfiles. La migración se detuvo sin modificar datos.");
  try{
    await keyring.unlockAllForAdministrator();
    const source=vaultRuntime.getStorage();
    const adapter={
      readAll:async store=>{
        if(store==="records")return source.allRecords();
        if(store==="prefs")return source.allPreferences();
        if(store==="outbox")return source.allOutbox();
        const targets={familyVaultRecords:"familyVaultRecords",familyVaultPreferences:"familyVaultPreferences",familyVaultOutbox:"familyVaultOutbox"};
        const name=targets[store];if(!name)throw new Error("Almacén de lectura no permitido.");
        const req=db.transaction(name,"readonly").objectStore(name).getAll();
        return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error||new Error("No se pudo leer staging cifrado."));});
      },
      put:async(store,row)=>{
        const names={familyVaultRecords:"familyVaultRecords",familyVaultPreferences:"familyVaultPreferences",familyVaultOutbox:"familyVaultOutbox"};
        const name=names[store];if(!name)throw new Error("Destino de staging no permitido.");
        await new Promise((resolve,reject)=>{const tx=db.transaction(name,"readwrite");tx.objectStore(name).put(row);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("No se pudo escribir staging cifrado."));tx.onabort=()=>reject(tx.error||new Error("Staging cancelado."));});
      },
      clear:async store=>{
        const names={familyVaultRecords:"familyVaultRecords",familyVaultPreferences:"familyVaultPreferences",familyVaultOutbox:"familyVaultOutbox"};
        const name=names[store];if(!name)throw new Error("Destino de staging no permitido.");
        await new Promise((resolve,reject)=>{const tx=db.transaction(name,"readwrite");tx.objectStore(name).clear();tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("No se pudo limpiar staging."));tx.onabort=()=>reject(tx.error||new Error("Limpieza cancelada."));});
      },
      readMeta:async key=>{const req=db.transaction(VAULT,"readonly").objectStore(VAULT).get(key);return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result?.value||null);req.onerror=()=>reject(req.error);});},
      writeMeta:async(key,value)=>{if(key!=="familyVaultMigration")throw new Error("Metadato de migración no permitido.");await new Promise((resolve,reject)=>{const tx=db.transaction(VAULT,"readwrite");tx.objectStore(VAULT).put({id:key,value});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("No se pudo guardar el estado de migración."));tx.onabort=()=>reject(tx.error||new Error("Escritura de metadatos cancelada."));});}
    };
    if(statusEl)statusEl.textContent="Cifrando registros, preferencias y cola por perfil…";
    const migrated=await migrateLegacyDataToFamilyVault({
      adapter,profiles,keyResolver:id=>keyring.getKey(id),familyVaultKey:vaultSessionKey,
      allowLegacyOwner:profiles.length===1,
      pendingDeletesProfileId:legacyProfilesArchive.length===0?"owner":null,
      onProgress:({completed,total,store,profileId})=>{if(statusEl)statusEl.textContent=`Cifrando ${store} · perfil ${profileId}: ${completed} de ${total} elementos…`;}
    });
    if(migrated.status!=="verified-not-activated")throw new Error("La migración familiar no alcanzó una verificación completa.");
    const {adapter:cutoverAdapter,metaAdapter}=createIndexedDbFamilyVaultCutoverAdapter(db);
    const plan=await buildFamilyVaultCutoverPlan({adapter,profiles,keyResolver:id=>keyring.getKey(id),familyVaultKey:vaultSessionKey});
    const repository=new EncryptedVaultRepository({adapter:cutoverAdapter,key:vaultSessionKey});
    const cutover=await persistFamilyVaultCutoverPlan({
      plan,repository,metaAdapter,
      onProgress:({completed,total,store})=>{if(statusEl)statusEl.textContent=`Preparando almacenamiento final ${store}: ${completed} de ${total}…`;}
    });
    if(cutover.status!=="verified-not-activated")throw new Error("El almacenamiento final no alcanzó la verificación.");
    if(!confirm(`Se verificaron ${cutover.counts.records} registros, ${cutover.counts.preferences} preferencias y ${cutover.counts.outbox} operaciones para ${profiles.length} perfiles. Los originales y el staging se conservarán. ¿Activar ahora el almacenamiento cifrado independiente?`)){
      if(statusEl)statusEl.textContent="Migración verificada. Activación pendiente; los datos originales siguen intactos.";
      toast("Migración familiar preparada y verificada. No se activó todavía.");
      return;
    }
    const runtime=new FamilyVaultRuntime({db,deviceId:deviceId()});
    const activated=await runtime.activate({familyVaultKey:vaultSessionKey,masterPin,profileId:"owner",pin:masterPin});
    vaultRuntime?.lock();vaultRuntime=runtime;activeProfileId="owner";
    familyProfiles=runtime.listProfiles().map(profile=>({id:profile.id,name:profile.name}));
    if(statusEl)statusEl.textContent=`Bóveda familiar activa · ${activated.counts.records} registros, ${activated.counts.preferences} preferencias y ${activated.counts.outbox} operaciones verificadas. Originales conservados.`;
    updateVaultUI();await refreshDashboard();refreshCurrentPage();
    toast("Migración familiar activada. Cada perfil usa su propia clave cifrada; la sincronización en nube sigue pausada.");
  }catch(error){
    keyring.lock();
    if(statusEl)statusEl.textContent="La migración no se activó. Los datos originales y el staging se conservaron.";
    throw error;
  }finally{keyring.lock();}
}
async function refreshOwnerScopedRestoreRollbackControl(){
  const button=$("#vaultRestoreRollback");if(!button)return;
  button.disabled=true;
  if(button.dataset.busy==="1")return;
  const runtime=vaultRuntime,user=currentUser,uid=user?.uid,generation=runtime?.sessionGeneration,profileId=activeProfileId;
  if(!(runtime instanceof FamilyVaultRuntime)||runtime.state!=="ready"||profileId!=="owner"||runtime.activeProfileId!=="owner"||!uid)return;
  const value=await new Promise((resolve,reject)=>{
    const tx=db.transaction(VAULT,"readonly"),request=tx.objectStore(VAULT).get("familyVaultOwnerRestoreRollback:"+uid);
    request.onsuccess=()=>resolve(request.result?.value||null);
    request.onerror=()=>reject(request.error||new Error("No se pudo leer el estado de rollback."));
  });
  const stillCurrent=vaultRuntime===runtime&&currentUser===user&&auth?.currentUser?.uid===uid&&
    runtime.state==="ready"&&runtime.sessionGeneration===generation&&runtime.activeProfileId==="owner"&&activeProfileId===profileId;
  button.disabled=!stillCurrent||value?.status!=="rollback-available"||value.ownerUid!==uid;
}
async function previewEncryptedVaultRestore(){
  if(!vaultSessionKey||!vaultRuntime)throw new Error("Desbloquea y activa primero la bóveda.");
  const file=$("#vaultRestoreFile")?.files?.[0];
  if(!file)throw new Error("Selecciona primero un archivo de respaldo cifrado.");
  if(file.size>25*1024*1024)throw new Error("El respaldo supera el límite de 25 MB.");
  const status=$("#vaultRestoreStatus"),apply=$("#vaultRestoreApply");
  if(status)status.textContent="Leyendo y validando el respaldo…";
  if(apply)apply.disabled=true;
  vaultRestorePlan=null;
  let envelope;
  try{envelope=JSON.parse(await file.text());}catch{throw new Error("El archivo no contiene JSON válido.");}
  const password=await askSecret("Contraseña del archivo de respaldo (no es la contraseña de la bóveda).");
  if(password===null){if(status)status.textContent="Validación cancelada.";return;}
  if(vaultRuntime instanceof FamilyVaultRuntime){
    if(activeProfileId!=="owner")throw new Error("Solo el perfil principal puede restaurar el respaldo familiar.");
    let plan;
    try{plan=await prepareFamilyVaultBackupRestore(envelope,password,vaultSessionKey);}
    catch(error){
      if(error.message==="El archivo no es un respaldo familiar NIÚMI compatible.") {
        throw new Error("La restauración individual antigua no puede modificar la bóveda familiar. Selecciona un respaldo familiar cifrado.");
      }
      throw error;
    }
    vaultRestorePlan={familyPlan:plan,fileName:file.name,fileSize:file.size};
    if(status)status.textContent=`Respaldo familiar válido: ${plan.profileIds.length} perfiles, ${plan.counts.records} registros, ${plan.counts.preferences} preferencias y ${plan.counts.outbox} operaciones. No se ha modificado la bóveda activa.`;
  }else{
    const decryptedPlan=await prepareEncryptedVaultRestore(envelope,password);
    const plan=scopeVaultRestorePayload(decryptedPlan,activeProfileId);
    vaultRestorePlan={plan,fileName:file.name,fileSize:file.size};
    if(status)status.textContent=`Respaldo válido: ${plan.counts.records} registros y ${plan.counts.preferences} preferencias. Versión ${plan.version}. Archivo: ${file.name}. No se ha modificado ningún dato.`;
  }
  if(apply)apply.disabled=false;
}
async function applyEncryptedVaultRestore(){
  if(localDataBlocked)throw new Error("No puedes restaurar datos en una bóveda vinculada a otra cuenta.");
  if(!vaultSessionKey||!vaultRuntime)throw new Error("La bóveda debe permanecer desbloqueada para restaurar.");
  if(!vaultRestorePlan)throw new Error("Primero valida un respaldo cifrado.");
  const {plan,familyPlan,fileName}=vaultRestorePlan;
  const familyRestore=vaultRuntime instanceof FamilyVaultRuntime;
  const accepted=confirm(familyRestore
    ? `Vas a REEMPLAZAR todos los perfiles y datos de la bóveda familiar por «${fileName}». La bóveda activa solo cambiará después de validar el staging cifrado. ¿Continuar?`
    : `Vas a REEMPLAZAR todos los registros y preferencias actuales de la bóveda por «${fileName}». Esta acción no se puede deshacer desde NIÚMI. ¿Continuar?`);
  if(!accepted)return;
  const status=$("#vaultRestoreStatus"),apply=$("#vaultRestoreApply");
  if(apply)apply.disabled=true;
  if(status)status.textContent=familyRestore?"Guardando restauración familiar en staging cifrado…":"Restaurando en almacenes temporales y verificando…";
  try{
    if(familyRestore){
      activeRecipientStorageContext.assertOwner("restaurar la bóveda familiar");
      const runtime=vaultRuntime,user=currentUser,uid=user?.uid,generation=runtime.sessionGeneration;
      const assertContext=()=>{
        if(!user||currentUser!==user||auth?.currentUser?.uid!==uid||vaultRuntime!==runtime||
           runtime.state!=="ready"||runtime.activeProfileId!=="owner"||runtime.sessionGeneration!==generation||
           activeProfileId!=="owner")throw new Error("La sesión, el propietario o el perfil cambiaron durante la restauración.");
      };
      if(!uid)throw new Error("La restauración owner-scoped requiere una cuenta propietaria autenticada.");
      const authorizationPin=await askSecret("Confirma el PIN maestro de la bóveda actual para autorizar el reemplazo.",{numeric:true});
      if(authorizationPin===null){if(status)status.textContent="Restauración cancelada; no se modificó el namespace activo.";return;}
      const masterPin=await askSecret("Introduce el PIN maestro guardado dentro del respaldo familiar que vas a restaurar.",{numeric:true});
      if(masterPin===null){if(status)status.textContent="Restauración cancelada; no se modificó el namespace activo.";return;}
      assertContext();
      if(status)status.textContent="Re-cifrando y verificando los siete conjuntos owner-scoped...";
      const staged=await runtime.prepareOwnerScopedRestoreFromBackupPlan({
        authenticatedUid:uid,masterPin:authorizationPin,backupMasterPin:masterPin,
        assertAuthenticatedContext:assertContext,familyPlan,batchSize:40
      });
      assertContext();
      if(staged.status!=="verified-not-activated")throw new Error("El staging owner-scoped no alcanzó verificación criptográfica completa.");
      if(status)status.textContent="Staging owner-scoped verificado. Releyendo criptográficamente antes de la promoción atómica...";
      const activated=await runtime.activateOwnerScopedRestore({
        authenticatedUid:uid,masterPin:authorizationPin,assertAuthenticatedContext:assertContext
      });
      assertContext();
      const routed=await runtime.enableOwnerScopedRouting({authenticatedUid:uid,assertAuthenticatedContext:assertContext});
      assertContext();
      if(!routed.enabled)throw new Error("La restauración se promovió, pero el enrutamiento owner-scoped no quedó habilitado.");
      activeProfileId=runtime.activeProfileId;
      familyProfiles=runtime.listProfiles().map(profile=>({id:profile.id,name:profile.name}));
      if(status)status.textContent=`Restauración owner-scoped activa: ${activated.counts.records} registros, ${activated.counts.preferences} preferencias y ${familyProfiles.length} perfiles. Rollback durable conservado.`;
      toast("Respaldo familiar restaurado en el namespace owner-scoped. El almacenamiento anterior queda preservado para rollback.");
      await refreshOwnerScopedRestoreRollbackControl();
    }else{
      const result=await restoreVaultFromPlan({plan,key:vaultSessionKey,adapter:createIndexedDbVaultRestoreAdapter(db)});
      if(status)status.textContent=`Restauración completada: ${result.counts.records} registros y ${result.counts.preferences} preferencias. La cola de sincronización quedó vacía.`;
      toast("Respaldo restaurado en la bóveda cifrada.");
    }
    vaultRestorePlan=null;
    const fileInput=$("#vaultRestoreFile");if(fileInput)fileInput.value="";
    await refreshDashboard();refreshSyncIndicator();refreshCurrentPage();
  }catch(error){
    if(familyRestore&&vaultRuntime?.state!=="ready"){
      vaultRuntime=null;vaultSessionKey=null;showVaultShield();updateVaultUI();
    }
    if(status)status.textContent=`No se completó la restauración: ${error.message}. La bóveda activa se conserva si la transacción no llegó a confirmarse.`;
    throw error;
  }finally{if(apply)apply.disabled=!vaultRestorePlan;}
}
function bindVaultControls(){const rollbackButton=$("#vaultRestoreRollback");if(rollbackButton&&!rollbackButton.dataset.bound){rollbackButton.dataset.bound="1";rollbackButton.addEventListener("click",async()=>{const button=rollbackButton;if(!button||button.disabled||button.dataset.busy==="1")return;button.dataset.busy="1";button.disabled=true;try{activeRecipientStorageContext.assertOwner("revertir una restauración familiar");const runtime=vaultRuntime,uid=currentUser?.uid;if(!(runtime instanceof FamilyVaultRuntime)||runtime.state!=="ready"||runtime.activeProfileId!=="owner"||activeProfileId!=="owner"||!uid)throw new Error("El rollback requiere el perfil propietario desbloqueado y autenticado.");const backup=await new Promise((resolve,reject)=>{const tx=db.transaction(VAULT,"readonly"),request=tx.objectStore(VAULT).get("familyVaultOwnerRestoreRollback:"+uid);request.onsuccess=()=>resolve(request.result?.value||null);request.onerror=()=>reject(request.error)});if(backup?.status!=="rollback-available"||backup.ownerUid!==uid)throw new Error("No hay una restauración pendiente de rollback.");const masterPin=await askSecret("Confirma el PIN maestro actual para revertir la última restauración.",{numeric:true});if(masterPin===null)return;button.disabled=true;runtime.disableOwnerScopedRouting();try{const result=await runtime.rollbackOwnerScopedRestore({authenticatedUid:uid,masterPin,expectedFingerprint:backup.restoreFingerprint,assertAuthenticatedContext:()=>{if(vaultRuntime!==runtime||currentUser?.uid!==uid||runtime.state!=="ready"||runtime.activeProfileId!=="owner"||activeProfileId!=="owner")throw new Error("La sesión cambió durante el rollback.")}});toast("Rollback completado: se recuperó el namespace anterior.");}finally{if(vaultRuntime===runtime&&runtime.state==="ready"&&runtime.activeProfileId==="owner")await restoreOwnerScopedRoutingIfActive(runtime);}await refreshOwnerScopedRestoreRollbackControl();await refreshDashboard();refreshCurrentPage();}catch(error){toast("No se pudo revertir la restauración: "+error.message);}finally{delete button.dataset.busy;await refreshOwnerScopedRestoreRollbackControl().catch(e=>console.warn("Family Vault rollback status:",e));}});}refreshOwnerScopedRestoreRollbackControl().catch(e=>console.warn("Family Vault rollback status:",e));$("#privacyExportFamilyEncrypted")?.addEventListener("click",()=>exportFamilyEncryptedBackup().catch(e=>toast("No se pudo crear el respaldo familiar: "+e.message)));$("#vaultPurgePlaintext")?.addEventListener("click",()=>purgePlaintextVaultCopies().catch(e=>toast(e.message)));$("#vaultCreate")?.addEventListener("click",()=>createVaultCredential().catch(e=>toast(e.message)));$("#vaultRotateRecovery")?.addEventListener("click",()=>rotateVaultRecoveryCredential().catch(e=>toast(e.message)));$("#vaultRotateDataKey")?.addEventListener("click",()=>rotateFamilyVaultDataKey().catch(e=>toast("No se pudo rotar la clave de cifrado familiar: "+e.message)));$("#vaultClaimOwnerIdentity")?.addEventListener("click",()=>claimFamilyVaultOwnerIdentity().catch(e=>toast("No se pudo vincular la identidad propietaria: "+e.message)));$("#vaultUnlock")?.addEventListener("click",()=>unlockVaultCredential().catch(e=>toast(e.message)));$("#vaultRecover")?.addEventListener("click",()=>recoverVaultCredential().catch(e=>toast(e.message)));$("#vaultLock")?.addEventListener("click",()=>lockVaultCredential());$("#vaultRemember")?.addEventListener("click",()=>rememberVaultOnDevice().catch(e=>toast(e.message)));$("#vaultForgetDevice")?.addEventListener("click",()=>forgetVaultOnDevice().catch(e=>toast(e.message)));$("#vaultStageMigration")?.addEventListener("click",()=>stageLocalVaultMigration().catch(e=>toast("No se pudo preparar la migración: "+e.message)));$("#vaultRestorePreview")?.addEventListener("click",()=>previewEncryptedVaultRestore().catch(e=>{const status=$("#vaultRestoreStatus");if(status)status.textContent="No se pudo validar: "+e.message;toast(e.message)}));$("#vaultRestoreApply")?.addEventListener("click",()=>applyEncryptedVaultRestore().catch(e=>toast("No se pudo restaurar: "+e.message)));$("#vaultRestoreFile")?.addEventListener("change",()=>{vaultRestorePlan=null;const apply=$("#vaultRestoreApply");if(apply)apply.disabled=true;const status=$("#vaultRestoreStatus");if(status)status.textContent="Archivo cambiado. Vuelve a validar antes de restaurar."});updateVaultUI();}
function bindPrivacyControls(){bindVaultControls();const ex=$("#privacyExport"),enc=$("#privacyExportEncrypted"),cl=$("#privacyClear"),so=$("#privacySignout"),verify=$("#privacyVerifyEmail");if(ex)ex.onclick=()=>exportCompleteBackup().catch(e=>toast("No se pudo exportar: "+e.message));if(enc)enc.onclick=()=>exportEncryptedBackup().catch(e=>toast("No se pudo cifrar el respaldo: "+e.message));if(cl)cl.onclick=()=>clearLocalData().catch(e=>toast("No se pudieron borrar los datos: "+e.message));if(verify)verify.onclick=async()=>{if(!currentUser){toast("Inicia sesión primero.");return}if(currentUser.emailVerified){toast("Este correo ya está verificado.");return}try{await sendEmailVerification(currentUser);toast("Correo de verificación enviado. Revisa también spam.")}catch(e){toast("No se pudo enviar la verificación: "+e.message)}};if(so)so.onclick=async()=>{if(!currentUser){toast("No hay una sesión iniciada.");return}if(!confirm("¿Cerrar la sesión de esta cuenta en este dispositivo? Los datos locales no se borrarán."))return;try{await signOutClean()}catch(e){toast("No se pudo cerrar sesión: "+e.message)}}}
async function bindExportButtons(){let b=$("#exportAll");if(b)b.onclick=()=>exportJSON().catch(e=>toast(e.message));let c=$("#exportCSV");if(c)c.onclick=()=>exportCSV().catch(e=>toast(e.message));let imp=$("#importJSON"),file=$("#importFile");if(imp&&file){imp.onclick=()=>file.click();file.onchange=()=>{if(file.files?.[0])importJSON(file.files[0])}}let clear=$("#clearDemo");if(clear)clear.onclick=async()=>{if(activeProfileId!=="owner"){toast("Solo el perfil principal puede borrar todos los registros locales.");return}if(localDataBlocked){toast("Los datos locales pertenecen a otra cuenta.");return}if(!confirm("¿Borrar todos los registros locales? Esta acción no se puede deshacer."))return;const names=vaultDescriptor?[STORE,OUTBOX,"vaultRecords","vaultOutbox"]:[STORE,OUTBOX];let t=db.transaction(names,"readwrite");for(const name of names)t.objectStore(name).clear();t.oncomplete=()=>{syncAllowed=false;if(cloudUnsub)cloudUnsub();cloudUnsub=null;refreshSyncIndicator();toast("Registros locales eliminados. La copia en la nube permanece intacta y puede volver a descargarse al sincronizar.");navigate("ajustes")}}}
async function download(name,text,type){let u=URL.createObjectURL(new Blob([text],{type})),a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
async function exportJSON(){if(localDataBlocked)throw new Error("Los datos locales pertenecen a otra cuenta. Inicia sesión con la cuenta propietaria para exportarlos.");if(vaultDescriptor)throw new Error("La exportación en texto claro está deshabilitada con la bóveda configurada. Usa el respaldo cifrado.");const exportProfileId=activeProfileId;let records=await allRecords(exportProfileId),prefs={};for(let k of ["profile","displayName","settings"])prefs[k]=await getPref(k,exportProfileId);await download("niumi-respaldo-local.json",JSON.stringify({application:"NIÚMI",version:APP_VERSION,schemaVersion:3,exportedAt:new Date().toISOString(),records,preferences:prefs},null,2),"application/json");toast("Respaldo JSON preparado.")}
function normalizeBackupPreferences(raw){
  if(raw===undefined||raw===null)return [];
  const out=[];
  if(Array.isArray(raw)){
    if(raw.length>5000)throw new Error("El respaldo contiene demasiadas preferencias.");
    for(const item of raw){
      if(!item||typeof item!=="object"||Array.isArray(item)||typeof item.key!=="string"||!item.key.trim()||item.key.length>200)throw new Error("El respaldo contiene una preferencia inválida.");
      if(!Object.prototype.hasOwnProperty.call(item,"value"))throw new Error(`La preferencia «${item.key}» no contiene un valor.`);
      out.push({key:item.key,value:item.value,updatedAt:typeof item.updatedAt==="string"?item.updatedAt:new Date().toISOString()});
    }
  }else if(typeof raw==="object"){
    const entries=Object.entries(raw);
    if(entries.length>5000)throw new Error("El respaldo contiene demasiadas preferencias.");
    for(const [key,value] of entries){
      if(!key.trim()||key.length>200)throw new Error("El respaldo contiene una clave de preferencia inválida.");
      if(value&&typeof value==="object"&&!Array.isArray(value)&&Object.prototype.hasOwnProperty.call(value,"value"))out.push({key,value:value.value,updatedAt:typeof value.updatedAt==="string"?value.updatedAt:new Date().toISOString()});
      else out.push({key,value,updatedAt:new Date().toISOString()});
    }
  }else throw new Error("El formato de preferencias no es válido.");
  const seen=new Set();for(const item of out){if(seen.has(item.key))throw new Error(`La preferencia «${item.key}» está duplicada.`);seen.add(item.key)}
  return out;
}
async function importJSON(file){
  try{
    if(localDataBlocked)throw new Error("Este dispositivo está bloqueado para otra cuenta. Usa otro navegador o dispositivo para importar tus datos personales.");
    if(currentUser&&(!currentMembership||currentMembership.status!=="active"))throw new Error("Acepta primero una invitación válida antes de importar datos a esta cuenta.");
    if(!currentUser&&await getPref("_accountUid"))throw new Error("Este dispositivo ya está vinculado a otra cuenta. Para migrar datos, usa otro navegador o dispositivo.");
    if(!file)throw new Error("Selecciona un archivo JSON.");
    if(file.size>25*1024*1024)throw new Error("El archivo supera el límite de 25 MB.");
    let payload=JSON.parse(await file.text());
    if(payload.application==="NIÚMI-ENCRYPTED"){const pass=await askSecret("Introduce la contraseña del respaldo cifrado.");if(pass===null)throw new Error("Importación cancelada.");payload=await decryptBackupEnvelope(payload,pass);}
    if(payload.application!=="NIÚMI"||!Array.isArray(payload.records))throw new Error("El archivo no parece ser un respaldo válido de NIÚMI.");
    if(payload.records.length>20000)throw new Error("El respaldo supera el límite de registros permitido.");
    const foreignRecords=payload.records.filter(r=>!isCurrentProfileRecord(r,activeProfileId));
    if(foreignRecords.length)throw new Error("Este respaldo contiene registros de varios perfiles. Exporta cada perfil antiguo por separado con su PIN individual.");
    const importedRecords=payload.records.map(r=>({...r,profileId:activeProfileId}));
    const ids=new Set();
    for(const r of importedRecords){
      if(!r||typeof r.id!=="string"||!r.id.trim()||typeof r.kind!=="string"||!r.kind.trim()||!r.data||typeof r.data!=="object"||Array.isArray(r.data)||typeof r.createdAt!=="string")throw new Error("El respaldo contiene un registro inválido.");
      if(ids.has(r.id))throw new Error(`El registro «${r.id}» está duplicado en el respaldo.`);ids.add(r.id);
    }
    const rawPreferences=normalizeBackupPreferences(payload.preferences);const rawOutbox=payload.outbox===undefined?[]:payload.outbox;if(!Array.isArray(rawOutbox)||rawOutbox.length>50000)throw new Error("El respaldo contiene una cola de operaciones inválida o demasiado grande.");const importedOutbox=rawOutbox.map(op=>{if(!op||typeof op.opId!=="string"||typeof op.id!=="string"||!op.id.trim()||!["record","preference"].includes(op.entity)||!["upsert","delete"].includes(op.action)||op.profileId&&op.profileId!==activeProfileId)throw new Error("El respaldo contiene una operación pendiente inválida o de otro perfil.");const expected=op.entity==="record"?`record:${op.id}`:`preference:${op.id}`;if(op.opId!==expected||op.entity==="preference"&&(!isCurrentProfilePreferenceKey(op.id,activeProfileId)||op.id.startsWith("_")||op.id==="pendingDeletes"||op.id==="fitoCloudConsent"||op.id.endsWith(":fitoCloudConsent"))||op.action==="upsert"&&(!op.payload||op.entity==="record"&&(op.payload.id!==op.id||!op.payload.data||typeof op.payload.data!=="object")||op.entity==="preference"&&op.payload.key!==op.id))throw new Error("El respaldo contiene una operación pendiente inválida.");return {...op,profileId:activeProfileId}});
    const consentKeys=rawPreferences.filter(p=>p.key==="fitoCloudConsent"||p.key.endsWith(":fitoCloudConsent"));
    const invalidPreferences=rawPreferences.filter(p=>!consentKeys.includes(p)&&(!isCurrentProfilePreferenceKey(p.key,activeProfileId)||p.key.startsWith("_")||p.key==="pendingDeletes"));
    if(invalidPreferences.length)throw new Error("Este respaldo contiene preferencias de otros perfiles o datos internos. Usa la exportación individual de cada perfil.");
    const preferences=rawPreferences.filter(p=>isCurrentProfilePreferenceKey(p.key,activeProfileId)).map(p=>({...p,key:p.key.startsWith(`profile:${activeProfileId}:`)?p.key:`profile:${activeProfileId}:${p.key}`}));
    validateBackupOutboxConsistency({records:importedRecords,preferences,outbox:importedOutbox});
    if(!confirm(`Se importarán ${importedRecords.length} registros y ${preferences.length} preferencias. El consentimiento de Fito IA no se transfiere y tendrás que autorizarlo de nuevo. Los registros y preferencias con el mismo identificador se actualizarán; los demás se conservarán. ¿Continuar?`))return;
    if(vaultDescriptor){const storage=encryptedStorage();await storage.importBatch({records:importedRecords,preferences,outbox:importedOutbox.map(op=>({...op,profileId:activeProfileId}))});toast("Respaldo importado de forma atómica al almacenamiento cifrado local, incluidas las operaciones pendientes. La sincronización en nube permanece pausada.");await refreshDashboard();refreshSyncIndicator();return;}
    await new Promise((resolve,reject)=>{
      const tx=db.transaction([STORE,PREF,OUTBOX],"readwrite"),store=tx.objectStore(STORE),prefs=tx.objectStore(PREF),outbox=tx.objectStore(OUTBOX);
      for(const record of importedRecords){store.put(record);outbox.put({opId:`record:${record.id}`,entity:"record",action:"upsert",id:record.id,profileId:activeProfileId,payload:record,updatedAt:record.updatedAt||record.createdAt,createdAt:new Date().toISOString()})}
      for(const pref of preferences){prefs.put(pref);if(!String(pref.key).startsWith("_")&&pref.key!=="pendingDeletes")outbox.put({opId:`preference:${pref.key}`,entity:"preference",action:"upsert",id:pref.key,profileId:activeProfileId,payload:pref,updatedAt:pref.updatedAt,createdAt:new Date().toISOString()})}for(const op of importedOutbox)outbox.put(op)
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("Error al escribir el respaldo."));tx.onabort=()=>reject(tx.error||new Error("La restauración fue cancelada."));
    });
    toast("Respaldo restaurado. Los cambios quedaron en cola para sincronizar.");await refreshDashboard();refreshSyncIndicator();if(currentUser)flushOutbox().catch(()=>setCloudStatus("Respaldo restaurado · sincronización pendiente"));
  }catch(e){alert("No se pudo importar el archivo: "+e.message)}
}
async function exportCSV(){if(localDataBlocked)throw new Error("Los datos locales pertenecen a otra cuenta. Inicia sesión con la cuenta propietaria para exportarlos.");if(vaultDescriptor)throw new Error("La exportación en texto claro está deshabilitada con la bóveda configurada. Usa el respaldo cifrado.");const exportProfileId=activeProfileId;let records=await allRecords(exportProfileId),keys=[...new Set(records.flatMap(r=>Object.keys(r.data||{})))],rows=[["id","module","createdAt",...keys],...records.map(r=>[r.id,r.kind,r.createdAt,...keys.map(k=>r.data[k]??"")])];let csv=rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\n");await download("niumi-registros.csv","\uFEFF"+csv,"text/csv");toast("CSV preparado.")}
function addExpandedNavigation(){/* Navigation is authored in index.html; keep it stable and avoid duplicate links. */}

const quickActionItems=[["nutricion","Comida","food"],["hidratacion","Agua","drop"],["ejercicio","Ejercicio","dumbbell"],["sueno","Sueño","moon"],["progreso","Peso y medidas","chart"],["suplementos","Suplementos","pill"]];
const quickActionRequiredFields={nutricion:["food"],hidratacion:["amount"],ejercicio:["activity"],sueno:["hours"],progreso:["measure","value"],suplementos:["product"]};
function quickActionMarkup(){return '<button type="button" class="quick-action-fab" id="quickActionFab" aria-label="Registrar algo">＋ <span>Registrar</span></button><div class="quick-action-backdrop" id="quickActionBackdrop" hidden><section class="quick-action-sheet" role="dialog" aria-modal="true" aria-labelledby="quickActionTitle"><header class="quick-action-head"><div><p class="eyebrow">NIÚMI · ACCESO RÁPIDO</p><h2 id="quickActionTitle" tabindex="-1">¿Qué quieres registrar?</h2><p>Sin salir de donde estás.</p></div><button type="button" id="quickActionClose" class="quick-action-close" aria-label="Cerrar">×</button></header><div id="quickActionHome"><h3 class="quick-action-subhead">Tus favoritos</h3><div id="quickActionFavorites" class="quick-action-favorites"></div><h3 class="quick-action-subhead">Accesos rápidos</h3><div class="quick-action-grid">'+quickActionItems.map(x=>'<button type="button" class="quick-action-tile" data-quick-kind="'+x[0]+'"><span class="quick-action-icon">'+(x[2]==="smile"?'<svg class="quick-svg" aria-hidden="true"><use href="#i-smile"/></svg>':({food:"◒",drop:"◉",dumbbell:"⌁",moon:"☾",chart:"↗",pill:"✧",shield:"⬡"}[x[2]]))+'</span><b>'+x[1]+'</b><small>Nuevo registro</small></button>').join("")+'</div><h3 class="quick-action-subhead">Tus últimos registros</h3><div id="quickActionRecent" class="quick-action-recent">Cargando…</div></div><div id="quickActionFormWrap" hidden><button type="button" id="quickActionBack" class="quick-action-back">← Todos los registros</button><h3 id="quickActionFormTitle"></h3><form id="quickActionForm"><div class="form-grid" id="quickActionFields"></div><div class="quick-action-form-actions"><button type="submit" class="btn btn-gold">Guardar registro</button><button type="button" id="quickActionFavorite" class="btn btn-outline">☆ Guardar como favorito</button></div></form></div></section></div>'}
async function initQuickActions(){
 if($("#quickActionFab"))return;document.body.insertAdjacentHTML("beforeend",quickActionMarkup());
 const backdrop=$("#quickActionBackdrop"),home=$("#quickActionHome"),wrap=$("#quickActionFormWrap"),form=$("#quickActionForm"),fields=$("#quickActionFields");let currentKind="";const drafts=new Map();
 const captureDraft=()=>{if(currentKind&& !wrap.hidden)drafts.set(activeProfileId+":"+currentKind,Object.fromEntries(new FormData(form).entries()))};
 const close=()=>{captureDraft();backdrop.hidden=true;document.body.classList.remove("quick-action-open");$("#quickActionFab").focus()};
 const recent=async()=>{const host=$("#quickActionRecent");try{const rows=(await allRecords()).filter(r=>quickActionItems.some(x=>x[0]===r.kind)).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,5);host.innerHTML=rows.length?rows.map(r=>{const item=quickActionItems.find(x=>x[0]===r.kind),title=Object.values(r.data||{}).find(v=>v!==""&&v!==undefined&&v!==null)||item[1];return '<button class="quick-action-recent-item" type="button" data-quick-repeat="'+esc(r.id)+'"><span><b>'+item[1]+'</b><small>'+esc(String(title))+'</small></span><strong>Repetir ↗</strong></button>'}).join(""):'<p class="empty-inline">Tus registros recientes aparecerán aquí.</p>'}catch(e){host.textContent="No se pudieron cargar tus registros."}};
 const showHome=async(returnFocus=false)=>{captureDraft();currentKind="";home.hidden=false;wrap.hidden=true;if(returnFocus)$("#quickActionTitle").focus({preventScroll:true});const favs=await getPref("quickFavorites")||[],host=$("#quickActionFavorites");host.innerHTML=favs.length?favs.map(k=>{const x=quickActionItems.find(i=>i[0]===k);return x?'<button type="button" class="quick-action-favorite-chip" data-quick-kind="'+x[0]+'">★ '+x[1]+'</button>':""}).join(""):'<span class="quick-action-muted">Marca tus registros frecuentes como favoritos.</span>';recent()};
 const open=async(kind,record)=>{const item=quickActionItems.find(x=>x[0]===kind),cfg=configs[kind];if(!item||!cfg)return;currentKind=kind;home.hidden=true;wrap.hidden=false;$("#quickActionFormTitle").textContent=item[1];fields.innerHTML=cfg.fields.map(fieldHTML).join("").replace(/id="f_/g,'id="qf_').replace(/for="f_/g,'for="qf_');for(const name of quickActionRequiredFields[kind]||[]){const control=form.elements.namedItem(name);if(control){control.required=true;control.setAttribute("aria-required","true")}}form.reset();const restored=record?.data||drafts.get(activeProfileId+":"+kind);if(restored)Object.entries(restored).forEach(([k,v])=>{const el=form.elements.namedItem(k);if(el&&v!==undefined&&v!==null)el.value=String(v)});else{const t=form.elements.namedItem("time");if(t)t.value=new Date().toTimeString().slice(0,5);const d=form.elements.namedItem("date");if(d&&d.type==="date")d.value=localDateKey(new Date());/* Sin volumen presupuesto: la cantidad la indica la persona. */}const favs=await getPref("quickFavorites")||[];$("#quickActionFavorite").textContent=favs.includes(kind)?"★ Quitar de favoritos":"☆ Guardar como favorito";if(window.matchMedia?.("(pointer:fine)").matches)fields.querySelector("input,select,textarea")?.focus({preventScroll:true})};
 $("#quickActionFab").addEventListener("click",()=>{backdrop.hidden=false;document.body.classList.add("quick-action-open");showHome();$("#quickActionClose").focus()});
 $("#quickActionClose").addEventListener("click",close);$("#quickActionBack").addEventListener("click",()=>showHome(true));backdrop.addEventListener("click",e=>{if(e.target===backdrop)close()});document.addEventListener("keydown",e=>{if(backdrop.hidden)return;if(e.key==="Escape"){close();return}if(e.key==="Tab"){const dialog=backdrop.querySelector(".quick-action-sheet"),items=[...dialog.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.getAttribute("aria-hidden")!=="true"&&el.getClientRects().length>0);if(!items.length)return;const first=items[0],last=items[items.length-1],active=document.activeElement;if(!items.includes(active)){e.preventDefault();(e.shiftKey?last:first).focus();return}if(e.shiftKey&&active===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&active===last){e.preventDefault();first.focus()}}});
 backdrop.addEventListener("click",async e=>{const tile=e.target.closest("[data-quick-kind]");if(tile){if(tile.dataset.quickKind==="ejercicio"){backdrop.hidden=true;document.body.classList.remove("quick-action-open");navigate("ejercicio");const picker=document.querySelector("#trainingExerciseSearch");if(picker){picker.scrollIntoView({behavior:scrollBehavior(),block:"center"});picker.focus({preventScroll:true})}return}await open(tile.dataset.quickKind);return}const repeat=e.target.closest("[data-quick-repeat]");if(repeat){const r=await getRecord(repeat.dataset.quickRepeat);if(r)await open(r.kind,r)}});
 $("#quickActionFavorite").addEventListener("click",async()=>{const favs=await getPref("quickFavorites")||[],has=favs.includes(currentKind),next=has?favs.filter(x=>x!==currentKind):[...favs,currentKind];await setPref("quickFavorites",next);$("#quickActionFavorite").textContent=has?"☆ Guardar como favorito":"★ Quitar de favoritos";toast(has?"Quitado de favoritos.":"Guardado en favoritos.")});
 form.addEventListener("submit",async e=>{e.preventDefault();if(!currentKind||!validateForm(form))return;const btn=form.querySelector('[type="submit"]');btn.disabled=true;try{const kind=currentKind,now=new Date().toISOString();let data=Object.fromEntries(new FormData(form).entries());if(kind==="hidratacion")data=attachHydrationNutritionEstimate(data);await saveRecord({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),kind,data,createdAt:now,updatedAt:now,source:"local"});close();drafts.delete(activeProfileId+":"+kind);toast("Registro guardado.");await refreshDashboard();loadHistory(kind);loadModuleInsights(kind);if(kind==="nutricion")loadNutritionTools();if(kind==="hidratacion")loadHydrationTools();if(kind==="ejercicio")loadExerciseInsights();if(kind==="progreso")loadProgressSmartSummary()}catch(err){toast("No se pudo guardar: "+err.message)}finally{btn.disabled=false}});
}


function normalizeModuleSearch(value){return String(value||"").toLocaleLowerCase("es-MX").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim()}
function bindModuleSearch(){const input=$("#moduleSearch");if(!input||input.dataset.bound)return;input.dataset.bound="1";const status=$("#moduleSearchStatus"),clear=$("#moduleSearchClear");const apply=()=>{const query=normalizeModuleSearch(input.value);let matches=0;$$(".nav-hub").forEach(hub=>{let hubMatches=0;hub.querySelectorAll("[data-page]").forEach(item=>{const haystack=normalizeModuleSearch(item.textContent+" "+(item.dataset.search||"")+" "+(labels[item.dataset.page]||""));const show=!query||haystack.includes(query);item.hidden=!show;if(show){hubMatches++;matches++}});hub.hidden=!!query&&hubMatches===0;if(query&&hubMatches)hub.open=true;const secondary=hub.querySelector(".nav-secondary");if(secondary&&query&&[...secondary.querySelectorAll("[data-page]")].some(item=>!item.hidden))secondary.open=true});if(status)status.textContent=query?(matches?matches+" módulo(s) coinciden.":"Sin módulos para «"+input.value.trim()+"»."):"";if(clear)clear.hidden=!input.value};input.addEventListener("input",apply);clear?.addEventListener("click",()=>{input.value="";apply();input.focus({preventScroll:true})});input.addEventListener("keydown",event=>{if(event.key==="Escape"&&input.value){input.value="";apply();input.focus()}})}
function bindGlobal(){bindModuleSearch();const collapseToggle=$("#sidebarCollapseToggle");const applyCollapsed=collapsed=>{const desktop=window.matchMedia("(min-width:701px)").matches;const active=!!collapsed;document.body.classList.toggle("sidebar-collapsed",active);if(collapseToggle){collapseToggle.setAttribute("aria-pressed",String(active));collapseToggle.setAttribute("aria-label",active?"Expandir menú":"Contraer menú");collapseToggle.title=active?"Expandir menú":"Contraer menú"}$$(".nav-hub").forEach(hub=>{if(active)hub.open=false;else if(hub.classList.contains("has-active"))hub.open=true});};const readCollapsedPreference=()=>{try{const saved=localStorage.getItem("niumi-sidebar-collapsed-v2");return saved===null?window.matchMedia("(max-width:700px)").matches:saved==="1"}catch{return window.matchMedia("(max-width:700px)").matches}};applyCollapsed(readCollapsedPreference());collapseToggle?.addEventListener("click",()=>{const next=!document.body.classList.contains("sidebar-collapsed");try{localStorage.setItem("niumi-sidebar-collapsed-v2",next?"1":"0")}catch{}applyCollapsed(next)});$("#sidebar")?.querySelectorAll(".nav-hub>summary.nav-hub-summary").forEach(summary=>summary.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();const hub=summary.closest(".nav-hub");if(!hub)return;if(document.body.classList.contains("sidebar-collapsed")){document.body.classList.remove("sidebar-collapsed");collapseToggle?.setAttribute("aria-pressed","false");collapseToggle?.setAttribute("aria-label","Contraer menú");if(collapseToggle)collapseToggle.title="Contraer menú";try{localStorage.setItem("niumi-sidebar-collapsed-v2","0")}catch{}if(window.matchMedia("(max-width:700px)").matches)setSidebarOpen(true)}$$("#sidebar .nav-hub").forEach(item=>{item.open=item===hub});},true));window.matchMedia("(max-width:700px)").addEventListener?.("change",()=>applyCollapsed(readCollapsedPreference()));try{if(!history.state?.niumiPage)history.replaceState({niumiPage:currentPageKey},"",location.pathname+location.search)}catch{}window.addEventListener("popstate",event=>{const key=event.state?.niumiPage;if(labels[key])navigate(key,{historyMode:"none"});else if(currentPageKey!=="inicio")navigate("inicio",{historyMode:"none"})});document.addEventListener("click",e=>{const path=typeof e.composedPath==="function"?e.composedPath():[];const nav=path.find(node=>node instanceof Element&&node.matches("#sidebar [data-page]"))||e.target.closest?.("#sidebar [data-page]");if(!nav)return;e.preventDefault();e.stopImmediatePropagation();activeTrainingTarget=nav.dataset.trainingTarget||"";navigate(nav.dataset.page,{collapseSidebar:true});if(activeTrainingTarget){const target=document.getElementById(activeTrainingTarget);if(target){const disclosure=target.closest("details");if(disclosure)disclosure.open=true;target.scrollIntoView({behavior:scrollBehavior(),block:"start"});}}},true);document.addEventListener("click",e=>{const sectionLink=e.target.closest(".training-hub-nav a[href^=\"#\"],.training-launch-card[href^=\"#\"]");if(sectionLink){const targetId=decodeURIComponent(sectionLink.getAttribute("href").slice(1));const target=document.getElementById(targetId);if(target&&$("#dynamicPage")?.contains(target)){e.preventDefault();e.stopImmediatePropagation();const disclosure=target.closest("details");if(disclosure)disclosure.open=true;target.scrollIntoView({behavior:scrollBehavior(),block:"start"});return}}const useFood=e.target.closest("[data-use-food]");if(useFood){e.preventDefault();let id=useFood.dataset.useFood;getRecord(id).then(r=>{navigate("nutricion");let d=r?.data||{},set=(n,v)=>{let x=document.querySelector(`#dynamicPage [name="${n}"]`);if(x&&v!==undefined&&v!=="")x.value=v};set("food",d.food);set("portion",d.portion);set("calories",d.calories);set("protein",d.protein);set("carbs",d.carbs);set("fat",d.fat);toast("Alimento cargado en el registro. Completa la comida y guarda.")});return}if(e.target.closest("#sidebarBackdrop")){setSidebarOpen(false);return}const retry=e.target.closest("[data-retry-history]");if(retry){e.preventDefault();loadHistory(retry.dataset.retryHistory);return}const page=e.target.closest("[data-page]");if(page){e.preventDefault();navigate(page.dataset.page);return}const open=e.target.closest("[data-open]");if(open){e.preventDefault();navigate(open.dataset.open);return}const focusForm=e.target.closest("[data-focus-form]");if(focusForm){e.preventDefault();const field=document.querySelector("#recordForm input:not([type=hidden]),#recordForm select,#recordForm textarea");field?.scrollIntoView({behavior:scrollBehavior(),block:"center"});field?.focus({preventScroll:true});return}});$("#menuToggle")?.addEventListener("click",()=>setSidebarOpen(!$("#sidebar").classList.contains("open")));document.addEventListener("keydown",handleSidebarKeydown);syncSidebarForBreakpoint();window.matchMedia("(max-width:700px)").addEventListener?.("change",syncSidebarForBreakpoint);const avatar=$("#avatarBtn");if(avatar)avatar.addEventListener("click",()=>navigate("perfil"));}

function setCloudStatus(message) {
  const el = $("#accountStatus");
  if (el) el.textContent = message;
  refreshSyncIndicator();
}
let accountOpener=null;
function showAccount(){const o=$("#accountOverlay");accountOpener=document.activeElement;o.classList.remove("hidden");document.body.classList.add("account-open");document.body.style.overflow="hidden";(document.querySelector('#authEmail:not([disabled])')||$("#accountClose"))?.focus({preventScroll:true})}
function hideAccount(){const o=$("#accountOverlay");o.classList.add("hidden");document.body.classList.remove("account-open");document.body.style.overflow="";if(accountOpener?.isConnected)accountOpener.focus({preventScroll:true});accountOpener=null}
document.addEventListener("keydown",e=>{const o=$("#accountOverlay");if(!o||o.classList.contains("hidden"))return;if(e.key==="Escape"){e.preventDefault();hideAccount();return}if(e.key!=="Tab")return;const items=[...o.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')].filter(el=>el.getClientRects().length>0);if(!items.length)return;const first=items[0],last=items[items.length-1];if(!items.includes(document.activeElement)){e.preventDefault();(e.shiftKey?last:first).focus()}else if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}});
document.addEventListener("click",e=>{if(e.target?.id==="accountOverlay")hideAccount()});
function getAllOutbox() {
  if(vaultDescriptor)return encryptedStorage().allOutbox();
  return new Promise((resolve, reject) => {
    const req = txStore(OUTBOX).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
async function refreshSyncIndicator() {
  if (!db) return;
  try {
    if(localDataBlocked){const detail=$("#syncDetails"),top=$(".local-status");if(detail)detail.textContent="Datos locales protegidos · inicia sesión con la cuenta propietaria";if(top)top.textContent="◉ Datos protegidos";return}
    const ops = (await getAllOutbox()).filter(op=>isCurrentProfileOutbox(op,activeProfileId,legacyProfilesArchive.length>0));
    const detail = $("#syncDetails");
    if (detail) detail.textContent = ops.length
      ? `${ops.length} cambio(s) esperando conexión`
      : (currentUser ? "Todo sincronizado" : "Tus datos están guardados en este dispositivo");
    const top = $(".local-status");
    if (top) top.textContent = currentUser
      ? (ops.length ? `☁ ${ops.length} pendiente(s)` : "☁ Sincronizado")
      : (ops.length ? `◉ ${ops.length} pendiente(s)` : "◉ Solo este dispositivo");
  } catch (_) {}
}
function sameOutboxOperation(current, sent) {
  return !!current && !!sent &&
    current.opId === sent.opId &&
    current.entity === sent.entity &&
    current.action === sent.action &&
    current.id === sent.id &&
    current.updatedAt === sent.updatedAt &&
    current.profileId === sent.profileId &&
    JSON.stringify(current.payload ?? null) === JSON.stringify(sent.payload ?? null);
}
function settleOutboxResult(sent, result) {
  const stores = sent.entity === "record" ? [STORE, OUTBOX]
    : sent.entity === "preference" ? [PREF, OUTBOX] : [OUTBOX];
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, "readwrite");
    const outbox = tx.objectStore(OUTBOX);
    const request = outbox.get(sent.opId);
    request.onsuccess = () => {
      if (!sameOutboxOperation(request.result, sent)) return;
      if (sent.entity === "record" && result.remote) {
        const records = tx.objectStore(STORE);
        if (result.outcome === "remote-deleted" || result.outcome === "already-deleted") records.delete(sent.id);
        else records.put(result.remote);
      } else if (sent.entity === "preference" && result.remote) {
        tx.objectStore(PREF).put({ key: sent.id, value: result.remote.value, updatedAt: result.remote.updatedAt });
      }
      outbox.delete(sent.opId);
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("No se pudo confirmar la operación de sincronización."));
  });
}
function removeOutbox(opId) {
  if(vaultDescriptor)return encryptedStorage().removeOutbox(opId);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX, "readwrite");
    tx.objectStore(OUTBOX).delete(opId);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
async function applyRemoteRecord(remote) {
  assertLegacyCloudSyncAllowed("la aplicación de datos remotos");
  if (!remote || !remote.id || !isCurrentProfileRecord(remote,activeProfileId)) return null;
  const pending = (await getAllOutbox()).some(op => isCurrentProfileOutbox(op,activeProfileId,legacyProfilesArchive.length>0) && op.entity === "record" && op.id === remote.id);
  if (pending) return null;
  const profileId = remote.profileId || activeProfileId;
  if (remote._deleted) {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(remote.id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return profileId;
  }
  const local = await getRecord(remote.id);
  if (!local || compareUpdatedAt(remote, local) >= 0) {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(remote);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return profileId;
  }
  return null;
}
async function applyRemoteRemoval(id) {
  assertLegacyCloudSyncAllowed("la aplicación de eliminaciones remotas");
  const pending = (await getAllOutbox()).some(op => isCurrentProfileOutbox(op,activeProfileId,legacyProfilesArchive.length>0) && op.entity === "record" && op.id === id);
  if (pending) return null;
  const local=await getRecord(id);if(!local)return null;
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  return local.profileId || activeProfileId;
}
async function invalidateRankCache(profileId) {
  if (!profileId || !currentUser || currentMembership?.status !== "active" || vaultDescriptor) return false;
  try {
    await callRankWorker("rank-invalidate", profileId);
    return true;
  } catch (error) {
    console.warn("NIÚMI RANK cache invalidation:", error);
    return false;
  }
}
async function applyRemotePreference(remote) {
  assertLegacyCloudSyncAllowed("la aplicación de preferencias remotas");
  if (!remote?.key || remote.value === undefined || !isCurrentProfilePreferenceKey(remote.key,activeProfileId)) return;
  const canonicalKey = normalizeProfilePreferenceKey(remote.key, activeProfileId);
  const normalizedRemote = { ...remote, key: canonicalKey };
  const pending = (await getAllOutbox()).some(op => isCurrentProfileOutbox(op,activeProfileId,legacyProfilesArchive.length>0) && op.entity === "preference" && normalizeProfilePreferenceKey(op.id,activeProfileId) === canonicalKey);
  if (pending) return;
  const localTime = await getPrefMeta(canonicalKey);
  if (!localTime || compareUpdatedAt(normalizedRemote, { updatedAt: localTime }) >= 0) {
    await putPrefLocal(canonicalKey, remote.value, remote.updatedAt);
  }
}
async function flushOutbox() {
  assertLegacyCloudSyncAllowed("el envío de operaciones pendientes");
  if (familyProfiles.some(p => p.id !== "owner")) { setCloudStatus("Se detectaron perfiles locales heredados. La sincronización queda pausada hasta migrar cada perfil individualmente."); return; }
  if (!currentUser || !currentMembership || currentMembership.status!=="active" || !syncAllowed || !cloud || !navigator.onLine) return;
  if (syncBusy) { syncRequested = true; return; }
  syncBusy = true;
  setCloudStatus("Enviando cambios pendientes…");
  try {
    // Reconcile/canonicalize preferences before taking the queue snapshot so
    // newly generated canonical writes are sent in this same pass.
    await syncPreferences(currentUser);
    const queued=await getAllOutbox();
    const preferenceGroups = new Map();
    for (const op of queued) {
      if (op.entity !== "preference") continue;
      if (op.id === "pendingDeletes" || String(op.id || "").startsWith("_") || op.id === "fitoCloudConsent" || String(op.id || "").endsWith(":fitoCloudConsent")) {
        await removeOutbox(op.opId);
        continue;
      }
      if (!isCurrentProfilePreferenceKey(op.id, activeProfileId)) continue;
      const canonicalId = normalizeProfilePreferenceKey(op.id, activeProfileId);
      const current = preferenceGroups.get(canonicalId);
      if (!current || compareUpdatedAt(op, current) > 0) preferenceGroups.set(canonicalId, { ...op, id: canonicalId, opId: `preference:${canonicalId}`, payload: { ...(op.payload || {}), key: canonicalId } });
    }
    for (const [canonicalId, normalized] of preferenceGroups) {
      const originals = queued.filter(op => op.entity === "preference" && isCurrentProfilePreferenceKey(op.id, activeProfileId) && normalizeProfilePreferenceKey(op.id, activeProfileId) === canonicalId);
      const alreadyCanonical = originals.length === 1 && originals[0].opId === normalized.opId && originals[0].id === canonicalId && originals[0].payload?.key === canonicalId;
      if (alreadyCanonical) continue;
      await new Promise((resolve, reject) => {
        const tx = db.transaction(OUTBOX, "readwrite"), store = tx.objectStore(OUTBOX);
        for (const original of originals) store.delete(original.opId);
        store.put(normalized);
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      });
    }
    const ops = (await getAllOutbox()).filter(op=>isCurrentProfileOutbox(op,activeProfileId,legacyProfilesArchive.length>0)).sort((a, b) => Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0));
    const rankProfilesToInvalidate = new Set();
    for (const op of ops) {
      if (!currentUser) break;
      const collectionName = op.entity === "record" ? "records" : "preferences";
      const ref = doc(cloud, "users", currentUser.uid, collectionName, op.id);
      const result = await runTransaction(cloud, async transaction => {
        const snap = await transaction.get(ref);
        const remote = snap.exists() ? snap.data() : null;
        if (op.entity === "record" && op.action === "delete") {
          if (!remote || compareUpdatedAt(op, remote) >= 0) {
            transaction.set(ref, {...makeDeleteTombstone(op.id, op.updatedAt), profileId:op.profileId||op.payload?.profileId||activeProfileId});
            return { outcome: "deleted" };
          }
          return { outcome: remote._deleted ? "already-deleted" : "remote-wins", remote };
        }
        if (op.entity === "record") {
          if (shouldPreferLocal(op.payload, remote)) {
            transaction.set(ref, op.payload);
            return { outcome: "local-wins" };
          }
          return { outcome: remote?._deleted ? "remote-deleted" : "remote-wins", remote };
        }
        if (op.entity === "preference") {
          if (shouldPreferLocal(op.payload, remote)) {
            transaction.set(ref, op.payload);
            return { outcome: "local-wins" };
          }
          return { outcome: "remote-wins", remote };
        }
        return { outcome: "ignored" };
      });
      await settleOutboxResult(op, result);
      if (op.entity === "record") {
        const profileId = op.profileId || op.payload?.profileId || activeProfileId;
        if (profileId) rankProfilesToInvalidate.add(profileId);
      }
    }
    const legacyDeletes = legacyProfilesArchive.length ? [] : await getPref("pendingDeletes");
    if (Array.isArray(legacyDeletes) && legacyDeletes.length) {
      for (const id of legacyDeletes) {
        const updatedAt = new Date().toISOString();
        const ref = doc(cloud, "users", currentUser.uid, "records", id);
        await runTransaction(cloud, async transaction => {
          const snap = await transaction.get(ref);
          const remote = snap.exists() ? snap.data() : null;
          if (!remote || compareUpdatedAt({ updatedAt }, remote) >= 0) {
            transaction.set(ref, {...makeDeleteTombstone(id, updatedAt), profileId: activeProfileId});
          }
        });
      }
      rankProfilesToInvalidate.add(activeProfileId);
      await putPrefLocal("pendingDeletes", [], new Date().toISOString());
    }
    await Promise.allSettled([...rankProfilesToInvalidate].map(invalidateRankCache));
    await registerDevice(currentUser);
    setCloudStatus((await getAllOutbox()).filter(op=>isCurrentProfileOutbox(op,activeProfileId,legacyProfilesArchive.length>0)).length
      ? "Quedan cambios pendientes; se reintentará automáticamente."
      : "Sincronización completa · todos los cambios enviados");
  } finally {
    syncBusy = false;
    refreshSyncIndicator();
    if (syncRequested) {
      syncRequested = false;
      queueMicrotask(() => flushOutbox().catch(console.warn));
    }
  }
}
async function syncPreferences(user) {
  assertLegacyCloudSyncAllowed("la sincronización de preferencias");
  const ref = collection(cloud, "users", user.uid, "preferences");
  const snap = await getDocs(ref);
  const remoteCanonicalIds = new Set(snap.docs.map(d => d.id));
  const remoteMap = new Map();
  for (const d of snap.docs) {
    if (!isCurrentProfilePreferenceKey(d.id, activeProfileId)) continue;
    const data = d.data();
    const canonicalKey = normalizeProfilePreferenceKey(d.id, activeProfileId);
    const candidate = { ...data, key: canonicalKey };
    const previous = remoteMap.get(canonicalKey);
    if (!previous || compareUpdatedAt(candidate, previous) > 0) remoteMap.set(canonicalKey, candidate);
  }
  for (const remote of remoteMap.values()) await applyRemotePreference(remote);
  const local = await new Promise((resolve, reject) => {
    const req = txStore(PREF).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  const localMap=new Map(local.map(item=>[item.key,item]));
  const processedCanonical=new Set();
  const ordered=local.slice().sort((a,b)=>Number(String(a.key).startsWith("profile:"))-Number(String(b.key).startsWith("profile:")));
  for (let item of ordered) {
    if (String(item.key).startsWith("_") || item.key === "pendingDeletes" || !isCurrentProfilePreferenceKey(item.key,activeProfileId)) continue;
    const legacyKey=item.key;
    const prefix=`profile:${activeProfileId}:`;
    const canonicalKey=normalizeProfilePreferenceKey(legacyKey, activeProfileId);
    if(processedCanonical.has(canonicalKey))continue;
    const baseKey=canonicalKey.slice(prefix.length);
    const canonicalLocal=localMap.get(canonicalKey);
    const localCandidate=canonicalLocal&&compareUpdatedAt(canonicalLocal,item)>=0?canonicalLocal:item;
    const remoteCandidates=[remoteMap.get(canonicalKey),remoteMap.get(baseKey)].filter(Boolean);
    const remoteCandidate=remoteCandidates.reduce((best,candidate)=>!best||compareUpdatedAt(candidate,best)>0?candidate:best,null);
    const chosen=remoteCandidate&&compareUpdatedAt(remoteCandidate,localCandidate)>=0?remoteCandidate:localCandidate;
    item={...chosen,key:canonicalKey};
    await putPrefLocal(baseKey,item.value,item.updatedAt);
    if(canonicalKey!==legacyKey)await new Promise((resolve,reject)=>{const tx=db.transaction(PREF,"readwrite");tx.objectStore(PREF).delete(legacyKey);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});
    processedCanonical.add(canonicalKey);
    const remote=remoteMap.get(canonicalKey);
    // If the value exists only under a malformed legacy ID, create the
    // canonical Firestore document instead of treating the legacy ID as canonical.
    if(!remoteCanonicalIds.has(canonicalKey)||!remote||compareUpdatedAt(item,remote)>0){
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(OUTBOX,"readwrite");
        tx.objectStore(OUTBOX).put({opId:"preference:"+canonicalKey,entity:"preference",action:"upsert",id:canonicalKey,payload:item,updatedAt:item.updatedAt||new Date().toISOString(),createdAt:new Date().toISOString()});
        tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
      });
    }
  }
}
async function mergeCloudData(user) {
  if (!user || !currentMembership || currentMembership.status !== "active") {
    syncAllowed = false;
    setCloudStatus("Sin membresía activa · sincronización bloqueada.");
    return;
  }
  if (familyProfiles.some(profile => profile.id !== "owner")) {
    syncAllowed = false;
    setCloudStatus("Se detectaron perfiles locales heredados. La sincronización queda pausada hasta migrar cada perfil individualmente.");
    return;
  }
  if (vaultDescriptor) {
    syncAllowed = false;
    setCloudStatus("Sincronización pausada por protección de bóveda. Firestore aún no usa cifrado de extremo a extremo.");
    return;
  }
  if (syncBusy) { syncRequested = true; return; }
  syncBusy = true;
  syncAllowed = false;
  setCloudStatus("Comparando datos locales y nube…");
  try {
    const localOwner = await getPref("_accountUid");
    if (localOwner && localOwner !== user.uid) {
      localDataBlocked = true;
      localDataForeign = true;
      localDataUnclaimed = false;
      throw new Error("Este dispositivo conserva datos vinculados a otra cuenta. Se ocultaron y no se enviarán a la cuenta actual. Usa el navegador de la cuenta propietaria o exporta tus datos desde allí.");
    }
    if (localOwner === user.uid) { localDataBlocked = false; localDataForeign = false; localDataUnclaimed = false; }
    if (!localOwner) {
      const localRecords = await getLocalRecordsForOwnershipCheck();
      const localPreferences = await getAllLocalPreferences();
      const hasUnclaimedPreferences = localPreferences.some(item => isCurrentProfilePreferenceKey(item.key, activeProfileId));
      const hasUnclaimedData = localRecords.length > 0 || hasUnclaimedPreferences || familyProfiles.length > 0 || legacyProfilesArchive.length > 0;
      if (hasUnclaimedData && !confirm("Este dispositivo contiene datos locales sin vincular. ¿Confirmas que son tuyos y que deseas vincularlos a esta cuenta? Si no estás seguro, cancela: no se enviará nada.")) {
        localDataBlocked = true;localDataForeign = false;localDataUnclaimed = true;
        setCloudStatus("Datos locales sin vincular · protegidos en este dispositivo.");
        await refreshDashboard();
        refreshCurrentPage();
        return;
      }
      localDataBlocked=false;localDataForeign=false;localDataUnclaimed=false;
      await putPrefLocal("_accountUid", user.uid, new Date().toISOString());
    }
    localDataBlocked = false;
    syncAllowed = true;
    await registerDevice(user);

    const local = await allRecords();
    const snap = await getDocs(collection(cloud, "users", user.uid, "records"));
    const remoteMap = new Map(snap.docs.map(document => [document.id, document.data()]));
    for (const remote of remoteMap.values()) await applyRemoteRecord(remote);
    for (const item of local) {
      const remote = remoteMap.get(item.id);
      if (!remote || compareUpdatedAt(item, remote) > 0) {
        const payload = { ...item, profileId: item.profileId || activeProfileId };
        await new Promise((resolve, reject) => {
          const tx = db.transaction(OUTBOX, "readwrite");
          tx.objectStore(OUTBOX).put({
            opId: "record:" + item.id, entity: "record", action: "upsert", id: item.id,
            profileId: payload.profileId, payload, updatedAt: item.updatedAt || item.createdAt,
            createdAt: new Date().toISOString()
          });
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
      }
    }

    await syncPreferences(user);
    syncBusy = false;
    await flushOutbox();
    syncBusy = true;

    if (cloudUnsub) cloudUnsub();
    cloudUnsub = onSnapshot(collection(cloud, "users", user.uid, "records"), snapshot => {
      (async () => {
        const rankProfilesToInvalidate = new Set();
        let changed = false;
        for (const change of snapshot.docChanges()) {
          const profileId = change.type === "removed"
            ? await applyRemoteRemoval(change.doc.id)
            : await applyRemoteRecord(change.doc.data());
          if (profileId) {
            changed = true;
            rankProfilesToInvalidate.add(profileId);
          }
        }
        await Promise.allSettled([...rankProfilesToInvalidate].map(invalidateRankCache));
        if (changed) {
          refreshDashboard();
          const key = $('[data-page].active')?.dataset.page;
          if (key && key !== "inicio") loadHistory(key);
        }
      })().catch(error => console.warn("NIÚMI remote record:", error));
    });
    if (prefsUnsub) prefsUnsub();
    prefsUnsub = onSnapshot(collection(cloud, "users", user.uid, "preferences"), snapshot => {
      for (const change of snapshot.docChanges()) {
        if (change.type === "removed") continue;
        applyRemotePreference(change.doc.data()).then(() => {
          const item = change.doc.data();
          if (item.key === "profile:owner:displayName" && item.value) {
            $("#heroTitle").innerHTML = `Qué gusto verte,<br><em>${esc(item.value)}.</em>`;
          }
        }).catch(error => console.warn("NIÚMI remote preference:", error));
      }
    });
    setCloudStatus("Cuenta conectada · escuchando cambios");
    toast("Datos locales y nube comparados.");
  } catch (error) {
    syncAllowed = false;
    console.error("NIÚMI sync:", error);
    setCloudStatus(error?.message || "No se pudo completar la sincronización. Tus datos locales siguen disponibles.");
    toast(error?.message || "Error de sincronización. Se conservaron los datos locales.");
  } finally {
    syncBusy = false;
    refreshSyncIndicator();
    if (syncRequested) {
      syncRequested = false;
      queueMicrotask(() => mergeCloudData(user));
    }
  }
}

async function registerDevice(user) {
  const id = deviceId();
  const info = {
    id, label: deviceLabel(), platform: navigator.platform || "Web",
    userAgent: navigator.userAgent.slice(0, 180), lastSeen: new Date().toISOString(), appVersion: APP_VERSION
  };
  await setDoc(doc(cloud, "users", user.uid, "devices", id), info, { merge: true });
  await putPrefLocal("_deviceId", id, new Date().toISOString());
}
function bindConnectivity() {
  if (onlineHandler) {
    window.removeEventListener("online", onlineHandler);
    window.removeEventListener("offline", onlineHandler);
  }
  onlineHandler = () => {
    if (navigator.onLine && currentUser) {
      setCloudStatus("Conexión recuperada · sincronizando…");
      (cloudUnsub ? flushOutbox() : mergeCloudData(currentUser)).catch(e => {
        console.warn(e);
        setCloudStatus("Conexión recuperada · quedan cambios pendientes");
      });
    } else if (!navigator.onLine) {
      setCloudStatus("Sin conexión · los cambios se guardan en este dispositivo");
    }
  };
  window.addEventListener("online", onlineHandler);
  window.addEventListener("offline", onlineHandler);
  if (visibilityHandler) document.removeEventListener("visibilitychange", visibilityHandler);
  visibilityHandler = () => { if (document.visibilityState === "visible" && navigator.onLine && currentUser) flushOutbox().catch(console.warn); };
  document.addEventListener("visibilitychange", visibilityHandler);
  const syncButton = $("#syncNow");
  if (syncButton) syncButton.onclick = () => { if(!authBound){localDataBlocked=true;authBooting=true;connectFirebase().catch(console.warn);return} currentUser ? mergeCloudData(currentUser) : toast("Inicia sesión para sincronizar tus dispositivos.") };
  if (!navigator.onLine) setCloudStatus("Sin conexión · los cambios se guardan en este dispositivo");
}
function deviceId(){let id=localStorage.getItem("niumi_device_id");if(!id){id=crypto.randomUUID?crypto.randomUUID():"dev-"+Date.now();localStorage.setItem("niumi_device_id",id)}return id}
function deviceLabel(){const ua=navigator.userAgent;return /iPad/.test(ua)?"iPad":/iPhone/.test(ua)?"iPhone":/Android/.test(ua)?"Android":"Navegador web"}
function bindAuth(onInitialReady){
  if(authBound){onInitialReady?.();return}authBound=true;
  let initialAuthCallback=true;
  const updateInviteControls=()=>{const token=$("#inviteToken")?.value.trim()||new URL(location.href).searchParams.get("invite")||"",valid=/^[a-f0-9]{64}$/i.test(token),signup=$("#signupBtn"),accept=$("#acceptInviteBtn");if(signup)signup.classList.toggle("hidden",!!currentUser||!valid);if(accept)accept.disabled=!valid};
  $("#inviteToken")?.addEventListener("input",updateInviteControls);
  updateInviteControls();
  $("#accountBtn").onclick=showAccount;$("#accountClose").onclick=hideAccount;
  $("#authForm").onsubmit=async e=>{e.preventDefault();const btn=$("#authSubmit");if(btn?.disabled)return;if(btn){btn.disabled=true;btn.textContent="Iniciando…"}try{await signInWithEmailAndPassword(auth,$("#authEmail").value.trim().toLowerCase(),$("#authPassword").value)}catch(err){toast(authError(err.code))}finally{if(btn){btn.disabled=false;btn.textContent="Iniciar sesión"}}};
  $("#signupBtn").onclick=async()=>{const email=$("#authEmail").value.trim().toLowerCase(),password=$("#authPassword").value,inviteToken=$("#inviteToken")?.value.trim()||new URL(location.href).searchParams.get("invite")||"";if(!/^[a-f0-9]{64}$/i.test(inviteToken)){toast("Para crear una cuenta necesitas abrir un enlace de invitación válido.");return}if(!email||password.length<8){toast("Escribe correo y contraseña de al menos 8 caracteres.");return}try{const credential=await createUserWithEmailAndPassword(auth,email,password);await sendEmailVerification(credential.user);toast("Cuenta creada. Verifica tu correo y después acepta la invitación privada.")}catch(err){toast(authError(err.code))}};
  $("#acceptInviteBtn")?.addEventListener("click",async()=>{const token=$("#inviteToken")?.value.trim()||new URL(location.href).searchParams.get("invite")||"";if(!/^[a-f0-9]{64}$/i.test(token)){toast("Pega el código o abre el enlace de invitación completo.");return}try{await acceptPendingInvitation(token);await refreshMembershipAndSync();await refreshDashboard()}catch(e){toast(e.message)}});
  $("#resetPassword").onclick=async()=>{const email=$("#authEmail").value.trim().toLowerCase();if(!email){toast("Escribe primero tu correo electrónico.");return}try{await sendPasswordResetEmail(auth,email);toast("Enlace de recuperación enviado si el correo está registrado.")}catch(err){toast(authError(err.code))}};
  $("#refreshEmailVerification")?.addEventListener("click",async()=>{try{if(!currentUser)return;await reload(currentUser);if(currentUser.emailVerified){$("#refreshEmailVerification").classList.add("hidden");$("#accountStatus").textContent=`Correo verificado: ${currentUser.email}`;toast("Correo verificado. Ya puedes aceptar tu invitación.");await refreshMembershipAndSync();const token=new URL(location.href).searchParams.get("invite");if(token){$("#inviteToken").value=token;$("#accountOverlay").classList.remove("hidden")}}else toast("El correo todavía aparece sin verificar. Abre el enlace que te enviamos y vuelve a intentarlo.")}catch(e){toast("No se pudo actualizar la verificación: "+e.message)}});
  $("#logoutBtn").onclick=()=>signOutClean().catch(e=>toast("No se pudo cerrar sesión: "+e.message));
  onAuthStateChanged(auth,async user=>{
    try{
      if(currentUser?.uid!==user?.uid){clearFamilyVaultRecipientContextAndRestoreLocalProfile({context:activeRecipientStorageContext,setActiveProfileId:profileId=>{activeProfileId=profileId;},setCloseButtonDisabled:disabled=>{const button=$("#familyRecipientCloseProfile");if(button)button.disabled=disabled;}});vaultLifecycle?.accountChanged(currentUser?.uid||null,user?.uid||null);syncAllowed=false;currentMembership=null;if(user){localDataBlocked=true;localDataUnclaimed=false;await refreshDashboard();refreshCurrentPage()}else if(!localDataForeign){localDataBlocked=false;localDataUnclaimed=false}if(cloudUnsub)cloudUnsub();if(prefsUnsub)prefsUnsub();if(membershipUnsub)membershipUnsub();cloudUnsub=null;prefsUnsub=null;membershipUnsub=null;}
      currentUser=user;bindConnectivity();
      $("#logoutBtn").classList.toggle("hidden",!user);$("#refreshEmailVerification")?.classList.toggle("hidden",!user||user.emailVerified);$("#signupBtn").classList.toggle("hidden",!!user||!(/^[a-f0-9]{64}$/i.test($("#inviteToken")?.value.trim()||new URL(location.href).searchParams.get("invite")||"")));$("#acceptInviteBtn").disabled=!(/^[a-f0-9]{64}$/i.test($("#inviteToken")?.value.trim()||new URL(location.href).searchParams.get("invite")||""));$("#authSubmit").classList.toggle("hidden",!!user);$("#authPassword").classList.toggle("hidden",!!user);$("#accountTitle").textContent=user?"Cuenta conectada":"Acceso por invitación";
      if(user){$("#accountStatus").textContent=`Sesión iniciada: ${user.email}${user.emailVerified?" · correo verificado":" · correo pendiente de verificación"}`;$("#authEmail").value=user.email||"";$("#authEmail").disabled=true;$("#authPassword").disabled=true;await refreshMembershipAndSync();const token=new URL(location.href).searchParams.get("invite");if(token&&user.emailVerified){$("#inviteToken").value=token;updateInviteControls();$("#accountOverlay").classList.remove("hidden")}}
      else{if(!localDataForeign)localDataBlocked=false;$("#authEmail").disabled=false;$("#authPassword").disabled=false;$("#authPassword").value="";if(signedOutByUser){purgeTransientProfileState();clearRenderedProfileData();}const token=new URL(location.href).searchParams.get("invite");if(token&&/^[a-f0-9]{64}$/i.test(token)){$("#inviteToken").value=token;updateInviteControls();$("#accountOverlay").classList.remove("hidden")}if(signedOutByUser){hideVaultShield();showAccount();signedOutByUser=false;}setCloudStatus("Tus datos permanecen en este dispositivo hasta iniciar sesión.")}
    }catch(error){console.warn("NIÚMI auth state:",error);setCloudStatus("No se pudo comprobar la sesión. La nube permanece bloqueada.")}
    finally{
      if(initialAuthCallback){initialAuthCallback=false;authBooting=false;await refreshDashboard().catch(()=>{});refreshCurrentPage();onInitialReady?.()}
      else {await refreshDashboard().catch(()=>{});refreshCurrentPage()}
    }
  });
}
async function refreshMembershipAndSync(){
  if(!currentUser||!cloud)return;
  syncAllowed=false;
  try{
    // La identidad y la membresía en la nube se verifican antes de tocar
    // preferencias locales. Una bóveda configurada puede estar bloqueada o
    // pendiente de activación; eso no debe impedir comprobar el rol remoto.
    await reload(currentUser);
    if(!currentUser.emailVerified){
      currentMembership=null;
      setCloudStatus("Tu correo todavía no aparece verificado en Firebase. Pulsa Actualizar verificación e inténtalo de nuevo.");
      refreshCurrentPage();
      return;
    }
    const ref=doc(cloud,"groups",NIUMI_GROUP_ID,"members",currentUser.uid);
    if(membershipUnsub){membershipUnsub();membershipUnsub=null;}
    const snap=await getDoc(ref);
    if(!snap.exists()||snap.data().status!=="active"||!["admin","member"].includes(snap.data().role)){
      currentMembership=null;
      setCloudStatus("Cuenta sin invitación activa · sincronización bloqueada.");
      $("#accountStatus").textContent=`${currentUser.email} · falta una invitación válida`;
      refreshCurrentPage();
      return;
    }
    currentMembership=snap.data();
    const membershipUid=currentUser.uid;
    membershipUnsub=onSnapshot(ref,memberSnap=>{
      if(currentUser?.uid!==membershipUid)return;
      const wasActive=currentMembership?.status==="active";
      const next=memberSnap.exists()?memberSnap.data():null;
      if(!currentUser.emailVerified||!next||next.status!=="active"||!["admin","member"].includes(next.role)){
        currentMembership=null;syncAllowed=false;
        if(cloudUnsub)cloudUnsub();if(prefsUnsub)prefsUnsub();
        cloudUnsub=null;prefsUnsub=null;
        setCloudStatus("Acceso a la nube revocado o inactivo. Tus datos locales no se han eliminado.");
        refreshDashboard();
        refreshCurrentPage();
        return;
      }
      currentMembership=next;
      if(!wasActive&&!vaultDescriptor)mergeCloudData(currentUser).catch(error=>console.warn("NIÚMI membership restored:",error));
      else refreshCurrentPage();
    },error=>{
      currentMembership=null;syncAllowed=false;
      if(cloudUnsub)cloudUnsub();if(prefsUnsub)prefsUnsub();cloudUnsub=null;prefsUnsub=null;
      setCloudStatus("No se pudo verificar el estado de membresía. La nube permanece bloqueada.");
      refreshCurrentPage();
      console.warn("NIÚMI membership listener:",error);
    });

    // La bóveda protege los datos locales, no la lectura de la membresía
    // remota. Si todavía no hay runtime, se habilita la administración del
    // grupo sin abrir ni migrar los datos locales.
    if(vaultDescriptor&&!vaultRuntime){
      const ownership=await verifyPendingVaultOwnership(currentUser);
      localDataBlocked=!ownership.allowed;
      localDataForeign=ownership.foreign;
      localDataUnclaimed=ownership.unclaimed;
      if(!ownership.allowed){
        syncAllowed=false;
        await refreshDashboard();
        refreshCurrentPage();
        setCloudStatus(ownership.foreign
          ?"Esta bóveda conserva datos vinculados a otra cuenta. Se mantienen protegidos."
          :"Hay datos locales sin vincular. Confirma su propiedad antes de migrarlos.");
        return;
      }
      syncAllowed=false;
      setCloudStatus("Membresía verificada. Bóveda local pendiente de migración; puedes preparar y verificar la copia cifrada. La sincronización privada permanece pausada.");
      refreshCurrentPage();
      return;
    }

    const localOwner=await getPref("_accountUid");
    if(localOwner&&localOwner!==currentUser.uid){
      localDataBlocked=true;localDataForeign=true;localDataUnclaimed=false;
      await refreshDashboard();refreshCurrentPage();
      setCloudStatus("Esta cuenta tiene membresía activa, pero los datos locales pertenecen a otra cuenta. Se mantienen protegidos.");
      return;
    }else if(localOwner===currentUser.uid){
      localDataBlocked=false;localDataForeign=false;localDataUnclaimed=false;
    }else{
      localDataBlocked=true;localDataForeign=false;localDataUnclaimed=false;
      const localRecords=await getLocalRecordsForOwnershipCheck();
      const localPreferences=await getAllLocalPreferences();
      const hasLocal=localRecords.length>0||localPreferences.some(item=>isCurrentProfilePreferenceKey(item.key,activeProfileId))||familyProfiles.length>0||legacyProfilesArchive.length>0;
      if(hasLocal&&!confirm("Este dispositivo contiene datos locales sin vincular. ¿Confirmas que son tuyos y que deseas vincularlos a esta cuenta? Si no estás seguro, cancela: no se enviará nada.")){
        localDataBlocked=true;localDataForeign=false;localDataUnclaimed=true;
        await refreshDashboard();refreshCurrentPage();
        setCloudStatus("Datos locales sin vincular · protegidos en este dispositivo.");
        return;
      }
      localDataBlocked=false;localDataForeign=false;localDataUnclaimed=false;
      await putPrefLocal("_accountUid",currentUser.uid,new Date().toISOString());
    }
    if(vaultDescriptor){
      setCloudStatus("Membresía verificada. Sincronización pausada: Firestore aún no tiene cifrado extremo a extremo.");
      refreshCurrentPage();
      return;
    }
    await mergeCloudData(currentUser);
  }catch(e){
    currentMembership=null;syncAllowed=false;
    const detail=e?.code||e?.message||"error desconocido";
    setCloudStatus(`No se pudo verificar la membresía (${detail}). Acceso a nube bloqueado.`);
    refreshCurrentPage();
    console.warn("NIÚMI membership:",e);
  }
}
function authError(code){return ({"auth/email-already-in-use":"Ese correo ya tiene una cuenta.","auth/invalid-email":"El correo no es válido.","auth/weak-password":"La contraseña debe tener al menos 8 caracteres.","auth/invalid-credential":"Correo o contraseña incorrectos.","auth/network-request-failed":"No hay conexión. Inténtalo de nuevo."})[code]||"No se pudo completar la operación. Revisa los datos e inténtalo de nuevo."}
async function connectFirebase(){
  if(authBound)return;
  try{await initializeFirebase();if(auth)await new Promise(resolve=>bindAuth(resolve));else authBooting=false}
  catch(e){authBooting=false;localDataBlocked=true;await refreshDashboard().catch(()=>{});console.error("NIÚMI Firebase no disponible:",e);setCloudStatus("No se pudo verificar la identidad de la cuenta. Los datos locales permanecen protegidos hasta recuperar la conexión.")}
}
async function init(){
  // La navegación y los controles globales deben quedar activos antes de iniciar
  // cualquier tarea de almacenamiento, bóveda o autenticación.
  bindGlobal();
  // Sincroniza el estado visual inicial de navegación con la página Inicio ya visible.
  navigate("inicio",{historyMode:"none",moveFocus:false});
  window.dispatchEvent(new Event("niumi:app-bound"));
  const date=new Date();
  const todayLabel=$("#todayLabel"),fullDate=$("#fullDate");
  if(todayLabel)todayLabel.textContent=new Intl.DateTimeFormat("es-MX",{weekday:"long",day:"numeric",month:"long"}).format(date).toUpperCase();
  if(fullDate)fullDate.textContent=new Intl.DateTimeFormat("es-MX",{day:"numeric",month:"long",year:"numeric"}).format(date);
  addExpandedNavigation();
  try{await initQuickActions()}catch(error){console.error("NIÚMI quick actions:",error)}
  try{
    await openDB();
    vaultDescriptor=await vaultMetaGet();
    vaultPlaintextPurged=await getVaultPlaintextPurged();
    vaultSessionKey=null;
    let restoredRememberedVault=false;
    if(vaultDescriptor){
      restoredRememberedVault=await restoreRememberedVault();
      if(!restoredRememberedVault){const migration=await getVaultMigrationStatus();const family=await getFamilyVaultCutoverStatus();if(migration?.status==="active"||family?.status==="verified-not-activated"||family?.status==="active")showVaultShield();}
    }
    installVaultLifecycle();
    await familyInit();
    await loadExperienceMode().catch(()=>{});
  }catch(e){console.error("NIÚMI local DB:",e);toast("No fue posible abrir el almacenamiento local de este navegador.")}
  window.addEventListener("online",()=>{if(!authBound){localDataBlocked=true;refreshDashboard().catch(()=>{});authBooting=true;let retryTimer=setTimeout(async()=>{if(authBooting){authBooting=false;localDataBlocked=true;await refreshDashboard().catch(()=>{});setCloudStatus("No se pudo verificar la identidad. Los datos locales permanecen protegidos; reintenta la conexión.")}},6000);connectFirebase().finally(()=>clearTimeout(retryTimer))}});
  localDataBlocked=true;
  if(!navigator.onLine){authBooting=false;setCloudStatus("Sin conexión · la identidad no se ha verificado. Los datos locales permanecen protegidos hasta comprobar la cuenta.");connectFirebase().catch(console.warn)}
  else{
    let authTimer;
    await Promise.race([connectFirebase(),new Promise(resolve=>{authTimer=setTimeout(async()=>{if(authBooting){authBooting=false;localDataBlocked=true;await refreshDashboard().catch(()=>{});setCloudStatus("No se pudo verificar la identidad a tiempo. Los datos locales permanecen protegidos; reintenta la conexión.")}resolve()},6000)})]);
    if(authTimer)clearTimeout(authTimer);
  }
  try{
    const name=await getPref("displayName");
    if(name)$("#heroTitle").innerHTML=`Qué gusto verte,<br><em>${esc(name)}.</em>`;
    await refreshDashboard();
  }catch(e){console.error("NIÚMI dashboard:",e)}
  if("serviceWorker" in navigator && location.protocol.startsWith("http"))navigator.serviceWorker.register("/sw.js").catch(e=>console.warn("Service Worker:",e));
}
init();
})();