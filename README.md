# NIÚMI 2.2 — Sincronización y continuidad de datos

**Tu nuevo yo** · Aplicación personal de bienestar · Arquitectura gratuita

## Qué incluye esta entrega

### 1. Cola local de operaciones (outbox)
- Nueva tienda IndexedDB `outbox` y actualización de esquema local a versión 2.
- Cada alta, edición o cambio de preferencias se guarda localmente junto con su operación pendiente, dentro de una misma transacción IndexedDB.
- Las eliminaciones también se registran en la cola; cerrar la pestaña o perder conexión no elimina la operación pendiente.
- Las operaciones se procesan en orden y se retiran de la cola solo después de completarse en Firestore.
- Si una operación falla, permanece local para reintentarla.

### 2. Sincronización entre dispositivos
- Reconciliación inicial de registros y preferencias.
- Escucha de cambios remotos mientras la sesión está activa.
- Reintento al recuperar conexión y al volver a la pestaña.
- Indicador de pendientes y botón **Sincronizar ahora**.
- Registro de versión 2.2 en el inventario de dispositivos.
- Protección contra mezclar datos locales de dos cuentas distintas en el mismo perfil de navegador: la sincronización se bloquea si detecta que el perfil está asociado a otra cuenta.

### 3. Conflictos y eliminaciones
- Regla explícita de última modificación: se compara `updatedAt`; en empate se conserva la versión de la nube.
- Las eliminaciones se representan como tombstones (`_deleted`) en Firestore, para que un dispositivo que estuvo desconectado no vuelva a subir el registro eliminado.
- Se conserva compatibilidad de migración con la preferencia `pendingDeletes` de versiones anteriores.
- La cola usa una clave por registro/preferencia, de modo que una operación más reciente sustituye la pendiente anterior del mismo elemento.

### 4. Respaldo y restauración
- La restauración de registros y preferencias también crea operaciones pendientes para sincronizarlas cuando corresponda.
- Se excluyen del respaldo las claves internas del dispositivo y de la cola de eliminaciones.
- La restauración mantiene validación y transacción local conjunta.

### 5. Pruebas
- Módulo independiente `sync-core.mjs` para comparación de marcas de tiempo y creación de tombstones.
- Pruebas automatizadas con Node.js para fechas inválidas, precedencia de conflictos y validación de eliminaciones.

## Límites importantes

- La resolución de conflictos es **última modificación gana**, no fusión campo por campo. Depende de la hora de los dispositivos; si sus relojes están desajustados, puede elegirse una versión inesperada.
- El almacenamiento local de esta versión sigue siendo un perfil de navegador. No uses varias cuentas personales en el mismo perfil: si NIÚMI detecta un cambio de cuenta, bloqueará la sincronización para evitar mezclar datos. La separación local completa por usuario queda pendiente.
- Los tombstones se conservan en Firestore para proteger la eliminación en dispositivos que vuelvan a conectarse. No hay todavía un proceso seguro de compactación/limpieza de tombstones.
- Las pruebas automatizadas cubren las funciones puras de comparación; no sustituyen pruebas reales de Firebase, Safari/iOS, modo avión, dos dispositivos ni reglas de Firestore.
- El modo sin conexión guarda los cambios localmente. La autenticación inicial y la primera conexión a Firebase siguen requiriendo internet.
- No hay cifrado adicional de IndexedDB, cifrado de extremo a extremo, roles familiares/profesionales, revocación remota de dispositivos ni eliminación remota de cuenta.
- Fito sigue siendo un asistente local basado en reglas; no es IA generativa ni consulta fuentes científicas en tiempo real.
- Los módulos de salud son registros personales, no diagnóstico ni soporte de decisión clínica.

## Requisitos y servicios

- Navegador moderno con IndexedDB y módulos JavaScript.
- Firebase Authentication (correo/contraseña) y Cloud Firestore en el proyecto ya configurado.
- Hosting estático compatible con Cloudflare Workers/Pages y Wrangler.
- No se agregan APIs de pago, suscripciones, servicios externos de IA ni activación de facturación.

## Publicación desde GitHub

1. Descomprime el ZIP.
2. En `erickgama55/NIUMI`, sustituye la carpeta `public` completa por la nueva.
3. Sustituye `README.md`.
4. Conserva tu `.gitignore` y `wrangler.jsonc` actuales.
5. Sube los cambios a la rama `main`; Cloudflare debe desplegar el commit automáticamente.
6. Abre la aplicación y confirma que carga la versión nueva. Si el iPhone/iPad conserva archivos antiguos, cierra la pestaña instalada, vuelve a abrirla y espera a que el Service Worker actualice la caché.

## Prueba manual recomendada antes de usar datos importantes

1. Inicia sesión en el primer dispositivo y crea un registro de prueba.
2. Comprueba que el indicador termina en **Sincronizado**.
3. Abre NIÚMI en un segundo dispositivo con la misma cuenta y confirma que aparece el registro.
4. Activa modo avión en el primer dispositivo, crea y edita un registro, y confirma que aparece el contador de pendientes.
5. Desactiva modo avión y usa **Sincronizar ahora**. Confirma que el segundo dispositivo recibe los cambios.
6. Elimina un registro en un dispositivo y confirma que desaparece del otro después de sincronizar.
7. Exporta un respaldo, importa el JSON en un perfil de prueba y comprueba que registros y preferencias se recuperan.

**No uses todavía datos clínicos sensibles como única copia.** Conserva respaldos independientes.
