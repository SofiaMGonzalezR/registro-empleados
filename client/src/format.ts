// Fechas y textos para mostrar en pantalla (siempre en el horario del navegador).

const dos = (n: number): string => String(n).padStart(2, "0");

export function hoyISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

export function hora(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : `${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

export function fechaCorta(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  return Number.isNaN(d.getTime()) ? "—" : `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function fechaHora(iso: string | null): string {
  if (!iso) return "—";
  return `${fechaCorta(iso)} ${hora(iso)}`;
}

export function textoTarde(minutos: number | null): string {
  if (minutos === null) return "Tarde";
  return `Tarde (${minutos} min)`;
}

export const ETIQUETA_TIPO = { ingreso: "Entrada", egreso: "Salida" } as const;
export const ETIQUETA_AVISO = { retraso: "Retraso", ausencia: "Ausencia" } as const;
