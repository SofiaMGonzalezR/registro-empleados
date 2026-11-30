import { useState } from "react";
import { api, mensajeDeError } from "../../api";
import { Insignia, Mensaje, SelectorSucursal } from "../../componentes";
import { ETIQUETA_AVISO, fechaCorta, fechaHora } from "../../format";
import { useDatos } from "../../hooks";
import type { Aviso } from "../../types";

interface Props {
  alCambiar: () => void; // para que la pestaña "Avisos (n)" actualice su contador
}

// Notificaciones de irregularidades y ausencias: las que envían los empleados y las que
// genera el sistema solo (por ejemplo, cuando alguien llega tarde).
export default function PanelAvisos({ alCambiar }: Props) {
  const [soloSinLeer, setSoloSinLeer] = useState(true);
  const [sucursalId, setSucursalId] = useState("");
  const [error, setError] = useState("");

  const consulta = (() => {
    const p = new URLSearchParams();
    if (soloSinLeer) p.set("estado", "sinleer");
    if (sucursalId) p.set("sucursalId", sucursalId);
    const texto = p.toString();
    return texto ? "?" + texto : "";
  })();

  const avisos = useDatos(() => api.get<Aviso[]>("/admin/notificaciones" + consulta), [consulta], 60000);

  async function marcarLeido(id: string) {
    setError("");
    try {
      await api.post("/admin/notificaciones/" + id + "/leida");
      avisos.recargar();
      alCambiar();
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  async function marcarTodos() {
    setError("");
    try {
      await api.post("/admin/notificaciones/leer-todas", sucursalId ? { sucursalId } : {});
      avisos.recargar();
      alCambiar();
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  const lista = avisos.datos ?? [];
  const hayPendientes = lista.some((a) => !a.leida);

  return (
    <section className="tarjeta">
      <div className="tarjeta-cabecera">
        <h2>Avisos de retrasos, ausencias e irregularidades</h2>
        <button className="boton secundario chico" onClick={marcarTodos} disabled={!hayPendientes}>
          Marcar todos como leídos
        </button>
      </div>

      <div className="filtros">
        <label>
          Sucursal
          <SelectorSucursal valor={sucursalId} alCambiar={setSucursalId} />
        </label>
        <label className="casilla">
          <input type="checkbox" checked={soloSinLeer} onChange={(e) => setSoloSinLeer(e.target.checked)} />
          Mostrar solo los sin leer
        </label>
      </div>

      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {avisos.error && <Mensaje tipo="error">{avisos.error}</Mensaje>}
      {avisos.datos && lista.length === 0 && (
        <p className="vacio">{soloSinLeer ? "No hay avisos sin leer. ¡Todo al día!" : "Todavía no hay avisos."}</p>
      )}

      <ul className="lista-avisos">
        {lista.map((a) => (
          <li key={a.id} className={"aviso-item" + (a.tipo === "ausencia" ? " ausencia" : "") + (a.leida ? " leido" : "")}>
            <div className="aviso-cabecera">
              <Insignia tono={a.tipo === "ausencia" ? "rojo" : "ambar"}>{ETIQUETA_AVISO[a.tipo]}</Insignia>
              <span className="quien">{a.empleado}</span>
              <span className="meta">
                Legajo {a.legajo} · {a.sucursal}
              </span>
              <Insignia tono={a.origen === "sistema" ? "azul" : "gris"}>
                {a.origen === "sistema" ? "Automático" : "Enviado por el empleado"}
              </Insignia>
            </div>
            <p>{a.mensaje}</p>
            <div className="aviso-cabecera">
              <span className="meta">
                Para el {fechaCorta(a.fecha)} · registrado el {fechaHora(a.creadaEn)}
              </span>
              {!a.leida && (
                <button className="boton secundario chico" onClick={() => marcarLeido(a.id)}>
                  Marcar como leído
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
