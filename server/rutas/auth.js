// Acceso y creación de usuarios (rutas públicas: no piden estar logueado).
//   POST /api/auth/login       Iniciar sesión
//   POST /api/auth/registro    Crear usuario (registro inicial de cuenta de un empleado)
//   POST /api/auth/verificar   Confirmar el email con el código recibido (si la verificación está activa)
//   POST /api/auth/reenviar    Pedir otro código

const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
const { pool } = require("../db");
const { firmarToken, cargarSesion } = require("../sesion");
const { validarCuenta, buscarConflicto, crearEmpleadoYUsuario } = require("../cuentas");
const { enviarEmail, verificacionActiva } = require("../correo");
const { uid, fechaSql, limitar } = require("../utilidades");

const router = express.Router();

// Hash de una contraseña inexistente: se compara igual cuando el usuario no existe,
// para que no se note por el tiempo de respuesta si el usuario existe o no.
const HASH_FALSO = bcrypt.hashSync("contraseña-que-nadie-usa", 10);

// --- Códigos por email ---

async function enviarCodigo(usuarioId, email, nombre) {
  const codigo = String(crypto.randomInt(100000, 1000000));
  const expira = new Date(Date.now() + 24 * 60 * 60 * 1000);
  // Un código nuevo anula los anteriores de esa persona.
  await pool.query("UPDATE codigos_verificacion SET usado = TRUE WHERE usuario_id = ? AND usado = FALSE", [usuarioId]);
  await pool.query(
    "INSERT INTO codigos_verificacion (id, usuario_id, codigo, expira_en, usado, creado_en) VALUES (?, ?, ?, ?, ?, ?)",
    [uid(), usuarioId, codigo, fechaSql(expira), 0, fechaSql()]
  );
  await enviarEmail(
    email,
    "Confirmá tu cuenta - Registro de empleados",
    `Hola ${nombre},\n\nTu código para confirmar tu email es: ${codigo}\n\nIngresalo en la pantalla donde te lo pedimos. Vence en 24 horas.\n\nSi no creaste una cuenta, podés ignorar este mensaje.`
  );
}

const intentosFallidos = new Map();

async function buscarUsuario(identificador) {
  const id = String(identificador || "").trim();
  if (!id) return null;
  const [rows] = await pool.query(
    "SELECT * FROM usuarios WHERE LOWER(usuario) = LOWER(?) OR LOWER(email) = LOWER(?)",
    [id, id]
  );
  return rows.length > 0 ? rows[0] : null;
}

// --- Iniciar sesión ---

router.post("/login", limitar({ max: 20, ventanaMs: 15 * 60 * 1000 }), async (req, res) => {
  const { usuario, password } = req.body || {};
  if (typeof usuario !== "string" || typeof password !== "string" || !usuario.trim() || !password) {
    return res.status(400).json({ error: "Ingresá tu usuario y tu contraseña." });
  }
  try {
    const u = await buscarUsuario(usuario);
    const coincide = await bcrypt.compare(password, u ? u.password_hash : HASH_FALSO);
    if (!u || !coincide) return res.status(401).json({ error: "Usuario o contraseña incorrectos." });
    if (!u.activo) return res.status(403).json({ error: "Tu cuenta está desactivada. Hablá con un administrador." });
    if (!u.email_verificado) {
      return res.status(403).json({
        codigo: "EMAIL_NO_VERIFICADO",
        usuario: u.usuario,
        error: "Todavía no confirmaste tu email. Ingresá el código que te enviamos.",
      });
    }
    const sesion = await cargarSesion(u.id);
    res.json({ token: firmarToken(u.id), sesion });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo iniciar sesión." });
  }
});

// --- Crear usuario (registro inicial de cuenta) ---
// La persona se registra con el código de su sucursal. Siempre queda con el perfil Empleado:
// los administradores solo los puede crear otro administrador.

router.post("/registro", limitar({ max: 10, ventanaMs: 60 * 60 * 1000 }), async (req, res) => {
  const { codigoSucursal } = req.body || {};
  const validacion = validarCuenta(req.body);
  if (validacion.error) return res.status(400).json({ error: validacion.error });
  if (typeof codigoSucursal !== "string" || !codigoSucursal.trim()) {
    return res.status(400).json({ error: "Escribí el código de tu sucursal." });
  }
  const d = validacion.datos;
  const verificar = verificacionActiva();

  const conn = await pool.getConnection();
  let usuarioId;
  try {
    const [suc] = await conn.query("SELECT id FROM sucursales WHERE codigo = ?", [codigoSucursal.trim().toUpperCase()]);
    if (suc.length === 0) return res.status(404).json({ error: "El código de sucursal no existe. Pedíselo a tu administrador." });

    const conflicto = await buscarConflicto(conn, d);
    if (conflicto) return res.status(409).json({ error: conflicto });

    const passwordHash = await bcrypt.hash(d.password, 10);
    await conn.beginTransaction();
    const ids = await crearEmpleadoYUsuario(conn, {
      sucursalId: suc[0].id,
      nombre: d.nombre,
      legajo: d.legajo,
      area: d.area,
      usuario: d.usuario,
      email: d.email,
      passwordHash,
      rol: "empleado",
      verificado: !verificar,
    });
    await conn.commit();
    usuarioId = ids.usuarioId;
  } catch (err) {
    await conn.rollback().catch(() => {});
    if (err && err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "Ese usuario, email o legajo ya está registrado." });
    console.error(err);
    return res.status(500).json({ error: "No se pudo crear la cuenta." });
  } finally {
    conn.release();
  }

  if (!verificar) {
    const sesion = await cargarSesion(usuarioId);
    return res.status(201).json({ token: firmarToken(usuarioId), sesion });
  }

  let correoEnviado = true;
  try {
    await enviarCodigo(usuarioId, d.email, d.nombre);
  } catch (err) {
    console.error("No se pudo enviar el código por email:", err.message);
    correoEnviado = false;
  }
  res.status(201).json({ requiereVerificacion: true, usuario: d.usuario, correoEnviado });
});

// --- Confirmar el email ---

router.post("/verificar", limitar({ max: 20, ventanaMs: 60 * 60 * 1000 }), async (req, res) => {
  const { usuario, codigo } = req.body || {};
  if (typeof codigo !== "string" || !codigo.trim()) return res.status(400).json({ error: "Escribí el código que te enviamos." });
  try {
    const u = await buscarUsuario(usuario);
    if (!u) return res.status(400).json({ error: "Código inválido o vencido." });
    if (u.email_verificado) return res.status(400).json({ error: "Esta cuenta ya está confirmada. Iniciá sesión." });

    const [rows] = await pool.query(
      "SELECT id, expira_en FROM codigos_verificacion WHERE usuario_id = ? AND codigo = ? AND usado = FALSE ORDER BY creado_en DESC LIMIT 1",
      [u.id, codigo.trim()]
    );
    if (rows.length === 0) {
      const fallos = (intentosFallidos.get(u.id) || 0) + 1;
      if (fallos >= 5) {
        intentosFallidos.delete(u.id);
        await pool.query("UPDATE codigos_verificacion SET usado = TRUE WHERE usuario_id = ?", [u.id]);
        return res.status(400).json({ error: "Demasiados intentos incorrectos. Pedí un código nuevo." });
      }
      intentosFallidos.set(u.id, fallos);
      return res.status(400).json({ error: "Código inválido o vencido." });
    }
    if (new Date(String(rows[0].expira_en).replace(" ", "T")) < new Date()) {
      return res.status(400).json({ error: "Ese código venció. Pedí uno nuevo." });
    }

    // Marca el código como usado de forma atómica: si llegan dos pedidos juntos, solo uno lo consigue.
    const [r] = await pool.query("UPDATE codigos_verificacion SET usado = TRUE WHERE id = ? AND usado = FALSE", [rows[0].id]);
    if (r.affectedRows !== 1) return res.status(400).json({ error: "Código inválido o vencido." });
    intentosFallidos.delete(u.id);
    await pool.query("UPDATE usuarios SET email_verificado = TRUE WHERE id = ?", [u.id]);

    const sesion = await cargarSesion(u.id);
    res.json({ token: firmarToken(u.id), sesion });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo confirmar el email." });
  }
});

router.post("/reenviar", limitar({ max: 5, ventanaMs: 60 * 60 * 1000 }), async (req, res) => {
  // Respuesta siempre igual, exista o no la cuenta, para no revelar qué usuarios están registrados.
  const respuesta = { mensaje: "Si la cuenta existe y falta confirmarla, te enviamos un código nuevo." };
  if (!verificacionActiva()) return res.json(respuesta);
  try {
    const u = await buscarUsuario((req.body || {}).usuario);
    if (u && !u.email_verificado) {
      const [e] = await pool.query("SELECT nombre FROM empleados WHERE id = ?", [u.empleado_id]);
      await enviarCodigo(u.id, u.email, e.length > 0 ? e[0].nombre : u.usuario);
    }
  } catch (err) {
    console.error("No se pudo reenviar el código:", err.message);
  }
  res.json(respuesta);
});

module.exports = router;
