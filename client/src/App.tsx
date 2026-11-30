import { useCallback, useEffect, useState } from "react";
import { alSesionVencida, api, borrarToken, guardarToken, leerToken } from "./api";
import { Insignia } from "./componentes";
import Acceso from "./pantallas/Acceso";
import MiRegistro from "./pantallas/MiRegistro";
import PanelResumen from "./pantallas/admin/PanelResumen";
import PanelEmpleados from "./pantallas/admin/PanelEmpleados";
import PanelRegistros from "./pantallas/admin/PanelRegistros";
import PanelAvisos from "./pantallas/admin/PanelAvisos";
import PanelSucursales from "./pantallas/admin/PanelSucursales";
import type { Resumen, Sesion } from "./types";

type Pestana = "registro" | "resumen" | "empleados" | "registros" | "avisos" | "sucursales";

export default function App() {
  const [sesion, setSesion] = useState<Sesion | null>(null);
  const [cargando, setCargando] = useState(true);
  const [pestana, setPestana] = useState<Pestana>("registro");
  const [avisosSinLeer, setAvisosSinLeer] = useState(0);

  const cerrarSesion = useCallback(() => {
    borrarToken();
    setSesion(null);
    setPestana("registro");
    setAvisosSinLeer(0);
  }, []);

  useEffect(() => {
    alSesionVencida(cerrarSesion);
  }, [cerrarSesion]);

  // Al abrir la app: si quedó una sesión guardada, se recupera.
  useEffect(() => {
    if (!leerToken()) {
      setCargando(false);
      return;
    }
    api
      .get<Sesion>("/yo")
      .then((s) => {
        setSesion(s);
        setPestana(s.rol === "admin" ? "resumen" : "registro");
      })
      .catch(() => borrarToken())
      .finally(() => setCargando(false));
  }, []);

  const entrar = useCallback((token: string, nueva: Sesion) => {
    guardarToken(token);
    setSesion(nueva);
    setPestana(nueva.rol === "admin" ? "resumen" : "registro");
  }, []);

  const actualizarSesion = useCallback(() => {
    api
      .get<Sesion>("/yo")
      .then(setSesion)
      .catch(() => {});
  }, []);

  // El administrador ve en la pestaña "Avisos" cuántos hay sin leer.
  const esAdmin = sesion?.rol === "admin";
  const refrescarAvisos = useCallback(() => {
    api
      .get<Resumen>("/admin/resumen")
      .then((r) => setAvisosSinLeer(r.total.avisosSinLeer))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!esAdmin) return;
    refrescarAvisos();
    const reloj = window.setInterval(refrescarAvisos, 60000);
    return () => window.clearInterval(reloj);
  }, [esAdmin, refrescarAvisos]);

  if (cargando) return <p className="cargando">Cargando…</p>;
  if (!sesion) return <Acceso alEntrar={entrar} />;

  const pestanas: { id: Pestana; texto: string }[] = [{ id: "registro", texto: "Mi registro" }];
  if (esAdmin) {
    pestanas.push(
      { id: "resumen", texto: "Resumen y comparación" },
      { id: "empleados", texto: "Empleados" },
      { id: "registros", texto: "Registros" },
      { id: "avisos", texto: avisosSinLeer > 0 ? `Avisos (${avisosSinLeer})` : "Avisos" },
      { id: "sucursales", texto: "Sucursales y cuentas" }
    );
  }

  return (
    <div className="app">
      <header className="barra-superior">
        <div>
          <h1>Registro de empleados</h1>
          <p className="sub">
            {sesion.empleado ? `${sesion.empleado.nombre} · ${sesion.empleado.sucursal}` : sesion.usuario}{" "}
            <Insignia tono={esAdmin ? "azul" : "gris"}>{esAdmin ? "Administrador" : "Empleado"}</Insignia>
          </p>
        </div>
        <button className="boton secundario" onClick={cerrarSesion}>
          Salir
        </button>
      </header>

      <nav className="pestanas" aria-label="Secciones">
        {pestanas.map((p) => (
          <button
            key={p.id}
            className={"pestana" + (pestana === p.id ? " activa" : "")}
            aria-current={pestana === p.id ? "page" : undefined}
            onClick={() => setPestana(p.id)}
          >
            {p.texto}
          </button>
        ))}
      </nav>

      <main className="contenido">
        {pestana === "registro" && <MiRegistro sesion={sesion} alCambiar={actualizarSesion} />}
        {esAdmin && pestana === "resumen" && <PanelResumen />}
        {esAdmin && pestana === "empleados" && <PanelEmpleados />}
        {esAdmin && pestana === "registros" && <PanelRegistros />}
        {esAdmin && pestana === "avisos" && <PanelAvisos alCambiar={refrescarAvisos} />}
        {esAdmin && pestana === "sucursales" && <PanelSucursales />}
      </main>
    </div>
  );
}
