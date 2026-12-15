# NIÚMI 3.0.8 — Nutrición adaptativa y seguridad de Fito

## Cambios
- Se elimina el mínimo fijo de 1,200 kcal y los ajustes energéticos absolutos heredados. La referencia inicial utiliza Mifflin–St Jeor, actividad declarada y ajustes porcentuales moderados por objetivo.
- Los macronutrientes dejan de multiplicar directamente el peso total; cuando el IMC supera 25, se utiliza un peso de referencia ajustado y factores diferenciados por objetivo.
- Se conservan las metas anteriores en `nutritionTargetHistory` por perfil antes de guardar una nueva estimación.
- La calculadora valida edad adulta, antropometría y actividad, y puede detener el cálculo ante banderas de seguridad disponibles en la evaluación del perfil.
- Fito IA ahora exige `profileId` explícito. El Worker solo permite `owner` en esta versión; perfiles familiares locales permanecen en modo Fito local, sin leer ni enviar datos de otro perfil.
- Se amplían pruebas de cálculo nutricional y autorización de perfil en el Worker.

## Límites y validación pendiente
- Los perfiles familiares locales todavía no tienen identidad/autorización remota por perfil; no se habilita Fito IA remoto para ellos.
- El cuestionario de evaluación debe poblar las banderas de seguridad nutricional (`nutritionAssessment`) para que el motor pueda detener recomendaciones cuando corresponda.
- Se requiere ejecutar la suite completa de Node y validar el Worker desplegado y el perfil activo en iPhone antes de producción.

---

## Cambios
- Se corrige el estado del botón de importación: si un guardado falla, el botón vuelve a habilitarse mientras queden registros pendientes.
- Se conserva el lote pendiente cuando una importación se interrumpe. Al reintentar, los registros ya guardados se detectan por su ID determinista y se omiten como duplicados.
- La vista previa informa cuántos registros nuevos se guardaron antes del fallo y cómo continuar.
- Se agrega una prueba estática de integración de la interfaz para comprobar controles, eventos y comportamiento de reintento.
- Se unifican los identificadores visibles de versión y se renueva la caché del Service Worker.

## Validación pendiente
- Ejecutar la suite completa de pruebas en Node.js y validar la importación con un export.xml real en Safari iOS.
- La agregación diaria todavía debe probarse con datos de varias fuentes para descartar solapamientos entre dispositivos.

---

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
