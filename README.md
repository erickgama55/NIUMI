## Módulos ocultos de la navegación

Desde el 2026-12-23, **Profesionales**, **Recuperación**, **Rendimiento deportivo** y **Lesiones y movilidad** no aparecen en los hubs (Hoy · Comida · Actividad · Salud · Más), la barra móvil ni el buscador de módulos. No se borró nada: sus pantallas, código y registros siguen en la app y los datos históricos se siguen usando donde ya aportaban (la recuperación alimenta el hilo en Hoy y la sesión; una molestia reciente avisa en Entrenamiento; el rendimiento vive en Mi evolución y RANK).

Para reactivar uno en el futuro: vuelve a añadir su botón `.nav-item[data-page]` en el hub correspondiente de `index.html`, quítalo de `HIDDEN_MODULES` en `app.js` y actualiza `tests/poda-hubs-inicio.mjs`.

# NIÚMI — aplicación y notas funcionales

> Este README reúne documentación de distintas entregas. No debe usarse como identificador de la versión desplegada. Consulta `index.html` para la versión declarada por la interfaz y `sw.js` para la versión de caché offline; son identificadores distintos.

La calculadora nutricional utiliza la evaluación personal confirmada para proponer energía y macronutrientes con criterios explícitos. Las metas anteriores se conservan por perfil. Fito IA remoto exige un `profileId` explícito y en esta versión solo autoriza `owner`; los perfiles familiares no se convierten automáticamente en perfiles Firebase y permanecen en modo local.

NIÚMI ofrece 15 ideas cotidianas (cinco desayunos, cinco comidas y cinco cenas) que se ordenan según los objetivos nutricionales y el consumo registrado del día. El panel de Recetas muestra energía, proteína, carbohidratos, hidratación, presupuesto disponible y costos por porción editables. Puedes registrar una comida, guardarla en el plan semanal o mandar sus ingredientes a la lista de compras. Los valores de nutrientes y precios son estimaciones orientativas, no análisis de laboratorio ni cotizaciones en tiempo real.

## Catálogo semilla genérico y alias

Un perfil sin catálogo personal puede confirmar ingredientes frecuentes del registro en lenguaje natural (huevo, salchicha, quesillo/queso Oaxaca, jitomate/tomate rojo, aceite, mantequilla) con el catálogo semilla de `seed-food-catalog.mjs`: 28 alimentos comunes en México con valores **genéricos aproximados por 100 g**, redondeados de referencias tipo USDA FoodData Central (SR Legacy) y declarados como tales en cada ficha. No están cotejados contra un registro FDC concreto como la semilla USDA verificada, no representan ninguna marca y son editables.

La ficha personal del perfil siempre manda: la semilla solo se ofrece como respaldo etiquetado cuando no hay ficha personal compatible, nunca se preselecciona y los gramos siempre los confirma la persona. Al pedir recordar una ficha semilla, se materializa como ficha personal editable de ese perfil; la salchicha semilla no tiene marca y no puede recordarse como identidad confirmada hasta indicar la marca en la ficha personal.

## Registro rápido universal (introducido en 3.2.3)

NIÚMI incorpora un botón flotante «Registrar» disponible desde todos los módulos. Permite crear registros de comida, hidratación, ejercicio, sueño, hábitos, mediciones, suplementos y medicamentos sin abandonar la pantalla actual. Incluye favoritos por perfil y reutilización de los cinco registros recientes. Los formularios reutilizan los campos, validaciones y almacenamiento existentes.

## Uso del registro rápido

1. Pulsa **Registrar** en cualquier pantalla.
2. Elige una categoría o un favorito.
3. Completa los campos y guarda.
4. Para repetir una captura, selecciona uno de tus últimos registros y ajusta lo que cambió.

## Registro rápido universal (introducido en 3.2.3)

Aplicación web progresiva de bienestar personal con almacenamiento local, bóveda cifrada opcional, sincronización Firebase protegida y Fito individual. Sin bóveda, los datos locales permanecen en IndexedDB y dependen de la seguridad del dispositivo; si compartes el dispositivo, activa la bóveda local.

## Lo que cambia en 3.0

- Acceso individual mediante Firebase Authentication.
- El registro libre no concede acceso a datos: toda cuenta necesita una membresía activa.
- Invitaciones privadas dirigidas a un correo, con token aleatorio de 256 bits, vigencia de 1, 3 o 7 días y aceptación de un solo uso.
- El correo debe estar verificado antes de aceptar una invitación.
- El administrador de NIÚMI puede crear/revocar invitaciones y revocar miembros. Puede consultar solo metadatos mínimos de miembros; las reglas le impiden leer registros, preferencias, dispositivos, memoria ni conversaciones de otros UID. Esto no limita al propietario/editor del proyecto Firebase, que puede modificar reglas o consultar datos desde la consola; limita esos permisos a personas de confianza.
- Firestore Rules protegen los documentos personales por UID y membresía activa. Firestore no usa cifrado de extremo a extremo en esta versión; la bóveda cifrada es local y pausa la sincronización en nube. La migración conserva inicialmente los almacenes originales en texto claro para permitir recuperación; solo después de guardar un respaldo cifrado y exportar cada perfil heredado se puede ejecutar la eliminación irreversible de esas copias desde Privacidad.
- Fito Worker valida firma Firebase RS256, correo verificado, membresía activa y consentimiento IA antes de recuperar datos. Cada solicitud debe indicar explícitamente `profileId`; esta versión remota solo autoriza `owner`. El UID Firebase autentica la cuenta y la membresía, pero no sustituye la identidad del perfil. Los perfiles familiares locales usan Fito local y no se consultan ni mezclan con el propietario. Los registros sin `profileId` solo se aceptan como legado del perfil propietario. Antes de aceptar Fito IA, verifica que el dominio del Worker sea de tu propia cuenta Cloudflare: el ID token de Firebase se envía a ese servidor y el patrón de URL no demuestra propiedad. El Worker rechaza cuerpos superiores a 90 KB. El límite de 20 solicitudes por minuto es best-effort por instancia; no es un contador global distribuido.
- La app observa en tiempo real el estado de membresía; si se revoca, detiene la sincronización y conserva los datos locales.
- Se bloquea la sincronización de perfiles locales heredados con más de un perfil, hasta migrarlos de forma individual.
- Los datos locales vinculados a otra cuenta se ocultan y no se exportan ni envían a Fito desde la sesión equivocada.

## Requisitos de configuración

Para conocer los cambios y límites de esta entrega, revisa `RELEASE-NOTES-3.0.md`. Para subir la aplicación completa a GitHub, publicar reglas y desplegar el Worker, sigue `DEPLOYMENT.md`.

1. Proyecto Firebase Authentication/Firestore: `niumioax`.
2. Crear y verificar manualmente la cuenta administradora inicial.
3. Seguir `firebase/README.md` para crear el documento bootstrap `groups/niumioax-main/members/{UID}` con `role: admin` y `status: active`.
4. Revisar `firebase/RULES-TEST-MATRIX.md` y validar las reglas en Firebase Emulator Suite antes de producción. Publicar reglas con Firebase CLI: `firebase deploy --only firestore:rules --project niumioax`. También puedes copiar `firebase/firestore.rules` desde Firebase Console.
5. Desplegar el Worker siguiendo `fito-worker/README.md`, con binding `AI`, variable `FIREBASE_PROJECT_ID=niumioax` y `ALLOWED_ORIGINS` con el origen HTTPS exacto de la app.
6. Publicar el contenido de esta carpeta en el hosting que ya utilices.

## Uso de invitaciones

El administrador abre **Grupo familiar**, crea una invitación para un correo y comparte el enlace generado por su propio canal. NIÚMI no envía correos automáticamente. La persona invitada crea/inicia sesión con ese correo, lo verifica y acepta el token. La membresía se crea junto con el marcado de la invitación como utilizada, dentro de una transacción.

## Migración de datos anteriores

Los datos de instalaciones anteriores permanecen en el dispositivo. No se mezclan ni se atribuyen automáticamente a nuevas cuentas. Si el dispositivo detecta perfiles familiares locales múltiples, pausa la nube. Cada persona puede abrir Grupo familiar, seleccionar su perfil local anterior, introducir su PIN individual y exportar un respaldo cifrado solo con sus datos. El PIN de seis dígitos es una comprobación local para la migración, no una identidad ni una barrera criptográfica fuerte frente a alguien con acceso al almacenamiento del navegador; la protección del archivo exportado depende de su contraseña larga. Después debe abrir NIÚMI en otro navegador/dispositivo, aceptar su invitación y usar la importación de respaldo cifrado. Al terminar todas las exportaciones, la cuenta propietaria puede finalizar la migración local: la lista antigua se archiva para permitir sincronizar únicamente el espacio propietario; los registros heredados no se borran y siguen disponibles para volver a exportarlos con el PIN individual.

## Pruebas locales realizadas en esta entrega

- `node --check` para todos los archivos JavaScript y módulos ES.
- `node tests/vault-integrity.mjs`: verifica cifrado AES-GCM, recuperación, rotación de clave, migración cifrada y validación previa de restauración.
- `node tests/project-integrity.mjs`: comprueba imports, caché del Service Worker, referencias HTML y archivos de despliegue.
- `node tests/smoke-family-fito.mjs`: comprobaciones estáticas de invitaciones, reglas, identidad, aislamiento UID y bloqueos de Fito.
- `node tests/profile-isolation.mjs`: prueba unitaria de separación de registros, preferencias y cola de sincronización entre perfiles heredados.
- `node tests/fito-endpoint-security.mjs`: prueba de validación de URL para impedir enviar tokens Firebase a endpoints arbitrarios.
- `node tests/fito-worker-runtime.mjs`: token RS256 simulado, consulta de membresía Firestore simulada, CORS, rechazo sin autenticación, selección explícita de perfil y llamada a modelo mock.
- `node tests/nutrition-engine.mjs`: propuesta de energía y macros basada en evaluación confirmada, revisión de seguridad y peso de referencia ajustado.

**No se han ejecutado pruebas contra el proyecto Firebase real, Firebase Emulator Suite, Cloudflare Workers AI real, ni Safari iOS.** Por eso esta entrega no debe etiquetarse como producción verificada hasta publicar las reglas y completar esos ensayos.

## Costos

No se requiere Cloud Functions ni un backend de pago para el flujo implementado. Mantén Firebase en Spark: Authentication por correo/contraseña no requiere activar facturación y Firestore Standard incluye una cuota gratuita de referencia de 1 GiB almacenado, 50,000 lecturas y 20,000 escrituras de documentos al día; al superar límites, el servicio puede quedar limitado hasta el siguiente periodo. Las cuotas son compartidas por el proyecto. Workers Free incluye 100,000 solicitudes diarias y 10 ms de CPU por invocación. Workers AI dispone de 10,000 Neurons diarios compartidos por la cuenta; al agotarlos, las inferencias dejan de funcionar hasta el reinicio diario y Fito debe volver al modo local. No actives facturación, no cambies Firebase a Blaze ni contrates Workers Paid para esta instalación. Verifica siempre las [cuotas de Firebase Spark](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), los [límites de Workers Free](https://developers.cloudflare.com/workers/platform/limits/) y la [tarifa de Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) antes de desplegar: los límites y modelos pueden cambiar.


## Informe de validación

Consulta [BUILD-REPORT-3.0.md](BUILD-REPORT-3.0.md) para ver las correcciones 3.0.1, las pruebas locales ejecutadas y las validaciones externas que siguen pendientes. Esta versión todavía no está verificada en producción.
