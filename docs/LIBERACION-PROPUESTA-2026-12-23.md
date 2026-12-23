# NIÚMI — Paso 7: propuesta de liberación (para aprobación de Erick)

**Fecha:** 23 de diciembre de 2026 · **Estado: PROPUESTA. Nada publicado, fusionado, desplegado ni etiquetado.**
**Repo:** `erickgama55/NIUMI` · **Base actual de `main`:** `4aaa2806745f054a0173b8448b47b85124cce425` (merge del #239)

## Restricciones (vigentes en toda la propuesta)

- **Cero pesos:** sin facturación, sin servicios ni API de pago, jamás activar billing.
- **Sincronización de producción APAGADA** (`appIntegrationEnabled: false`, `productionSyncActivated: false`). Liberar no la enciende.
- **No fusionar críticos sin revisión de Erick** (#241, #238, #234 son borradores y siguen así).
- Sin crear tag ni release hasta que Erick lo apruebe expresamente.

## Estado verificado en GitHub (23 dic 2026, ~14:57 CST)

Todos los checks están **verdes** (`test` + `Workers Builds: niumi-app`; #234 además `rank-alias-privacy`), todos sobre base `main` `4aaa280`, todos `mergeable_state: clean`:

| PR | Estado | Checks | Alcance |
|---|---|---|---|
| [#240](https://github.com/erickgama55/NIUMI/pull/240) `fix/ux-auditoria-paso4` (`96f89a3`) | Abierto, no borrador | ✅ 2/2 | Paso 4 UX: historial atrás, foco, offline SW, barra móvil, contraste |
| [#242](https://github.com/erickgama55/NIUMI/pull/242) `fix/auditoria-integral-paso3-aceptacion-paso6` (`c4b5375`) | Abierto, no borrador | ✅ 2/2 | Pasos 3+6: datos (dedupe/alergia corregidas) y aceptación simulada |
| [#241](https://github.com/erickgama55/NIUMI/pull/241) `fix/pasos1-2-e2ee-sync-isolation` (`bc6f754`) | **Borrador** | ✅ 2/2 | Pasos 1-2 E2EE/sync: preferencia de otro perfil vía inbox corregida (alta) |
| [#238](https://github.com/erickgama55/NIUMI/pull/238) `feat/family-vault-restore-epoch-v4` (`683c6c2`) | **Borrador, intacto** | ✅ 2/2 | Épocas de restauración (cerco de dispositivo viejo) |
| [#234](https://github.com/erickgama55/NIUMI/pull/234) `feat/firestore-epoch-rules-v2-emulator` (`ae3921d`) | **Borrador, intacto** | ✅ 3/3 | Reglas Firestore época v2 (solo emulador; no desplegar) |

**Paso 5:** detenido por revisión de riesgo de clon; **necesita confirmación directa de Erick**. Sin PR. No forma parte de esta liberación salvo que Erick decida lo contrario.

## Versión sugerida: NIÚMI 3.4.0

Versionado actual del repo (verificado): la interfaz dice «Versión 3.3 · evolución integral» (meta `3.3.0`), la caché PWA de `main` es `niumi-shell-v3.3.48-integral-auditoria-paso4`, `RELEASE-NOTES-3.0.md` quedó en 3.2.5 y no hay `package.json`. El `?v=3.5.0` del icono es solo rompe-caché del asset, no versión del producto.

- **Propuesta: 3.4.0** («evolución integral — auditorías»), caché única `niumi-shell-v3.4.0-integral-liberacion`. Salto menor justificado: es el conjunto de auditorías de datos + UX + aceptación, no un parche suelto.
- Además **evita la colisión ya existente**: #240 y #242 reclaman ambos `v3.3.49` (con sufijos distintos) y #238 reclama `v3.3.50`. Con 3.4.0 nadie pisa a nadie y #238 conserva su número si algún día se fusiona.
- Alternativa conservadora si Erick prefiere continuidad de parche: **3.3.51** (el primer número libre tras el 3.3.50 de #238). No usar 3.3.49 ni 3.3.50 para la liberación.
- Al liberar habría que actualizar en el mismo PR final: meta y pie de versión en `index.html`, nombre de caché en `sw.js`, aserción en `tests/visual-system.mjs` y una entrada nueva en las notas de versión. **Nada de esto está hecho todavía.**

## Alcance

### Estable (candidato a liberar, tras revisión de Erick)
- `main` actual con #239 (seguridad/recuperación paso 5 ya fusionado).
- **#242** — integridad de datos: contaminación entre perfiles por deduplicación y alergia como texto corregidas, duplicados de sync sin inflar totales, peso corporal con criterio único, inventario/recetas/menú/agenda validados; aceptación paso 6 con perfiles ficticios.
- **#240** — UX: botón/gesto atrás vuelve al módulo anterior (no sale de la app), foco al navegar, offline honesto del service worker, barra móvil legible y contraste AA, contenido no tapado, metas PWA iOS.

### Condicional (solo con revisión expresa de Erick)
- **#241** — endurecimiento E2EE/inbox (aislamiento entre perfiles). No activa sincronización: el motor sigue sin importarse en producción. Se puede fusionar como código dormido endurecido **o** dejarlo fuera; la liberación es válida sin él porque la sync sigue apagada. No fusionarlo sin que Erick lo revise: toca bóveda.

### Experimental / fuera de esta liberación
- **#238 épocas** y **#234 reglas Firestore v2**: borradores intactos. El cerco contra dispositivo viejo depende de #238; sin él, esa garantía no existe — otra razón para mantener la sync de producción apagada. Orden futuro si Erick lo decide: #238 primero, #234 después, y despliegue de reglas solo con su sí explícito.
- **Sincronización familiar en producción:** apagada.
- **Paso 5 (riesgo de clon):** detenido, esperando confirmación directa de Erick.

## Notas de liberación (borrador de texto)

> **NIÚMI 3.4.0 — Auditorías de datos y experiencia**
> - Tus datos ya no se mezclan entre perfiles: un registro con el mismo id en otro perfil ya no borra el tuyo, y las alergias bloquean igual vengan como lista o como texto.
> - Los totales ya no se inflan con duplicados: entrenamiento, recuperación, agua y sesiones cuentan una vez.
> - El peso corporal se lee igual en Inicio, progreso y tendencias (y «peso muerto» ya no cuenta como tu peso).
> - El botón o gesto atrás vuelve al módulo anterior en vez de cerrar la app.
> - Sin conexión, la app abre con lo precacheado y responde con honestidad lo que no tiene, en vez de servir HTML donde no va.
> - Barra móvil más legible y contraste AA en tema claro y oscuro; el último contenido ya no queda tapado.
> - La sincronización familiar sigue apagada en producción; esta versión no la activa.

## Checklist pre-liberación

1. [ ] **Erick decide el paso 5** (riesgo de clon): entra, queda fuera o se descarta. Sin su confirmación directa no se toca.
2. [ ] **Erick decide si #241 entra** (tras revisarlo) o queda fuera como borrador.
3. [ ] **Orden de fusión sugerido:** primero **#242** (datos), después **#240** (UX), y **#241** al final si entra (no comparte archivos con #240/#242). Cada fusión solo con el sí de Erick para ese PR.
4. [ ] **Conflicto de caché #240 ↔ #242 (seguro que aparece):** ambos tocan `sw.js` y `tests/visual-system.mjs` y ambos nombran la caché `v3.3.49` con sufijos distintos. Al fusionar el segundo hay que: conservar la lógica offline de #240 **y** el precache de `body-weight.mjs` de #242 (unión de precaches), dejar **un solo** nombre de caché final (`niumi-shell-v3.4.0-integral-liberacion`) y actualizar la aserción de `tests/visual-system.mjs`. Verificar que el precache cubre todo el grafo de imports.
5. [ ] PR final de versión (3.4.0 en `index.html`, caché, notas) — borrador para revisión, sin fusionar hasta el sí.
6. [ ] Checks verdes en cada paso (`test` + `Workers Builds`), sin excepciones.
7. [ ] **iPhone real:** lista de validación de 17 pasos (`workspace/proactivity/niumi-validacion-2026-12-23.md`) sobre la versión candidata, incluyendo atrás/offline/contraste de #240.
8. [ ] **Android real:** gesto atrás entre módulos (no salir de la app), instalación PWA, offline, barra inferior y safe-area.
9. [ ] **Iconos Android PNG 192/512: pendiente.** Hoy el manifest solo trae PNG 180×180 + SVG maskable; para instalabilidad Android completa faltan 192 y 512 PNG. Ojo: por el conector de GitHub solo se escriben archivos de texto, así que esos PNG necesitarían otra ruta (subida de Erick desde el teléfono o ruta acordada). Decidir: se resuelve antes de anunciar «instalable en Android» o se libera sin anunciarlo.
10. [ ] Confirmar flags apagados en el árbol final (`appIntegrationEnabled: false`, `productionSyncActivated: false`, sin cambios en `firebase/`).
11. [ ] Respaldo de la versión anterior hecho (ver abajo) **antes** de fusionar el PR de versión.
12. [ ] Rollback ensayado en preview (ver abajo) antes de liberar.

## Respaldo de la versión anterior (sin crear nada todavía)

- Commit de referencia: **`4aaa2806745f054a0173b8448b47b85124cce425`** (`main` actual, caché `v3.3.48-integral-auditoria-paso4`).
- Tag **sugerido, no creado**: `v3.3.48-pre-liberacion-2026-12-23` sobre ese commit. Solo se crea con el sí de Erick.
- Antes de liberar: exportar/respaldar los datos locales y el respaldo de bóveda desde el teléfono de Erick, y anotar la versión/caché que ve en su dispositivo.

## Procedimiento de rollback / recuperación (si algo sale mal tras liberar)

1. **No** force-push ni reescribir historia. Abrir PR de reversión (`git revert` de los merges en orden inverso: versión → #241 si entró → #240 → #242) para revisión de Erick.
2. Subir la caché a un nombre **nuevo** (p. ej. `niumi-shell-v3.4.1-rollback`): nunca reutilizar un nombre anterior, o los dispositivos con la caché mala no recogerán la corrección. Actualizar la aserción de `tests/visual-system.mjs`.
3. Esperar checks verdes y el build de Workers; verificar en preview antes de fusionar el rollback. Cualquier despliegue, solo con aprobación de Erick y sin costo.
4. Los datos locales (IndexedDB) no se borran al revertir código. Si hubiera contaminación de datos, restaurar desde el respaldo previo a la liberación; no improvisar migraciones.
5. Las reglas Firestore no se tocan en el rollback (nunca se desplegaron las de #234) y la sync sigue apagada en todo momento.
6. Comunicar a Erick qué se revirtió, qué datos se tocaron (idealmente ninguno) y qué queda pendiente.

## Criterios de NO liberar (cualquiera detiene la liberación)

- Algún check en rojo o `mergeable_state` distinto de `clean` sin resolver.
- Conflicto de caché #240/#242 resuelto perdiendo precache o la lógica offline.
- Paso 5 sin decisión de Erick si se pretendía incluir; #241/#238/#234 sin su revisión expresa.
- Sin prueba en iPhone real y Android real de atrás + offline sobre la candidata.
- Anunciar instalabilidad Android sin los iconos PNG 192/512.
- Cualquier flag de sincronización encendido, cambio en `firebase/` o necesidad de servicio/facturación de pago.
- Sin respaldo de la versión anterior ni rollback ensayado en preview.
- Contaminación entre perfiles o pérdida de datos en la aceptación.

## Decisiones que quedan para Erick

1. ¿Versión **3.4.0** (propuesta) o 3.3.51?
2. ¿Entra **#241** tras revisarlo, o queda fuera?
3. **Paso 5:** ¿confirmación para seguir, o queda detenido?
4. ¿Iconos Android 192/512 antes de liberar, o liberar sin anunciar instalable Android?
5. ¿Creo el tag de respaldo sugerido cuando demos el paso, o basta el commit anotado?
