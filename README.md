# NIÚMI 2.1 — Estabilidad de respaldos

## Cambios de esta entrega
- Panel de privacidad con estados explícitos de funciones implementadas y pendientes.
- Exportación de respaldo completo: registros y todas las preferencias IndexedDB.
- Borrado local de registros y preferencias, con confirmación y aviso de que no borra Firestore.
- Cierre de sesión de Firebase en el dispositivo actual, sin prometer revocación de otras sesiones.
- Caché PWA versionada como `niumi-shell-v2.1`.

## Límites importantes
- Los datos de IndexedDB no tienen cifrado adicional implementado por NIÚMI.
- No hay cifrado extremo a extremo, roles familiares/profesionales ni borrado remoto de Firestore en esta versión.
- El borrado local no elimina copias en la nube. La eliminación remota debe hacerse de forma administrativa y verificable en Firebase.
- La sincronización existente no equivale a un sistema completo de resolución de conflictos ni a una auditoría de seguridad.
- Fito sigue siendo local y basado en reglas; no es un sistema de IA generativa ni un profesional sanitario.

## Publicación
1. Descomprime este ZIP.
2. Sustituye la carpeta `public` completa en el repositorio `erickgama55/NIUMI`.
3. Sustituye `README.md`. Conserva `.gitignore` y `wrangler.jsonc`.
4. Sube los cambios a `main` y espera el despliegue de Cloudflare.
5. En Safari, cierra la pestaña anterior y vuelve a abrir la PWA. Si aún ves la versión previa, elimina la app de pantalla de inicio y vuelve a abrir la URL para renovar la caché.

## Lista de comprobación antes de usar con datos reales
- Crear cuenta de prueba y comprobar inicio/cierre de sesión.
- Crear registros offline y comprobar su comportamiento al recuperar conexión.
- Probar en dos dispositivos con datos de prueba, nunca clínicos sensibles.
- Exportar un respaldo y verificar que abre como JSON válido.
- Probar borrado local y confirmar que la nube no se interpreta como borrada.
- Revisar reglas Firestore, dominios autorizados y restricciones de la API key.

Esta entrega es un cierre funcional del prototipo, no una certificación ni auditoría de seguridad clínica.


## Cambios de estabilidad 2.1
- La restauración acepta el formato de preferencias del respaldo completo (arreglo de objetos) y el formato anterior (objeto).
- Valida registros, preferencias, claves duplicadas y tamaño del archivo antes de escribir.
- La restauración escribe registros y preferencias en una sola transacción IndexedDB.
- Los respaldos identifican el esquema con `schemaVersion: 2`.
- Metadatos de dispositivo actualizados a la versión 2.1.
- La caché PWA cambia a `niumi-shell-v2.1` para evitar conservar archivos antiguos.

## Alcance y límites
Esta actualización corrige la incompatibilidad de restauración detectada en 2.0. No convierte la sincronización actual en un sistema completo de resolución de conflictos ni garantiza sincronización continua ante cualquier desconexión. Antes de usar datos importantes, prueba exportación y restauración con datos de prueba y conserva una copia del respaldo original.
