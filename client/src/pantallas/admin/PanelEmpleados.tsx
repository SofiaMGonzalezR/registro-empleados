import { Fragment, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, mensajeDeError } from "../../api";
import { Insignia, Mensaje, SelectorSucursal } from "../../componentes";
import type { Tono } from "../../componentes";
import { ETIQUETA_TIPO, fechaHora } from "../../format";
import { useDatos } from "../../hooks";
import type { FilaEmpleado } from "../../types";

function estadoVisible(f: FilaEmpleado): { tono: Tono; texto: string } {
  switch (f.estado) {
    case "adentro":
      return { tono: "verde", texto: "Adentro" };
    case "salio":
      return { tono: "gris", texto: "Ya salió" };
    case "ausente":
      return f.avisoHoy ? { tono: "ambar", texto: "Ausente (avisó)" } : { tono: "rojo", texto: "Ausente" };
    default:
      return { tono: "gris", texto: "Sin marcar" };
  }
}

// Módulo "Tabla de datos" (parte 2): lista y estados de los empleados de todas las sucursales,
// y ajuste de los horarios asignados.
export default function PanelEmpleados() {
  const [sucursalId, setSucursalId] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [q, setQ] = useState("");
  const [editando, setEditando] = useState<string | null>(null);
  const [horaEntrada, setHoraEntrada] = useState("08:00");
  const [tolerancia, setTolerancia] = useState("10");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  // Espera medio segundo después de escribir antes de buscar, para no consultar en cada tecla.
  useEffect(() => {
    const espera = window.setTimeout(() => setQ(busqueda.trim()), 400);
    return () => window.clearTimeout(espera);
  }, [busqueda]);

  const lista = useDatos(
    () => api.get<FilaEmpleado[]>("/admin/empleados?sucursalId=" + encodeURIComponent(sucursalId) + "&q=" + encodeURIComponent(q)),
    [sucursalId, q],
    60000
  );

  function abrirEditor(f: FilaEmpleado) {
    setEditando(f.id);
    setHoraEntrada(f.turno ? f.turno.horaEntrada : "08:00");
    setTolerancia(String(f.turno ? f.turno.toleranciaMinutos : 10));
    setError("");
    setOk("");
  }

  async function guardar(e: FormEvent<HTMLFormElement>, f: FilaEmpleado) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      await api.put("/admin/empleados/" + f.id + "/turno", { horaEntrada, toleranciaMinutos: Number(tolerancia) });
      setOk(`Horario de ${f.nombre} guardado.`);
      setEditando(null);
      lista.recargar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  async function quitar(f: FilaEmpleado) {
    setGuardando(true);
    setError("");
    try {
      await api.eliminar("/admin/empleados/" + f.id + "/turno");
      setOk(`Se quitó el horario de ${f.nombre}.`);
      setEditando(null);
      lista.recargar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  const filas = lista.datos ?? [];

  return (
    <section className="tarjeta">
      <div className="tarjeta-cabecera">
        <h2>Empleados y su estado de hoy</h2>
        <span className="ayuda">{filas.length} persona(s)</span>
      </div>

      <div className="filtros">
        <label>
          Sucursal
          <SelectorSucursal valor={sucursalId} alCambiar={setSucursalId} />
        </label>
        <label>
          Buscar por nombre o legajo
          <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Escribí para buscar…" />
        </label>
      </div>

      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {ok && <Mensaje tipo="ok">{ok}</Mensaje>}
      {lista.error && <Mensaje tipo="error">{lista.error}</Mensaje>}
      {lista.datos && filas.length === 0 && <p className="vacio">No se encontró a nadie con ese filtro.</p>}

      {filas.length > 0 && (
        <div className="tabla-envoltura">
          <table>
            <thead>
              <tr>
                <th>Persona</th>
                <th>Sucursal</th>
                <th>Estado</th>
                <th>Horario asignado</th>
                <th>Último movimiento</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const est = estadoVisible(f);
                return (
                  <Fragment key={f.id}>
                  <tr>
                    <td>
                      <b>{f.nombre}</b>{" "}
                      {f.rol === "admin" && <Insignia tono="azul">Admin</Insignia>}
                      <span className="secundario-texto">
                        Legajo {f.legajo} · {f.area}
                      </span>
                    </td>
                    <td>{f.sucursal}</td>
                    <td>
                      <Insignia tono={est.tono}>{est.texto}</Insignia>{" "}
                      {f.tardeHoy && <Insignia tono="ambar">Llegó tarde</Insignia>}
                    </td>
                    <td>
                      {f.turno ? (
                        <>
                          {f.turno.horaEntrada}
                          <span className="secundario-texto">tolerancia {f.turno.toleranciaMinutos} min</span>
                        </>
                      ) : (
                        <span className="secundario-texto">Sin horario</span>
                      )}
                    </td>
                    <td>
                      {f.ultimoMovimiento ? (
                        <>
                          {ETIQUETA_TIPO[f.ultimoMovimiento.tipo]}
                          <span className="secundario-texto">{fechaHora(f.ultimoMovimiento.fechaHora)}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <button className="boton secundario chico" onClick={() => (editando === f.id ? setEditando(null) : abrirEditor(f))}>
                        {editando === f.id ? "Cerrar" : "Ajustar horario"}
                      </button>
                    </td>
                  </tr>
                  {editando === f.id && (
                    <tr className="editor-fila">
                      <td colSpan={6}>
                        <form className="editor-horario" onSubmit={(e) => guardar(e, f)}>
                          <label>
                            Hora de entrada
                            <input type="time" value={horaEntrada} onChange={(e) => setHoraEntrada(e.target.value)} required />
                          </label>
                          <label>
                            Tolerancia (minutos)
                            <input
                              type="number"
                              min={0}
                              max={180}
                              value={tolerancia}
                              onChange={(e) => setTolerancia(e.target.value)}
                              required
                            />
                          </label>
                          <button className="boton chico" type="submit" disabled={guardando}>
                            Guardar horario
                          </button>
                          {f.turno && (
                            <button className="boton secundario chico" type="button" disabled={guardando} onClick={() => quitar(f)}>
                              Quitar horario
                            </button>
                          )}
                        </form>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
