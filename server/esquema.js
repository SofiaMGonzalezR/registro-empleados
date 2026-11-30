// Prepara la base de datos al arrancar el servidor.
// Crea las tablas que falten (se puede ejecutar todas las veces que haga falta) y, si no hay
// ninguna sucursal ni administrador, crea los iniciales a partir de las variables de entorno.

const bcrypt = require("bcryptjs");
const { uid, fechaSql, generarCodigoSucursal } = require("./utilidades");
const { crearEmpleadoYUsuario } = require("./cuentas");

const TABLAS = [
  `CREATE TABLE IF NOT EXISTS sucursales (
    id VARCHAR(20) PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    codigo VARCHAR(10) NOT NULL UNIQUE,
    direccion VARCHAR(200) NULL,
    creado_en DATETIME NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS empleados (
    id VARCHAR(20) PRIMARY KEY,
    sucursal_id VARCHAR(20) NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    legajo VARCHAR(50) NOT NULL UNIQUE,
    area VARCHAR(100) NOT NULL,
    dentro BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en DATETIME NOT NULL,
    FOREIGN KEY (sucursal_id) REFERENCES sucursales(id)
  )`,

  `CREATE TABLE IF NOT EXISTS usuarios (
    id VARCHAR(20) PRIMARY KEY,
    usuario VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    rol VARCHAR(10) NOT NULL DEFAULT 'empleado',
    empleado_id VARCHAR(20) NULL UNIQUE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    email_verificado BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en DATETIME NOT NULL,
    FOREIGN KEY (empleado_id) REFERENCES empleados(id) ON DELETE SET NULL
  )`,

  `CREATE TABLE IF NOT EXISTS turnos (
    id VARCHAR(20) PRIMARY KEY,
    empleado_id VARCHAR(20) NOT NULL UNIQUE,
    hora_entrada TIME NOT NULL,
    tolerancia_minutos INT NOT NULL DEFAULT 0,
    FOREIGN KEY (empleado_id) REFERENCES empleados(id) ON DELETE CASCADE
  )`,

  `CREATE TABLE IF NOT EXISTS movimientos (
    id VARCHAR(20) PRIMARY KEY,
    empleado_id VARCHAR(20) NOT NULL,
    sucursal_id VARCHAR(20) NOT NULL,
    tipo VARCHAR(10) NOT NULL,
    fecha_hora DATETIME NOT NULL,
    llego_tarde BOOLEAN NOT NULL DEFAULT FALSE,
    minutos_tarde INT NULL,
    latitud DECIMAL(10,7) NULL,
    longitud DECIMAL(10,7) NULL,
    FOREIGN KEY (empleado_id) REFERENCES empleados(id) ON DELETE CASCADE,
    FOREIGN KEY (sucursal_id) REFERENCES sucursales(id),
    INDEX idx_mov_fecha (fecha_hora),
    INDEX idx_mov_empleado (empleado_id),
    INDEX idx_mov_sucursal (sucursal_id)
  )`,

  `CREATE TABLE IF NOT EXISTS notificaciones (
    id VARCHAR(20) PRIMARY KEY,
    empleado_id VARCHAR(20) NOT NULL,
    sucursal_id VARCHAR(20) NOT NULL,
    tipo VARCHAR(20) NOT NULL,
    origen VARCHAR(10) NOT NULL,
    fecha DATE NOT NULL,
    mensaje VARCHAR(500) NOT NULL,
    leida BOOLEAN NOT NULL DEFAULT FALSE,
    creada_en DATETIME NOT NULL,
    FOREIGN KEY (empleado_id) REFERENCES empleados(id) ON DELETE CASCADE,
    FOREIGN KEY (sucursal_id) REFERENCES sucursales(id),
    INDEX idx_notif_leida (leida),
    INDEX idx_notif_sucursal (sucursal_id)
  )`,

  `CREATE TABLE IF NOT EXISTS codigos_verificacion (
    id VARCHAR(20) PRIMARY KEY,
    usuario_id VARCHAR(20) NOT NULL,
    codigo VARCHAR(10) NOT NULL,
    expira_en DATETIME NOT NULL,
    usado BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en DATETIME NOT NULL,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
  )`,
];

async function asegurarEsquema(pool) {
  for (const sql of TABLAS) {
    await pool.query(sql);
  }
  await datosIniciales(pool);
}

async function datosIniciales(pool) {
  // Sucursal inicial
  let [suc] = await pool.query("SELECT id FROM sucursales ORDER BY creado_en LIMIT 1");
  let sucursalId;
  if (suc.length === 0) {
    sucursalId = uid();
    await pool.query("INSERT INTO sucursales (id, nombre, codigo, direccion, creado_en) VALUES (?, ?, ?, ?, ?)", [
      sucursalId,
      (process.env.SUCURSAL_INICIAL || "Casa central").slice(0, 100),
      generarCodigoSucursal(),
      null,
      fechaSql(),
    ]);
    console.log("Se creó la sucursal inicial.");
  } else {
    sucursalId = suc[0].id;
  }

  // Administrador inicial (solo si todavía no existe ninguno)
  const [admins] = await pool.query("SELECT id FROM usuarios WHERE rol = 'admin' LIMIT 1");
  if (admins.length > 0) return;

  const usuario = (process.env.ADMIN_USUARIO || "").trim();
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";
  if (!usuario || !email || password.length < 8) {
    console.warn(
      "AVISO: todavía no hay ningún administrador. Cargá las variables ADMIN_USUARIO, ADMIN_EMAIL y ADMIN_PASSWORD " +
        "(mínimo 8 caracteres) y reiniciá el servidor."
    );
    return;
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await crearEmpleadoYUsuario(conn, {
      sucursalId,
      nombre: (process.env.ADMIN_NOMBRE || "Administrador").slice(0, 150),
      legajo: "ADMIN",
      area: "Administración",
      usuario,
      email,
      passwordHash: await bcrypt.hash(password, 10),
      rol: "admin",
      verificado: true,
    });
    await conn.commit();
    console.log("Se creó el administrador inicial: " + usuario);
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { asegurarEsquema };
