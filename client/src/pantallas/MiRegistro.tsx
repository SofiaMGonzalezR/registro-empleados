import { useState } from "react";
import type { FormEvent } from "react";
import { api, mensajeDeError } from "../api";
import { Insignia, Mensaje } from "../componentes";
import { ETIQUETA_AVISO, ETIQUETA_TIPO, fechaCorta, fechaHora, hora, hoyISO, textoTarde } from "../format";
import { useDatos } from "../hooks";
import type { MiAviso, MiFichaje, ResultadoFichaje, Sesion, TipoAviso } from "../types";
import { obtenerUbicacion } from "../ubicacion";

interface Props {
  sesion: Sesion;
  alCambiar: () => void; // pide a la app que vuelva a leer mis datos (por ejemplo, si ahora estoy adentro)
}

// Módulo "Registros" de la propuesta: pantalla "Registro personal", la ven todos los usuarios.
// Permite registrar la entrada/salida propia y notificar retrasos o ausencias.
export default function MiRegistro({ sesion, alCambiar }: Props) {
  const ficha = sesion.empleado;
  const fichajes = useDatos(() => api.get<MiFichaje[]>("/fichajes/mios"), [ficha?.id]);
  const avisos = useDatos(() => api.get<MiAviso[]>("/notificaciones/mias"), [ficha?.id]);

  const [marcando, setMarcando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoFichaje | null>(null);
  const [errorFichaje, setErrorFichaje] = useState("");

  const [tipoAviso, setTipoAviso] = useState<TipoAviso>("retraso");
  const [fechaAviso, setFechaAviso] = useState(hoyISO());
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorAviso, setErrorAviso] = useState("");
  const [okAviso, setOkAviso] = useState("");

  if (!ficha) {
    return <Mensaje tipo="aviso">Tu cuenta no está vinculada a una ficha de personal. Hablá con un administrador.</Mensaje>;
  }

  const dentro = ficha.dentro;
  const ultimoIngreso = (fichajes.datos ?? []).find((f) => f.tipo === "ingreso");

  async function marcar() {
    setMarcando(true);
    setErrorFichaje("");
    setResultado(null);
    try {
      const ubicacion = await obtenerUbicacion();
      const r = await api.post<ResultadoFichaje>("/fichajes", ubicacion ?? {});
      setResultado(r);
      alCambiar();
      fichajes.recargar();
    } catch (e) {
      setErrorFichaje(mensajeDeError(e));
    } finally {
      setMarcando(false);
    }
  }

  async function enviarAviso(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorAviso("");
    setOkAviso("");
    setEnviando(true);
    try {
      await api.post("/notificaciones", { tipo: tipoAviso, fecha: fechaAviso, mensaje: motivo });
      setOkAviso("Tu aviso se envió. Los administradores lo van a ver en su panel.");
      setMotivo("");
      avisos.recargar();
    } catch (err) {
      setErrorAviso(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <section className="tarjeta">
        <h2>Mi registro de hoy</h2>

        <div className="estado-grande">
          <span className={"punto" + (dentro ? " adentro" : "")} aria-hidden="true" />
          <span>
            {dentro
              ? `Estás adentro${ultimoIngreso ? " desde las " + hora(ultimoIngreso.fechaHora) : ""}`
              : "Estás afuera"}
          </span>
        </div>

        <p className="ayuda" style={{ marginBottom: 14 }}>
          {ficha.nombre} · Legajo {ficha.legajo} · {ficha.area} · {ficha.sucursal}
          <br />
          {sesion.turno
            ? `Tu horario de entrada: ${sesion.turno.horaEntrada} (tolerancia ${sesion.turno.toleranciaMinutos} min).`
            : "Todavía no tenés un horario asignado."}
        </p>

        <button className={"boton grande " + (dentro ? "rojo" : "verde")} onClick={marcar} disabled={marcando}>
          {marcando ? "Registrando…" : dentro ? "Marcar salida" : "Marcar entrada"}
        </button>
        <p className="ayuda" style={{ marginTop: 8 }}>
          Se guarda la hora exacta del servidor y, si das permiso, tu ubicación.
        </p>

        {errorFichaje && <Mensaje tipo="error">{errorFichaje}</Mensaje>}
        {resultado && (
          <Mensaje tipo={resultado.llegoTarde ? "aviso" : "ok"}>
            {resultado.tipo === "ingreso" ? "Entrada" : "Salida"} registrada a las {hora(resultado.fechaHora)}.
            {resultado.llegoTarde &&
              ` Llegaste ${resultado.minutosTarde ?? ""} min tarde; se avisó a tu administrador.`}
            {resultado.sinUbicacion && " No se pudo guardar tu ubicación."}
          </Mensaje>
        )}
      </section>

      <div className="dos-columnas">
        <section className="tarjeta">
          <h2>Avisar un retraso o una ausencia</h2>
          <form className="formulario" onSubmit={enviarAviso}>
            <div className="fila-doble">
              <label>
                Qué querés avisar
                <select value={tipoAviso} onChange={(e) => setTipoAviso(e.target.value as TipoAviso)}>
                  <option value="retraso">Voy a llegar tarde</option>
                  <option value="ausencia">No voy a asistir</option>
                </select>
              </label>
              <label>
                Fecha
                <input type="date" value={fechaAviso} onChange={(e) => setFechaAviso(e.target.value)} required />
              </label>
            </div>
            <label>
              Motivo
              <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} required />
            </label>
            {errorAviso && <Mensaje tipo="error">{errorAviso}</Mensaje>}
            {okAviso && <Mensaje tipo="ok">{okAviso}</Mensaje>}
            <button className="boton" type="submit" disabled={enviando}>
              {enviando ? "Enviando…" : "Enviar aviso"}
            </button>
          </form>

          <h3 style={{ margin: "18px 0 8px" }}>Mis avisos enviados</h3>
          {avisos.error && <Mensaje tipo="error">{avisos.error}</Mensaje>}
          {avisos.datos && avisos.datos.length === 0 && <p className="vacio">Todavía no enviaste avisos.</p>}
          <ul className="lista-avisos">
            {(avisos.datos ?? []).map((a) => (
              <li key={a.id} className={"aviso-item" + (a.tipo === "ausencia" ? " ausencia" : "") + (a.leida ? " leido" : "")}>
                <div className="aviso-cabecera">
                  <Insignia tono={a.tipo === "ausencia" ? "rojo" : "ambar"}>{ETIQUETA_AVISO[a.tipo]}</Insignia>
                  <span className="meta">para el {fechaCorta(a.fecha)}</span>
                  <Insignia tono={a.leida ? "verde" : "gris"}>{a.leida ? "Leído" : "Enviado"}</Insignia>
                </div>
                <p>{a.mensaje}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="tarjeta">
          <h2>Mis últimos registros</h2>
          {fichajes.error && <Mensaje tipo="error">{fichajes.error}</Mensaje>}
          {fichajes.cargando && <p className="vacio">Cargando…</p>}
          {fichajes.datos && fichajes.datos.length === 0 && <p className="vacio">Todavía no tenés registros.</p>}
          {fichajes.datos && fichajes.datos.length > 0 && (
            <div className="tabla-envoltura">
              <table>
                <thead>
                  <tr>
                    <th>Fecha y hora</th>
                    <th>Tipo</th>
                    <th>Puntualidad</th>
                  </tr>
                </thead>
                <tbody>
                  {fichajes.datos.map((f) => (
                    <tr key={f.id}>
                      <td>{fechaHora(f.fechaHora)}</td>
                      <td>{ETIQUETA_TIPO[f.tipo]}</td>
                      <td>
                        {f.tipo === "egreso" ? (
                          "—"
                        ) : f.llegoTarde ? (
                          <Insignia tono="ambar">{textoTarde(f.minutosTarde)}</Insignia>
                        ) : (
                          <Insignia tono="verde">A tiempo</Insignia>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
