# NIÚMI 3.0.6 — Corrección de importación Apple Salud

## Cambios
- Importador XML sin dependencia de DOMParser, compatible con el formato de fechas habitual de export.xml de Apple Salud.
- Conversión explícita y validada de m, km, mi, kg, lb, cm, in, kcal y kJ; se ignoran unidades no reconocidas en vez de guardar valores engañosos.
- Frecuencia cardiaca y reposo se guardan con los campos de Cardiovascular.
- Peso, estatura y grasa corporal se guardan con los campos que consume Progreso.
- Sueño se agrupa por fecha de despertar, excluye segmentos despierto/en cama y se expresa en horas para el panel y los reportes.
- Pasos, distancia y energía activa se guardan con campos específicos en Ejercicio.
- IDs deterministas para prevenir duplicados entre importaciones.
- Se agregan pruebas con XML de ejemplo que validan conversiones, sueño, entrenamientos, IDs y archivo inválido.
- Se restauran las pruebas de desbloqueo de dispositivo y ciclo de vida que faltaban en el paquete recibido.
- Se eliminan cuatro archivos residuales de un byte y se regenera el manifiesto SHA-256.

## Se conserva
- Fito y su Worker sin cambios.
- Reglas Firestore sin cambios.
- Bóveda y Recordar este dispositivo durante 30 días.
- Separación por perfil y bloqueo de datos locales ajenos.

## Límites
- La importación sigue siendo manual desde `export.xml`; esta PWA no obtiene acceso directo a HealthKit.
- No se importan ECG, rutas GPS ni todas las categorías de Apple Salud.
- La prueba automatizada utiliza un XML sintético representativo; se requiere prueba final en Safari con una exportación real del iPhone.
