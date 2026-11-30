import { useState } from "react";
import type { FormEvent } from "react";
import { api, mensajeDeError } from "../../api";
import { Insignia, Mensaje, SelectorSucursal } from "../../componentes";
import { useDatos } from "../../hooks";
import type { Cuenta, Sucursal } from "../../types";

// Sucursales (con el código que usan los empleados para crear su usuario) y cuentas del sistema.
export default function PanelSucursales() {
  const sucursales = useDatos(() => api.get<Sucursal[]>("/admin/sucursales"), []);
  const cuentas = useDatos(() => api.get<Cuenta[]>("/admin/usuarios"), []);

  // Nueva sucursal
  const [nombreSucursal, setNombreSucursal] = useState("");
  const [direccion, setDireccion] = useState("");
  const [errorSucursal, setErrorSucursal] = useState("");
  const [okSucursal, setOkSucursal] = useState("");

  // Nuevo administrador
  const [nombre, setNombre] = useState("");
  const [legajo, setLegajo] = useState("");
  const [usuario, setUsuario] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sucursalAdmin, setSucursalAdmin] = useState("");
  const [errorAdmin, setErrorAdmin] = useState("");
  const [okAdmin, setOkAdmin] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function crearSucursal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorSucursal("");
    setOkSucursal("");
    setEnviando(true);
    try {
      const nueva = await api.post<Sucursal>("/admin/sucursales", { nombre: nombreSucursal, direccion });
      setOkSucursal(`Sucursal creada. Su código es ${nueva.codigo}: pasáselo a su personal para que cree su usuario.`);
      setNombreSucursal("");
      setDireccion("");
      sucursales.recargar();
    } catch (err) {
      setErrorSucursal(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  }

  async function crearAdministrador(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorAdmin("");
    setOkAdmin("");
    if (!sucursalAdmin) {
      setErrorAdmin("Elegí la sucursal del administrador.");
      return;
    }
    setEnviando(true);
    try {
      await api.post("/admin/administradores", { nombre, legajo, usuario, email, password, sucursalId: sucursalAdmin });
      setOkAdmin(`Se creó el administrador ${usuario}. Pasale su usuario y contraseña de forma segura.`);
      setNombre("");
      setLegajo("");
      setUsuario("");
      setEmail("");
      setPassword("");
      cuentas.recargar();
      sucursales.recargar();
    } catch (err) {
      setErrorAdmin(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <section className="tarjeta">
        <h2>Sucursales</h2>
        <p className="ayuda" style={{ marginBottom: 10 }}>
          Cada empleado crea su usuario con el código de su sucursal. Los datos de todas las sucursales se guardan juntos y
          se sincronizan solos.
        </p>
        {sucursales.error && <Mensaje tipo="error">{sucursales.error}</Mensaje>}
        {sucursales.datos && (
          <div className="tabla-envoltura">
            <table>
              <thead>
                <tr>
                  <th>Sucursal</th>
                  <th>Dirección</th>
                  <th>Código para crear usuario</th>
                  <th className="num">Personal</th>
                </tr>
              </thead>
              <tbody>
                {sucursales.datos.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <b>{s.nombre}</b>
                    </td>
                    <td>{s.direccion || "—"}</td>
                    <td>
                      <b style={{ letterSpacing: 2 }}>{s.codigo}</b>
                    </td>
                    <td className="num">{s.personal}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h3 style={{ margin: "18px 0 8px" }}>Agregar una sucursal</h3>
        <form className="formulario" onSubmit={crearSucursal}>
          <div className="fila-doble">
            <label>
              Nombre
              <input value={nombreSucursal} onChange={(e) => setNombreSucursal(e.target.value)} maxLength={100} required />
            </label>
            <label>
              Dirección (opcional)
              <input value={direccion} onChange={(e) => setDireccion(e.target.value)} maxLength={200} />
            </label>
          </div>
          {errorSucursal && <Mensaje tipo="error">{errorSucursal}</Mensaje>}
          {okSucursal && <Mensaje tipo="ok">{okSucursal}</Mensaje>}
          <button className="boton" type="submit" disabled={enviando} style={{ justifySelf: "start" }}>
            Crear sucursal
          </button>
        </form>
      </section>

      <section className="tarjeta">
        <h2>Cuentas del sistema</h2>
        {cuentas.error && <Mensaje tipo="error">{cuentas.error}</Mensaje>}
        {cuentas.datos && (
          <div className="tabla-envoltura">
            <table>
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Persona</th>
                  <th>Sucursal</th>
                  <th>Perfil</th>
                </tr>
              </thead>
              <tbody>
                {cuentas.datos.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <b>{c.usuario}</b>
                      <span className="secundario-texto">{c.email}</span>
                    </td>
                    <td>{c.nombre ?? "—"}</td>
                    <td>{c.sucursal ?? "—"}</td>
                    <td>
                      <Insignia tono={c.rol === "admin" ? "azul" : "gris"}>{c.rol === "admin" ? "Administrador" : "Empleado"}</Insignia>
                      {!c.activo && <Insignia tono="rojo">Desactivada</Insignia>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h3 style={{ margin: "18px 0 8px" }}>Crear otro administrador</h3>
        <form className="formulario" onSubmit={crearAdministrador}>
          <div className="fila-doble">
            <label>
              Nombre completo
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={150} required />
            </label>
            <label>
              Legajo o DNI
              <input value={legajo} onChange={(e) => setLegajo(e.target.value)} maxLength={50} required />
            </label>
          </div>
          <div className="fila-doble">
            <label>
              Nombre de usuario
              <input value={usuario} onChange={(e) => setUsuario(e.target.value)} minLength={3} maxLength={50} autoComplete="off" required />
            </label>
            <label>
              Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" required />
            </label>
          </div>
          <div className="fila-doble">
            <label>
              Contraseña inicial (mínimo 8)
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                autoComplete="new-password"
                required
              />
            </label>
            <label>
              Sucursal
              <SelectorSucursal valor={sucursalAdmin} alCambiar={setSucursalAdmin} etiquetaTodas="Elegí una sucursal" />
            </label>
          </div>
          {errorAdmin && <Mensaje tipo="error">{errorAdmin}</Mensaje>}
          {okAdmin && <Mensaje tipo="ok">{okAdmin}</Mensaje>}
          <button className="boton" type="submit" disabled={enviando} style={{ justifySelf: "start" }}>
            Crear administrador
          </button>
        </form>
      </section>
    </>
  );
}
