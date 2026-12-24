# Family Vault: frontera de datos externos para rotación

Estado: auditoría de implementación; sin cambios de runtime, red, IndexedDB ni producción.

## Hallazgos verificados

### Fito no es un almacén externo independiente cuando la bóveda está activa

- El historial de Fito se guarda como registros locales `fitoDiario` dentro del repositorio de registros.
- La memoria local se guarda en la preferencia `fitoMemory`.
- Con `vaultDescriptor` activo, `fitoReply()` deriva al motor local; `setFitoRemotePreference()` y `setFitoCloudConsent()` rechazan escrituras remotas; la pantalla de Fito informa que no se envía contexto a Cloudflare.
- El Worker remoto de Fito lee registros y preferencias de Firestore. No ofrece una API de exportación/versionado para una instantánea de rotación.

Por tanto, el dominio de rotación `fito` debe ser una proyección autenticada de los registros y preferencias locales ya capturados en la misma transacción IndexedDB. No debe copiarse de Firestore ni tratar el contexto remoto histórico como si fuera parte de la bóveda local. El historial `fitoDiario` y `fitoMemory` se deben migrar exactamente una vez mediante sus dominios propietarios (`records` y `preferences`); la proyección Fito sirve para demostrar cobertura y evitar omisiones, no para duplicar escrituras.

### Los respaldos portables no tienen un registro local enumerable

- `family-vault-backup.mjs` crea un sobre descargable con estado familiar, claves de perfil envueltas dentro del sobre, registros, preferencias y outbox.
- Su restauración es preflight-only y no escribe en IndexedDB.
- El formato no incluye inbox, cursores, relojes vectoriales ni Fito como dominios independientes.
- La app no declara un object store dedicado a un catálogo de sobres de respaldo.

No existe una fuente fiable desde la que el migrador pueda enumerar todos los respaldos que el usuario descargó, copió o guardó fuera del dispositivo. No se debe fingir completitud con un array vacío ni con un token de revisión arbitrario. Antes de declarar la rotación integral, el flujo debe pedir al usuario que identifique los respaldos portables que desea conservar/migrar y autentique cada sobre con su contraseña de respaldo; los respaldos no presentados deben quedar explícitamente fuera del alcance y conservarse como históricos no revocados. La rotación de la bóveda no puede invalidar copias que ya se hayan exportado.

## Contrato necesario para la siguiente fase

1. Capturar registros, preferencias, outbox, inbox, relojes y metadatos/cursor en una transacción IndexedDB readonly.
2. Construir la proyección Fito a partir de las filas capturadas: historial `fitoDiario` y preferencia `fitoMemory`, conservando perfil, identidad y ciphertext de origen.
3. Exigir un manifiesto explícito de respaldos portables proporcionados por el usuario. Cada sobre debe descifrarse y validarse antes de decidir si se re-cifra bajo las claves nuevas o se archiva como histórico.
4. Calcular la revisión externa desde el contenido canónico de los manifiestos y resultados autenticados, no aceptar una cadena de revisión sin prueba.
5. Rechazar la preparación si faltan respaldos declarados, hay sobre sin autenticar, se detecta contexto Fito remoto no reconciliado o cambia la frontera de origen.
6. Mantener staging aislado. No activar lectores, no borrar datos de origen, no iniciar sincronización remota y no publicar/deployar nada.

## Conclusión

El snapshot IndexedDB de los seis almacenes locales ya tiene CI verde. La frontera externa todavía no está cerrada: los respaldos descargables requieren declaración/autenticación explícita y Fito debe derivarse del mismo snapshot local, no de Firestore. Hasta que exista ese manifiesto verificable, no se debe ejecutar ni declarar completa la rotación de ocho dominios.
