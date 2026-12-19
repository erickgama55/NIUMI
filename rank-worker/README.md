# NIÚMI RANK Worker — puntuación y clasificaciones con coste cero

No usa IA, service accounts, Firebase Admin SDK ni APIs de pago. Verifica el ID token Firebase, comprueba membresía activa y lee exclusivamente los registros del perfil autenticado mediante el mismo token del usuario.

## Componentes
- Cloudflare Worker Free.
- Un namespace Cloudflare Workers KV enlazado como RANK_SCORES.
- Variables FIREBASE_PROJECT_ID=niumioax y ALLOWED_ORIGINS con el origen HTTPS exacto de NIÚMI.
- No requiere facturación ni Workers Paid.

## Endpoints
- GET /: estado del servicio.
- POST / con {"action":"rank-refresh","profileId":"owner"}: recalcula XP del perfil autenticado y actualiza su entrada KV. Requiere alias RANK registrado y membresía activa. Si existe un cálculo reciente, reutiliza KV durante 5 minutos.
- POST / con {"action":"rank-invalidate","profileId":"owner"}: invalida la puntuación KV del perfil autenticado. NIÚMI lo invoca después de sincronizar correctamente cambios de registros; el siguiente refresco vuelve a calcular desde Firestore.
- POST / con {"action":"rank-leaderboards"}: devuelve tablas global, semanal y de temporada, solo con alias y puntuaciones.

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
- El cliente no envía puntuaciones. El Worker las calcula desde registros Firestore con el mismo profileId, límites por tipo y un máximo diario de 60 XP. Ignora fechas futuras y duplicados de ID. La consulta pagina de forma determinista por nombre de documento, en bloques de 1,000 y hasta 5 páginas (5,000 registros). Si la quinta página está completa, rechaza la actualización en lugar de guardar una puntuación parcial; el límite conservador evita lecturas ilimitadas. El Worker aplica una ventana de reutilización de 5 minutos por perfil: consulta primero la identidad privada y KV, y si la puntuación es reciente devuelve el resultado almacenado sin consultar la colección records. Al vencer la ventana vuelve a calcular desde Firestore. La ventana es best-effort debido a la consistencia eventual de KV y no constituye un bloqueo distribuido; dos solicitudes concurrentes pueden recalcular. Cuando NIÚMI termina de sincronizar operaciones de registros del perfil, solicita la invalidación autenticada de su entrada KV. También invalida las puntuaciones afectadas cuando recibe cambios remotos de Firestore, agrupándolos por perfil; en eliminaciones físicas recupera el profileId del registro local antes de borrarlo. La aplicación local de registros y eliminaciones remotas comprueba la bandeja de salida y el registro local dentro de una misma transacción IndexedDB, para no sobrescribir una edición local que ya esté pendiente de sincronización. Las decisiones de precedencia (edición local pendiente, fecha remota más reciente, empate y tombstone) se concentran en un módulo independiente con pruebas automatizadas. La interfaz impide solicitar un recálculo propio mientras hay una sincronización activa o registros pendientes en la bandeja de salida, para no calcular sobre una colección remota que aún no incluye los cambios locales. Las invalidaciones son best-effort: si fallan o el Worker no está configurado, la sincronización continúa y la caché caduca por sí sola en 5 minutos.
- Los registros son autodeclarados. El servidor impide inyectar XP arbitrario en la petición, pero no puede probar que una actividad autodeclarada ocurrió realmente. RANK no es competición clínica ni premia cambios de peso.
- La clasificación se refresca cuando cada participante solicita actualización; puede quedar temporalmente desactualizada si alguien no abre RANK. Cada fila muestra la fecha y hora de la última actualización para que la antigüedad de la puntuación sea visible.
- KV tiene cuotas gratuitas y consistencia eventual. El Worker limita cada UID a 12 solicitudes/minuto por instancia; este límite en memoria no es un control global distribuido y puede variar entre instancias. El directorio de clasificaciones se pagina en bloques de hasta 1,000 entradas y máximo 5 páginas; si existen más de 5,000 participantes, el endpoint devuelve error en vez de presentar rankings y metas comunitarias incompletos. Si se agotan cuotas gratuitas, el endpoint puede fallar; no se habilita facturación automáticamente.
- La entrada de puntuación caduca tras 90 días sin actualización. Los alias públicos de Firestore se gestionan por separado.
- Esta entrega no despliega el Worker ni crea namespace KV. Se requiere configuración manual antes de que los endpoints estén disponibles.
