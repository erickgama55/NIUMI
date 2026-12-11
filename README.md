# NIÚMI 1.3 — Tu nuevo yo

Actualización integral sobre la versión 1.3.1. Proyecto web estático para Cloudflare Workers Static Assets, con almacenamiento local IndexedDB y conexión Firebase Authentication / Cloud Firestore.

## Estructura

- `public/index.html` — interfaz principal.
- `public/styles.css` — estilos adaptables.
- `public/app.js` — módulos, IndexedDB, Firebase y lógica de sincronización.
- `public/manifest.json` — configuración PWA.
- `public/sw.js` — caché de recursos (shell v1.3).
- `public/assets/niumi-icon.svg` — icono.
- `wrangler.jsonc` — configuración Cloudflare.

## Novedades 1.3

- Sincronización de preferencias y perfil mediante `users/{uid}/preferences`.
- Sincronización inicial de preferencias al iniciar sesión y escucha de cambios remotos.
- Registro de dispositivos/navegadores en `users/{uid}/devices`.
- Panel de dispositivos vinculados (no representa una integración con Apple Health o sensores).
- Bitácora de Fito con almacenamiento local/nube y respuestas locales basadas en reglas; no es IA generativa.
- Biblioteca personal de fuentes científicas con URL/DOI, año, tipo de evidencia y limitaciones.
- Campos de nutrientes totales en recetas para mostrar estimaciones por porción.
- Preferencias de interfaz guardadas y enviadas a la nube cuando hay sesión.
- Versión de caché PWA actualizada.

## Firebase requerido

Proyecto configurado en el código: `niumioax`.

Habilitar Email/Password en Firebase Authentication. En Authentication → Settings → Authorized domains, incluir el dominio real de Cloudflare que sirve la app. Firestore debe estar en modo de producción.

Las reglas deben limitar cada subcolección al UID autenticado. Rutas utilizadas:

- `users/{uid}/records/{recordId}`
- `users/{uid}/preferences/{preferenceKey}`
- `users/{uid}/devices/{deviceId}`

Reglas de referencia (mantener el resto cerrado):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

## Publicación

Reemplazar la carpeta `public` completa en GitHub y actualizar este README. Conservar `wrangler.jsonc` y `.gitignore` salvo que se haya modificado deliberadamente. Hacer commit en `main` y esperar el despliegue automático de Cloudflare Workers Builds.

## Límites y seguridad

- No hay cifrado extremo a extremo ni cifrado adicional de IndexedDB.
- Las reglas por UID no son un sistema de permisos familiares ni profesionales.
- La bitácora de Fito usa respuestas locales simples; no se conecta a un modelo de IA ni verifica fuentes científicas.
- El registro de dispositivos no permite revocar sesiones remotamente ni detectar todos los dispositivos físicos.
- La sincronización de preferencias y registros requiere conexión para subir cambios. La política de conflictos es básica y utiliza marcas de tiempo; no es una sincronización CRDT ni garantiza resolución perfecta de ediciones simultáneas.
- No introducir datos clínicos altamente sensibles hasta completar auditoría de seguridad y pruebas de recuperación.
- Mantener Firebase en Spark; no activar facturación ni Blaze sin autorización expresa.

## Validaciones realizadas

- `node --check public/app.js`
- `python -m json.tool public/manifest.json`

Estas comprobaciones no sustituyen pruebas reales en Safari, Cloudflare y dos dispositivos.


## Corrección 1.3.1
La interfaz y navegación se inicializan antes de cargar Firebase. Si el CDN no está disponible, NIÚMI permanece operativa en modo local y muestra el estado de nube como no disponible.


### NIÚMI 1.3.2 — Ajuste visual de accesos rápidos
- Iconos de Agua y Ánimo sustituidos por SVG lineales monocromáticos, en el mismo tono dorado y tamaño que el resto de accesos.
- Caché PWA incrementada para aplicar el cambio.
