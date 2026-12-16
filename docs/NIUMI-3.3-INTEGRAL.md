# NIÚMI 3.3 — Evolución integral

## Principios no negociables
- Todas las funciones deben operar sin APIs de pago ni suscripciones. No activar Firebase Blaze, Workers Paid ni servicios con facturación.
- La IA remota es opcional y limitada a cuota gratuita; la lógica esencial es local y determinista.
- Las metas nutricionales solo se muestran como objetivos cuando la evaluación y la meta están confirmadas. El motor de orientación no cambia metas.
- Datos ausentes se muestran como pendientes, nunca como cero ni como inferencias.
- Perfil, preferencias, registros, retos y memoria permanecen separados por perfil.
- No castigar días sin registros; la constancia se resume como actividad acumulada, no como racha que se pierde.

## Alcance acordado
1. Inicio como centro de control: calorías/proteína restantes solo si hay metas confirmadas; hidratación solo contra referencia personal; sueño, actividad y una acción prioritaria.
2. Adaptación diaria transparente: recomendaciones deterministas basadas en evaluación, registros y recuperación. No reescribir objetivos.
3. Recetas: sustituciones de ingredientes, ajuste de porciones y recálculo de nutrientes/costo únicamente con datos del catálogo y precios del usuario.
4. Menú semanal e inventario: usar existencias, descontar cantidades planeadas, generar faltantes y estimar costo con precios conocidos. Menú de emergencia usa solo existencias disponibles.
5. Fito: cuatro roles (orientador, planificador, analista y acompañante), con contexto del perfil activo y consentimiento. El motor local sigue disponible sin cuota IA.
6. Gamificación adulta: días activos, retos opcionales, logros personales y recuperación de hábitos; sin pérdida de progreso por faltar.
7. Navegación: Inicio, Alimentación, Actividad, Bienestar, Mi evolución, Fito y Más herramientas. No eliminar módulos clínicos ni privacidad; reagruparlos.
8. Entrenador: equipo (gimnasio, casa/sin equipo, mancuernas, bandas), tiempo 10/20/30/45/60 min, experiencia, objetivo y precauciones.
9. Evolución: tendencia de peso y mediciones junto con constancia, sueño y rendimiento; no interpretar una medición aislada como tendencia.
10. Modo sencillo/avanzado: sencillo reduce densidad y prioriza acciones; avanzado expone métricas, periodización e historial.

## Núcleo determinista inicial
`daily-guidance.mjs` implementa snapshot diario, siguiente acción, resumen de tendencia, constancia acumulada y borrador de rutina por equipo/tiempo. No escribe registros ni modifica metas. Los valores nutricionales y costos de sustituciones deben provenir del catálogo personal; no se inventan precios ni composición.

## Criterios para completar la entrega
- UI integrada a Inicio, Recetas, Compras, Ejercicio, Bienestar y Mi evolución.
- Pruebas unitarias de datos ausentes, metas no confirmadas, restricciones, aislamiento y cálculos.
- Pruebas de migración/backup, bóveda y funcionamiento offline.
- Accesibilidad móvil, modo sencillo/avanzado y navegación agrupada.
- Sin despliegue ni ZIP final hasta que el conjunto integral pase pruebas y revisión.

## Componentes integrados en la rama
- Inicio: tarjeta de control con calorías/proteína restantes condicionadas a metas confirmadas, hidratación configurada, sueño, acción prioritaria y días activos.
- Recetas: comparación de sustituciones basada en el catálogo personal; menú de emergencia construido desde artículos explícitamente marcados como disponibles en Inventario.
- Inventario: nuevo tipo de registro con ubicación, cantidad, unidad, costo, caducidad y estado.
- Menú semanal: auditoría de faltantes para recetas con ingredientes guardados y existencias en gramos. La auditoría no descuenta inventario automáticamente; el inventario solo debe actualizarse al confirmar consumo real.
- Actividad: borrador de rutina por equipo, tiempo, objetivo y experiencia; requiere guardar manualmente.
- Mi evolución: resumen de actividad, sueño, mediciones y logros acumulados sin penalización por días ausentes.
- Fito: accesos directos a sus cuatro roles; la conversación IA remota sigue desconectada y no es necesaria para estas funciones.
- Navegación: seis áreas principales y un desplegable Más herramientas que conserva los módulos clínicos y administrativos.
- Preferencias: selector por perfil para modo sencillo o avanzado.

## Límites conocidos por resolver antes de publicar
- La auditoría semanal compara ingredientes expresados en gramos. El inventario convierte kg/g, L/ml y admite piezas/paquetes con equivalencias explícitas; el volumen solo se convierte a masa si se captura densidad. No se infieren equivalencias.
- El costo de una sustitución solo puede calcularse si el catálogo contiene un costo comparable por porción de referencia.
- El menú de emergencia ofrece combinaciones de una pequeña biblioteca inicial; no genera recetas libres ni calcula macros sin datos nutricionales.
- La rutina es un borrador general, no una prescripción individualizada ni un plan de rehabilitación.
- La tendencia de peso se presenta como comparación entre primera y última medición disponible; se debe ampliar a suavizado temporal y mediciones corporales múltiples.
- La vista sencilla reduce elementos secundarios, pero todavía falta simplificar algunos formularios y densidades visuales por módulo.
- Debe completarse una revisión visual y funcional en móvil antes de merge o despliegue.


## Correcciones de integración · revisión actual
- `inventory-units.mjs` normaliza unidades y convierte cantidades sin asumir que ml equivalen a g ni que una pieza tiene un peso universal.
- El formulario de inventario muestra los campos de equivalencia solo al elegir pieza o paquete; muestra densidad solo cuando se necesita convertir volumen a masa.
- La auditoría semanal utiliza equivalencias explícitas para calcular existencias, faltantes y costo estimado proporcional. Los costos se calculan únicamente con registros que incluyen precio.
- Los registros de sueño y recuperación que orientan decisiones diarias caducan después de 36 horas; registros sin fecha válida o futuros no modifican recomendaciones.
- Las pruebas nuevas cubren conversiones, equivalencias por pieza/paquete, densidad, costo proporcional y caducidad de registros.
- GitHub Actions (Node.js 22): sintaxis y conjunto automatizado aprobados en el commit `6a80c8b` (validación 240). La revisión en navegador móvil, la prueba real de Firebase y la verificación del Worker siguen pendientes.

## Seguridad de perfiles · endurecimiento en curso

- Las lecturas y escrituras de preferencias pasan por una validación de pertenencia al perfil activo; una clave con prefijo explícito de otro perfil se rechaza en lugar de normalizarse o consultarse.
- Las escrituras de registros rechazan un `profileId` ajeno al perfil activo.
- Las preferencias remotas se filtran por perfil antes de normalizar sus claves, para evitar que un documento remoto de otro perfil se convierta accidentalmente en una clave local válida.
- Se añadieron pruebas de regresión para claves ajenas, registros ajenos, prefijos repetidos y colas de sincronización.
- Esta corrección endurece las fronteras de acceso del código; no implementa todavía el selector familiar, el PIN individual ni el PIN maestro que requiere el modelo familiar acordado. La inicialización actual sigue abriendo el perfil propietario y el módulo de invitaciones Firebase representa cuentas separadas, no perfiles locales bajo una cuenta principal.
- No declarar completa la privacidad familiar hasta implementar y probar el flujo de perfiles, bloqueo y recuperación, y confirmar que la bóveda cifra los datos de cada perfil con el modelo de acceso acordado.


## Perfiles familiares locales · fase de administración

Se incorporó el módulo `family-profiles.mjs` con credenciales PIN derivadas mediante PBKDF2-SHA256 (310,000 iteraciones), sal aleatoria individual, verificación del PIN maestro, restablecimiento de PIN y bloqueo temporal progresivo después de cinco intentos fallidos. Las pruebas del módulo están en `tests/family-profiles.mjs`.

La pantalla Familia ahora contiene una sección de administración local para configurar el PIN maestro, agregar perfiles y restablecer PIN individuales. La escritura de estas credenciales se bloquea hasta que la bóveda cifrada esté activa y la migración local haya sido verificada.

**Limitación de seguridad explícita:** esta fase no implementa todavía cambio de perfil, apertura de perfiles ni aislamiento criptográfico independiente. Todos los datos de la bóveda actual comparten una misma clave de cifrado; por ello, un PIN individual no se considera una frontera de seguridad. La interfaz presenta los perfiles como inactivos y no habilita el cambio de identidad. Antes de activarlo será necesario diseñar y probar claves de datos independientes por perfil, envolturas de credenciales y recuperación administrativa segura, además de aislar registros, preferencias, colas, respaldos y contexto de Fito.

El administrador local no reemplaza el sistema de invitaciones Firebase. Las invitaciones actuales siguen representando cuentas Firebase separadas y no se deben describir como perfiles internos de una cuenta principal.


## Claves criptográficas familiares · primitivas iniciales

Se añadió `family-profile-crypto.mjs` con generación de una clave aleatoria AES-256-GCM independiente por perfil, envoltura autenticada de esa clave bajo la bóveda familiar principal y cifrado autenticado de cargas por perfil/almacén/registro. La clave del perfil se importa como no extraíble; el PIN de seis dígitos no se usa como clave criptográfica para evitar que un volcado de datos permita probar el espacio de PIN sin conexión. La recuperación administrativa depende de la bóveda principal y, por diseño, quien controle esa bóveda puede recuperar las claves de todos los perfiles.

Las pruebas de estas primitivas están en `tests/family-profile-crypto.mjs` e incluyen clave incorrecta, descriptor de otro perfil, cruce de perfiles, cruce de almacenes y alteración de identificadores.

**Estado: primitivas aisladas, no integración de almacenamiento.** El repositorio IndexedDB activo todavía cifra con la DEK global de la bóveda y no llama a este módulo. No se ha migrado ningún dato ni habilitado selector, desbloqueo individual o sincronización separada. Es obligatorio integrar las claves en registros, preferencias, colas, copias de seguridad y contexto Fito, además de probar migración y recuperación, antes de activar perfiles.


## Fachada de almacenamiento cifrado por perfil · pruebas previas a integración

Se añadió `profile-encrypted-storage.mjs` como fachada sobre el almacenamiento cifrado existente. La fachada añade una segunda envoltura AES-256-GCM independiente a los registros y valores de preferencias, rechaza escrituras de otro perfil, no devuelve registros ajenos y falla de forma cerrada ante registros heredados sin envoltura individual. También comprueba que las operaciones de escritura que entran a la cola contengan cargas ya cifradas.

La prueba `tests/profile-encrypted-storage.mjs` usa un repositorio de memoria para verificar aislamiento entre dos perfiles, cifrado de registros y preferencias, rechazo de cruces y rechazo de datos antiguos sin protección individual.

**No está conectada a `app.js` ni al runtime activo.** La aplicación sigue usando la bóveda global; el módulo no migra los datos existentes, no crea automáticamente las claves de cada integrante, no restaura llaves al iniciar y no modifica el formato de respaldos. Conectarlo ahora haría que datos actuales dejaran de ser legibles. El siguiente trabajo debe diseñar una migración paralela, verificable y reanudable que preserve originales, cree la clave del perfil propietario y las de cada perfil familiar, cifre registros/preferencias/colas y valide recuentos y descifrado antes de cambiar el runtime. Solo después podrá integrarse con Fito y respaldos.


## Llavero familiar y desbloqueo por PIN · lógica previa a UI

Se añadió `family-profile-keyring.mjs`: crea una clave independiente para el perfil propietario y para cada perfil nuevo, conserva descriptores serializables dentro del estado familiar, permite desbloquear una sola clave después de verificar el PIN individual y permite al administrador desbloquear todas después de verificar el PIN maestro. Restablecer el PIN no cambia la clave de datos, por lo que no destruye el historial del perfil.

La clave de cada perfil se envuelve con la clave de la bóveda principal ya desbloqueada; nunca se deriva del PIN. El llavero mantiene en memoria únicamente la clave del perfil activo en el flujo individual; el flujo administrativo puede cargar todas. Esto es control de acceso de la aplicación, no una frontera contra quien ya controla la bóveda principal o ejecuta código dentro del dispositivo.

La lógica está probada en `tests/family-profile-keyring.mjs`. **Todavía no está conectada a la interfaz ni al ciclo de vida de la bóveda.** La aplicación no ofrece aún autenticación real para abrir perfiles, y no debe hacerlo hasta que se complete la migración paralela de registros, preferencias, colas y respaldos y se integre el llavero con el runtime.
