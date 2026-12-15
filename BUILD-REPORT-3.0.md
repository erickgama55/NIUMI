# NIÚMI 3.0.5 — Informe de validación

## Apple Salud / Mi Fitness
Se añadió en Dispositivos una guía para el flujo Smart Band → Mi Fitness → Apple Salud → NIÚMI y un importador manual del XML exportado por Apple Salud.

El importador mapea muestras de pasos, distancia, energía activa, frecuencia cardiaca, frecuencia cardiaca en reposo, peso, grasa corporal, estatura, etapas de sueño y entrenamientos. Limita archivos a 150 MB y 5,000 registros por importación; omite IDs ya existentes. No extrae rutas GPX ni ECG, ni pretende importar todos los tipos de HealthKit.

## Límite técnico
La versión desplegada es una PWA/web app. No tiene entitlement HealthKit ni puede llamar directamente a HealthKit desde Safari. La integración directa/automática requiere un target iOS nativo con HealthKit capability, mensajes de privacidad y permisos granulares. Mi Fitness puede escribir categorías compatibles en Apple Salud cuando se habilita la sincronización en ambas apps.

## Bóveda
Se conserva Recordar este dispositivo por 30 días de 3.0.4.

## Seguridad y datos
- El XML se procesa en el navegador y los registros seleccionados se guardan mediante el almacenamiento NIÚMI del perfil activo.
- No se sube el archivo XML a un servidor externo por esta función.
- No se cambian reglas Firestore ni Worker.
- No se altera la propiedad de datos locales ni se ejecuta migración automática.

## Validación
Las pruebas locales del repositorio y las comprobaciones de sintaxis se ejecutan antes de publicar. La importación real debe probarse con una exportación XML del iPhone.
