// Llamadas al servidor. Todas las rutas empiezan con /api y llevan el token de la sesión.

const CLAVE_TOKEN = "registro_empleados_token";

export function leerToken(): string | null {
  try {
    return localStorage.getItem(CLAVE_TOKEN);
  } catch {
    return null;
  }
}

export function guardarToken(token: string): void {
  try {
    localStorage.setItem(CLAVE_TOKEN, token);
  } catch {
    /* sin almacenamiento disponible: la sesión dura hasta cerrar la pestaña */
  }
}

export function borrarToken(): void {
  try {
    localStorage.removeItem(CLAVE_TOKEN);
  } catch {
    /* nada que borrar */
  }
}

interface CuerpoError {
  error?: string;
  codigo?: string;
  usuario?: string;
}

export class ErrorApi extends Error {
  status: number;
  codigo?: string;
  usuario?: string;

  constructor(mensaje: string, status: number, extra?: CuerpoError | null) {
    super(mensaje);
    this.status = status;
    this.codigo = extra?.codigo;
    this.usuario = extra?.usuario;
  }
}

export function mensajeDeError(e: unknown): string {
  return e instanceof Error ? e.message : "Ocurrió un error inesperado.";
}

// La app registra acá qué hacer cuando el servidor dice que la sesión venció.
let alVencerSesion: () => void = () => {};
export function alSesionVencida(fn: () => void): void {
  alVencerSesion = fn;
}

async function pedir<T>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (cuerpo !== undefined) headers["Content-Type"] = "application/json";
  const token = leerToken();
  if (token) headers["Authorization"] = "Bearer " + token;

  let respuesta: Response;
  try {
    respuesta = await fetch("/api" + ruta, {
      method: metodo,
      headers,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new ErrorApi("No se pudo conectar con el servidor. Revisá tu conexión.", 0);
  }

  if (respuesta.status === 204) return undefined as T;

  let datos: CuerpoError | null = null;
  try {
    datos = (await respuesta.json()) as CuerpoError;
  } catch {
    datos = null;
  }

  if (!respuesta.ok) {
    // Un 401 fuera del login significa que el token venció o la cuenta ya no existe.
    if (respuesta.status === 401 && token && !ruta.startsWith("/auth/")) alVencerSesion();
    throw new ErrorApi(datos?.error || "Ocurrió un error inesperado.", respuesta.status, datos);
  }
  return datos as T;
}

export const api = {
  get: <T>(ruta: string) => pedir<T>("GET", ruta),
  post: <T>(ruta: string, cuerpo?: unknown) => pedir<T>("POST", ruta, cuerpo ?? {}),
  put: <T>(ruta: string, cuerpo?: unknown) => pedir<T>("PUT", ruta, cuerpo ?? {}),
  eliminar: (ruta: string) => pedir<void>("DELETE", ruta),
};

// Baja el archivo CSV de registros (hace falta mandar el token, por eso no es un simple enlace).
export async function descargarCsv(consulta: string): Promise<void> {
  const token = leerToken();
  const respuesta = await fetch("/api/admin/registros.csv" + consulta, {
    headers: token ? { Authorization: "Bearer " + token } : {},
  });
  if (!respuesta.ok) throw new ErrorApi("No se pudo exportar el archivo.", respuesta.status);
  const blob = await respuesta.blob();
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = "registros.csv";
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
}
