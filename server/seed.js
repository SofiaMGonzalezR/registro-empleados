// Carga datos de DEMOSTRACIÓN: 3 sucursales, personal con horarios, 30 días de fichajes y avisos.
// Sirve para mostrar la comparación entre sucursales sin esperar a tener datos reales.
//
// Uso:   npm run seed      (con las variables de la base cargadas, igual que el servidor)
// Es seguro ejecutarlo dos veces: si los datos de demostración ya están, no hace nada.
// Las cuentas de demostración usan la contraseña de DEMO_PASSWORD (por defecto "demo1234").

require("dotenv").config();
process.env.TZ = process.env.ZONA_HORARIA || "America/Argentina/Buenos_Aires";

const bcrypt = require("bcryptjs");
const { pool } = require("./db");
const { asegurarEsquema } = require("./esquema");
const { uid, fechaSql, diaSql, generarCodigoSucursal, horaCorta } = require("./utilidades");

// Generador pseudoaleatorio con semilla fija: los datos de demostración salen siempre iguales.
function generador(semilla) {
  let a = semilla >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const azar = generador(2026);
const entre = (min, max) => min + Math.floor(azar() * (max - min + 1));

// Cada sucursal tiene su horario y su "personalidad" de puntualidad, para que la comparación sea interesante.
const SUCURSALES = [
  {
    nombre: "Casa central",
    direccion: "Av. Corrientes 1234, CABA",
    entrada: "08:00",
    tolerancia: 10,
    probTarde: 0.1,
    probAusencia: 0.04,
    personal: [
      ["Lucía Fernández", "Administración"],
      ["Martín Gómez", "Administración"],
      ["Carolina Ruiz", "Atención"],
      ["Diego Sosa", "Atención"],
      ["Valentina Paz", "Ventas"],
      ["Julián Acosta", "Ventas"],
    ],
    demo: { usuario: "demo.central", nombre: "Carolina Ruiz" },
  },
  {
    nombre: "Sucursal Norte",
    direccion: "Ruta 9 km 45, Pilar",
    entrada: "08:30",
    tolerancia: 5,
    probTarde: 0.28,
    probAusencia: 0.07,
    personal: [
      ["Sofía Herrera", "Ventas"],
      ["Matías Romero", "Ventas"],
      ["Camila Torres", "Depósito"],
      ["Nicolás Benítez", "Depósito"],
      ["Agustina Molina", "Atención"],
      ["Facundo Silva", "Atención"],
    ],
    demo: { usuario: "demo.norte", nombre: "Camila Torres" },
  },
  {
    nombre: "Sucursal Sur",
    direccion: "Calle 12 Nº 850, La Plata",
    entrada: "09:00",
    tolerancia: 10,
    probTarde: 0.05,
    probAusencia: 0.03,
    personal: [
      ["Paula Castro", "Atención"],
      ["Ezequiel Rojas", "Atención"],
      ["Florencia Vega", "Ventas"],
      ["Tomás Medina", "Ventas"],
      ["Julieta Ortiz", "Depósito"],
    ],
    demo: { usuario: "demo.sur", nombre: "Florencia Vega" },
  },
];

const MOTIVOS_AUSENCIA = ["Turno médico", "Cuestión familiar", "Enfermedad", "Trámite personal"];
const MOTIVOS_RETRASO = ["Paro de transporte", "Demora en el tren", "Tránsito complicado", "Problema con el auto"];

async function insertarPorLotes(conn, sql, filas, tamano = 400) {
  for (let i = 0; i < filas.length; i += tamano) {
    await conn.query(sql, [filas.slice(i, i + tamano)]);
  }
}

async function main() {
  await asegurarEsquema(pool);

  const [ya] = await pool.query("SELECT id FROM sucursales WHERE nombre = ?", ["Sucursal Norte"]);
  if (ya.length > 0) {
    console.log("Los datos de demostración ya están cargados. No se hizo nada.");
    return;
  }

  const ahora = new Date();
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const passwordDemo = await bcrypt.hash(process.env.DEMO_PASSWORD || "demo1234", 10);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const sucursalesFilas = [];
    const empleadosFilas = [];
    const usuariosFilas = [];
    const turnosFilas = [];
    const movimientosFilas = [];
    const notificacionesFilas = [];
    const sucursalIds = {};
    let dni = 30100000;

    // La "Casa central" ya existe (la crea el arranque del servidor): se reutiliza.
    const [central] = await conn.query("SELECT id FROM sucursales WHERE nombre = ?", [SUCURSALES[0].nombre]);
    const [primera] = await conn.query("SELECT id FROM sucursales ORDER BY creado_en LIMIT 1");

    for (const [indice, s] of SUCURSALES.entries()) {
      let id;
      if (indice === 0) {
        id = central.length > 0 ? central[0].id : primera[0].id;
      } else {
        id = uid();
        sucursalesFilas.push([id, s.nombre, generarCodigoSucursal(), s.direccion, fechaSql()]);
      }
      sucursalIds[s.nombre] = id;

      for (const [nombre, area] of s.personal) {
        dni += entre(1000, 90000);
        const empleadoId = uid();
        empleadosFilas.push([empleadoId, id, nombre, String(dni), area, 0, fechaSql()]);
        turnosFilas.push([uid(), empleadoId, s.entrada + ":00", s.tolerancia]);

        if (nombre === s.demo.nombre) {
          usuariosFilas.push([
            uid(),
            s.demo.usuario,
            s.demo.usuario + "@ejemplo.com",
            passwordDemo,
            "empleado",
            empleadoId,
            1,
            1,
            fechaSql(),
          ]);
        }

        // 30 días hacia atrás, solo de lunes a viernes y sin contar hoy.
        for (let atras = 30; atras >= 1; atras--) {
          const dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - atras);
          if (dia.getDay() === 0 || dia.getDay() === 6) continue;
          const [hh, mm] = horaCorta(s.entrada).split(":").map(Number);
          const entradaSeg = hh * 3600 + mm * 60;

          if (azar() < s.probAusencia) {
            // Falta ese día; a veces avisó.
            if (azar() < 0.6) {
              notificacionesFilas.push([
                uid(),
                empleadoId,
                id,
                "ausencia",
                "empleado",
                diaSql(dia),
                MOTIVOS_AUSENCIA[entre(0, MOTIVOS_AUSENCIA.length - 1)],
                atras > 3 ? 1 : 0,
                fechaSql(new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 7, entre(0, 50), 0)),
              ]);
            }
            continue;
          }

          const tarde = azar() < s.probTarde;
          const desvioSeg = tarde ? (s.tolerancia + entre(1, 25)) * 60 + entre(0, 59) : entre(-600, s.tolerancia * 60);
          const ingreso = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, 0, entradaSeg + desvioSeg);
          const egreso = new Date(ingreso.getTime() + (8 * 60 + entre(-15, 45)) * 60 * 1000);
          const minutos = Math.max(1, Math.round(desvioSeg / 60));
          const idMov = uid();
          movimientosFilas.push([idMov, empleadoId, id, "ingreso", fechaSql(ingreso), tarde ? 1 : 0, tarde ? minutos : null, null, null]);
          movimientosFilas.push([uid(), empleadoId, id, "egreso", fechaSql(egreso), 0, null, null, null]);

          if (tarde) {
            notificacionesFilas.push([
              uid(),
              empleadoId,
              id,
              "retraso",
              "sistema",
              diaSql(dia),
              `${nombre} llegó ${minutos} min tarde (entrada esperada ${horaCorta(s.entrada)}).`,
              atras > 2 ? 1 : 0,
              fechaSql(ingreso),
            ]);
            // A veces el empleado además avisó el motivo.
            if (azar() < 0.35) {
              notificacionesFilas.push([
                uid(),
                empleadoId,
                id,
                "retraso",
                "empleado",
                diaSql(dia),
                MOTIVOS_RETRASO[entre(0, MOTIVOS_RETRASO.length - 1)],
                atras > 2 ? 1 : 0,
                fechaSql(ingreso),
              ]);
            }
          }
        }
      }
    }

    if (sucursalesFilas.length > 0) {
      await insertarPorLotes(conn, "INSERT INTO sucursales (id, nombre, codigo, direccion, creado_en) VALUES ?", sucursalesFilas);
    }
    await insertarPorLotes(
      conn,
      "INSERT INTO empleados (id, sucursal_id, nombre, legajo, area, dentro, creado_en) VALUES ?",
      empleadosFilas
    );
    await insertarPorLotes(
      conn,
      "INSERT INTO usuarios (id, usuario, email, password_hash, rol, empleado_id, activo, email_verificado, creado_en) VALUES ?",
      usuariosFilas
    );
    await insertarPorLotes(conn, "INSERT INTO turnos (id, empleado_id, hora_entrada, tolerancia_minutos) VALUES ?", turnosFilas);
    await insertarPorLotes(
      conn,
      "INSERT INTO movimientos (id, empleado_id, sucursal_id, tipo, fecha_hora, llego_tarde, minutos_tarde, latitud, longitud) VALUES ?",
      movimientosFilas
    );
    await insertarPorLotes(
      conn,
      "INSERT INTO notificaciones (id, empleado_id, sucursal_id, tipo, origen, fecha, mensaje, leida, creada_en) VALUES ?",
      notificacionesFilas
    );

    await conn.commit();
    console.log(
      `Datos de demostración cargados: ${empleadosFilas.length} personas, ${movimientosFilas.length} fichajes, ` +
        `${notificacionesFilas.length} avisos.`
    );
    console.log("Cuentas de demostración: demo.central, demo.norte y demo.sur (contraseña: " + (process.env.DEMO_PASSWORD || "demo1234") + ").");
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

main()
  .catch((err) => {
    console.error("No se pudieron cargar los datos de demostración:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
