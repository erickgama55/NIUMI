# NIÚMI 3.0.5 — Apple Salud y Xiaomi Mi Fitness

## Nueva integración disponible
- Se añadió un centro de conexión en Dispositivos.
- Instrucciones verificables para sincronizar Mi Fitness → Apple Salud.
- Importación manual del archivo `export.xml` de Apple Salud.
- El importador reconoce pasos, distancia caminando/corriendo, energía activa, frecuencia cardiaca, frecuencia cardiaca en reposo, peso, estatura, porcentaje de grasa, sueño y entrenamientos cuando aparecen en el XML.
- Omite duplicados por identificador de muestra y limita cada importación a 5,000 registros y 150 MB.
- Los registros se guardan en el perfil local activo mediante el almacenamiento NIÚMI existente.

## Limitación de plataforma
Esta PWA no accede directamente a HealthKit. La sincronización automática y en segundo plano requiere una aplicación iOS nativa con HealthKit y sus permisos/capacidades. Esta versión ofrece importación manual XML.

## Conservación
- Incluye la función Recordar este dispositivo 30 días de 3.0.4.
- No cambia reglas de Firestore ni Worker.
- No se conecta directamente a la cuenta Xiaomi ni recibe datos por Bluetooth.
