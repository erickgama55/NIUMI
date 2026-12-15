# Firebase — NIÚMI 3.0

## Proyecto y rutas

- Firebase project ID: `niumioax`
- Grupo de acceso: `niumioax-main`
- Reglas: `firebase/firestore.rules`
- Firebase Authentication usa cuentas individuales con correo verificado.
- No se usan Cloud Functions ni service accounts para aceptar invitaciones.

## Crear la cuenta administradora inicial

El primer administrador se configura manualmente; no existe un mecanismo de “primer usuario que se registra se vuelve admin”.

1. En Firebase Authentication crea la cuenta administradora.
2. Verifica el correo de esa cuenta.
3. Copia su UID.
4. En Firestore crea `groups/niumioax-main/members/{UID}` con estos campos:

Campos del documento:

```text
uid        string    UID_DE_FIREBASE
email      string    correo-verificado@example.com
role       string    admin
status     string    active
joinedAt   timestamp Timestamp actual de Firestore
bootstrap  boolean   true
```

`joinedAt` debe ser un Timestamp real de Firestore, no una cadena. El valor `email` debe coincidir con el correo verificado de Firebase Authentication.

## Publicar reglas e índices

El Worker de Fito consulta registros mediante el par `profileId` + `createdAt`; el índice compuesto correspondiente está definido en `firestore.indexes.json`.

Con Firebase CLI:

```bash
firebase deploy --only firestore:rules,firestore:indexes --project niumioax
```

La creación del índice puede tardar unos minutos. No actives facturación.

## Publicar solo las reglas

Con Firebase CLI instalado y autenticado:

```bash
npm install -g firebase-tools
firebase login
firebase deploy --only firestore:rules --project niumioax
```

También puedes copiar `firestore.rules` desde Firebase Console → Firestore Database → Rules y pulsar Publish. No actives facturación.

Antes de producción revisa `RULES-TEST-MATRIX.md` y ejecuta los casos con Firebase Emulator Suite o en un proyecto de pruebas.

## Invitaciones

- El administrador crea invitaciones desde Grupo familiar.
- Cada invitación queda ligada a un correo, expira en 1, 3 o 7 días y tiene token aleatorio de 256 bits.
- NIÚMI no envía correos. El administrador comparte el enlace por un canal privado.
- La persona debe verificar ese mismo correo y aceptar el token. La aceptación y la creación/reactivación de membresía ocurren en una transacción.
- Un token aceptado o revocado no puede volver a utilizarse.

## Modelo de datos y privacidad

- `groups/niumioax-main/members/{uid}`: rol y estado de membresía.
- `groups/niumioax-main/invitations/{tokenId}`: invitaciones privadas.
- `users/{uid}/records/{recordId}`: registros personales.
- `users/{uid}/preferences/{key}`: perfil, preferencias y memoria estructurada de Fito.
- `users/{uid}/devices/{deviceId}`: metadatos de dispositivos.
- `users/{uid}/consents/fitoIA`: consentimiento de IA para esa cuenta.

Las reglas permiten que una cuenta activa y verificada lea/escriba únicamente bajo su propio UID. El administrador de NIÚMI puede consultar metadatos de integrantes e invitaciones, pero no los registros, preferencias, dispositivos, memoria ni conversaciones de otros UID. Firestore no usa cifrado de extremo a extremo en esta versión: el proveedor Firebase y quienes tengan privilegios de proyecto pueden acceder a los datos conforme a sus permisos. La bóveda cifrada es local y pausa la sincronización en nube.

**Límite importante:** esta separación aplica al rol de administrador dentro de la aplicación y a las operaciones normales sujetas a Firestore Rules. Quien tenga permisos de propietario/editor del proyecto Firebase puede modificar las reglas o consultar los datos desde Firebase Console; limita esos permisos a personas de confianza.

El consentimiento de Fito se guarda en `users/{uid}/consents/fitoIA`. El Worker lo verifica antes de leer perfil, preferencias, memoria o registros. El consentimiento no se exporta ni se transfiere con respaldos; cada cuenta debe aceptarlo por separado.

## Migración de perfiles locales anteriores

- Cada integrante exporta su propio perfil desde Grupo familiar, validando su PIN individual de seis dígitos. Ese PIN es una comprobación local de migración, no una identidad de servidor ni una protección criptográfica fuerte frente a alguien con acceso al almacenamiento del navegador.
- El respaldo individual se cifra con una contraseña nueva elegida por esa persona. No se exportan PIN, consentimiento IA ni datos de otros perfiles.
- En otro navegador/dispositivo, la persona inicia sesión con su cuenta invitada e importa el respaldo cifrado.
- No importes en el navegador que ya contiene datos vinculados a otra cuenta; NIÚMI bloquea esa operación para evitar mezclar registros.
- Después de exportar todos los perfiles, finaliza la migración en el dispositivo antiguo. La lista anterior se archiva; los registros no se borran y pueden volver a exportarse con el PIN individual.
