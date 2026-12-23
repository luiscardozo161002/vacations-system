# Sistema de Vacaciones

Vacaciones y avisos de ausencia para RH. Monorepo con npm workspaces.

| Paquete | Contenido |
|---|---|
| `backend/` | API Hapi.js con PostgreSQL |
| `sdk/` | Cliente TypeScript de la API |
| `frontend/` | Aplicación React que consume el SDK |

## Documentación

| Documento | Contenido |
|---|---|
| [PRD](docs/PRD.md) | Producto, roles, reglas de negocio y pantallas |
| [Arquitectura](docs/ARCHITECTURE.md) | Capas, módulos, autenticación y decisiones |
| [Design System](docs/DESIGN_SYSTEM.md) | Reglas de interfaz y componentes |
| [Roadmap](docs/ROADMAP.md) | Estado y prioridades |

## Requisitos

- Node.js 24
- PostgreSQL 17, con Docker o instalado

## Arranque rápido

```bash
npm ci --legacy-peer-deps
cp backend/.env.example backend/.env
docker compose --env-file backend/.env up -d
npm run migrate --workspace=backend
npm run seed --workspace=backend
npm run build --workspace=sdk
npm run dev --workspace=backend
npm run dev --workspace=frontend
```

| Servicio | URL |
|---|---|
| API | http://localhost:3000 |
| Swagger | http://localhost:3000/documentation |
| Frontend | http://localhost:5173 |

- Sin Docker: `createdb vacations_db` en lugar de `docker compose`.
- Si el puerto 5432 está ocupado, cambia `DB_PORT` en `backend/.env` antes de levantar el contenedor.
- Los datos viven en el volumen `pgdata`; `docker compose down -v` empieza de cero.
- Si la API responde 500 tras bajar cambios, falta una migración.

## Configuración

Todas las variables del backend están en [`backend/.env.example`](backend/.env.example), cada una con su descripción y valor por defecto. Los schemas se validan al arrancar en [`config/index.js`](backend/src/config/index.js). Las del frontend (`VITE_*`) están en [`frontend/.env.example`](frontend/.env.example).

| Variable | Regla |
|---|---|
| `DB_NAME`, `DB_USER`, `JWT_SECRET` | Obligatorias |
| `JWT_SECRET` | Con `NODE_ENV=production`, al menos 32 caracteres |
| `TRUSTED_PROXIES` | IPs o rangos CIDR (`100.64.0.0/10`) de los proxies delante de la API; vacía si no hay proxy |
| `COOKIE_SAME_SITE` | `Lax` (por defecto), `Strict` o `None` para las cookies de sesión; ver "Seguridad" |
| `API_DOCS_ENABLED` | La documentación (`/documentation`, `/swagger.json`) se publica solo si es `true`; por defecto, apagada en producción |
| `MAX_RESET_REQUESTS_PER_EMAIL`, `MAX_RESET_REQUESTS_PER_IP`, `RESET_REQUESTS_WINDOW_MINUTES` | Tope de correos de recuperación por dirección y por IP dentro de la ventana |
| `PDF_DEFAULT_PHONE` | Teléfono del PDF cuando la empresa no tiene |
| `PUBLIC_API_URL` | Dirección pública de la API, con la que se arman los enlaces a los logotipos de las empresas; en producción debe ser `https://` (en Railway, el dominio de la API) |
| `COMPANY_LOGO_MAX_BYTES` | Tamaño máximo del logotipo de una empresa (1 MB por defecto) |

Una variable inválida detiene el arranque y nombra la variable. Con `NODE_ENV=production` el arranque además se niega si falta `DB_PASSWORD`, si `JWT_SECRET` parece un valor de ejemplo o tiene menos de 32 caracteres, si `FRONTEND_URL`, `PUBLIC_API_URL` o `CORS_ORIGINS` no son `https://` explícitos (sin comodines) o si `MAIL_DRIVER` no es `resend`.

## Seguridad

- Los accesos se revocan al instante: desactivar la cuenta, cambiar rol, sedes o contraseña invalida los tokens vigentes (`users.token_version`) y las sesiones de renovación.
- La sesión del navegador vive en cookies `httpOnly` (`vm_access` y `vm_refresh`, `Secure` en producción): el JavaScript de la página nunca ve los tokens y no se guardan en `localStorage`. Con "Recordarme" la cookie de renovación dura `REFRESH_TOKEN_TTL_DAYS`; sin él se borra al cerrar el navegador. La API acepta cookies solo en peticiones con `Origin` permitido por `CORS_ORIGINS`, y `SameSite` frena el CSRF.
- Las cookies exigen que la web y la API sean del mismo sitio: en producción usa un dominio propio para cada una (`app.dominio.com` y `api.dominio.com`). Los dominios `*.up.railway.app` son de sitios distintos y el navegador no enviaría las cookies con `Lax`.
- Los clientes que no son navegador (scripts, Bruno, pruebas) siguen recibiendo `accessToken` y `refreshToken` en el cuerpo de la respuesta y usan `Authorization: Bearer`.
- Los intentos fallidos de inicio de sesión se cuentan de forma atómica por cuenta (bloqueo tras `MAX_FAILED_LOGIN_ATTEMPTS`) y por IP, y las solicitudes de recuperación por correo y por IP. Los contadores viven en la tabla `rate_limits`, así que valen aunque haya varias instancias; se purgan a diario.
- Un usuario inexistente, uno con contraseña incorrecta y uno inactivo responden igual hasta que se demuestra la contraseña, y el tiempo de respuesta no distingue entre ellos.
- Cambiar el correo desde el perfil exige la contraseña actual. Las contraseñas llevan letra y número, entre `PASSWORD_MIN_LENGTH` y 72 caracteres.
- Los logotipos de empresa se suben desde el formulario de empresa (solo el Superusuario), se guardan en la base de datos y solo aceptan PNG o JPG verificados por su contenido, de hasta `COMPANY_LOGO_MAX_BYTES`. La API no descarga nada de internet para los avisos en PDF. `GET /api/v1/companies/{id}/logo` es público porque los correos y la pantalla de acceso lo necesitan, y se sirve con `nosniff` y CSP restrictiva.
- Las exportaciones CSV neutralizan fórmulas (`=`, `+`, `-`, `@`), y la API rechaza bytes nulos en cualquier parte de la petición.
- La API responde con CSP restrictiva, `no-store`, HSTS, `nosniff` y `X-Frame-Options: DENY`; la web con CSP (`script-src 'self'`), HSTS y `frame-ancestors 'none'`.
- [`security.test.js`](backend/test/security.test.js) es la suite de pentesting y corre en cada `npm test`: tokens falsificados, fuerza bruta concurrente, enumeración de usuarios, aislamiento por sede y por empleado, inyección y entradas hostiles, subida de logotipos, CORS, cabeceras y revocación.

## Datos de desarrollo

`npm run seed --workspace=backend` borra la base y carga JUÁREZ DE ORIENTE (JOR) y THH (solo su organización, sin empleados): de JOR, sus sedes, un departamento por sede (Campeche e Hidalgo), y los empleados que haya en `backend/src/db/seed-data/jo-employees.json`, con sus saldos de vacaciones del periodo vigente calculados por antigüedad. Ese archivo tiene datos personales, por eso no está en git: se copia a mano con el formato de `jo-employees.example.json`, y sin él el seed no carga empleados. Los empleados no tienen turno. Si existe `backend/src/db/seed-data/jo-notices.json` (también fuera de git; formato en `jo-notices.example.json`, ruta en `SEED_NOTICES_FILE`), el seed carga además sus avisos de ausencia, solo los de empleados ya registrados y sin crear empleados nuevos: los aprobados quedan aprobados a nombre de quien tiene a cargo la sede del empleado, los no aprobados quedan cancelados, y las vacaciones aprobadas que caen en el periodo vigente descuentan sus días del saldo. Si la observación del último aviso de vacaciones del periodo dice cuánto resta (`RESTAN 7 DIAS`, `RESTA 1 HORA`) o `FIN DE PERIODO VACACIONAL`, ese resto es el saldo disponible. No corre con `NODE_ENV=production`; en producción los avisos se cargan con `npm run notices:import` después de `bootstrap`.

Contraseña de las cuentas: la de `SEED_PASSWORD` en `backend/.env` (`.env.example` trae `Vacaciones2026!`); sin esa variable el seed no corre. Solo para desarrollo.

| Usuario | Correo | Rol | Empleado |
|---|---|---|---|
| `sysadmin` | sysadmin@grupo-jo.com | SUPERUSER | — |
| `r.jimenez` | r.jimenez@jo.com.mx | USER | — |

`r.jimenez` atiende `JOR_CAMP` y `JOR_HGO`.

Con `NODE_ENV=test` el seed carga en su lugar los datos ficticios de [`backend/test/seeds`](backend/test/seeds), que usan las pruebas.

## Arranque de producción

Con `NODE_ENV=production` y las variables de `backend/.env` ya configuradas, una base nueva se deja lista con tres comandos, sin borrar nada:

```bash
npm run migrate --workspace=backend
npm run bootstrap --workspace=backend
npm run user:create --workspace=backend -- --email admin@empresa.com --role SUPERUSER
```

- `migrate` crea las tablas, los roles y los permisos.
- `bootstrap` inserta lo que falte: empresa, sedes, turnos, departamentos, reglas de acumulación, motivos y, si existe el archivo de `SEED_EMPLOYEES_FILE`, los empleados con su saldo del periodo vigente. Es idempotente: no pisa lo que RH ya editó y puede repetirse. Los empleados que aún no cumplen su primer año no reciben periodo: se les abre el día que lo cumplen. Cada empleado del archivo puede traer `"shift": "OFICINAS"` u `"OPERACIONES"` (código del turno); `bootstrap` lo asigna también a quien ya existe sin turno y nunca cambia uno ya asignado. Además de JOR, `bootstrap` da de alta TRANSPORTES HIDRO HIDALGUENSES (THH) con sus sedes Hidalgo, Puebla y Aguascalientes y los departamentos Oficina y Operativo de cada una (Aguascalientes solo Operativo). Un empleado puede traer `"department": "THH_HGO_OFI"` (código del departamento) en lugar de depender de su sede; ese código manda, y si no existe el arranque se detiene sin cargar nada. Para cargar THH se apunta a sus archivos (`thh-employees.json` y `thh-notices.json`, fuera de git igual que los de JO): `SEED_EMPLOYEES_FILE=src/db/seed-data/thh-employees.json npm run bootstrap --workspace=backend` y después `SEED_NOTICES_FILE=src/db/seed-data/thh-notices.json npm run notices:import --workspace=backend`.
- Los periodos de vacaciones siguen la Ley Federal del Trabajo: abren el día en que el empleado cumple cada año de servicio, con los días de la regla de acumulación para esa antigüedad, y se pueden disfrutar hasta el día anterior al siguiente aniversario; lo no usado se pierde. Quien aún no cumple su primer año queda registrado con 0 días disponibles y se le muestra la fecha de apertura (el correo de acceso también le dice el periodo que abrirá). El proceso diario del API corre al arrancar y un segundo después de la medianoche de `TIME_ZONE`, así que abre el periodo el mismo día del aniversario y avisa de la apertura al empleado (en el sistema y por correo) y a quien tiene a cargo su sede; además avisa un mes antes del vencimiento (`REMINDER_DAYS`) al empleado, dentro del sistema y por correo, y a quien tiene a cargo su sede, y felicita por correo y dentro del sistema a quien cumple años; esos correos son automáticos y piden no responderlos.
- Al crearse una solicitud pendiente, quien tiene a cargo la sede del empleado y puede aprobar recibe un correo con el motivo, las fechas y el tiempo.
- `user:create` da de alta un SUPERUSER o un USER (este último con `--branches JOR_CAMP,JOR_HGO`) con una contraseña temporal que se imprime una sola vez; la persona debe cambiarla al entrar. `--username` es opcional y por defecto sale del correo. Los accesos de empleados se dan desde Empleados, con el correo de acceso.

## Despliegue en Railway

Dos servicios y una base de datos, todos en un proyecto de Railway:

| Servicio | Imagen | Qué hace |
|---|---|---|
| `api` | [`backend/Dockerfile`](backend/Dockerfile) | Aplica las migraciones al arrancar y levanta la API |
| `web` | [`frontend/Dockerfile`](frontend/Dockerfile) | Compila el SDK y el frontend y los sirve con Caddy ([`Caddyfile`](frontend/Caddyfile)) |
| `Postgres` | plantilla de Railway | Base de datos; `api` la alcanza por la red privada |

Los Dockerfiles se construyen desde la raíz del repo (`docker build -f backend/Dockerfile .`), y el job `docker-build` de [`ci.yml`](.github/workflows/ci.yml) comprueba en cada PR que ambas imágenes compilan. El despliegue lo hace Railway desde su panel, conectado al repo en GitHub, sin CLI ni job de deploy en CI:

1. Crea el proyecto y añade `Postgres` desde la plantilla de bases de datos.
2. Añade dos servicios desde el repo de GitHub, `api` y `web`, con la rama `main` y el directorio raíz `/`.
3. En cada servicio, define la variable `RAILWAY_DOCKERFILE_PATH`: `backend/Dockerfile` en `api` y `frontend/Dockerfile` en `web`.
4. En `api`, pon el healthcheck en `/api/v1/health`.
5. Activa "Wait for CI" en ambos para que solo se despliegue lo que pasó las pruebas.
6. Pon las variables de abajo y asigna a cada servicio un dominio propio del mismo sitio (por ejemplo `app.sistemas-cj.com` para `web` y `api.sistemas-cj.com` para `api`): las cookies de sesión no viajan entre los dominios `*.up.railway.app`, que son de sitios distintos.

Variables de `api` (las de `DB_*` referencian al servicio `Postgres`; el resto está en [`backend/.env.example`](backend/.env.example)):

| Variable | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | `${{Postgres.PGHOST}}`, `${{Postgres.PGPORT}}`, `${{Postgres.PGDATABASE}}`, `${{Postgres.PGUSER}}`, `${{Postgres.PGPASSWORD}}` |
| `JWT_SECRET` | Cadena aleatoria de al menos 32 caracteres |
| `FRONTEND_URL`, `CORS_ORIGINS` | Dirección pública de `web` |
| `TRUSTED_PROXIES` | `100.64.0.0/10`, el rango de la red de Railway; sin él todos los inicios de sesión parecen venir de la misma IP |
| `MAIL_DRIVER`, `RESEND_API_KEY`, `MAIL_FROM` | `resend`, la llave y un remitente del dominio verificado |
| `PDF_DEFAULT_PHONE` | Teléfono que imprime el aviso cuando la empresa no tiene uno |

Los valores de arriba se pueden pegar en el "Raw Editor" de variables de cada servicio: la plantilla se mantiene fuera de git en `backend/.env.railway` y `frontend/.env.railway` (los archivos `.env.*` están ignorados), con `JWT_SECRET` y la llave de Resend ya puestos. Las referencias `${{Postgres.PG*}}`, `${{web.RAILWAY_PUBLIC_DOMAIN}}` y `${{api.RAILWAY_PUBLIC_DOMAIN}}` suponen que los servicios se llaman `api`, `web` y `Postgres`; si se llaman distinto, cambia el nombre en la referencia. Nunca pegues la contraseña de la base: usa la referencia.

Variables de `web` (se hornean al compilar, así que cambiarlas exige redesplegar): `VITE_API_BASE_URL` con la dirección pública de `api` (el build falla si falta), `API_ORIGIN` con la misma dirección (la CSP de Caddy la usa en `connect-src`, se lee al arrancar), y las de [`frontend/.env.example`](frontend/.env.example) que cambien respecto a `api` (`VITE_APP_NAME`, `VITE_RESET_PASSWORD_PATH`, `VITE_PASSWORD_MIN_LENGTH`, `VITE_LOCKOUT_MINUTES`).

La carga inicial (`bootstrap` y `user:create`) se corre una vez desde tu equipo contra la base de producción. En la pestaña de conexión de `Postgres` activa el acceso público y copia host, puerto, usuario, contraseña y base; exporta `NODE_ENV=production`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` y `JWT_SECRET` en tu terminal (sin guardarlos en `backend/.env`), corre los dos comandos de "Arranque de producción" y desactiva el acceso público al terminar.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev --workspace=backend` | API con reinicio automático |
| `npm run start --workspace=backend` | API sin reinicio |
| `npm run migrate --workspace=backend` | Aplica migraciones |
| `npm run migrate:rollback --workspace=backend` | Revierte el último batch (`-- --all` revierte todo) |
| `npm run migrate:make --workspace=backend -- <nombre>` | Crea una migración |
| `npm run seed --workspace=backend` | Borra e inserta los datos de desarrollo |
| `npm run bootstrap --workspace=backend` | Inserta los datos base que falten, también en producción |
| `npm run notices:import --workspace=backend` | Carga los avisos de `jo-notices.json` que aún no estén en la base, también en producción: no repite los que ya están ni cambia saldos de otros trabajadores, así que se puede correr de nuevo con un archivo actualizado |
| `npm run user:create --workspace=backend -- --email <correo> --role <SUPERUSER\|USER>` | Crea una cuenta administrativa con contraseña temporal |
| `npm run lint --workspace=backend` | ESLint del backend |
| `npm test --workspace=backend` | Pruebas del backend |
| `npm run build --workspace=sdk` | Compila el SDK (`dev` en modo watch) |
| `npm test --workspace=sdk` | Pruebas del SDK |
| `npm run dev --workspace=frontend` | Frontend con Vite |
| `npm test --workspace=frontend` | Pruebas del frontend |

## Pruebas

| Paquete | Herramienta | Notas |
|---|---|---|
| Backend | `node:test` y `server.inject` | Usa `vacations_test`; `TEST_DB_NAME` debe terminar en `_test`; los archivos corren uno por uno |
| SDK | `node:test` | Simula `fetch`; no necesita la API |
| Frontend | Vitest, jsdom y Testing Library | Simula el SDK |

El usuario de PostgreSQL necesita permiso para crear la base y acceso a `postgres`. Cada ejecución del backend aplica las migraciones y reemplaza los datos de prueba.

## Integración continua

[`ci.yml`](.github/workflows/ci.yml) corre en cada pull request y en cada push a `develop` y `main`, con PostgreSQL 17:

1. Lint del backend y del frontend
2. Build y pruebas del SDK
3. Typecheck y build del frontend
4. Pruebas del frontend y del backend

Para bloquear merges con CI en rojo, activa la protección de ramas en `develop` y `main` con el check `build-and-test`.

## Flujo de cambios

1. Cada cambio sale de `develop` en su propia rama, con un prefijo que coincide con el tipo de commit: `feat/`, `fix/`, `docs/`, `chore/` (por ejemplo `feat/calendar-org-filter`).
2. La rama se publica y se abre un pull request hacia `develop`. El cuerpo sigue la [plantilla](.github/pull_request_template.md): qué cambia, por qué, cómo se probó, si toca la base de datos o los datos, y cómo se revierte.
3. El pull request se fusiona cuando el CI está en verde. Al fusionarse, Railway despliega `develop` en staging, donde se prueba antes de producción.
4. Para producción se abre un pull request de `develop` hacia `main` con el mismo CI. Al fusionarse, Railway despliega producción. Los datos y las migraciones se cargan siguiendo el apartado "Despliegue en Railway".

Protección de ramas en GitHub (Settings → Branches → Add branch ruleset), para `main` y `develop`:

- Exigir pull request antes de fusionar.
- Exigir los checks `build-and-test` y `docker-build`, con la rama actualizada.
- Bloquear los push forzados y el borrado de la rama.

## API

| Herramienta | Uso |
|---|---|
| Swagger | `/documentation` y `/swagger.json`, generados desde los schemas Joi |
| [Bruno](backend/src/doc/bruno/) | Un request por endpoint; corre **Auth → Login** y las demás heredan el token |

- Todo requiere `Authorization: Bearer <accessToken>`, salvo `/health`, `/auth/*` públicas y Swagger.
- Los errores tienen una sola forma: `{ "error": { "code": "...", "message": "..." } }`.
- `hapi-swagger` declara Joi 17 como peer y la API usa Joi 18, por eso se instala con `--legacy-peer-deps`. Al actualizar cualquiera, comprueba que `GET /swagger.json` responda 200.

## SDK

```ts
const sdk = new VacationsSdk({
  baseUrl: 'http://localhost:3000',
  onSessionExpired: () => navigate('/login'),
});

await sdk.auth.restore();
await sdk.auth.login({ email, password, remember: true });
const page = await sdk.employees.list({ status: ['active'], page: 1 });
```

| Tema | Detalle |
|---|---|
| Recursos | `auth`, `health`, `companies`, `branches`, `departments`, `employees`, `shifts`, `notices`, `reasons`, `vacationEntitlements`, `accrualRules`, `users`, `roles`, `permissions`, `rolePermissions`, `auditLog`, `calendar`, `dashboard`, `notifications` |
| Opciones | `baseUrl` obligatoria; `apiPrefix` (por defecto `/api/v1`) y `onSessionExpired` opcionales |
| Clases base | `ApiResource` (cliente y ruta), `ReadResource` (`list`, `get`) y `CrudResource` (más `create`, `update`, `remove`) |
| Sesión | Las peticiones llevan las cookies (`credentials: 'include'`); en un `401` renueva y reintenta una vez; si falla, llama `onSessionExpired` (solo si había una sesión iniciada) |
| Tokens | El SDK no los guarda ni los lee: viven en cookies `httpOnly`. `auth.restore()` recupera la sesión al abrir la página |

## Proxy local con NGINX (Windows)

Es opcional: sirve para probar `X-Forwarded-For` y `TRUSTED_PROXIES`. Sin proxy, deja `VITE_API_BASE_URL=http://localhost:3000` y `TRUSTED_PROXIES` vacío.

[`nginx/development.conf`](nginx/development.conf) publica la API en `127.0.0.1:8080` y la reenvía a Hapi en `127.0.0.1:3000`. NGINX reemplaza `X-Forwarded-For` y se conecta desde `127.0.0.2`. Inícialo con esa configuración, como en el comando de abajo; un NGINX con su configuración por defecto escucha en el puerto 80 y no reenvía a la API.

| Archivo | Valores |
|---|---|
| `backend/.env` | `HOST=127.0.0.1`, `PORT=3000`, `TRUSTED_PROXIES=127.0.0.2` |
| `frontend/.env` | `VITE_API_BASE_URL=http://127.0.0.1:8080` |

Extrae [NGINX para Windows](https://nginx.org/en/download.html) en `.nginx` y, en PowerShell, ajusta la versión:

```powershell
$nginxRoot = (Resolve-Path .\.nginx\nginx-1.31.8).Path.Replace('\', '/')
$nginxConfig = (Resolve-Path .\nginx\development.conf).Path.Replace('\', '/')
& "$nginxRoot/nginx.exe" -p "$nginxRoot/" -c $nginxConfig -t
Start-Process -FilePath "$nginxRoot/nginx.exe" -WorkingDirectory $nginxRoot `
  -ArgumentList '-c', ('"{0}"' -f $nginxConfig) -WindowStyle Hidden
Invoke-RestMethod http://127.0.0.1:8080/api/v1/health
```

Para detenerlo: `& "$nginxRoot/nginx.exe" -p "$nginxRoot/" -c $nginxConfig -s quit`.
