// Registro personal: lo usan todos los usuarios (empleados y administradores) sobre su propia ficha.
//   GET  /api/yo                     Mis datos, mi sucursal, mi horario y mi estado
//   POST /api/fichajes               Marcar entrada o salida (alterna según mi estado)
//   GET  /api/fichajes/mios          Mi historial
//   POST /api/notificaciones         Avisar un retraso o una ausencia
//   GET  /api/notificaciones/mias    Los avisos que envié

const express = require("express");
const { pool } = require("../db");
const { cargarSesion } = require("../sesion");
const {
  uid,
  fechaSql,
  diaSql,
  inicioDelDia,
  inicioDiaSiguiente,
  sqlAIso,
  horaCorta,
  diaValido,
  evaluarPuntualidad,
  coordenada,
} = require("../utilidades");

const router = express.Router();

function exigeFicha(req, res, next) {
  if (!req.usuario.empleado) {
    return res.status(400).json({ error: "Tu cuenta no está vinculada a una ficha de personal." });
  }
  next();
}

router.get("/yo", async (req, res) => {
  try {
    res.json(await cargarSesion(req.usuario.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudieron obtener tus datos." });
  }
});

// --- Marcar entrada / salida ---

router.post("/fichajes", exigeFicha, async (req, res) => {
  const lat = coordenada((req.body || {}).latitud, 90);
  const lng = coordenada((req.body || {}).longitud, 180);
  // Una ubicación incompleta o en 0,0 (el "punto nulo" que mandan algunos dispositivos) no se guarda.
  const sinUbicacion = lat === null || lng === null || (lat === 0 && lng === 0);
  const latitud = sinUbicacion ? null : lat;
  const longitud = sinUbicacion ? null : lng;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // FOR UPDATE: si la persona toca el botón dos veces seguidas, el segundo pedido espera al primero.
    const [emp] = await conn.query("SELECT id, nombre, sucursal_id, dentro FROM empleados WHERE id = ? FOR UPDATE", [
      req.usuario.empleado.id,
    ]);
    if (emp.length === 0) {
      await conn.rollback();
      return res.status(404).json({ error: "No se encontró tu ficha de personal." });
    }
    const e = emp[0];
    const tipo = e.dentro ? "egreso" : "ingreso";
    const ahora = new Date();

    let llegoTarde = false;
    let minutosTarde = null;
    let turno = null;
    if (tipo === "ingreso") {
      const [t] = await conn.query("SELECT hora_entrada, tolerancia_minutos FROM turnos WHERE empleado_id = ?", [e.id]);
      if (t.length > 0) {
        turno = t[0];
        // Solo el primer ingreso del día cuenta para la puntualidad.
        const [previos] = await conn.query(
          "SELECT 1 FROM movimientos WHERE empleado_id = ? AND tipo = 'ingreso' AND fecha_hora >= ? AND fecha_hora < ? LIMIT 1",
          [e.id, inicioDelDia(ahora), inicioDiaSiguiente(ahora)]
        );
        if (previos.length === 0) {
          const r = evaluarPuntualidad(turno, ahora);
          llegoTarde = r.llegoTarde;
          minutosTarde = r.minutosTarde;
        }
      }
    }

    const id = uid();
    await conn.query(
      `INSERT INTO movimientos (id, empleado_id, sucursal_id, tipo, fecha_hora, llego_tarde, minutos_tarde, latitud, longitud)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, e.id, e.sucursal_id, tipo, fechaSql(ahora), llegoTarde ? 1 : 0, minutosTarde, latitud, longitud]
    );
    await conn.query("UPDATE empleados SET dentro = ? WHERE id = ?", [tipo === "ingreso" ? 1 : 0, e.id]);

    // La llegada tarde genera sola un aviso para los administradores.
    if (llegoTarde) {
      await conn.query(
        `INSERT INTO notificaciones (id, empleado_id, sucursal_id, tipo, origen, fecha, mensaje, leida, creada_en)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uid(),
          e.id,
          e.sucursal_id,
          "retraso",
          "sistema",
          diaSql(ahora),
          `${e.nombre} llegó ${minutosTarde} min tarde (entrada esperada ${horaCorta(turno.hora_entrada)}).`,
          0,
          fechaSql(ahora),
        ]
      );
    }
    await conn.commit();

    res.status(201).json({
      id,
      tipo,
      fechaHora: ahora.toISOString(),
      llegoTarde,
      minutosTarde,
      sinUbicacion,
      dentro: tipo === "ingreso",
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(err);
    res.status(500).json({ error: "No se pudo registrar el fichaje." });
  } finally {
    conn.release();
  }
});

router.get("/fichajes/mios", exigeFicha, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, tipo, fecha_hora, llego_tarde, minutos_tarde, latitud, longitud
         FROM movimientos WHERE empleado_id = ? ORDER BY fecha_hora DESC, id DESC LIMIT 40`,
      [req.usuario.empleado.id]
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        fechaHora: sqlAIso(r.fecha_hora),
        llegoTarde: !!r.llego_tarde,
        minutosTarde: r.minutos_tarde === null ? null : Number(r.minutos_tarde),
        conUbicacion: r.latitud !== null && r.longitud !== null,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo obtener tu historial." });
  }
});

// --- Avisar retrasos o ausencias ---

router.post("/notificaciones", exigeFicha, async (req, res) => {
  const { tipo, fecha, mensaje } = req.body || {};
  if (tipo !== "retraso" && tipo !== "ausencia") {
    return res.status(400).json({ error: "Elegí si avisás un retraso o una ausencia." });
  }
  const dia = fecha ? fecha : diaSql();
  if (!diaValido(dia)) return res.status(400).json({ error: "La fecha no es válida." });
  const limiteViejo = diaSql(new Date(Date.now() - 31 * 24 * 60 * 60 * 1000));
  const limiteFuturo = diaSql(new Date(Date.now() + 60 * 24 * 60 * 60 * 1000));
  if (dia < limiteViejo || dia > limiteFuturo) {
    return res.status(400).json({ error: "La fecha tiene que estar entre el último mes y los próximos 60 días." });
  }
  if (typeof mensaje !== "string" || !mensaje.trim()) return res.status(400).json({ error: "Escribí el motivo del aviso." });
  if (mensaje.trim().length > 500) return res.status(400).json({ error: "El mensaje es demasiado largo (máximo 500 caracteres)." });

  try {
    const id = uid();
    await pool.query(
      `INSERT INTO notificaciones (id, empleado_id, sucursal_id, tipo, origen, fecha, mensaje, leida, creada_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, req.usuario.empleado.id, req.usuario.empleado.sucursalId, tipo, "empleado", dia, mensaje.trim(), 0, fechaSql()]
    );
    res.status(201).json({ id, tipo, fecha: dia, mensaje: mensaje.trim() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo enviar el aviso." });
  }
});

router.get("/notificaciones/mias", exigeFicha, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, tipo, fecha, mensaje, leida, creada_en FROM notificaciones
        WHERE empleado_id = ? AND origen = 'empleado' ORDER BY creada_en DESC, id DESC LIMIT 20`,
      [req.usuario.empleado.id]
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        fecha: String(r.fecha).slice(0, 10),
        mensaje: r.mensaje,
        leida: !!r.leida,
        creadaEn: sqlAIso(r.creada_en),
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudieron obtener tus avisos." });
  }
});

module.exports = router;
