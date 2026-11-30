// Funciones de apoyo: fechas, validaciones y límite de intentos.
//
// Las fechas se guardan en la base como texto "AAAA-MM-DD HH:MM:SS" en la hora local del negocio
// (la zona horaria se fija en index.js). Así MySQL y el servidor siempre hablan de la misma hora,
// sin importar en qué huso horario esté el servidor de la nube.

const crypto = require("crypto");

const dos = (n) => String(n).padStart(2, "0");

function diaSql(d = new Date()) {
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

function fechaSql(d = new Date()) {
  return `${diaSql(d)} ${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
}

function inicioDelDia(d = new Date()) {
  return `${diaSql(d)} 00:00:00`;
}

function inicioDiaSiguiente(d = new Date()) {
  return `${diaSql(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1))} 00:00:00`;
}

// Texto de la base ("2026-11-29 08:05:00") -> fecha ISO que entiende el navegador.
function sqlAIso(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return valor.toISOString();
  const d = new Date(String(valor).replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// "08:30:00" -> "08:30"
function horaCorta(valor) {
  return String(valor || "").slice(0, 5);
}

// "08:30" o "08:30:00" -> segundos desde la medianoche
function segundosDeHora(valor) {
  const [h, m, s] = String(valor).split(":").map(Number);
  return (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
}

function horaValida(valor) {
  return typeof valor === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
}

function diaValido(valor) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const [a, m, d] = valor.split("-").map(Number);
  const f = new Date(a, m - 1, d);
  return f.getFullYear() === a && f.getMonth() === m - 1 && f.getDate() === d;
}

// Lunes a viernes. Se usa para decidir si hoy corresponde marcar "ausente".
function esDiaLaborable(d = new Date()) {
  const n = d.getDay();
  return n >= 1 && n <= 5;
}

// Compara la hora de llegada con el turno asignado.
// Llega tarde si pasó la hora de entrada + la tolerancia. Los minutos se cuentan desde la hora de entrada.
function evaluarPuntualidad(turno, cuando) {
  const entrada = segundosDeHora(turno.hora_entrada);
  const limite = entrada + Number(turno.tolerancia_minutos || 0) * 60;
  const segundos = cuando.getHours() * 3600 + cuando.getMinutes() * 60 + cuando.getSeconds();
  if (segundos > limite) {
    return { llegoTarde: true, minutosTarde: Math.max(1, Math.round((segundos - entrada) / 60)) };
  }
  return { llegoTarde: false, minutosTarde: null };
}

function uid() {
  return Date.now().toString(36) + crypto.randomBytes(4).toString("hex");
}

// Código corto de cada sucursal. Sin letras ni números que se confundan (0/O, 1/I).
function generarCodigoSucursal() {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let codigo = "";
  for (let i = 0; i < 6; i++) codigo += letras[crypto.randomInt(letras.length)];
  return codigo;
}

const EMAIL_REGEX = /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/;

function emailValido(email) {
  return typeof email === "string" && email.length <= 150 && EMAIL_REGEX.test(email.trim());
}

function coordenada(valor, maximo) {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) && Math.abs(n) <= maximo ? n : null;
}

// Límite de intentos en memoria: frena a quien prueba contraseñas o códigos sin parar.
function limitar({ max, ventanaMs }) {
  const registro = new Map();
  setInterval(() => {
    const ahora = Date.now();
    for (const [k, lista] of registro) {
      const vigentes = lista.filter((t) => ahora - t < ventanaMs);
      if (vigentes.length === 0) registro.delete(k);
      else registro.set(k, vigentes);
    }
  }, 10 * 60 * 1000).unref();

  return (req, res, next) => {
    const k = req.ip;
    const ahora = Date.now();
    const lista = (registro.get(k) || []).filter((t) => ahora - t < ventanaMs);
    if (lista.length >= max) {
      return res.status(429).json({ error: "Demasiados intentos. Esperá unos minutos y probá de nuevo." });
    }
    lista.push(ahora);
    registro.set(k, lista);
    next();
  };
}

module.exports = {
  diaSql,
  fechaSql,
  inicioDelDia,
  inicioDiaSiguiente,
  sqlAIso,
  horaCorta,
  segundosDeHora,
  horaValida,
  diaValido,
  esDiaLaborable,
  evaluarPuntualidad,
  uid,
  generarCodigoSucursal,
  emailValido,
  coordenada,
  limitar,
};
