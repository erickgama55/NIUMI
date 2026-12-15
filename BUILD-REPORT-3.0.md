# NIÚMI 3.0.7 — Informe de validación

## Alcance de esta corrección
Se corrigió el reintento de importación de Apple Salud. Si la escritura de un registro falla después de haber guardado registros anteriores, el lote pendiente se conserva y el control de importación vuelve a habilitarse. Un nuevo intento consulta los IDs deterministas existentes antes de guardar, evitando duplicar los registros que sí llegaron a persistirse.

## Pruebas de esta revisión
Se agregó `tests/apple-health-ui-integration.mjs` para verificar la presencia de los controles, el registro de eventos y la lógica de reintento. La prueba debe ejecutarse junto con el resto de la suite antes de aprobar la publicación.

## Pendiente
No se declara validación completa hasta ejecutar las pruebas locales, revisar el manifiesto SHA-256, comprobar la actualización del Service Worker y probar una exportación real en Safari iOS. También falta verificar si los datos diarios procedentes de varias fuentes Apple Salud se solapan.

---

# NIÚMI 3.0.6 — Informe de validación

## Correcciones de Apple Salud
El importador ahora reconoce el formato de fecha usado en export.xml, convierte unidades conocidas, ignora unidades desconocidas, asigna los datos a los campos usados por los módulos NIÚMI y agrega las etapas de sueño por fecha de despertar. Los identificadores deterministas permiten omitir registros ya importados.

## Seguridad y conservación
- El archivo se procesa en el navegador.
- Los registros se guardan mediante `saveRecord()` en el perfil activo.
- Se respeta `localDataBlocked` y el almacenamiento cifrado existente cuando hay una bóveda activa.
- No se modifica Firestore Rules ni el Worker de Fito.
- No se realiza migración de datos ni se reclaman datos locales de otra cuenta.

## Pruebas
Se incluyen pruebas automatizadas con XML sintético para pasos, distancia, energía, frecuencia cardiaca, frecuencia cardiaca en reposo, peso, grasa corporal, estatura, sueño, entrenamientos, unidades, IDs estables y rechazo de XML inválido. También se ejecutan las pruebas de bóveda, ciclo de vida, perfiles, Fito e integridad.

## Límites de validación
No se ha ejecutado la app en un iPhone físico ni se ha probado una exportación privada real del usuario. La importación manual no equivale a integración automática de HealthKit.
