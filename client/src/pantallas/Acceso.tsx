import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ErrorApi, api, mensajeDeError } from "../api";
import { Mensaje } from "../componentes";
import type { ConfigPublica, RespuestaRegistro, RespuestaSesion, Sesion } from "../types";

interface Props {
  alEntrar: (token: string, sesion: Sesion) => void;
}

type Modo = "ingresar" | "crear" | "verificar";

// Módulos "Acceso/Login" y "Crear usuario" de la propuesta.
export default function Acceso({ alEntrar }: Props) {
  const [modo, setModo] = useState<Modo>("ingresar");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [enviando, setEnviando] = useState(false);

  // Ingresar
  const [usuario, setUsuario] = useState("");
  const [password, setPassword] = useState("");

  // Crear usuario
  const [codigoSucursal, setCodigoSucursal] = useState("");
  const [nombre, setNombre] = useState("");
  const [legajo, setLegajo] = useState("");
  const [area, setArea] = useState("");
  const [nuevoUsuario, setNuevoUsuario] = useState("");
  const [email, setEmail] = useState("");
  const [nuevaPassword, setNuevaPassword] = useState("");
  const [repetida, setRepetida] = useState("");

  // Verificar email
  const [usuarioAVerificar, setUsuarioAVerificar] = useState("");
  const [codigo, setCodigo] = useState("");

  const [config, setConfig] = useState<ConfigPublica>({ verificacionEmail: false });
  useEffect(() => {
    api
      .get<ConfigPublica>("/config")
      .then(setConfig)
      .catch(() => {});
  }, []);

  function cambiarModo(nuevo: Modo) {
    setModo(nuevo);
    setError("");
    setInfo("");
  }

  async function ingresar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setEnviando(true);
    try {
      const r = await api.post<RespuestaSesion>("/auth/login", { usuario, password });
      alEntrar(r.token, r.sesion);
    } catch (err) {
      if (err instanceof ErrorApi && err.codigo === "EMAIL_NO_VERIFICADO") {
        setUsuarioAVerificar(err.usuario ?? usuario);
        setCodigo("");
        setModo("verificar");
        setInfo(err.message);
      } else {
        setError(mensajeDeError(err));
      }
    } finally {
      setEnviando(false);
    }
  }

  async function crearUsuario(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (nuevaPassword !== repetida) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<RespuestaRegistro>("/auth/registro", {
        codigoSucursal,
        nombre,
        legajo,
        area,
        usuario: nuevoUsuario,
        email,
        password: nuevaPassword,
      });
      if (r.token && r.sesion) {
        alEntrar(r.token, r.sesion);
      } else if (r.requiereVerificacion) {
        setUsuarioAVerificar(r.usuario ?? nuevoUsuario);
        setCodigo("");
        setModo("verificar");
        setInfo(
          r.correoEnviado
            ? `Te enviamos un código a ${email}. Revisá también la carpeta de spam.`
            : "Tu cuenta se creó, pero no pudimos enviar el mail. Tocá \"Reenviar el código\"."
        );
      }
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  }

  async function verificar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setEnviando(true);
    try {
      const r = await api.post<RespuestaSesion>("/auth/verificar", { usuario: usuarioAVerificar, codigo });
      alEntrar(r.token, r.sesion);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  }

  async function reenviar() {
    setError("");
    try {
      await api.post("/auth/reenviar", { usuario: usuarioAVerificar });
      setInfo("Si la cuenta existe y falta confirmarla, te enviamos un código nuevo.");
    } catch (err) {
      setError(mensajeDeError(err));
    }
  }

  return (
    <div className="acceso">
      <div className="tarjeta acceso-tarjeta">
        <h1>Registro de empleados</h1>

        {modo !== "verificar" && (
          <div className="pestanas chicas" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={modo === "ingresar"}
              className={"pestana" + (modo === "ingresar" ? " activa" : "")}
              onClick={() => cambiarModo("ingresar")}
            >
              Ingresar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modo === "crear"}
              className={"pestana" + (modo === "crear" ? " activa" : "")}
              onClick={() => cambiarModo("crear")}
            >
              Crear usuario
            </button>
          </div>
        )}

        {info && <Mensaje tipo="aviso">{info}</Mensaje>}
        {error && <Mensaje tipo="error">{error}</Mensaje>}

        {modo === "ingresar" && (
          <form onSubmit={ingresar} className="formulario">
            <label>
              Usuario o email
              <input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" autoFocus required />
            </label>
            <label>
              Contraseña
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            <button className="boton" type="submit" disabled={enviando}>
              {enviando ? "Ingresando…" : "Ingresar"}
            </button>
          </form>
        )}

        {modo === "crear" && (
          <form onSubmit={crearUsuario} className="formulario">
            <p className="ayuda">
              Pedile a tu administrador el <b>código de tu sucursal</b>. Tu cuenta se crea con el perfil Empleado.
            </p>
            <label>
              Código de la sucursal
              <input
                value={codigoSucursal}
                onChange={(e) => setCodigoSucursal(e.target.value.toUpperCase())}
                maxLength={10}
                autoComplete="off"
                required
              />
            </label>
            <label>
              Nombre completo
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={150} autoComplete="name" required />
            </label>
            <div className="fila-doble">
              <label>
                Legajo o DNI
                <input value={legajo} onChange={(e) => setLegajo(e.target.value)} maxLength={50} required />
              </label>
              <label>
                Área (opcional)
                <input value={area} onChange={(e) => setArea(e.target.value)} maxLength={100} />
              </label>
            </div>
            <label>
              Nombre de usuario
              <input
                value={nuevoUsuario}
                onChange={(e) => setNuevoUsuario(e.target.value)}
                minLength={3}
                maxLength={50}
                autoComplete="username"
                required
              />
            </label>
            <label>
              Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            <div className="fila-doble">
              <label>
                Contraseña (mínimo 8)
                <input
                  type="password"
                  value={nuevaPassword}
                  onChange={(e) => setNuevaPassword(e.target.value)}
                  minLength={8}
                  autoComplete="new-password"
                  required
                />
              </label>
              <label>
                Repetir contraseña
                <input
                  type="password"
                  value={repetida}
                  onChange={(e) => setRepetida(e.target.value)}
                  minLength={8}
                  autoComplete="new-password"
                  required
                />
              </label>
            </div>
            {config.verificacionEmail && <p className="ayuda">Vas a recibir un código por email para confirmar tu cuenta.</p>}
            <button className="boton" type="submit" disabled={enviando}>
              {enviando ? "Creando…" : "Crear usuario"}
            </button>
          </form>
        )}

        {modo === "verificar" && (
          <form onSubmit={verificar} className="formulario">
            <h2>Confirmá tu email</h2>
            <label>
              Código de 6 dígitos
              <input
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                maxLength={6}
                autoFocus
                required
              />
            </label>
            <button className="boton" type="submit" disabled={enviando}>
              {enviando ? "Confirmando…" : "Confirmar y entrar"}
            </button>
            <button className="boton secundario" type="button" onClick={reenviar}>
              Reenviar el código
            </button>
            <button className="enlace" type="button" onClick={() => cambiarModo("ingresar")}>
              Volver
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
