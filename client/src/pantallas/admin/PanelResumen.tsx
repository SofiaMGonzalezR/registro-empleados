import { useState } from "react";
import { api } from "../../api";
import { Barra, Mensaje } from "../../componentes";
import type { Tono } from "../../componentes";
import { fechaCorta, hora } from "../../format";
import { useDatos } from "../../hooks";
import type { Comparativa, Resumen } from "../../types";

function tonoPuntualidad(p: number | null): Tono {
  if (p === null) return "gris";
  if (p >= 90) return "verde";
  if (p >= 75) return "ambar";
  return "rojo";
}

// Módulo "Tabla de datos" (parte 1): estado de hoy y comparación entre sucursales.
export default function PanelResumen() {
  const [dias, setDias] = useState(30);
  const resumen = useDatos(() => api.get<Resumen>("/admin/resumen"), [], 60000);
  const comparativa = useDatos(() => api.get<Comparativa>("/admin/comparativa?dias=" + dias), [dias]);

  const r = resumen.datos;
  const c = comparativa.datos;

  return (
    <>
      <section>
        <div className="tarjeta-cabecera">
          <h2>Hoy en todas las sucursales</h2>
          {r && <span className="ayuda">Actualizado a las {hora(r.generadoEn)} · se renueva solo cada minuto</span>}
        </div>
        {resumen.error && <Mensaje tipo="error">{resumen.error}</Mensaje>}
        {r && (
          <div className="rejilla">
            <div className="metrica">
              <p className="etiqueta">Personal registrado</p>
              <p className="valor">{r.total.personal}</p>
            </div>
            <div className="metrica verde">
              <p className="etiqueta">Adentro ahora</p>
              <p className="valor">{r.total.adentro}</p>
            </div>
            <div className="metrica">
              <p className="etiqueta">Ya marcaron hoy</p>
              <p className="valor">{r.total.yaMarcaron}</p>
            </div>
            <div className={"metrica" + (r.total.tardesHoy > 0 ? " alerta" : "")}>
              <p className="etiqueta">Llegadas tarde hoy</p>
              <p className="valor">{r.total.tardesHoy}</p>
            </div>
            <div className={"metrica" + (r.total.ausentesHoy > 0 ? " alerta" : "")}>
              <p className="etiqueta">Ausentes hoy</p>
              <p className="valor">{r.total.ausentesHoy}</p>
            </div>
            <div className={"metrica" + (r.total.avisosSinLeer > 0 ? " alerta" : "")}>
              <p className="etiqueta">Avisos sin leer</p>
              <p className="valor">{r.total.avisosSinLeer}</p>
            </div>
          </div>
        )}
      </section>

      <section className="tarjeta">
        <h2>Detalle por sucursal (hoy{r ? ", " + fechaCorta(r.fecha) : ""})</h2>
        {r && r.sucursales.length === 0 && <p className="vacio">No hay sucursales cargadas.</p>}
        {r && r.sucursales.length > 0 && (
          <div className="tabla-envoltura">
            <table>
              <thead>
                <tr>
                  <th>Sucursal</th>
                  <th className="num">Personal</th>
                  <th className="num">Adentro</th>
                  <th className="num">Ya marcaron</th>
                  <th className="num">Tarde</th>
                  <th className="num">Ausentes</th>
                  <th className="num">Avisos sin leer</th>
                </tr>
              </thead>
              <tbody>
                {r.sucursales.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <b>{s.nombre}</b>
                    </td>
                    <td className="num">{s.personal}</td>
                    <td className="num">{s.adentro}</td>
                    <td className="num">{s.yaMarcaron}</td>
                    <td className="num">{s.tardesHoy}</td>
                    <td className="num">
                      {s.ausentesHoy}
                      {s.ausentesAvisados > 0 && <span className="secundario-texto">{s.ausentesAvisados} avisaron</span>}
                    </td>
                    <td className="num">{s.avisosSinLeer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="tarjeta">
        <div className="tarjeta-cabecera">
          <h2>Comparar sucursales</h2>
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))} aria-label="Período" style={{ width: "auto" }}>
            <option value={7}>Últimos 7 días</option>
            <option value={30}>Últimos 30 días</option>
            <option value={60}>Últimos 60 días</option>
            <option value={90}>Últimos 90 días</option>
          </select>
        </div>
        {comparativa.error && <Mensaje tipo="error">{comparativa.error}</Mensaje>}
        {c && <p className="ayuda">Del {fechaCorta(c.desde)} al {fechaCorta(c.hasta)}. La puntualidad es el porcentaje de jornadas en que la persona llegó a horario.</p>}
        {c && c.sucursales.length > 0 && (
          <div className="tabla-envoltura">
            <table>
              <thead>
                <tr>
                  <th>Sucursal</th>
                  <th className="num">Personal</th>
                  <th className="num">Jornadas</th>
                  <th>Puntualidad</th>
                  <th className="num">Prom. tarde</th>
                  <th className="num">Avisos de retraso</th>
                  <th className="num">Avisos de ausencia</th>
                </tr>
              </thead>
              <tbody>
                {c.sucursales.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <b>{s.nombre}</b>
                    </td>
                    <td className="num">{s.personal}</td>
                    <td className="num">{s.jornadas}</td>
                    <td>
                      <div className="celda-barra">
                        <span>{s.puntualidad === null ? "Sin datos" : s.puntualidad.toFixed(1) + " %"}</span>
                        <Barra valor={s.puntualidad ?? 0} maximo={100} tono={tonoPuntualidad(s.puntualidad)} />
                      </div>
                    </td>
                    <td className="num">{s.minutosPromedioTarde === null ? "—" : s.minutosPromedioTarde + " min"}</td>
                    <td className="num">{s.avisosRetraso}</td>
                    <td className="num">{s.avisosAusencia}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
