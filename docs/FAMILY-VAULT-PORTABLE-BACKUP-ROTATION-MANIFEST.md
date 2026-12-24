# Manifiesto de respaldos portables para rotación Family Vault

## Estado

Implementación de inventario y autenticación previa. No re-cifra los payloads portables, no persiste archivos y no activa ninguna generación.

## Contrato

Módulo: `family-vault-portable-backup-rotation-manifest.mjs`.

Acepta una declaración explícita:

- `mode: "provided"`: lista no vacía de archivos con ID local único, sobre cifrado y contraseña.
- `mode: "none"`: solo con `confirmedNoPortableBackups: true`.

Cada archivo proporcionado pasa por `prepareFamilyVaultBackupRestore`, que autentica la contraseña, importa y autentica el material de las claves de perfil y valida AAD, identidades, filas cifradas y consistencia del outbox. El módulo calcula una huella SHA-256 determinista del sobre y otra del manifiesto. No almacena la contraseña ni el sobre en el resultado.

## Límites deliberados

- El manifiesto solo demuestra que los archivos declarados se pudieron autenticar y validar.
- La validación usa la DEK actual autenticada para el preflight. No significa que las claves de perfil antiguas hayan sido sustituidas por claves nuevas.
- `backupPayloadsReencrypted` permanece en `false`; `requiresBackupPayloadReencryptionBeforeFullRotation` permanece en `true`.
- Los archivos que no se proporcionan no se pueden enumerar ni inspeccionar desde IndexedDB. No se afirma que hayan sido incluidos.
- Una copia histórica exportada o guardada por otro usuario no puede revocarse desde NIÚMI. La rotación solo podrá garantizar que las claves antiguas no abran los datos de la nueva generación.

## Próximo requisito

Antes de declarar rotación completa, cada respaldo declarado que se quiera mantener en formato actual debe tener un nuevo sobre construido con claves de perfil nuevas y datos re-cifrados, incluida la historia outbox y sus payloads anidados. Inbox, cursores, relojes y Fito no están representados en el formato portable v1 y deben permanecer expresamente fuera de su cobertura, salvo que se defina un formato de backup posterior que los incluya.
