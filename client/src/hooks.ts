import { useCallback, useEffect, useState } from "react";
import { mensajeDeError } from "./api";

// Carga datos del servidor cuando cambian las dependencias (y cada tanto, si se pide).
export function useDatos<T>(cargar: () => Promise<T>, dependencias: unknown[], cadaMs?: number) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let activo = true;
    const ejecutar = () => {
      cargar()
        .then((d) => {
          if (activo) {
            setDatos(d);
            setError("");
          }
        })
        .catch((e: unknown) => {
          if (activo) setError(mensajeDeError(e));
        })
        .finally(() => {
          if (activo) setCargando(false);
        });
    };
    ejecutar();
    const reloj = cadaMs ? window.setInterval(ejecutar, cadaMs) : undefined;
    return () => {
      activo = false;
      if (reloj) window.clearInterval(reloj);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dependencias, version]);

  const recargar = useCallback(() => setVersion((v) => v + 1), []);
  return { datos, error, cargando, recargar };
}
