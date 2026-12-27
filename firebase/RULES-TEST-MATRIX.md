# NIÚMI 3.0 — matriz de validación de Firestore Rules

Estas pruebas deben ejecutarse con Firebase Emulator Suite o en un proyecto de pruebas antes de producción. No se han ejecutado todavía en esta entrega.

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

## Family Vault — época numérica y ancla remota

| Actor | Operación | Resultado esperado |
|---|---|---|
| Miembro verificado y activo, sin ancla | Crear operación opaca | Denegado |
| Miembro verificado y activo | Crear ancla inicial sin manifiesto en el mismo batch | Denegado |
| Miembro verificado y activo | Crear manifiesto de génesis y ancla en el mismo batch, enlazando hash y época | Permitido |
| Miembro verificado y activo | Crear operación cuya época coincide con el ancla activa | Permitido |
| Miembro verificado y activo | Crear operación con época anterior o futura | Denegado |
| Miembro verificado y activo | Avanzar ancla exactamente una época junto con su manifiesto inmutable | Permitido |
| Miembro verificado y activo | Saltar épocas o romper la cadena de hashes | Denegado |
| Miembro de otro UID o usuario anónimo | Leer o escribir operaciones/anclas ajenas | Denegado |
| Cualquier miembro | Actualizar o eliminar una operación ya creada | Denegado |

La publicación inicial del manifiesto y del ancla, así como cada avance, deben ocurrir en un mismo batch; las reglas enlazan el hash y el número de época del ancla con el manifiesto inmutable mediante `getAfter()`. El transporte local exige una época positiva y puede validar el sobre contra `expectedEpoch`. Estas reglas siguen siendo candidatas: no desplegar a producción ni habilitar el coordinador de sincronización.
