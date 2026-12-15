# NIÚMI 3.0.0 — Invite & Private

## Cambios incluidos

- Acceso de integrantes por invitación privada, con token aleatorio de 256 bits, correo destinatario, verificación de correo, caducidad, aceptación de un solo uso y revocación.
- Firebase Auth individual por UID. El registro sin invitación no concede membresía ni acceso a datos de Firestore.
- Reglas Firestore para aislar registros, preferencias, dispositivos y consentimiento por UID; el rol administrador de NIÚMI solo gestiona invitaciones y metadatos de integrantes.
- Reactivación de una cuenta revocada mediante una nueva invitación válida, sin cambiar su UID.
- Bloqueo local cuando una cuenta distinta intenta abrir datos ya vinculados a otro UID.
- Migración de perfiles familiares heredados: exportación individual con PIN, archivo cifrado con contraseña y finalización que conserva los registros originales en el dispositivo antiguo.
- Respaldo/importación que rechaza datos de varios perfiles, normaliza preferencias antiguas al espacio del propietario y no transfiere consentimiento de Fito IA.
- Fito Worker: valida JWT Firebase RS256, correo verificado, membresía activa y consentimiento remoto antes de leer contexto privado. Recupera perfil, preferencias, memoria, historial y registros únicamente del UID autenticado.
- El cliente envía únicamente la pregunta. El Worker ignora perfil, memoria, historial o registros que un cliente intente falsificar.
- La app limita el endpoint a `https://niumi-fito.<subdominio>.workers.dev/` para no enviar el ID token a dominios arbitrarios.
- Botón para revocar el consentimiento de Fito IA y volver al modo local; la revocación del consentimiento sigue permitida aunque la membresía ya esté revocada.
- Listener de membresía en tiempo real: al revocar acceso o perder la verificación, la app detiene la sincronización y conserva los datos locales.
- Inicio fail-closed: los datos locales no se muestran hasta resolver el estado inicial de Firebase Auth; la app distingue datos vinculados a otra cuenta de datos heredados aún no reclamados. Las vistas sensibles se vuelven a renderizar al cambiar de cuenta o membresía.
- Fito Worker rechaza CORS comodín, cuerpos mayores de 90 KB, mensajes que no sean texto y supera el límite temporal con HTTP 429; el límite es best-effort por instancia.
- Bóveda local: la restauración normaliza los datos a un solo perfil, preserva metadatos locales y consentimiento actual sin importarlos del respaldo. Se añadió una opción irreversible para eliminar copias originales en texto claro después de respaldar y exportar perfiles heredados. El borrado total local limpia almacenes cifrados, temporales y originales.
- Al iniciar, los datos locales permanecen ocultos hasta resolver el estado inicial de Firebase Auth. Si no se verifica la identidad, el bloqueo continúa; al reconectar se vuelve a comprobar el UID antes de exponer los datos.
- Documentación de Firebase, matriz de reglas, despliegue GitHub/Firebase/Cloudflare y límites gratuitos.

## Pruebas locales ejecutadas

- Sintaxis Node de todos los archivos `.js` y `.mjs`.
- `tests/project-integrity.mjs` — imports, precache, referencias HTML y artefactos.
- `tests/vault-integrity.mjs` — cifrado, rotación de recuperación, migración, restauración por perfil, preservación de metadatos y rollback.
- `tests/profile-isolation.mjs` — aislamiento de registros, preferencias y cola de sincronización.
- `tests/fito-endpoint-security.mjs` — URL HTTPS del Worker y rechazo de endpoints arbitrarios.
- `tests/smoke-family-fito.mjs` — cableado estático de invitaciones, identidad, reglas y controles de Fito.
- `tests/fito-worker-runtime.mjs` — token RS256 simulado, membresía/Firestore simulados, consentimiento, aislamiento UID y modelo mock.

## Lo que no está certificado todavía

- No se ha desplegado en el proyecto Firebase real ni se han ejecutado las reglas con Firebase Emulator Suite.
- No se ha realizado una inferencia real con Cloudflare Workers AI.
- No se han probado dos cuentas reales de extremo a extremo ni el flujo completo de correo/invitación en Safari iOS.
- La cuota Workers AI Free vigente es limitada y compartida por la cuenta; al agotarse, Fito IA debe fallar al modo local. No se debe activar facturación.
- Firestore no tiene cifrado de extremo a extremo en esta versión. El rol administrador de NIÚMI no puede leer datos ajenos, pero el propietario/editor del proyecto Firebase puede cambiar reglas o consultar datos desde la consola.
- Sin bóveda local cifrada, los datos locales dependen de la seguridad del dispositivo. La bóveda local pausa la sincronización en nube.

Para completar el despliegue, sigue `DEPLOYMENT.md`; para los límites y pruebas de Fito, revisa `fito-worker/README.md` y `firebase/RULES-TEST-MATRIX.md`.


## Corrección candidata 3.0.1

- Corrige el solapamiento entre reglas generales de datos privados y consentimiento de Fito.
- Conserva las rutas Firestore actuales y permite solo las colecciones documentadas.
- Acepta Workers `niumi-fito` y `niumi-fito` con sufijo numérico.
- Actualiza pruebas de normalización, integridad y configuración Firebase.
- La validación de reglas en Firebase Emulator y las pruebas reales de despliegue siguen pendientes.
