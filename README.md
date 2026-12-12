# NIÚMI 2.3 — Privacidad y control de datos

**Tu nuevo yo** · Aplicación personal de bienestar · Arquitectura gratuita

## Qué incluye esta entrega

### 1. Respaldos cifrados con contraseña
- Exportación de un respaldo protegido con AES-256-GCM.
- Derivación de clave con PBKDF2-SHA-256 y 310,000 iteraciones.
- Salt aleatorio de 16 bytes e IV aleatorio de 12 bytes para cada respaldo.
- La contraseña debe tener al menos 12 caracteres y se solicita dos veces al exportar.
- La restauración acepta el respaldo cifrado desde el mismo control de importación JSON.
- Si la contraseña es incorrecta o el archivo fue alterado, la autenticación criptográfica falla y no se importa el contenido.
- La contraseña no se guarda ni puede recuperarse desde NIÚMI. Consérvala en un lugar seguro y separado del archivo.

**Importante:** este cifrado protege el archivo exportado. No cifra IndexedDB, Firestore, ni los datos que se muestran en pantalla. No es cifrado de extremo a extremo.

### 2. Verificación de correo
- La sección Privacidad muestra si Firebase Authentication reporta el correo como verificado.
- Permite solicitar el correo de verificación desde Firebase.
- La verificación es informativa; no se bloquea el acceso a la aplicación ni se afirma que sustituya autenticación multifactor.

### 3. Inventario de dispositivos
- Muestra los registros de navegadores que han iniciado sesión en la cuenta.
- Permite quitar registros antiguos del inventario.
- No elimina ni revoca la sesión Firebase del dispositivo remoto. Esa capacidad requiere una función administrativa segura en servidor y queda pendiente.

### 4. Privacidad transparente
- El panel distingue expresamente el respaldo cifrado de la protección del almacenamiento local.
- Expone como pendientes el cifrado de IndexedDB, el cifrado de extremo a extremo, la revocación remota de sesiones y los roles familiares/profesionales.
- Conserva la exportación normal, la restauración y el borrado local existentes.

### 5. Pruebas automatizadas
- `tests-backup-crypto.test.mjs`: cifrado/descifrado, rechazo de contraseña incorrecta, detección de archivo alterado y rechazo de contraseñas cortas.
- `tests-sync-core.test.mjs`: pruebas del módulo de sincronización incorporado en la versión 2.2.

## Límites que siguen pendientes

- IndexedDB sigue sin cifrado adicional. Los datos locales quedan accesibles a quien pueda usar el mismo perfil desbloqueado del navegador/dispositivo.
- Firestore no tiene cifrado de extremo a extremo implementado por NIÚMI.
- No existe revocación remota real de sesiones o tokens. Quitar un dispositivo solo elimina su ficha del inventario.
- No se implementan todavía roles ni permisos familiares/profesionales.
- No se incluye borrado remoto total de la cuenta. Se evita ofrecer un botón de eliminación incompleto que pudiera dejar datos locales u operaciones pendientes capaces de volver a sincronizarse.
- No hay auditoría externa de seguridad, certificación clínica ni evaluación legal de privacidad.
- Fito continúa basado en reglas locales; no es IA generativa ni consulta fuentes científicas en tiempo real.
- Las pruebas automatizadas no sustituyen pruebas reales en Safari/iOS, Firebase y dos dispositivos.

## Requisitos y servicios

- Navegador moderno con IndexedDB, Web Crypto y módulos JavaScript.
- HTTPS para usar Web Crypto y Service Worker en el entorno publicado.
- Firebase Authentication (correo/contraseña) y Cloud Firestore del proyecto ya configurado.
- Hosting estático compatible con Cloudflare y Wrangler.
- No se agregan APIs de pago, suscripciones, servicios externos de IA ni activación de facturación.

## Publicación desde GitHub

1. Descomprime el ZIP.
2. En `erickgama55/NIUMI`, sustituye la carpeta `public` completa por la nueva.
3. Sustituye `README.md`.
4. Conserva tu `.gitignore` y `wrangler.jsonc` actuales.
5. Sube los cambios a la rama `main`; Cloudflare debe desplegar el commit automáticamente.
6. Confirma que `public/backup-crypto.mjs` quede junto a `app.js` y `sync-core.mjs`. El Service Worker ya incluye el módulo nuevo en su caché.
7. Si el iPhone/iPad conserva archivos antiguos, cierra la pestaña instalada, vuelve a abrirla y espera la actualización del Service Worker.

## Ejecutar pruebas locales

Desde la carpeta raíz del proyecto, con Node.js:

```bash
node --test tests-sync-core.test.mjs tests-backup-crypto.test.mjs
node --check public/app.js
node --check public/sw.js
node --check public/backup-crypto.mjs
```

## Comprobaciones manuales recomendadas

1. En Privacidad, exporta un respaldo cifrado con una contraseña de 12 caracteres o más.
2. Restaura ese archivo en un perfil de prueba y confirma que recupera registros y preferencias.
3. Intenta restaurarlo con una contraseña incorrecta y confirma que no importa nada.
4. Altera una copia del archivo y confirma que la restauración falla.
5. Solicita el correo de verificación y comprueba su recepción.
6. En Dispositivos, quita una ficha antigua y confirma que desaparece del inventario. Recuerda que esto no revoca la sesión del otro dispositivo.
7. Comprueba que la exportación JSON normal y el borrado local siguen funcionando.

**No uses todavía datos clínicos sensibles como única copia.** Conserva respaldos independientes. El respaldo cifrado depende de que recuerdes la contraseña.
