// Sesiones: token firmado (JWT) y permisos por perfil.
// El token solo guarda el id de la cuenta; el perfil (rol) se vuelve a leer de la base en cada pedido,
// así que si se cambia el rol o se desactiva una cuenta, el efecto es inmediato.

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { pool } = require("./db");

// Si no hay JWT_SECRET cargado se usa uno al azar (las sesiones se cierran al reiniciar el servidor).
// Nunca se usa un valor fijo conocido: cualquiera podría fabricarse un token de administrador.
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 16) {
  JWT_SECRET = crypto.randomBytes(32).toString("hex");
  console.warn("AVISO: falta la variable JWT_SECRET (16 caracteres o más). Cargala para que las sesiones no se cierren al reiniciar.");
}

function firmarToken(usuarioId) {
  return jwt.sign({ id: usuarioId }, JWT_SECRET, { expiresIn: "12h" });
}

// Datos de la cuenta, de su ficha de personal y de su sucursal. Devuelve null si no existe.
async function cargarSesion(usuarioId) {
  const [rows] = await pool.query(
    `SELECT u.id, u.usuario, u.email, u.rol, u.activo, u.email_verificado, u.empleado_id,
            e.nombre, e.legajo, e.area, e.dentro, e.sucursal_id, s.nombre AS sucursal_nombre
       FROM usuarios u
       LEFT JOIN empleados e ON e.id = u.empleado_id
       LEFT JOIN sucursales s ON s.id = e.sucursal_id
      WHERE u.id = ?`,
    [usuarioId]
  );
  if (rows.length === 0) return null;
  const r = rows[0];
  const sesion = {
    id: r.id,
    usuario: r.usuario,
    email: r.email,
    rol: r.rol,
    activo: !!r.activo,
    verificado: !!r.email_verificado,
    empleado: null,
    turno: null,
  };
  if (r.empleado_id) {
    sesion.empleado = {
      id: r.empleado_id,
      nombre: r.nombre,
      legajo: r.legajo,
      area: r.area,
      dentro: !!r.dentro,
      sucursalId: r.sucursal_id,
      sucursal: r.sucursal_nombre,
    };
    const [t] = await pool.query("SELECT hora_entrada, tolerancia_minutos FROM turnos WHERE empleado_id = ?", [r.empleado_id]);
    if (t.length > 0) {
      sesion.turno = { horaEntrada: String(t[0].hora_entrada).slice(0, 5), toleranciaMinutos: Number(t[0].tolerancia_minutos) };
    }
  }
  return sesion;
}

async function requiereLogin(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "No autenticado." });

  let datos;
  try {
    datos = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ error: "Sesión inválida o vencida. Iniciá sesión de nuevo." });
  }

  try {
    const sesion = await cargarSesion(datos.id);
    if (!sesion || !sesion.activo || !sesion.verificado) {
      return res.status(401).json({ error: "Sesión inválida o vencida. Iniciá sesión de nuevo." });
    }
    req.usuario = sesion;
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Error de conexión con la base de datos." });
  }
  next();
}

function requiereAdmin(req, res, next) {
  if (!req.usuario || req.usuario.rol !== "admin") {
    return res.status(403).json({ error: "Esta función es solo para administradores." });
  }
  next();
}

module.exports = { firmarToken, cargarSesion, requiereLogin, requiereAdmin };
