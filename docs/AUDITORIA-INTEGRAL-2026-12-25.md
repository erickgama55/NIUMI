# Auditoría integral NIÚMI — 2026-12-25

## Alcance y regla de evidencia

Auditoría realizada desde la rama `work/niumi-eight-point-audit-2026-12-25`, creada desde `main`. No se modificó `main`, no se fusionó ningún Pull Request, no se publicaron reglas Firestore, no se activó sincronización remota y no se desplegó producción. No se habilitó billing ni se usaron servicios de pago.

Un punto solo se considera cerrado cuando hay evidencia ejecutable y, cuando corresponde, una prueba de integración. La existencia de un módulo o un PR no equivale a una migración o flujo operativo completo.

## Estado de los ocho puntos

| # | Área | Evidencia encontrada | Estado |
|---|---|---|---|
| 1 | Línea base y arquitectura | `main` y su HEAD identificados; imports, reglas, Service Worker, workflows y PR abiertos inspeccionados. El inventario de arquitectura y dependencias está documentado, pero no constituye una revisión exhaustiva de todos los flujos productivos. | Parcial |
| 2 | Versiones y documentación | README y DEPLOYMENT tenían títulos 3.2.5 aunque `index.html` declara 3.3.0 y `sw.js` usa una caché 3.3.50. Se corrigieron títulos y afirmaciones fijas obsoletas; la prueba de integridad documental pasó en CI. | Corregido y probado |
| 3 | Nutrición y entrenamiento | El workflow de esta rama ejecutó las pruebas focalizadas de nutrición y UX, y la suite automatizada restante; el job completo terminó en éxito. | CI verde; validación de dispositivo no aplica a todos los flujos |
| 4 | Aislamiento de perfiles | La suite automatizada y el workflow de reglas Firestore en emulador terminaron en éxito. Esto no demuestra por sí solo el aislamiento de dos propietarios en un cutover remoto real de Family Vault. | Pruebas automatizadas verdes; cutover remoto pendiente |
| 5 | Inventario, recetas y menú semanal | La suite automatizada restante, que incluye los tests existentes de inventario, recetas y menú semanal, terminó en éxito. | Pruebas automatizadas verdes |
| 6 | Experiencia móvil / Safari | Pruebas automatizadas y de UX ejecutadas en CI terminaron en éxito. Pruebas en iPhone/Safari y Android reales, VoiceOver y TalkBack no se pueden sustituir por CI. | Parcial; dispositivo real pendiente |
| 7 | Consolidación | PR #244 propone integrar #240 y #242, pero permanece Draft y no fusionado; además declara pruebas en dispositivos reales pendientes. | Abierto; no fusionado |
| 8 | Validación automatizada | GitHub Actions run #1923, asociado exactamente al HEAD `8a506ed9288c56d1db1380e0ad001bcd5b41cb8b`, terminó `success`. Pasaron sintaxis JS, dependencias, Chromium/IndexedDB, pruebas focalizadas, suite restante y emulador de reglas Firestore. | CI verde en esta rama |

## Bloqueador crítico: Family Vault

El PR #253 documenta que las claves owner-scoped y los transformadores de staging todavía no están conectados al enrutamiento activo de IndexedDB. La migración integral de registros, preferencias, outbox, clocks/fronteras, inbox/cursors, tombstones y Fito, junto con backup/restore, rollback y onboarding del segundo dispositivo, sigue pendiente.

Por tanto, **no se puede afirmar que Family Vault haya completado migración, cutover, invitaciones o segundo dispositivo**. El estado seguro es mantener sincronización de producción apagada y conservar el namespace legacy.

## Cambios realizados en esta rama

- README: título neutral y aclaración de que su contenido incluye notas históricas.
- DEPLOYMENT: eliminada la instrucción obsoleta de esperar específicamente la versión 3.2.5; ahora se exige verificar el release aprobado.
- Añadida esta matriz de auditoría para que no se confundan staging, CI, preview y producción.
- Añadida una prueba de integridad documental para evitar que regresen encabezados de versión obsoletos.

## Criterios para cerrar

1. CI verde en esta rama: **cumplido para el HEAD indicado arriba**.
2. Revisar y resolver cualquier fallo real encontrado por CI: **cumplido; el run #1923 terminó success**.
3. Completar auditorías de nutrición, perfiles, inventario y UX con pruebas automatizadas: **pruebas ejecutadas y verdes; la evidencia no equivale a validación remota de Family Vault**.
4. Ejecutar pruebas en Safari iOS y Android real para navegación, accesibilidad y PWA: pendiente.
5. Resolver el cutover Family Vault con migración reiniciable, rollback y pruebas de aislamiento de dos propietarios: pendiente.
6. Obtener aprobación explícita antes de fusionar o desplegar a producción: se mantiene como puerta obligatoria.

Este informe no declara la auditoría completa ni la aplicación lista para producción.
