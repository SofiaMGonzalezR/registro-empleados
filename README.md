# Sistema de registro de empleados

Proyecto final. Es la adaptación de la aplicación de control de acceso a la **propuesta técnica "Sistema de registro de empleados"**. Vive en esta carpeta y **no comparte código, base de datos ni despliegue** con la versión comercial.

## Qué resuelve (según la propuesta)

| Situación actual | Cómo lo resuelve el sistema | Dónde está |
| --- | --- | --- |
| Las horas de trabajo no se registran con exactitud | La hora la pone el **servidor** al tocar el botón; no se escribe a mano | `server/rutas/personal.js` (`POST /api/fichajes`) |
| Contratiempos, horas extra: no siempre se toman en cuenta | Retrasos y ausencias se avisan en el momento y llegan al panel del administrador | pantalla "Avisar un retraso o una ausencia" y pestaña "Avisos" |
| Los registros físicos son vulnerables al error humano | La entrada/salida alterna sola, el retraso se calcula solo y las ausencias se detectan solas | `evaluarPuntualidad` y `estadoDe` |
| Varios registros si hay más de una ubicación | Una sola base de datos con **sucursales**; el administrador ve y compara todas | pestañas "Resumen y comparación" y "Sucursales y cuentas" |

## Perfiles

Cada persona entra con usuario y contraseña y solo ve lo que corresponde a su perfil. El perfil se vuelve a leer de la base en cada pedido, y el servidor rechaza con 403 cualquier función de administrador pedida por un empleado.

**Empleado**
- Registrar su entrada y salida (botón único que alterna; guarda la ubicación si da permiso).
- Notificar un retraso o una ausencia, con fecha y motivo.
- Ver sus últimos registros y los avisos que envió.

**Administrador**
- Ver los registros de todos los empleados, con filtros, y exportarlos a Excel (CSV).
- Ajustar los horarios asignados (hora de entrada y tolerancia) de cada persona.
- Recibir notificaciones de irregularidades y ausencias (las que envían los empleados y las que genera el sistema cuando alguien llega tarde).
- Ver y comparar los datos de las distintas sucursales (puntualidad, llegadas tarde, ausencias).
- Crear sucursales y otras cuentas de administrador.

## Módulos y pantallas

| Módulo | Pantalla | Archivo | Quién la usa |
| --- | --- | --- | --- |
| Acceso/Login | Ingreso a la aplicación | `client/src/pantallas/Acceso.tsx` | Todos |
| Registros | Registro personal | `client/src/pantallas/MiRegistro.tsx` | Todos |
| Tabla de datos | Lista y estados de los empleados; datos de todas las sucursales | `client/src/pantallas/admin/PanelEmpleados.tsx`, `PanelResumen.tsx`, `PanelRegistros.tsx`, `PanelAvisos.tsx` | Administrador |
| Crear usuario | Registro inicial de cuenta | `client/src/pantallas/Acceso.tsx` (pestaña "Crear usuario") | Todos |

Una persona crea su usuario con el **código de su sucursal**, y la cuenta siempre queda con perfil Empleado. Los administradores solo los crea otro administrador. El primero se crea al arrancar con las variables `ADMIN_*`.

## Tecnologías

| Componente | Tecnología |
| --- | --- |
| Pantallas | React + TypeScript (Vite) en `client/` |
| API | Node.js + Express en `server/` |
| Base de datos | MySQL (las tablas se crean solas al arrancar: `server/esquema.js`) |
| Plataforma de despliegue | Render (`render.yaml`) |
| Seguridad | Contraseñas cifradas con bcrypt, sesión con token firmado (JWT, 12 h), permisos por perfil, límite de intentos en login y registro |

Observaciones de la propuesta:
- **Verificación por email con Brevo**: está implementada y **desactivada por defecto**. Se activa con `VERIFICAR_EMAIL=true`, `BREVO_API_KEY` y `MAIL_REMITENTE`.
- **Puesta en marcha en paralelo**: el botón "Exportar a Excel (CSV)" de la pestaña Registros sirve para comparar, durante los primeros días, lo que registra el sistema con el registro actual.

## Probarlo en tu computadora

Requisitos: Node.js 22 o más y un MySQL (local o en la nube).

1. Creá una base vacía, por ejemplo `registro_empleados`.
2. Copiá `.env.example` como `.env` y completá la base y los datos del primer administrador.
3. En esta carpeta ejecutá:
   ```
   npm install
   npm run build
   npm start
   ```
4. Abrí http://localhost:3000 e ingresá con el administrador que cargaste en `.env`.

Para desarrollar las pantallas con recarga automática: `npm start` en una terminal y, en otra, `npm install --prefix client` y luego `npm run dev --prefix client` (http://localhost:5173).

### Datos de demostración (recomendado para la presentación)

```
npm run seed
```

Carga 3 sucursales, 15 personas con horarios, 30 días de fichajes y avisos, para mostrar la comparación entre sucursales sin esperar a tener datos reales. Crea las cuentas `demo.central`, `demo.norte` y `demo.sur` (contraseña `demo1234`, o la de `DEMO_PASSWORD`). Es seguro correrlo dos veces.

### Pruebas automáticas

```
npm test
```

Prueban el cálculo de llegadas tarde, tolerancias, validaciones de fechas y horas, y la generación de códigos. No necesitan base de datos.

## Publicarlo en Render

1. Subí esta carpeta a un repositorio de GitHub **propio** (distinto del de la app comercial).
2. **Base de datos**: Render no ofrece MySQL administrado, solo PostgreSQL. Necesitás un MySQL en otro servicio (por ejemplo, un servicio MySQL nuevo en Railway) que sea **exclusivo de este proyecto**. Copiá su dirección completa (`mysql://usuario:clave@host:puerto/base`).
   - Como Render y ese MySQL están en lugares distintos, la base tiene que ser accesible desde internet: usá una contraseña larga y no la compartas.
   - Si el servicio exige conexión cifrada, cargá `DB_SSL=true`.
3. En Render: **New → Blueprint**, elegí el repositorio y completá `DATABASE_URL`, `ADMIN_USUARIO`, `ADMIN_EMAIL` y `ADMIN_PASSWORD` cuando te las pida. `JWT_SECRET` se genera solo.
4. Cuando termine el despliegue, abrí la dirección de Render e ingresá con el administrador. En los registros (Logs) tiene que aparecer "Base de datos lista."
5. Opcional: abrí el **Shell** del servicio y ejecutá `npm run seed` para cargar los datos de demostración.

Nota: el plan gratuito de Render "duerme" el servicio tras un rato sin visitas; la primera carga después puede tardar un minuto.

### Activar la verificación por email (opcional)

Cargá en Render `BREVO_API_KEY`, `MAIL_REMITENTE` (un remitente verificado en Brevo) y `VERIFICAR_EMAIL=true`. Si Brevo responde "unrecognised IP", desactivá la restricción de IPs en Brevo (Seguridad → Direcciones IP autorizadas), porque Render usa direcciones que cambian.

## Qué hay en cada carpeta

```
server/            API (Express)
  index.js         arranque, rutas y servicio de las pantallas
  esquema.js       tablas y primer administrador
  sesion.js        token y permisos por perfil
  rutas/auth.js    login, crear usuario, verificar email
  rutas/personal.js  registro personal (entrada/salida, avisos)
  rutas/admin.js   funciones del administrador
  seed.js          datos de demostración
  test/            pruebas automáticas
client/src/        pantallas (React + TypeScript)
render.yaml        despliegue en Render
```

## Qué se probó y qué no

- **Probado**: pruebas automáticas de la lógica de horarios (11); chequeo de tipos de las pantallas; recorrido completo de las pantallas en un navegador (login, crear usuario, empleado marca entrada/salida y avisa, administrador ve resumen, filtra, ajusta horarios, lee avisos, crea sucursales; también en pantalla de celular).
- **Sin probar todavía contra una base real**: las consultas SQL del servidor y el despliegue en Render. Se revisaron leyendo el código y con chequeo de sintaxis, pero hay que correr el sistema con un MySQL (pasos de arriba) y verificar el recorrido completo una vez antes de presentarlo.
