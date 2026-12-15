# Despliegue y actualización de NIÚMI 3.2.5

Esta entrega contiene tres piezas independientes: la aplicación web, las reglas Firestore y el Worker de Fito. Publicar el sitio no publica automáticamente las reglas ni el Worker.

## 1. Subir la aplicación completa a GitHub

No subas únicamente `index.html` o `app.js`: la aplicación importa módulos `.mjs` y necesita conservar la estructura de carpetas.

1. Descarga y descomprime la entrega final.
2. Abre el repositorio GitHub donde mantienes NIÚMI.
3. Reemplaza los archivos de la versión anterior por el contenido completo de esta carpeta. Conserva la estructura, incluidas `assets/`, `firebase/`, `fito-worker/` y `tests/`.
4. Comprueba que también se hayan agregado `profile-isolation.mjs`, `fito-endpoint-security.mjs`, `firebase.json` y `.firebaserc`.
5. Si usas GitHub desde el navegador, entra en **Add file → Upload files**, arrastra el contenido completo conservando las carpetas, y confirma el commit en la rama de trabajo y abre un Pull Request hacia `main`. Si trabajas con Git local, haz commit y push a la rama de trabajo:

```bash
git add .
git commit -m "NIÚMI 3.2.5: nutrición adaptativa y aislamiento de Fito"
git push origin fix/niumi-3.2.5-nutrition-fito-profile
```

6. Espera el despliegue del hosting estático que ya tengas conectado al repositorio. No se asume Netlify ni se debe publicar solo un archivo suelto.
7. Abre la URL HTTPS de la app y confirma que aparece la versión 3.2.5.

## 2. Configurar Firebase

1. En Firebase Authentication crea la cuenta que será administradora inicial y verifica su correo.
2. Copia el UID de esa cuenta.
3. En Firestore crea manualmente `groups/niumioax-main/members/{UID}` con `uid`, `email`, `role: "admin"`, `status: "active"`, `joinedAt` y `bootstrap: true`.
4. Publica las reglas de `firebase/firestore.rules`.

Con Firebase CLI instalado y autenticado:

```bash
npm install -g firebase-tools
firebase login
firebase deploy --only firestore:rules,firestore:indexes --project niumioax
```

También puedes pegar el contenido de `firebase/firestore.rules` en Firebase Console → Firestore Database → Rules y publicarlo. No habilites facturación.

## 3. Publicar reglas e índices de Firestore

Antes de actualizar el Worker, publica las reglas y el índice compuesto desde la carpeta del proyecto:

```bash
firebase deploy --only firestore:rules,firestore:indexes --project niumioax
```

Espera a que el índice esté en estado **Enabled** en Firebase Console → Firestore → Indexes. No se eliminan registros históricos sin `profileId`; simplemente quedan fuera del contexto remoto de Fito hasta clasificarlos.

## 4. Desplegar el Worker de Fito

Este Worker es independiente del hosting de la aplicación. No reemplaces el Worker que sirve el sitio si ambos tienen funciones distintas.

1. En Cloudflare abre el Worker que ya tienes desplegado (`niumi-fito2` o `niumi-fito3`) o crea uno llamado `niumi-fito`. La app acepta únicamente hosts `workers.dev` con nombre `niumi-fito` o `niumi-fito` seguido de números, por ejemplo `niumi-fito2.erickgm55.workers.dev`; no acepta dominios personalizados ni otros nombres.
2. Copia el contenido actualizado de `fito-worker/worker.js` en el Worker elegido. La consulta a Firestore filtra `profileId == owner` antes de entregar registros al Worker; el índice compuesto se publica en el paso de Firebase. No sustituyas el Worker que sirve la aplicación web.
3. Agrega el binding de Workers AI con nombre exacto `AI`.
4. Agrega estas variables de entorno:
   - `FIREBASE_PROJECT_ID` = `niumioax`
   - `ALLOWED_ORIGINS` = origen HTTPS exacto de tu app, sin ruta.
5. Despliega y abre la URL HTTPS exacta del Worker elegido. El GET debe responder `status: ready`.
6. En NIÚMI inicia sesión con una cuenta que tenga membresía activa, abre Fito, pega la URL HTTPS del Worker y acepta expresamente el aviso de privacidad.
7. Prueba la conexión. Si no hay cuota Workers AI disponible, Fito debe regresar al modo local; no cambies a Workers Paid.

## 5. Fito IA y datos locales bloqueados (3.0.3)

La configuración del endpoint y la memoria privada de Fito se guardan en Firestore bajo el UID autenticado. Esto permite configurar Fito con una membresía activa sin reclamar ni desbloquear datos locales de otra cuenta. Fito Worker consulta únicamente los datos remotos del UID autenticado. No se leen ni se envían registros locales bloqueados.

Las reglas Firestore y el Worker no necesitan cambios para esta actualización. La aplicación requiere las reglas vigentes que permiten al propietario activo leer y escribir `users/{uid}/preferences/{preferenceId}` y el consentimiento específico `users/{uid}/consents/fitoIA`.

## 5. Alta de integrantes

- El administrador abre Grupo familiar y crea una invitación dirigida al correo de la persona.
- Comparte el enlace generado por un canal privado. NIÚMI no envía correos automáticamente.
- La persona crea su cuenta o inicia sesión, verifica el correo y acepta la invitación.
- La cuenta debe usar el mismo correo destinatario de la invitación.

## 6. Apple Salud / Mi Fitness (3.0.6)

1. En Mi Fitness activa la sincronización con Apple Salud y comprueba en la app Salud que ya aparecen los datos de la pulsera.
2. En Salud exporta todos los datos y descomprime el ZIP desde Archivos.
3. En NIÚMI → Dispositivos selecciona `export.xml`, revisa el resumen y confirma la importación.
4. La versión 3.0.6 convierte peso, estatura, grasa corporal, energía y distancia a unidades normalizadas; registra frecuencia cardiaca en Cardiovascular, medidas en Progreso y sueño en horas. Pasos y actividad quedan como registros de ejercicio.
5. La importación es manual, local y para el perfil activo. No activa HealthKit nativo ni sincronización automática. Prueba primero con una exportación pequeña y revisa los datos antes de depender de ellos.

## 7. Validación previa al uso real

Ejecuta localmente:

```bash
node tests/apple-health-import.mjs
node tests/project-integrity.mjs
node tests/vault-device-unlock.mjs
node tests/vault-lifecycle.mjs
node tests/vault-integrity.mjs
node tests/profile-isolation.mjs
node tests/fito-endpoint-security.mjs
node tests/smoke-family-fito.mjs
node tests/fito-worker-runtime.mjs
```

Después valida `firebase/RULES-TEST-MATRIX.md` con Firebase Emulator Suite o un proyecto Firebase de pruebas. No declares producción verificada hasta probar dos cuentas distintas, administrador, invitación vencida/revocada/reutilizada, revocación de membresía, Fito con y sin consentimiento, y el flujo real en Safari iOS.


## Apple Salud y Xiaomi Mi Fitness (3.0.5)

En **Dispositivos** se encuentra el flujo Mi Fitness → Apple Salud → NIÚMI y el importador manual de `export.xml`. En iPhone, activa Mi Fitness en Perfil → Datos de terceros → Salud y concede en Apple Salud los permisos de escritura correspondientes. Después exporta todos los datos desde Salud, descomprime el ZIP en Archivos y selecciona `export.xml` en NIÚMI.

La importación es manual, local al navegador y limitada a 5,000 registros por lote. La PWA no accede directamente a HealthKit; la sincronización automática requeriría una app iOS nativa con HealthKit capability.
