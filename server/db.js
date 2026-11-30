// Conexión a MySQL.
// Se configura con UNA variable (DATABASE_URL, por ejemplo mysql://usuario:clave@host:3306/base)
// o con las variables sueltas DB_HOST, DB_PORT, DB_USER, DB_PASSWORD y DB_NAME.

const mysql = require("mysql2/promise");

function configuracion() {
  const url = process.env.DATABASE_URL || process.env.MYSQL_URL;
  let base;
  if (url) {
    const u = new URL(url);
    base = {
      host: u.hostname,
      port: Number(u.port) || 3306,
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: u.pathname.replace(/^\//, ""),
    };
  } else {
    base = {
      host: process.env.DB_HOST || "localhost",
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || "root",
      password: process.env.DB_PASSWORD || "",
      database: process.env.DB_NAME || "registro_empleados",
    };
  }
  return {
    ...base,
    // Algunos servicios de MySQL en la nube exigen conexión cifrada: DB_SSL=true la activa.
    ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    waitForConnections: true,
    connectionLimit: 10,
    charset: "utf8mb4",
    // Las fechas llegan como texto "AAAA-MM-DD HH:MM:SS", sin conversiones de zona horaria.
    dateStrings: true,
  };
}

const pool = mysql.createPool(configuracion());

module.exports = { pool };
