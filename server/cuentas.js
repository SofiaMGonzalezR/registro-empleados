// Alta de cuentas: validación de los datos y creación de la ficha de personal + el usuario.

const { uid, fechaSql, emailValido } = require("./utilidades");

const USUARIO_REGEX = /^[A-Za-z0-9._-]+$/;

// Revisa los datos que escribió la persona. Devuelve { error } o { datos } ya limpios.
function validarCuenta(cuerpo) {
  const { nombre, legajo, area, usuario, email, password } = cuerpo || {};
  if (typeof nombre !== "string" || !nombre.trim()) return { error: "Escribí el nombre completo." };
  if (nombre.trim().length > 150) return { error: "El nombre es demasiado largo." };
  if (typeof legajo !== "string" || !legajo.trim()) return { error: "Escribí el legajo o DNI." };
  if (legajo.trim().length > 50) return { error: "El legajo o DNI es demasiado largo." };
  if (typeof usuario !== "string" || usuario.trim().length < 3 || usuario.trim().length > 50) {
    return { error: "El nombre de usuario debe tener entre 3 y 50 caracteres." };
  }
  if (!USUARIO_REGEX.test(usuario.trim())) {
    return { error: "El usuario solo puede tener letras, números, punto, guion y guion bajo (sin espacios)." };
  }
  if (!emailValido(email)) return { error: "Escribí un email válido." };
  if (typeof password !== "string" || password.length < 8 || password.length > 100) {
    return { error: "La contraseña debe tener entre 8 y 100 caracteres." };
  }
  const areaFinal = typeof area === "string" && area.trim() ? area.trim().slice(0, 100) : "Sin área";
  return {
    datos: {
      nombre: nombre.trim(),
      legajo: legajo.trim(),
      area: areaFinal,
      usuario: usuario.trim(),
      email: email.trim().toLowerCase(),
      password,
    },
  };
}

// Devuelve un mensaje si el usuario, el email o el legajo ya existen; null si están libres.
async function buscarConflicto(conn, { usuario, email, legajo }) {
  const [u] = await conn.query("SELECT 1 FROM usuarios WHERE LOWER(usuario) = LOWER(?) LIMIT 1", [usuario]);
  if (u.length > 0) return "Ese nombre de usuario ya está en uso.";
  const [e] = await conn.query("SELECT 1 FROM usuarios WHERE LOWER(email) = LOWER(?) LIMIT 1", [email]);
  if (e.length > 0) return "Ese email ya está registrado.";
  const [l] = await conn.query("SELECT 1 FROM empleados WHERE legajo = ? LIMIT 1", [legajo]);
  if (l.length > 0) return "Ya existe una persona con ese legajo o DNI.";
  return null;
}

// Crea la ficha de personal y la cuenta vinculada. Se llama dentro de una transacción.
async function crearEmpleadoYUsuario(conn, d) {
  const empleadoId = uid();
  const usuarioId = uid();
  const ahora = fechaSql();
  await conn.query(
    "INSERT INTO empleados (id, sucursal_id, nombre, legajo, area, dentro, creado_en) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [empleadoId, d.sucursalId, d.nombre, d.legajo, d.area || "Sin área", 0, ahora]
  );
  await conn.query(
    `INSERT INTO usuarios (id, usuario, email, password_hash, rol, empleado_id, activo, email_verificado, creado_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [usuarioId, d.usuario, d.email, d.passwordHash, d.rol, empleadoId, 1, d.verificado ? 1 : 0, ahora]
  );
  return { empleadoId, usuarioId };
}

module.exports = { validarCuenta, buscarConflicto, crearEmpleadoYUsuario };
