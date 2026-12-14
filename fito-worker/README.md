# NIÚMI Fito Worker 3.0.0 — despliegue protegido

## Requisitos
- Cloudflare Worker independiente (no reemplaza el Worker que sirve NIÚMI).
- Binding **Workers AI** con variable `AI`.
- Proyecto Firebase Authentication existente: `niumioax`.
- Variable de entorno `FIREBASE_PROJECT_ID` = `niumioax`.
- Variable `ALLOWED_ORIGINS` = origen HTTPS exacto donde se publica NIÚMI, sin ruta. Ejemplo: `https://tu-dominio.example`. Para varios orígenes, sepáralos por coma.

## Pasos
1. En Cloudflare abre el Worker `niumi-fito`.
2. Reemplaza su código por `worker.js`.
3. En **Settings → Bindings**, conserva/agrega Workers AI con el nombre `AI`.
4. En **Settings → Variables and Secrets**, agrega `FIREBASE_PROJECT_ID` y `ALLOWED_ORIGINS` como variables de texto.
5. Despliega.
6. Abre la URL del Worker. El GET debe devolver `status: ready` y `authentication: verified-firebase-id-token-and-active-membership-required`.
7. En NIÚMI, inicia sesión con Firebase, abre Fito y pega la URL exacta `https://niumi-fito.<tu-subdominio>.workers.dev/`. La app rechaza otros dominios y dominios personalizados en esta versión. Guarda, acepta el aviso de transferencia de datos y usa **Probar conexión**.

## Confianza del endpoint

La URL del Worker se introduce manualmente en cada instalación. Antes de guardarla, comprueba que el subdominio corresponde a tu propia cuenta de Cloudflare: el navegador envía a ese servidor un ID token de Firebase (credencial temporal tipo bearer), además de la pregunta. La forma `niumi-fito.<subdominio>.workers.dev` es una validación de formato, no una prueba criptográfica de propiedad del dominio. Nunca pegues la URL de un Worker de terceros.

## Seguridad incorporada
- Cada POST exige un Firebase Authentication ID token firmado y correo verificado; se valida firma RS256, `aud`, `iss`, expiración, `iat`, `auth_time`, `email_verified` y `sub`.
- El origen se limita mediante `ALLOWED_ORIGINS`.
- Límite básico de 20 solicitudes/minuto por UID y por instancia activa del Worker.
- Se limita el tamaño de entrada y se evita guardar consultas en caché.
- GET de estado no envía datos personales; POST sin token válido se rechaza.

## Límites importantes
- El limitador en memoria es best-effort por instancia; no equivale a un límite global o persistente. Workers Free también limita cada invocación a 10 ms de CPU y 100,000 solicitudes diarias; el Worker mantiene la consulta Firestore acotada a 100 documentos recientes para reducir el costo de CPU.
- Además de validar el token Firebase, el Worker consulta la membresía activa del UID en `groups/niumioax-main/members/{uid}` mediante Firestore REST y el mismo token. Las reglas deben permitir al usuario leer su propio documento de membresía.
- La app envía únicamente la pregunta. El consentimiento se guarda en `users/{uid}/consents/fitoIA`, se vincula a la cuenta que lo aceptó y se comprueba antes de leer datos privados. No se transfiere con los respaldos. El Worker exige `users/{uid}/consents/fitoIA.enabled == true` y recupera perfil, preferencias, memoria, hasta 16 mensajes recientes y hasta 80 registros desde `users/{uid}` usando el mismo ID token y las Firestore Rules; no confía en memoria, historial o registros enviados por el cliente. La conexión requiere consentimiento explícito.
- El modelo configurado es `@cf/google/gemma-4-26b-a4b-it`, actualmente disponible en Workers AI Free. El plan Workers Free incluye 10,000 Neurons diarios compartidos por toda la cuenta de Cloudflare; al agotarlos, Workers AI rechaza nuevas inferencias y NIÚMI debe volver al modo local. No actives facturación, AI Gateway credits ni Workers Paid. Consulta [modelos](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/) y [precios/cuotas](https://developers.cloudflare.com/workers-ai/platform/pricing/) antes de desplegar.
- No pegues secretos de servidor en el frontend. El Worker rechaza `ALLOWED_ORIGINS=*` incluso si se configura por error.
