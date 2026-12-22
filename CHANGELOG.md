# Registro de cambios

Los cambios relevantes de este proyecto se documentan en este archivo, conforme a Keep a Changelog y al versionado semántico.

## [Sin publicar]

### Agregado

-Fachada interna AP: el certificado y la llave del servidor y la CA de los clientes también se aceptan como PEM en base64 de una sola línea (`AP_IDENTITY_SERVER_CERT_PEM_BASE64`, `AP_IDENTITY_SERVER_KEY_PEM_BASE64`, `AP_IDENTITY_CLIENT_CA_PEM_BASE64`), para runtimes como ECS que solo entregan variables de entorno. Por cada pieza se usa la ruta o el PEM, no ambos; un valor que no contiene un PEM detiene el arranque.
-Endpoint `POST /auth/confirm-email/resend` (alcance `auth:confirm-email`) para reenviar el código de confirmación: genera un código nuevo, invalida el anterior y lo envía por correo, de modo que una cuenta en estado `C` con el código vencido, invalidado o perdido ya puede confirmarse. Solo actúa sobre cuentas por confirmar que aceptaron los términos; para cualquier otra responde igual (200, `correo_enviado: true`) y no envía nada, así que no revela qué correos existen ni su estado. Límites por correo y por IP con los mismos topes de la solicitud del código de acceso (`RATE_LIMIT_LOGIN_CODE_PER_IDENTIFIER`, `RATE_LIMIT_LOGIN_CODE_PER_IP`) y contador propio. Documentado en OpenAPI (`docs/openapi.json`).
-Firma de los tokens de acceso en RS256: `JWT_PRIVATE_KEY` o `JWT_PRIVATE_KEY_FILE` (llave RSA de al menos 2048 bits), con `kid` (huella RFC 7638) en la cabecera del token. `Back_FVL_HPP` solo recibe la llave pública y no puede emitir tokens. En `prd` es obligatoria.
-Endpoint público `GET /.well-known/jwks.json` (sin API Key, con `Cache-Control: public, max-age=300`) con las llaves públicas vigentes; documentado en OpenAPI (`docs/openapi.json` regenerado).
-Rotación sin cortar sesiones: `JWT_PREVIOUS_PUBLIC_KEYS` o `JWT_PREVIOUS_PUBLIC_KEYS_FILE` mantienen publicada y aceptada la llave anterior hasta que venza su último token.
-`npm run llaves:generar` (`scripts/generar-llaves-jwt.ts`): crea un par de desarrollo con permisos 700/600, no sobrescribe y nunca imprime la llave privada.
-`.gitignore` ignora también `*.pem`, `*.key`, `*.p12` y `.keys/`.
-Permiso `hpp:sync` (`PERMISOS.hppSync`) para la sincronización de la atención de hemorragia posparto. Las API Key nuevas de tipo `mobile` lo incluyen; el servicio que lo exige es el microservicio `Back_FVL_HPP` (repositorio propio), que lee la tabla `dbo.api_key` y verifica los tokens de acceso con el mismo secreto, emisor y audiencia. `db/login/scripts/grant-hpp-sync.sql` (carpeta del proyecto) se lo da a una instalación ya registrada (por nombre, una a la vez).
-Inicio de sesion con codigo de 6 digitos enviado por correo y tabla `dbo.codigo_login`.
-Endpoint `POST /auth/login/code` para verificar el codigo y obtener los tokens.
-Variables `LOGIN_CODE_TTL_MINUTES` (10), `LOGIN_CODE_MAX_ATTEMPTS` (5), `RATE_LIMIT_LOGIN_CODE_PER_IDENTIFIER` (5) y `RATE_LIMIT_LOGIN_CODE_PER_IP` (20).
-Catálogos geográficos DANE: tablas `catalogo_departamento` (33) y `catalogo_municipio` (1.120) en `db/init/02-catalogos-geograficos.sql`, con códigos `VARCHAR`.
-Endpoints `GET /catalog/get-departments` y `GET /catalog/get-municipalities?department=NN`, protegidos solo con API Key (alcance `catalog:read`), sin token de usuario para poder usarse en el registro. Las API Key emitidas antes no tienen el alcance y deben reemitirse en `/installations/register`.
-Catálogo de roles: tabla `catalogo_rol` (5 filas, código numérico) en `db/init/03-catalogo-rol.sql` y endpoint `GET /catalog/get-roles`, con el mismo alcance `catalog:read`.
-Tabla `dbo.codigo_confirmacion` para almacenar el hash argon2id del código de confirmación.
-Variables `CONFIRM_CODE_TTL_HOURS`, `CONFIRM_CODE_MAX_ATTEMPTS`, `RATE_LIMIT_CONFIRM_PER_IDENTIFIER` y `RATE_LIMIT_CONFIRM_PER_IP` para configurar la vigencia, los intentos y los límites de frecuencia.

### Cambiado

-`JWT_ACCESS_SECRET` (HS256 con secreto compartido) queda **obsoleto**: es opcional, solo sirve como transición (acepta los HS256 aún vigentes) y no se admite en `prd`. Sin llave privada ni secreto el servicio no arranca. Al arrancar con solo el secreto registra una advertencia.
-`docker-compose.yml` ya no exige `JWT_ACCESS_SECRET`: pasa `JWT_PRIVATE_KEY`, `JWT_PREVIOUS_PUBLIC_KEYS` y `JWT_ACCESS_SECRET` vacíos por omisión y el servicio valida al arrancar.
-Migración sin cortar sesiones: 1) rotar el secreto HS256 que estuvo publicado; 2) `Back_FVL_HPP` con `JWT_PUBLIC_KEY` y el secreto aún definido (acepta los dos algoritmos); 3) Login con `JWT_PRIVATE_KEY` y el secreto aún definido; 4) pasada la vida útil del token (`JWT_ACCESS_TTL`, 15 min por omisión) retirar `JWT_ACCESS_SECRET` de los dos servicios.
-`.env` deja de versionarse: `.gitignore` ignora `.env`, `.env.*` (menos `.env.example`) y `*.asc`, y el archivo se retiró del índice de git sin reescribir el historial. Las claves que estuvieron en el historial deben rotarse (lista de nombres en `aidlc-docs/construction/uow-hu-01/code/secret-rotation-list.md`).
-`docker-compose.yml`: `MSSQL_SA_PASSWORD` es obligatoria y ya no trae valor por defecto; quien use `--profile local-db` debe definirla en su `.env`.
-Las API Key emitidas antes de esta versión no tienen el permiso `hpp:sync`: reemitirlas en `/installations/register` o aplicar `db/login/scripts/grant-hpp-sync.sql` (carpeta del proyecto) a cada instalación.
-`POST /auth/login` solicita el codigo con el correo. Antes de desplegar el servicio, aplicar `db/init/06-codigo-login.sql` por separado con sqlcmd en la base desplegada compartida.
\-`POST /auth/register` exige `codigo_departamento`, `codigo_municipio` y `codigo_rol`, que se guardan en `usuario` (columnas `NOT NULL` con FK a los catálogos, `db/init/04-usuario-catalogos.sql`). Un código inexistente responde `400 CATALOGO_INVALIDO`. Los clientes actuales deben enviar los tres campos.
-La confirmación de correo por enlace se reemplazó por un código OTP de 6 dígitos enviado por correo. Antes del despliegue del servicio es obligatorio aplicar `db/init/02-codigo-confirmacion.sql` por separado del esquema general, porque la base de datos desplegada es compartida con otra aplicación.

### Eliminado

-La contrasena del registro y del inicio de sesion: ningun endpoint la recibe y la columna `pass_hash` se elimina de `usuario` (`db/init/05-usuario-sin-password.sql`).
-El token JWT de confirmación y las variables `JWT_CONFIRM_SECRET` y `JWT_CONFIRM_TTL`.
-Endpoints de contraseña `forgot-password`, `reset-password` (GET y POST) y `change-password`, con su lógica de servicio, token de reseteo, plantilla de correo y variables `JWT_RESET_SECRET` y `JWT_RESET_TTL`.
-Endpoints de pin de acceso `/auth/pin/configurar`, `/auth/pin/verificar` y `/auth/pin/revocar`, con su servicio, repositorio, validadores y el script `db/init/02-pin-acceso.sql`. `/auth/me` ya no devuelve `pin_configurado`.
-Alcances `auth:pin` y `auth:password-reset` de las API Key. La tabla `pin_acceso` no se elimina de las bases ya creadas.

## [1.0.0] - 2026-11-11

### Agregado

-Núcleo del microservicio Express con TypeScript estricto.
-Registro de cuentas, confirmación de correo, inicio, renovación y cierre de sesión, recuperación y cambio de contraseña y consulta de perfil.
-Hash de contraseñas argon2id y tokens JWT de acceso, confirmación y reseteo en la versión inicial; los tokens de confirmación y reseteo se retiraron posteriormente.
-Refresh token rotativo almacenado como hash en la tabla LogSession.
-Desactivación de cuentas en estado `D` tras diez intentos fallidos consecutivos.
-API Key de cliente almacenada como hash SHA-256 y endpoint público de registro de instalaciones.
-Cabeceras de seguridad con Helmet, CORS por lista explícita y límites por identificador y dirección IP.
-Esquema idempotente de las tablas Usuario, LogSession y ApiKey en SQL Server, definido en archivos .sql que se aplican tanto desde la aplicación como directamente con sqlcmd.
-Creación idempotente de la base de datos por código al aplicar el esquema.
-Imagen Docker multietapa con node:24-alpine, Docker Compose con SQL Server y configuración de referencia nginx con TLS.
-Suite automatizada con Vitest y supertest.
-Guía de consumo de la API en `docs/api-guide.html`.
-Documentación interactiva con Swagger UI en `/api-docs` y documento OpenAPI 3.1 en `/api-docs.json`, con los cuerpos de petición derivados de los validadores zod.
-Documentación del consumo desde la aplicación móvil con diagramas de secuencia, diagrama de estados de la cuenta y tablas de referencia.
-Soporte de pin de acceso por cuenta: configuración, verificación como segundo factor y revocación, con el verificador cifrado con argon2id y los intentos fallidos contados aparte del bloqueo de la cuenta.
-Conexión a la instancia de SQL Server desplegada en AWS RDS, configurada por variables de entorno, con el cifrado del tráfico activo y sin validación del certificado del servidor.

### Cambiado

-Sin cambios previos: esta es la versión inicial.

### Corregido

-Sin correcciones registradas para esta versión inicial.

### Mejorado

-Sin mejoras respecto de una versión anterior: esta es la versión inicial.

## Pendientes

-Actualizar la plantilla `.env.example` antes del próximo despliegue: retirar `JWT_CONFIRM_SECRET` y `JWT_CONFIRM_TTL`, agregar `CONFIRM_CODE_TTL_HOURS`, `CONFIRM_CODE_MAX_ATTEMPTS`, `RATE_LIMIT_CONFIRM_PER_IDENTIFIER` y `RATE_LIMIT_CONFIRM_PER_IP`, y retirar `PUBLIC_BASE_URL`, que quedó sin uso.

-CAPTCHA en los formularios de solicitud y verificación del código de acceso (lineamiento 3.8).
-Endpoint administrativo para desbloquear cuentas en estado `D` (control de intentos, lineamiento 1.6.4): actualmente el operador autorizado debe usar el procedimiento `db/scripts/unlock-user.sql` directamente en la base de datos.
-OAuth 2.0 con PKCE y apertura del navegador del sistema para la aplicación móvil (lineamiento 1.6.3): esta versión usa inicio de sesión propio con refresh token.
-Autenticación de usuarios de aplicación contra el LDAP institucional (lineamiento 4.4).
-Doble factor de autenticación, en lo posible (lineamiento 3.8).

[1.0.0]: ./releases/tag/v1.0.0
