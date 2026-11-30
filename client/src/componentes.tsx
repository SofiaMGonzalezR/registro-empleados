import type { ReactNode } from "react";
import { api } from "./api";
import { useDatos } from "./hooks";
import type { Sucursal } from "./types";

export type Tono = "verde" | "rojo" | "gris" | "azul" | "ambar";

export function Insignia({ tono, children }: { tono: Tono; children: ReactNode }) {
  return <span className={"insignia " + tono}>{children}</span>;
}

export function Mensaje({ tipo, children }: { tipo: "ok" | "error" | "aviso"; children: ReactNode }) {
  return (
    <p className={"mensaje " + tipo} role={tipo === "error" ? "alert" : "status"}>
      {children}
    </p>
  );
}

export function Barra({ valor, maximo, tono }: { valor: number; maximo: number; tono: Tono }) {
  const porcentaje = maximo > 0 ? Math.min(100, Math.max(0, (valor / maximo) * 100)) : 0;
  return (
    <div className="barra" aria-hidden="true">
      <div className={"barra-relleno " + tono} style={{ width: porcentaje + "%" }} />
    </div>
  );
}

interface PropsSelector {
  valor: string;
  alCambiar: (id: string) => void;
  etiquetaTodas?: string;
}

// Lista desplegable de sucursales (con la opción "Todas").
export function SelectorSucursal({ valor, alCambiar, etiquetaTodas = "Todas las sucursales" }: PropsSelector) {
  const { datos } = useDatos(() => api.get<Sucursal[]>("/admin/sucursales"), []);
  return (
    <select value={valor} onChange={(e) => alCambiar(e.target.value)} aria-label="Sucursal">
      <option value="">{etiquetaTodas}</option>
      {(datos ?? []).map((s) => (
        <option key={s.id} value={s.id}>
          {s.nombre}
        </option>
      ))}
    </select>
  );
}
