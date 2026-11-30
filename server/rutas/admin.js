// Funciones del perfil Administrador (todas exigen rol "admin"; se montan en /api/admin).
//   GET    /sucursales                    Sucursales y sus códigos
//   POST   /sucursales                    Crear una sucursal
//   GET    /resumen                       Estado de hoy, sucursal por sucursal
//   GET    /comparativa?dias=30           Comparación de sucursales en un período
//   GET    /empleados                     Lista y estado de todos los empleados (todas las sucursales)
//   PUT    /empleados/:id/turno           Asignar o ajustar el horario de una persona
//   DELETE /empleados/:id/turno           Quitar el horario
//   GET    /registros                     Registros de entrada y salida de todos
//   GET    /registros.csv                 Los mismos registros para abrir en Excel
//   GET    /notificaciones                Avisos de retraso, ausencia e irregularidades
//   POST   /notificaciones/:id/leida      Marcar un aviso como leído
//   POST   /notificaciones/leer-todas     Marcar todos como leídos
//   GET    /usuarios                      Cuentas existentes
//   POST   /administradores               Crear otra cuenta de administrador

const express = require("express");
const bcrypt = require("bcryptjs");
const { pool } = require("../db");
const { validarCuenta, buscarConflicto, crearEmpleadoYUsuario } = require("../cuentas");
const {
  uid,
  diaSql,
  fechaSql,
  inicioDelDia,
  inicioDiaSiguiente,
  sqlAIso,
  horaCorta,
  horaValida,
  diaValido,
  esDiaLaborable,
  segundosDeHora,
  generarCodigoSucursal,
} = require("../utilidades");

const router = express.Router();

const texto = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

// --- Sucursales ---

router.get("/sucursales", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT s.id, s.nombre, s.codigo, s.direccion,
              (SELECT COUNT(*) FROM empleados e WHERE e.sucursal_id = s.id) AS personal
         FROM sucursales s ORDER BY s.nombre`
    );
    res.json(rows.map((r) => ({ id: r.id, nombre: r.nombre, codigo: r.codigo, direccion: r.direccion, personal: Number(r.personal) })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudieron obtener las sucursales." });
  }
});

router.post("/sucursales", async (req, res) => {
  const nombre = texto((req.body || {}).nombre);
  const direccion = texto((req.body || {}).direccion);
  if (!nombre) return res.status(400).json({ error: "Escribí el nombre de la sucursal." });
  if (nombre.length > 100) return res.status(400).json({ error: "El nombre es demasiado largo." });
  if (direccion && direccion.length > 200) return res.status(400).json({ error: "La dirección es demasiado larga." });
  try {
    const [igual] = await pool.query("SELECT 1 FROM sucursales WHERE LOWER(nombre) = LOWER(?) LIMIT 1", [nombre]);
    if (igual.length > 0) return res.status(409).json({ error: "Ya existe una sucursal con ese nombre." });

    let codigo = "";
    for (let i = 0; i < 10; i++) {
      const candidato = generarCodigoSucursal();
      const [ocupado] = await pool.query("SELECT 1 FROM sucursales WHERE codigo = ? LIMIT 1", [candidato]);
      if (ocupado.length === 0) {
        codigo = candidato;
        break;
      }
    }
    if (!codigo) return res.status(500).json({ error: "No se pudo generar un código. Probá de nuevo." });

    const id = uid();
    await pool.query("INSERT INTO sucursales (id, nombre, codigo, direccion, creado_en) VALUES (?, ?, ?, ?, ?)", [
      id,
      nombre,
      codigo,
      direccion,
      fechaSql(),
    ]);
    res.status(201).json({ id, nombre, codigo, direccion, personal: 0 });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo crear la sucursal." });
  }
});

// --- Empleados con su estado de hoy ---

// Estado de una persona en este momento.
//   adentro    marcó la entrada y todavía no salió
//   salio      ya marcó entrada y salida hoy
//   ausente    tiene horario, ya pasó su hora de entrada más la tolerancia y no marcó (solo lunes a viernes)
//   sin_marcar todavía no marcó y aún no es tarde (o no tiene horario asignado)
function estadoDe(f, ahora) {
  if (f.dentro) return "adentro";
  if (Number(f.ingresos_hoy) > 0) return "salio";
  if (f.hora_entrada && esDiaLaborable(ahora)) {
    const limite = segundosDeHora(f.hora_entrada) + Number(f.tolerancia_minutos || 0) * 60;
    const segundos = ahora.getHours() * 3600 + ahora.getMinutes() * 60 + ahora.getSeconds();
    if (segundos > limite) return "ausente";
  }
  return "sin_marcar";
}

async function filasEmpleados(ahora, { sucursalId, q } = {}) {
  const desde = inicioDelDia(ahora);
  const hasta = inicioDiaSiguiente(ahora);
  const params = [desde, hasta, desde, hasta, diaSql(ahora)];
  let filtros = "";
  if (sucursalId) {
    filtros += " AND e.sucursal_id = ?";
    params.push(sucursalId);
  }
  if (q) {
    filtros += " AND (e.nombre LIKE ? OR e.legajo LIKE ?)";
    params.push("%" + q + "%", "%" + q + "%");
  }
  const [rows] = await pool.query(
    `SELECT e.id, e.nombre, e.legajo, e.area, e.dentro, e.sucursal_id, s.nombre AS sucursal_nombre,
            u.rol, t.hora_entrada, t.tolerancia_minutos,
            (SELECT COUNT(*) FROM movimientos m WHERE m.empleado_id = e.id AND m.tipo = 'ingreso'
                AND m.fecha_hora >= ? AND m.fecha_hora < ?) AS ingresos_hoy,
            (SELECT COUNT(*) FROM movimientos m WHERE m.empleado_id = e.id AND m.tipo = 'ingreso' AND m.llego_tarde = 1
                AND m.fecha_hora >= ? AND m.fecha_hora < ?) AS tardes_hoy,
            (SELECT COUNT(*) FROM notificaciones n WHERE n.empleado_id = e.id AND n.origen = 'empleado'
                AND n.fecha = ?) AS avisos_hoy,
            (SELECT m.fecha_hora FROM movimientos m WHERE m.empleado_id = e.id
                ORDER BY m.fecha_hora DESC, m.id DESC LIMIT 1) AS ultimo_en,
            (SELECT m.tipo FROM movimientos m WHERE m.empleado_id = e.id
                ORDER BY m.fecha_hora DESC, m.id DESC LIMIT 1) AS ultimo_tipo
       FROM empleados e
       JOIN sucursales s ON s.id = e.sucursal_id
       LEFT JOIN turnos t ON t.empleado_id = e.id
       LEFT JOIN usuarios u ON u.empleado_id = e.id
      WHERE 1 = 1${filtros}
      ORDER BY s.nombre, e.nombre`,
    params
  );
  return rows.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    legajo: f.legajo,
    area: f.area,
    rol: f.rol || null,
    sucursalId: f.sucursal_id,
    sucursal: f.sucursal_nombre,
    dentro: !!f.dentro,
    estado: estadoDe(f, ahora),
    tardeHoy: Number(f.tardes_hoy) > 0,
    avisoHoy: Number(f.avisos_hoy) > 0,
    turno: f.hora_entrada ? { horaEntrada: horaCorta(f.hora_entrada), toleranciaMinutos: Number(f.tolerancia_minutos) } : null,
    ultimoMovimiento: f.ultimo_en ? { tipo: f.ultimo_tipo, fechaHora: sqlAIso(f.ultimo_en) } : null,
  }));
}

router.get("/empleados", async (req, res) => {
  try {
    const sucursalId = texto(req.query.sucursalId);
    const q = texto(req.query.q);
    res.json(await filasEmpleados(new Date(), { sucursalId, q }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo obtener la lista de empleados." });
  }
});

// --- Resumen de hoy por sucursal ---

router.get("/resumen", async (req, res) => {
  try {
    const ahora = new Date();
    const [sucursales] = await pool.query("SELECT id, nombre FROM sucursales ORDER BY nombre");
    const filas = await filasEmpleados(ahora);
    const [sinLeer] = await pool.query("SELECT sucursal_id, COUNT(*) AS n FROM notificaciones WHERE leida = 0 GROUP BY sucursal_id");
    const sinLeerPor = new Map(sinLeer.map((r) => [r.sucursal_id, Number(r.n)]));

    const porSucursal = sucursales.map((s) => {
      const f = filas.filter((x) => x.sucursalId === s.id);
      return {
        id: s.id,
        nombre: s.nombre,
        personal: f.length,
        adentro: f.filter((x) => x.estado === "adentro").length,
        yaMarcaron: f.filter((x) => x.estado === "adentro" || x.estado === "salio").length,
        tardesHoy: f.filter((x) => x.tardeHoy).length,
        ausentesHoy: f.filter((x) => x.estado === "ausente").length,
        ausentesAvisados: f.filter((x) => x.estado === "ausente" && x.avisoHoy).length,
        avisosSinLeer: sinLeerPor.get(s.id) || 0,
      };
    });
    const suma = (campo) => porSucursal.reduce((a, s) => a + s[campo], 0);
    res.json({
      fecha: diaSql(ahora),
      generadoEn: ahora.toISOString(),
      sucursales: porSucursal,
      total: {
        personal: suma("personal"),
        adentro: suma("adentro"),
        yaMarcaron: suma("yaMarcaron"),
        tardesHoy: suma("tardesHoy"),
        ausentesHoy: suma("ausentesHoy"),
        avisosSinLeer: suma("avisosSinLeer"),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo obtener el resumen." });
  }
});

// --- Comparar sucursales ---

router.get("/comparativa", async (req, res) => {
  const dias = Math.min(90, Math.max(7, Number(req.query.dias) || 30));
  try {
    const hoy = new Date();
    const desdeFecha = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias + 1);
    const desde = inicioDelDia(desdeFecha);
    const hasta = inicioDiaSiguiente(hoy);

    const [sucursales] = await pool.query(
      `SELECT s.id, s.nombre, (SELECT COUNT(*) FROM empleados e WHERE e.sucursal_id = s.id) AS personal
         FROM sucursales s ORDER BY s.nombre`
    );
    const [ingresos] = await pool.query(
      `SELECT sucursal_id, empleado_id, fecha_hora, llego_tarde, minutos_tarde
         FROM movimientos WHERE tipo = 'ingreso' AND fecha_hora >= ? AND fecha_hora < ?
        ORDER BY fecha_hora`,
      [desde, hasta]
    );
    const [avisos] = await pool.query(
      `SELECT sucursal_id, tipo, COUNT(*) AS n FROM notificaciones
        WHERE origen = 'empleado' AND fecha >= ? AND fecha <= ? GROUP BY sucursal_id, tipo`,
      [diaSql(desdeFecha), diaSql(hoy)]
    );

    // Una "jornada" es un día en que una persona marcó entrada. Cuenta el primer ingreso del día.
    const jornadas = new Map(); // "empleado|día" -> { sucursal, tarde, minutos }
    for (const r of ingresos) {
      const clave = r.empleado_id + "|" + String(r.fecha_hora).slice(0, 10);
      if (!jornadas.has(clave)) {
        jornadas.set(clave, { sucursal: r.sucursal_id, tarde: !!r.llego_tarde, minutos: Number(r.minutos_tarde) || 0 });
      }
    }

    const filas = sucursales.map((s) => {
      const j = [...jornadas.values()].filter((x) => x.sucursal === s.id);
      const tardes = j.filter((x) => x.tarde);
      const aviso = (tipo) => Number((avisos.find((a) => a.sucursal_id === s.id && a.tipo === tipo) || {}).n || 0);
      return {
        id: s.id,
        nombre: s.nombre,
        personal: Number(s.personal),
        jornadas: j.length,
        tardes: tardes.length,
        puntualidad: j.length > 0 ? Math.round((1 - tardes.length / j.length) * 1000) / 10 : null,
        minutosPromedioTarde: tardes.length > 0 ? Math.round(tardes.reduce((a, x) => a + x.minutos, 0) / tardes.length) : null,
        avisosAusencia: aviso("ausencia"),
        avisosRetraso: aviso("retraso"),
      };
    });
    res.json({ dias, desde: diaSql(desdeFecha), hasta: diaSql(hoy), sucursales: filas });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo armar la comparación." });
  }
});

// --- Horarios asignados ---

router.put("/empleados/:id/turno", async (req, res) => {
  const { horaEntrada, toleranciaMinutos } = req.body || {};
  if (!horaValida(horaEntrada)) return res.status(400).json({ error: "Escribí la hora de entrada con formato HH:MM (por ejemplo 08:30)." });
  const tolerancia = toleranciaMinutos === undefined || toleranciaMinutos === "" ? 0 : Number(toleranciaMinutos);
  if (!Number.isInteger(tolerancia) || tolerancia < 0 || tolerancia > 180) {
    return res.status(400).json({ error: "La tolerancia debe ser un número entero de minutos, entre 0 y 180." });
  }
  try {
    const [emp] = await pool.query("SELECT id FROM empleados WHERE id = ?", [req.params.id]);
    if (emp.length === 0) return res.status(404).json({ error: "No existe esa persona." });
    const [t] = await pool.query("SELECT id FROM turnos WHERE empleado_id = ?", [req.params.id]);
    if (t.length > 0) {
      await pool.query("UPDATE turnos SET hora_entrada = ?, tolerancia_minutos = ? WHERE empleado_id = ?", [
        horaEntrada + ":00",
        tolerancia,
        req.params.id,
      ]);
    } else {
      await pool.query("INSERT INTO turnos (id, empleado_id, hora_entrada, tolerancia_minutos) VALUES (?, ?, ?, ?)", [
        uid(),
        req.params.id,
        horaEntrada + ":00",
        tolerancia,
      ]);
    }
    res.json({ horaEntrada, toleranciaMinutos: tolerancia });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo guardar el horario." });
  }
});

router.delete("/empleados/:id/turno", async (req, res) => {
  try {
    await pool.query("DELETE FROM turnos WHERE empleado_id = ?", [req.params.id]);
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo quitar el horario." });
  }
});

// --- Registros de todos los empleados ---

async function consultarRegistros(query, limiteMaximo) {
  const params = [];
  let filtros = "";
  const sucursalId = texto(query.sucursalId);
  const empleadoId = texto(query.empleadoId);
  if (sucursalId) {
    filtros += " AND m.sucursal_id = ?";
    params.push(sucursalId);
  }
  if (empleadoId) {
    filtros += " AND m.empleado_id = ?";
    params.push(empleadoId);
  }
  if (query.tipo === "ingreso" || query.tipo === "egreso") {
    filtros += " AND m.tipo = ?";
    params.push(query.tipo);
  }
  if (query.soloTardes === "1" || query.soloTardes === "true") filtros += " AND m.llego_tarde = 1";
  if (diaValido(query.desde)) {
    filtros += " AND m.fecha_hora >= ?";
    params.push(query.desde + " 00:00:00");
  }
  if (diaValido(query.hasta)) {
    const [a, m, d] = query.hasta.split("-").map(Number);
    filtros += " AND m.fecha_hora < ?";
    params.push(inicioDiaSiguiente(new Date(a, m - 1, d)));
  }
  const limite = Math.min(limiteMaximo, Math.max(1, Number(query.limite) || 200));
  params.push(limite);
  const [rows] = await pool.query(
    `SELECT m.id, m.tipo, m.fecha_hora, m.llego_tarde, m.minutos_tarde, m.latitud, m.longitud,
            e.id AS empleado_id, e.nombre, e.legajo, s.id AS sucursal_id, s.nombre AS sucursal_nombre
       FROM movimientos m
       JOIN empleados e ON e.id = m.empleado_id
       JOIN sucursales s ON s.id = m.sucursal_id
      WHERE 1 = 1${filtros}
      ORDER BY m.fecha_hora DESC, m.id DESC
      LIMIT ?`,
    params
  );
  return rows;
}

router.get("/registros", async (req, res) => {
  try {
    const rows = await consultarRegistros(req.query, 1000);
    res.json(
      rows.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        fechaHora: sqlAIso(r.fecha_hora),
        llegoTarde: !!r.llego_tarde,
        minutosTarde: r.minutos_tarde === null ? null : Number(r.minutos_tarde),
        latitud: r.latitud === null ? null : Number(r.latitud),
        longitud: r.longitud === null ? null : Number(r.longitud),
        empleadoId: r.empleado_id,
        empleado: r.nombre,
        legajo: r.legajo,
        sucursalId: r.sucursal_id,
        sucursal: r.sucursal_nombre,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudieron obtener los registros." });
  }
});

function celdaCsv(v) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

router.get("/registros.csv", async (req, res) => {
  try {
    const rows = await consultarRegistros(req.query, 5000);
    const lineas = [["Fecha y hora", "Sucursal", "Legajo", "Empleado", "Tipo", "Llegó tarde", "Minutos tarde", "Latitud", "Longitud"]];
    for (const r of rows) {
      lineas.push([
        String(r.fecha_hora),
        r.sucursal_nombre,
        r.legajo,
        r.nombre,
        r.tipo,
        r.llego_tarde ? "Sí" : "No",
        r.minutos_tarde === null ? "" : r.minutos_tarde,
        r.latitud === null ? "" : Number(r.latitud),
        r.longitud === null ? "" : Number(r.longitud),
      ]);
    }
    // Punto y coma como separador y BOM: así Excel en español lo abre en columnas y con las tildes bien.
    const csv = "﻿" + lineas.map((l) => l.map(celdaCsv).join(";")).join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="registros-' + diaSql() + '.csv"');
    res.send(csv);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo exportar." });
  }
});

// --- Notificaciones de irregularidades y ausencias ---

router.get("/notificaciones", async (req, res) => {
  try {
    const params = [];
    let filtros = "";
    if (req.query.estado === "sinleer") filtros += " AND n.leida = 0";
    const sucursalId = texto(req.query.sucursalId);
    if (sucursalId) {
      filtros += " AND n.sucursal_id = ?";
      params.push(sucursalId);
    }
    const [rows] = await pool.query(
      `SELECT n.id, n.tipo, n.origen, n.fecha, n.mensaje, n.leida, n.creada_en,
              e.nombre, e.legajo, s.nombre AS sucursal_nombre
         FROM notificaciones n
         JOIN empleados e ON e.id = n.empleado_id
         JOIN sucursales s ON s.id = n.sucursal_id
        WHERE 1 = 1${filtros}
        ORDER BY n.creada_en DESC, n.id DESC
        LIMIT 200`,
      params
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        origen: r.origen,
        fecha: String(r.fecha).slice(0, 10),
        mensaje: r.mensaje,
        leida: !!r.leida,
        creadaEn: sqlAIso(r.creada_en),
        empleado: r.nombre,
        legajo: r.legajo,
        sucursal: r.sucursal_nombre,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudieron obtener las notificaciones." });
  }
});

router.post("/notificaciones/leer-todas", async (req, res) => {
  try {
    const sucursalId = texto((req.body || {}).sucursalId);
    if (sucursalId) await pool.query("UPDATE notificaciones SET leida = 1 WHERE leida = 0 AND sucursal_id = ?", [sucursalId]);
    else await pool.query("UPDATE notificaciones SET leida = 1 WHERE leida = 0");
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudieron marcar como leídas." });
  }
});

router.post("/notificaciones/:id/leida", async (req, res) => {
  try {
    await pool.query("UPDATE notificaciones SET leida = 1 WHERE id = ?", [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo marcar como leída." });
  }
});

// --- Cuentas ---

router.get("/usuarios", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.usuario, u.email, u.rol, u.activo, e.nombre, e.legajo, s.nombre AS sucursal_nombre
         FROM usuarios u
         LEFT JOIN empleados e ON e.id = u.empleado_id
         LEFT JOIN sucursales s ON s.id = e.sucursal_id
        ORDER BY u.rol, u.usuario`
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        usuario: r.usuario,
        email: r.email,
        rol: r.rol,
        activo: !!r.activo,
        nombre: r.nombre,
        legajo: r.legajo,
        sucursal: r.sucursal_nombre,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudieron obtener las cuentas." });
  }
});

router.post("/administradores", async (req, res) => {
  const validacion = validarCuenta(req.body);
  if (validacion.error) return res.status(400).json({ error: validacion.error });
  const sucursalId = texto((req.body || {}).sucursalId);
  if (!sucursalId) return res.status(400).json({ error: "Elegí la sucursal del administrador." });
  const d = validacion.datos;

  const conn = await pool.getConnection();
  try {
    const [suc] = await conn.query("SELECT id FROM sucursales WHERE id = ?", [sucursalId]);
    if (suc.length === 0) return res.status(404).json({ error: "No existe esa sucursal." });
    const conflicto = await buscarConflicto(conn, d);
    if (conflicto) return res.status(409).json({ error: conflicto });

    const passwordHash = await bcrypt.hash(d.password, 10);
    await conn.beginTransaction();
    await crearEmpleadoYUsuario(conn, {
      sucursalId,
      nombre: d.nombre,
      legajo: d.legajo,
      area: d.area,
      usuario: d.usuario,
      email: d.email,
      passwordHash,
      rol: "admin",
      verificado: true,
    });
    await conn.commit();
    res.status(201).json({ usuario: d.usuario, email: d.email, rol: "admin" });
  } catch (err) {
    await conn.rollback().catch(() => {});
    if (err && err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "Ese usuario, email o legajo ya está registrado." });
    console.error(err);
    res.status(500).json({ error: "No se pudo crear el administrador." });
  } finally {
    conn.release();
  }
});

module.exports = router;
