import { useState } from "react";
import { api, descargarCsv, mensajeDeError } from "../../api";
import { Insignia, Mensaje, SelectorSucursal } from "../../componentes";
import { ETIQUETA_TIPO, fechaHora, textoTarde } from "../../format";
import { useDatos } from "../../hooks";
import type { Registro } from "../../types";

// Registros de entrada y salida de todos los empleados (ver y comparar), con exportación para
// contrastar con el registro actual durante los primeros días de puesta en marcha.
export default function PanelRegistros() {
  const [sucursalId, setSucursalId] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [tipo, setTipo] = useState("");
  const [soloTardes, setSoloTardes] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [errorExportar, setErrorExportar] = useState("");

  const consulta = (() => {
    const p = new URLSearchParams();
    if (sucursalId) p.set("sucursalId", sucursalId);
    if (desde) p.set("desde", desde);
    if (hasta) p.set("hasta", hasta);
    if (tipo) p.set("tipo", tipo);
    if (soloTardes) p.set("soloTardes", "1");
    const texto = p.toString();
    return texto ? "?" + texto : "";
  })();

  const registros = useDatos(() => api.get<Registro[]>("/admin/registros" + consulta), [consulta]);

  async function exportar() {
    setExportando(true);
    setErrorExportar("");
    try {
      await descargarCsv(consulta);
    } catch (e) {
      setErrorExportar(mensajeDeError(e));
    } finally {
      setExportando(false);
    }
  }

  const filas = registros.datos ?? [];

  return (
    <section className="tarjeta">
      <div className="tarjeta-cabecera">
        <h2>Registros de entrada y salida</h2>
        <button className="boton secundario chico" onClick={exportar} disabled={exportando}>
          {exportando ? "Exportando…" : "Exportar a Excel (CSV)"}
        </button>
      </div>

      <div className="filtros">
        <label>
          Sucursal
          <SelectorSucursal valor={sucursalId} alCambiar={setSucursalId} />
        </label>
        <label>
          Desde
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label>
          Hasta
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <label>
          Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Entradas y salidas</option>
            <option value="ingreso">Solo entradas</option>
            <option value="egreso">Solo salidas</option>
          </select>
        </label>
        <label className="casilla">
          <input type="checkbox" checked={soloTardes} onChange={(e) => setSoloTardes(e.target.checked)} />
          Solo llegadas tarde
        </label>
      </div>

      {errorExportar && <Mensaje tipo="error">{errorExportar}</Mensaje>}
      {registros.error && <Mensaje tipo="error">{registros.error}</Mensaje>}
      {registros.cargando && <p className="vacio">Cargando…</p>}
      {registros.datos && filas.length === 0 && <p className="vacio">No hay registros con ese filtro.</p>}

      {filas.length > 0 && (
        <>
          <p className="ayuda" style={{ marginBottom: 8 }}>
            Se muestran los {filas.length} registros más recientes. El archivo exportado incluye hasta 5000.
          </p>
          <div className="tabla-envoltura">
            <table>
              <thead>
                <tr>
                  <th>Fecha y hora</th>
                  <th>Sucursal</th>
                  <th>Persona</th>
                  <th>Tipo</th>
                  <th>Puntualidad</th>
                  <th>Ubicación</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((r) => (
                  <tr key={r.id}>
                    <td>{fechaHora(r.fechaHora)}</td>
                    <td>{r.sucursal}</td>
                    <td>
                      {r.empleado}
                      <span className="secundario-texto">Legajo {r.legajo}</span>
                    </td>
                    <td>{ETIQUETA_TIPO[r.tipo]}</td>
                    <td>
                      {r.tipo === "egreso" ? (
                        "—"
                      ) : r.llegoTarde ? (
                        <Insignia tono="ambar">{textoTarde(r.minutosTarde)}</Insignia>
                      ) : (
                        <Insignia tono="verde">A tiempo</Insignia>
                      )}
                    </td>
                    <td>
                      {r.latitud !== null && r.longitud !== null ? (
                        <a
                          href={`https://www.google.com/maps?q=${r.latitud},${r.longitud}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Ver en el mapa
                        </a>
                      ) : (
                        <span className="secundario-texto">Sin ubicación</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
