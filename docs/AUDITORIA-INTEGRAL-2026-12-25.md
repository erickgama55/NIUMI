# Auditoría integral NIÚMI — 2026-12-25

## Alcance y regla de evidencia

Auditoría realizada desde la rama `work/niumi-eight-point-audit-2026-12-25`, creada desde `main`. No se modificó `main`, no se fusionó ningún Pull Request, no se publicaron reglas Firestore, no se activó sincronización remota y no se desplegó producción. No se habilitó billing ni se usaron servicios de pago.

Un punto solo se considera cerrado cuando hay evidencia ejecutable y, cuando corresponde, una prueba de integración. La existencia de un módulo o un PR no equivale a una migración o flujo operativo completo.

## Estado de los ocho puntos

| # | Área | Evidencia encontrada | Estado |
|---|---|---|---|
| 1 | Línea base y arquitectura | `main` y su HEAD identificados; imports, reglas, Service Worker, workflows y PR abiertos inspeccionados. | Parcial |
| 2 | Versiones y documentación | README y DEPLOYMENT tenían títulos 3.2.5 aunque `index.html` declara 3.3.0 y `sw.js` usa una caché 3.3.50. Se corrigieron títulos y afirmaciones fijas obsoletas. | Corregido en rama |
| 3 | Nutrición y entrenamiento | Existen pruebas de flujo alimentario, hidratación, cálculo nutricional, metas obsoletas, sesiones y recuperación; el workflow las ejecuta. | Pendiente de CI de esta rama |
| 4 | Aislamiento de perfiles | `profile-isolation.mjs`, pruebas de aislamiento y auditoría de datos con colisiones entre perfiles presentes. | Pendiente de CI de esta rama |
| 5 | Inventario, recetas y menú semanal | `recipe-engine.mjs`, `weekly-menu-engine.mjs`, auditoría de inventario y contraejemplos en `tests/auditoria-integral-paso3.mjs`. | Pendiente de CI de esta rama |
| 6 | Experiencia móvil / Safari | Prueba estática y ejecutable `tests/ux-audit-paso4.mjs`; pruebas de dispositivo real, VoiceOver y TalkBack no se pueden sustituir por pruebas de CI. | Parcial |
| 7 | Consolidación | PR #244 propone integrar #240 y #242, pero permanece Draft y señala pruebas en dispositivos reales pendientes. | Abierto; no fusionado |
| 8 | Validación automatizada | El HEAD de `main` tiene validación y despliegue reportados como exitosos. Esta rama necesita su propia ejecución de CI. | Pendiente |

## Bloqueador crítico: Family Vault

El PR #253 documenta que las claves owner-scoped y los transformadores de staging todavía no están conectados al enrutamiento activo de IndexedDB. La migración integral de registros, preferencias, outbox, clocks/fronteras, inbox/cursors, tombstones y Fito, junto con backup/restore, rollback y onboarding del segundo dispositivo, sigue pendiente.

Por tanto, **no se puede afirmar que Family Vault haya completado migración, cutover, invitaciones o segundo dispositivo**. El estado seguro es mantener sincronización de producción apagada y conservar el namespace legacy.

## Cambios realizados en esta rama

- README: título neutral y aclaración de que su contenido incluye notas históricas.
- DEPLOYMENT: eliminada la instrucción obsoleta de esperar específicamente la versión 3.2.5; ahora se exige verificar el release aprobado.
- Añadida esta matriz de auditoría para que no se confundan staging, CI, preview y producción.

## Criterios para cerrar

1. CI verde en esta rama.
2. Revisar y resolver cualquier fallo real encontrado por CI.
3. Completar auditorías de nutrición, perfiles, inventario y UX con sus pruebas.
4. Ejecutar pruebas en Safari iOS y Android real para navegación, accesibilidad y PWA.
5. Resolver el cutover Family Vault con migración reiniciable, rollback y pruebas de aislamiento de dos propietarios.
6. Obtener aprobación explícita antes de fusionar o desplegar a producción.

Este informe no declara la auditoría completa ni la aplicación lista para producción.
