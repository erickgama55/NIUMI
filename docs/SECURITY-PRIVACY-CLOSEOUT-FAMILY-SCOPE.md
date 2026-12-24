# NIÚMI — Cierre del ciclo de privacidad y seguridad (alcance familiar)

**Estado:** ciclo avanzado pausado y cerrado para el alcance actual de NIÚMI.  
**Objetivo:** permitir que el desarrollo de nutrición y entrenamiento continúe sin una migración criptográfica integral, conservando los datos y el trabajo técnico para una posible etapa futura.

## Decisión de alcance

NIÚMI es, en esta etapa, una aplicación privada para uso familiar. No se continuará ahora con:

- Rotación integral de DEK y claves de todos los perfiles.
- Re-encriptación masiva de records, preferences, outbox, inbox, cursores, relojes, Fito y backups.
- Staging integral de ocho dominios, barreras de congelación y cutover criptográfico.
- Handoff avanzado de épocas entre dispositivos.
- Sustitución del modelo actual de épocas ni migraciones de transporte asociadas.
- Auditorías o pruebas adicionales orientadas exclusivamente a completar esa arquitectura avanzada.

Estas tareas quedan **diferidas**, no declaradas terminadas ni eliminadas. No deben bloquear nuevas funciones de NIÚMI.

## Preservación obligatoria

1. No borrar ni limpiar datos de perfiles, registros nutricionales, entrenamientos, preferencias, historial, Fito, outbox/inbox, cursores, relojes causales ni backups existentes como parte de este cierre.
2. No ejecutar rotaciones, restauraciones, re-encriptaciones, importaciones masivas ni cutovers automáticos.
3. No eliminar los módulos criptográficos, descriptores, inventarios, pruebas ni documentación ya creados. Se conservan como material de referencia para una futura etapa.
4. Mantener compatibilidad de lectura y escritura con el formato de datos actualmente activo. Cualquier cambio futuro de esquema debe ser aditivo o incluir migración reversible y pruebas de conservación.
5. No cambiar ni invalidar las claves, PIN, recovery keys o sesiones actuales.
6. No declarar que los datos están protegidos por cifrado de extremo a extremo integral: la rotación completa y la migración de todos los dominios no se han implementado.

## Nivel mínimo de privacidad y seguridad para continuar

La prioridad pasa a ser una protección práctica y proporcionada al uso familiar:

- **Acceso:** conservar el inicio de sesión y el aislamiento de perfiles existente. Un perfil no debe poder leer o modificar los datos privados de otro perfil salvo por las facultades administrativas ya previstas.
- **Backend:** mantener reglas Firestore que exijan autenticación y autorización por familia/perfil. No abrir colecciones ni rutas privadas para facilitar desarrollo.
- **Transporte:** usar HTTPS/TLS para comunicaciones remotas.
- **Secretos:** no incluir contraseñas, PIN, recovery keys, tokens privados ni credenciales de servicio en el repositorio, logs o código cliente.
- **Datos personales:** recopilar solo lo necesario para nutrición, entrenamiento y funcionamiento familiar. No enviar datos de salud a servicios externos o IA remota sin una decisión explícita y consentimiento.
- **Logs:** no registrar alimentos, medidas, diagnósticos, notas privadas, credenciales ni contenido de perfiles.
- **Respaldos:** conservar la posibilidad de exportar y recuperar datos; no sobrescribir ni eliminar backups existentes durante cambios ordinarios.
- **Control del usuario:** mantener separación de perfiles y ofrecer una forma clara de exportar o solicitar eliminación de sus datos cuando corresponda.

Estos puntos son el mínimo operativo que debe verificarse en las rutas existentes; este documento no certifica por sí solo que cada control esté implementado ni sustituye una auditoría.

## Qué se conserva para una futura etapa de cifrado

Se retienen en Git, sin activarlos en producción:

- Generación de DEK nueva y material de recuperación.
- Generación de nuevas claves por perfil.
- Inventario y huellas de los ocho dominios.
- Captura local de IndexedDB.
- Proyección local de datos Fito.
- Manifiesto de inventario/autenticación de backups portables.
- Pruebas automatizadas y documentación de límites conocidos.
- PR y rama de integración como referencia histórica.

Si se retoma el cifrado avanzado, primero se revisará el estado real de los datos y formatos vigentes. No se asumirá que el inventario antiguo representa los datos actuales ni se ejecutará una migración sin copia de seguridad verificada.

## Condiciones para reabrir el trabajo avanzado

Solo se reabrirá si existe una necesidad concreta, por ejemplo: uso fuera del círculo familiar, mayor exposición de datos, requisito legal/organizacional, acceso desde dispositivos no confiables o una necesidad real de revocar claves comprometidas.

Hasta entonces, la rotación integral, el cutover y el handoff avanzado quedan fuera del alcance activo.

## Regla de desarrollo desde este cierre

El trabajo de NIÚMI vuelve a sus funciones principales: registro nutricional, entrenamiento, hidratación, seguimiento, menús, inventario y experiencia de uso. Las mejoras ordinarias deben preservar los datos y los controles mínimos anteriores, pero no deben reabrir el proyecto de cifrado avanzado por defecto.

**Restricciones de coste:** no activar billing, servicios pagados ni APIs de pago.  
**Estado de despliegue:** este cierre documental no despliega a producción ni activa sincronización remota.
