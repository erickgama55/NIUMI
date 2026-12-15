# NIÚMI 3.2.5 — Nutrición adaptativa y Fito por perfil\n\n## Cambios\n- Se integra la calculadora con la evaluación personal de ocho secciones; exige que las respuestas estén guardadas y la evaluación confirmada antes de generar una propuesta.\n- La energía proviene del cálculo revisado de Mifflin–St Jeor y del nivel de actividad de la evaluación; no se aplica un mínimo fijo de 1,200 kcal.\n- La proteína se calcula sobre un peso de referencia ajustado cuando corresponde; la grasa usa una proporción energética explícita y los carbohidratos completan la energía restante.\n- No se generan macros si la evaluación tiene restricciones de seguridad, datos esenciales incompletos o un objetivo de pérdida de peso con IMC bajo.\n- Al cambiar las respuestas de evaluación, se invalida la confirmación anterior. Las metas anteriores permanecen archivadas en `nutritionTargetHistory` por perfil.\n- Fito IA requiere `profileId` explícito; el Worker solo autoriza `owner` en esta versión. Los perfiles familiares permanecen en Fito local y no se mezclan con la identidad de Firebase.\n- Se añaden pruebas automatizadas de la calculadora y de rechazo de perfiles familiares en el Worker.\n\n## Límites y validación pendiente\n- Los perfiles familiares locales todavía no cuentan con identidad/autorización remota por perfil; no se habilita Fito IA remoto para ellos.\n- Se debe validar el flujo completo de evaluación, confirmación, cálculo y conservación de metas en Safari iOS.\n- Se requiere desplegar el Worker actualizado en Cloudflare y comprobar el rechazo de perfiles no autorizados en el servicio real.\n\n---\n\n# NIÚMI 3.2.4 — Menús inteligentes y presupuesto

- Se agregan 15 propuestas prácticas: cinco desayunos, cinco comidas y cinco cenas con ingredientes cotidianos.
- Las opciones se ordenan usando objetivos y consumos nutricionales registrados, sin tratar datos faltantes como cero.
- Presupuesto semanal con accesos de $50, $100 y $150 diarios; costos orientativos por porción editables.
- Cada propuesta puede registrarse como consumida, añadirse al plan o generar una lista de compras.
- Se muestra el avance de hidratación y se sugiere una toma moderada, sin recomendar compensar grandes volúmenes de golpe.
- Se aclara que los valores nutricionales y precios son aproximados y deben ajustarse a porciones y precios reales.

# NIÚMI 3.2.3 — Registro rápido universal

- Añadido botón flotante global «Registrar», disponible en todos los módulos.
- Acceso directo a comida, hidratación, ejercicio, sueño, hábitos, mediciones, suplementos y medicamentos.
- Formularios rápidos basados en los esquemas y validaciones existentes, sin duplicar la lógica de almacenamiento.
- Favoritos persistentes en preferencias del perfil activo.
- Reutilización de los cinco registros recientes, creando una nueva captura editable.
- Panel emergente adaptable a móviles, con cierre por botón, fondo y tecla Escape.
- Caché PWA renovada para forzar la descarga de la interfaz actualizada.

# NIÚMI 3.2.2 — Centro de privacidad y seguridad

## Cambios
- Se reorganiza Privacidad y seguridad en cinco áreas: bóveda local, migración, respaldos, estado de seguridad y control de cuenta/datos.
- Los estados distinguen credencial creada, bóveda desbloqueada, migración verificada y almacenamiento cifrado activo.
- Se elimina la afirmación de que la revocación remota está activa solo por existir reglas en el repositorio. La publicación en Firebase queda explícitamente como no verificada desde el cliente.
- Se aclara que Firestore no usa cifrado de extremo a extremo en esta versión y que la bóveda protege únicamente el almacenamiento local.
- Se simplifican los avisos, se agrupan las acciones y se mejora la presentación móvil con estados visuales coherentes.
- «Borrar todos los datos de este dispositivo» ahora limpia todos los almacenes IndexedDB existentes, incluidas las copias cifradas y credenciales de bóveda. Si hay una sesión Firebase, conserva únicamente el marcador técnico de UID local para evitar atribuir datos nuevos a otra cuenta.
- El borrado local no elimina la cuenta ni los datos en Firestore; estos podrían volver a sincronizarse después.

## Seguridad y límites
- El borrado requiere escribir una frase de confirmación y se bloquea si la sesión detecta datos locales protegidos para otra cuenta.
- No se habilita E2EE en Firestore ni se afirma que las reglas hayan sido publicadas.
- La verificación real de reglas, sincronización y despliegue debe hacerse en Firebase/Cloudflare; el estado de configuración del cliente no puede demostrarlo.

## Validación
- Se añade tests/privacy-center-integrity.mjs para verificar la presencia de controles, etiquetas de estado, límites de seguridad, estilos responsive y borrado de todos los almacenes.
- La suite se ejecuta automáticamente en el workflow de GitHub Actions. La validación en Safari iOS y Firebase real sigue siendo necesaria.

---

# NIÚMI 3.2.1 — Corrección de propiedad en migración de bóveda

## Corrección
- La bóveda desbloqueada pero todavía no migrada ya no se clasifica automáticamente como datos pertenecientes a otra cuenta.
- Antes de permitir la migración pendiente, NIÚMI compara el UID autenticado con el marcador local de propietario.
- Si el UID no coincide, los datos permanecen bloqueados y no se migran.
- Si no existe marcador, los datos heredados requieren confirmación explícita antes de vincularse; si no hay datos locales, el propietario autenticado puede registrarse directamente.
- Se añade una prueba unitaria para propietario coincidente, propietario ajeno, datos sin reclamar y almacenamiento vacío.
- Se renueva la caché PWA para servir el módulo de validación de propiedad.

## Seguridad
No se desactiva la comprobación de propietario ni se habilita sincronización en la nube con la bóveda pendiente. La migración cifrada sigue conservando los originales hasta que se complete la verificación.

---

# NIÚMI 3.2.0 — Renovación visual y consistencia de interfaz

## Cambios
- Se reemplazan los caracteres tipográficos y emojis mezclados del menú lateral por una familia unificada de iconos SVG lineales.
- Se armonizan los iconos de navegación inferior, accesos rápidos, indicadores del panel y acceso a Fito.
- Se conservan acentos cromáticos por función: lima/verde para movimiento y progreso, coral para nutrición, azul para tecnología e índigo para descanso.
- Se mejora el espaciado táctil del menú, el desplazamiento del panel lateral y la adaptación en móviles.
- Se mantiene el soporte para movimiento reducido del sistema operativo.
- Se actualiza la etiqueta visible de versión y la caché del Service Worker.

## Alcance de revisión
Se revisaron los puntos de entrada principales (menú lateral, barra inferior, accesos rápidos, indicadores del inicio), jerarquía de color, consistencia de iconos y reglas responsive. No se modificaron los flujos de datos, autenticación, perfiles, bóveda ni lógica de Fito.

## Validación pendiente
- Ejecutar la suite completa de pruebas.
- Revisar la compilación/despliegue de Cloudflare.
- Comprobar visualmente Safari iOS y escritorio, incluidos paneles largos del menú, formularios, gráficas, Fito, bóveda y perfiles familiares.

---

# NIÚMI 3.0.7 — Reintento seguro de importación Apple Salud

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
