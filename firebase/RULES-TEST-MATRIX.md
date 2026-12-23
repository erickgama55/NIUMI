# NIÚMI 3.0 — matriz de validación de Firestore Rules

Estas pruebas se ejecutan con Firebase Emulator Suite en CI (proyecto `demo-*`, sin producción). La suite de transporte de época v2 vive en `tests/firebase-emulator-family-vault-transport.mjs`; diseño y límites en `docs/FIRESTORE-EPOCH-RULES-V2.md`. **No desplegar reglas hasta decisión explícita de Erick.**

| Actor | Operación | Resultado esperado |
|---|---|---|
| Miembro A verificado y activo | Leer `users/A/records` | Permitido
| Miembro A verificado y activo | Leer/escribir `users/A/preferences` y `users/A/devices` | Permitido
| Miembro A verificado y activo | Eliminar `users/A/consents/fitoIA` | Denegado |
| Miembro A verificado y activo | Crear/actualizar `users/A/consents/fitoIA` con `enabled=true` | Permitido |
| Miembro A verificado y activo | Revocar consentimiento con `enabled=false` | Permitido |
| Miembro A verificado y activo | Leer `users/B/consents/fitoIA` | Denegado |
| Miembro A verificado y activo | Leer/escribir `users/B/records` | Denegado |
| Administrador verificado y activo | Listar `groups/niumioax-main/members` | Permitido |
| Administrador verificado y activo | Leer `users/B/records` o `users/B/consents/fitoIA` | Denegado
| Administrador verificado y activo | Leer `users/B/preferences` o `users/B/devices` | Denegado |
| Administrador verificado y activo | Crear invitación pendiente con token hexadecimal de 64 caracteres, correo válido y fechas Timestamp | Permitido |
| Administrador verificado y activo | Crear invitación con ID que no tenga 64 caracteres hexadecimales | Denegado |
| Administrador verificado y activo | Crear invitación con correo mal formado o fechas que no sean Timestamp | Denegado |
| Administrador verificado y activo | Crear invitación con caducidad superior a 8 días | Denegado |
| Invitado con correo coincidente y verificado | Leer su invitación pendiente | Permitido |
| Invitado con correo distinto | Leer invitación de otra persona | Denegado |
| Invitado con correo no verificado | Leer/aceptar invitación | Denegado |
| Invitado correcto | Aceptar invitación y crear membresía en una sola transacción, vinculando `invitedBy` al `createdBy` de la invitación | Permitido |
| Invitado correcto | Crear membresía con campos adicionales o `invitedBy` falsificado | Denegado |
| Invitado correcto | Reutilizar token ya aceptado o usarlo para reactivarse tras revocación | Denegado |
| Invitado correcto | Aceptar invitación caducada | Denegado |
| Miembro revocado | Leer/escribir `users/{uid}/records` y preferencias | Denegado |
| Miembro revocado | Leer su propio consentimiento de Fito y cambiarlo a `enabled=false` | Permitido |
| Miembro revocado | Crear/actualizar consentimiento con `enabled=true` | Denegado |
| Miembro revocado | Cambiar su consentimiento de Fito a `enabled=true` | Denegado |
| Miembro revocado con nueva invitación | Reactivar su propio UID en transacción de aceptación | Permitido |
| Usuario sin membresía | Leer/escribir datos personales en Firestore | Denegado |
| Cualquier usuario | Leer rutas no declaradas | Denegado |

## Casos transaccionales y de sesión

1. Aceptación válida: actualizar invitación `pending → accepted` y crear/actualizar la membresía `revoked → active` en la misma transacción.
2. Aceptación parcial: intentar actualizar solo la invitación o solo la membresía; debe fallar.
3. Carrera de dos dispositivos: ambos intentan aceptar el mismo token; solo una transacción debe completar.
4. Revocación durante sesión: revocar la membresía y repetir lectura de registros; debe fallar en la siguiente operación. La app debe detectar el cambio por el listener de membresía y detener la sincronización.
5. Cambio de cuenta en el mismo navegador: confirmar que los datos locales vinculados a UID A se ocultan al iniciar sesión con UID B y que no se exportan ni sincronizan para UID B.
6. Primera vinculación: con datos locales sin `_accountUid`, confirmar que la app solicita permiso explícito antes de asociarlos a la cuenta.
7. Acceso administrativo: confirmar que el administrador ve correo/rol/estado de integrantes, pero no puede consultar documentos bajo `users/{otroUid}`.
8. Consentimiento Fito: con `enabled=false` o sin documento `consents/fitoIA`, el Worker debe rechazar la solicitud antes de leer perfil, preferencias, memoria o registros.
9. Consentimiento Fito: con `enabled=true`, el Worker solo debe recuperar documentos bajo el UID del token autenticado.


## Rutas explícitas

Las reglas de usuario se limitan intencionalmente a `records`, `preferences` y `devices`. El consentimiento `consents/fitoIA` tiene reglas propias. No se usa un comodín recursivo bajo `users/{uid}` porque se superpondría con el consentimiento y podría volver a permitir operaciones que su regla específica prohíbe.

## RANK — identidad pública por alias

| Actor | Operación | Resultado esperado |
|---|---|---|
| Miembro A verificado y activo | Leer/listar `rankAliases` | Permitido; solo alias, clave de alias y token opaco |
| Miembro A verificado y activo | Crear alias libre junto con su identidad privada en una transacción | Permitido |
| Miembro A verificado y activo | Registrar alias ya reservado por B | Denegado |
| Miembro A verificado y activo | Crear alias sin identidad privada correspondiente | Denegado |
| Miembro A verificado y activo | Cambiar alias propio creando el nuevo y retirando el anterior en una transacción | Permitido |
| Miembro A verificado y activo | Modificar o borrar directamente un alias público | Denegado |
| Miembro A verificado y activo | Leer identidad privada de otro UID | Denegado |
| Miembro A verificado y activo | Leer/listar identidades privadas de perfiles | Denegado salvo lectura individual propia |
| Usuario sin membresía o miembro revocado | Leer o escribir alias públicos o identidad RANK | Denegado |
| Cualquier usuario | Publicar email, UID, nombre real o campos extra en alias público | Denegado por esquema estricto |

El documento público `rankAliases/{aliasKey}` no contiene UID, correo ni identificador de perfil. La relación de propiedad queda en `users/{uid}/rankProfiles/{profileId}`, accesible solo al UID autenticado. La reserva, publicación y cambio de alias deben ejecutarse como una única transacción Firestore. La puntuación competitiva todavía no se escribe en esta colección ni se confía al cliente.


## Family Vault — transporte de época v2 (emulador)

Cubierto por `tests/firebase-emulator-family-vault-transport.mjs` (permitir/denegar):

| Actor | Operación | Resultado esperado |
|---|---|---|
| Miembro activo verificado, sin head de época | Crear/leer/listar sobre v1 propio | Permitido |
| Miembro activo verificado, sin head | Crear sobre v2 | Denegado |
| Otro miembro o admin | Leer/escribir operaciones, manifiesto o head de otra cuenta | Denegado |
| Sin membresía, correo no verificado, revocado o anónimo | Leer/escribir bajo su propio UID | Denegado |
| Miembro | Sobre con campos extra, esquema 3, perfil/recordId que no coincide, cipher/IV/base64 inválidos, >700 000 caracteres, fecha no ISO, ID inválido | Denegado |
| Miembro | Actualizar o borrar operación/manifiesto/head; rutas no declaradas | Denegado |
| Miembro | Publicar manifiesto génesis válido; manifiesto con campos extra, autenticador inválido, predecesor en secuencia 1, sin `owner`, >129 perfiles | Permitido / Denegado |
| Miembro | Head génesis secuencia 1 con manifiesto coincidente (o lote atómico manifiesto+head) | Permitido |
| Miembro | Head que salta el génesis, apunta a manifiesto ausente, reescritura sin cambio, listar heads | Denegado |
| Miembro con head publicado | Subir sobre v1 (downgrade), v2 de época vieja/forjada/futura, v2 sin `epochId`, v2 de perfil fuera del manifiesto | Denegado |
| Sobre v2 con secuencia incoherente | `epoch` distinto de `epochSequence`, o ambos distintos de `head.epochSequence` aunque `epochId` coincida | Denegado |
| Miembro con head publicado | Subir v2 de la época actual y perfil del manifiesto | Permitido |
| Miembro | Crecer perfiles en la misma época (superconjunto estricto, identidad de época inmutable) | Permitido |
| Miembro | Encoger, sustituir o re-publicar el mismo conjunto de perfiles; crecer cambiando `restoreFingerprint`/`createdAt` | Denegado |
| Miembro sin head | Publicar manifiesto de secuencia >1 | Denegado |
| Miembro con head | Publicar manifiesto de otra bóveda, secuencia futura lejana o histórica (backfill) | Denegado |
| Miembro | Head génesis apuntando a manifiesto malformado preexistente | Denegado |
| Miembro | Colar una subida v1 en el lote atómico que publica el head génesis | Denegado (lote completo) |
| Miembro | Avanzar época secuencia +1 con predecesor correcto | Permitido |
| Miembro | Downgrade de head, salto de secuencia, bifurcación (predecesor incorrecto), cambiar `vaultId` | Denegado |
| Miembro revocado tras publicar | Leer operación/manifiesto/head o subir v2 | Denegado de inmediato |

Las reglas no pueden verificar el HMAC del manifiesto ni el autenticador de
época de la operación, ni el contenido cifrado: eso lo verifica el cliente
antes de aplicar. Ver `docs/FIRESTORE-EPOCH-RULES-V2.md`.
