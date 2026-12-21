# NIÚMI RANK Worker — puntuación y clasificaciones con coste cero

No usa IA, service accounts, Firebase Admin SDK ni APIs de pago. Verifica el ID token Firebase, comprueba membresía activa y lee exclusivamente los registros del perfil autenticado mediante el mismo token del usuario.

## Componentes
- Cloudflare Worker Free.
- Un namespace Cloudflare Workers KV enlazado como RANK_SCORES.
- Variables FIREBASE_PROJECT_ID=niumioax y ALLOWED_ORIGINS con el origen HTTPS exacto de NIÚMI.
- No requiere facturación ni Workers Paid.

## Endpoints
- GET /: estado del servicio.
- POST / con {"action":"rank-refresh","profileId":"owner"}: recalcula XP del perfil autenticado y actualiza su entrada KV. Requiere alias RANK registrado y membresía activa.
- POST / con {"action":"rank-leaderboards"}: devuelve tablas global, semanal y de temporada, solo con alias, puntuaciones y fecha de última actualización de cada fila. Las tablas semanal y de temporada solo incluyen entradas del periodo vigente (weekId/seasonId actuales).
- POST / con {"action":"rank-invalidate","profileId":"owner"}: borra la entrada KV en caché del perfil autenticado. El cliente lo llama tras sincronizar cambios de registros (incluidos borrados legacy de pendingDeletes) y cuando un snapshot remoto aplica cambios.

Todas las peticiones POST requieren Authorization: Bearer <Firebase ID token>, correo verificado y origen autorizado.

## Configuración
1. En Cloudflare Workers crea un Worker separado llamado niumi-rank.
2. Crea un namespace KV en Workers & Pages → KV, por ejemplo NIUMI_RANK_SCORES.
3. En Settings → Bindings, enlázalo con variable RANK_SCORES.
4. Añade FIREBASE_PROJECT_ID y ALLOWED_ORIGINS como variables de texto.
5. Publica worker.js en ese Worker.
6. Comprueba el GET de estado. No configures tarjeta ni habilites facturación.

## Privacidad y límites
- El Worker no recibe nombre real, correo, peso, diagnósticos ni perfil clínico.
- Firebase autoriza las lecturas del propio usuario; no hay credenciales administrativas ni lectura cruzada entre usuarios.
- KV guarda alias, clave de alias, XP global/semanal/temporada, rango y fecha. La clave interna usa un token opaco del perfil; no se devuelve al cliente.
- El cliente no envía puntuaciones. El Worker las calcula desde registros Firestore con el mismo profileId y límites diarios del motor local.
- Los registros son autodeclarados. El servidor impide inyectar XP arbitrario en la petición, pero no puede probar que una actividad autodeclarada ocurrió realmente. RANK no es competición clínica ni premia cambios de peso.
- La clasificación se refresca cuando cada participante solicita actualización; puede quedar temporalmente desactualizada si alguien no abre RANK. Cada fila muestra su fecha de última actualización para que eso sea visible.
- El recálculo lee los registros del perfil en Firestore paginando por nombre de documento, en páginas de 1,000 y un máximo de 5 páginas (5,000 registros). Si se supera el límite, rechaza el recálculo en vez de persistir una puntuación parcial. Los registros malformados o con fecha futura (más de 5 minutos de tolerancia) se ignoran.
- La puntuación calculada se reutiliza desde KV durante 5 minutos por perfil (con validación de la entrada y del periodo vigente), sin releer Firestore; la respuesta indica cached y los segundos restantes de enfriamiento. El cliente no recalcula si hay una sincronización activa, registros pendientes en el outbox o no hay conexión.
- Si el directorio KV supera 5,000 entradas, rank-leaderboards rechaza la lectura en vez de devolver una clasificación truncada como si fuera completa. Las entradas KV malformadas se descartan al construir las tablas.
- KV tiene cuotas gratuitas y consistencia eventual. El Worker limita cada UID a 12 solicitudes/minuto por instancia. Si se agotan cuotas gratuitas, el endpoint puede fallar; no se habilita facturación automáticamente.
- La entrada de puntuación caduca tras 90 días sin actualización. Los alias públicos de Firestore se gestionan por separado.
- Esta entrega no despliega el Worker ni crea namespace KV. Se requiere configuración manual antes de que los endpoints estén disponibles.
