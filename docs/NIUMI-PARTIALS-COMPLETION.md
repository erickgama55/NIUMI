# NIÚMI · cierre de integración de funciones parciales

## Objetivo de esta integración
Conectar las funciones existentes para que Inicio, objetivos, recetas, entrenador, evolución y Fito compartan reglas locales y contexto del perfil activo. Esta integración no declara terminada la validación clínica, visual ni de producción.

## Implementado en esta rama

### 1. Inicio como centro de control
- Inicio obtiene un snapshot integrado de alimentación, objetivos confirmados, hidratación configurada, sueño, actividad, recuperación y constancia.
- Las metas ausentes permanecen pendientes; nunca se presentan como cero.
- La siguiente acción prioritaria respeta las restricciones de evaluación y los datos recientes de recuperación.
- El resumen de constancia incorpora el estado de tendencia corporal cuando existen mediciones suficientes.

### 2. Adaptación diaria y objetivos
- Se conectan evaluación, metas confirmadas, registros recientes y recuperación para elegir la acción diaria.
- El orquestador no reescribe metas ni inventa objetivos.
- Restricciones, alergias, preferencias, presupuesto y tiempo de cocina quedan disponibles como contexto para la planificación.

### 3. Sustituciones de recetas
- Una sustitución puede aplicarse al borrador de receta cuando el ingrediente original existe y su cantidad está expresada en gramos verificables.
- Nutrientes y costo se recalculan con la ficha del alimento sustituto del catálogo del perfil.
- Si faltan nutrientes, costo o equivalencias, se conservan como desconocidos.
- Aplicar una sustitución no descuenta ni modifica existencias.

### 4. Menú semanal e inventario
- Se conserva el motor semanal y la auditoría de faltantes ya integrados.
- Esta rama no cambia la regla: planificar no equivale a consumir; el inventario solo se actualiza ante confirmación real.

### 5. Fito local
- Se añade contexto semanal aislado por perfil para orientador, planificador, analista y acompañante.
- Cada rol devuelve una guía distinta y considera restricciones de ejercicio.
- La ruta local no requiere IA remota ni cuota de pago; el consentimiento remoto sigue separado.

### 6. Gamificación
- Se conserva el sistema existente de actividad acumulada, logros y misiones sin pérdida automática por faltar.

### 7. Navegación
- Se conserva la navegación agrupada existente y todos los módulos.

### 8. Entrenador adaptativo
- El borrador de rutina usa equipo, tiempo, experiencia, objetivo, evaluación, recuperación y preferencias declaradas.
- Si la evaluación exige revisión, no se genera una rutina.
- Para perfiles sedentarios o sin experiencia se reduce el volumen inicial; se excluyen actividades declaradas como no deseadas.

### 9. Mi evolución
- Se muestran indicadores disponibles y tendencias por medida.
- Se requieren al menos tres mediciones comparables distribuidas en 14 días para mostrar tendencia.
- Se calculan medianas semanales como apoyo descriptivo; no se diagnostica ni se interpreta una medición aislada como progreso clínico.

### 10. Modo sencillo y avanzado
- Sencillo conserva las acciones esenciales y reduce detalles secundarios.
- Avanzado expone paneles de análisis adicionales.
- Ningún modo elimina módulos ni registros.

## Pruebas
- tests/wellbeing-orchestrator.mjs cubre aislamiento de perfiles, metas pendientes, tendencias, variantes del nombre de la medida, roles de Fito, sustituciones, costos, preservación del inventario, modo de experiencia y restricciones del entrenador.
- El workflow de GitHub Actions valida sintaxis de JavaScript y ejecuta todos los tests del directorio tests.

## Pendiente de validación antes de producción
- Recorrido funcional con datos reales en cada perfil familiar, incluyendo permisos y aislamiento de la bóveda.
- Revisión de formularios y navegación en Safari/iPhone, incluyendo accesibilidad y tamaños pequeños.
- Confirmar que los datos de evaluación actuales usan los mismos valores normalizados que consume el entrenador y el motor de recomendaciones.
- Probar sustituciones completas con fichas reales, porciones, costos y recetas guardadas.
- Validar sincronización, recuperación, exportación/restauración y comportamiento offline.
- Verificar despliegue y funcionamiento del Worker de producción. El merge de código no equivale a despliegue.

## Restricciones no negociables
- Sin APIs de pago, suscripciones ni activación de facturación.
- Sin inferir equivalencias, cantidades, nutrientes o costos desconocidos.
- Sin modificar metas nutricionales confirmadas automáticamente.
- Sin descontar inventario al planificar o sustituir.
- Sin mezclar información entre perfiles.
