// Formas de los datos que devuelve la API (ver /server/rutas).

export type Rol = "admin" | "empleado";
export type TipoMovimiento = "ingreso" | "egreso";
export type TipoAviso = "retraso" | "ausencia";

export interface Turno {
  horaEntrada: string; // "08:30"
  toleranciaMinutos: number;
}

export interface FichaEmpleado {
  id: string;
  nombre: string;
  legajo: string;
  area: string;
  dentro: boolean;
  sucursalId: string;
  sucursal: string;
}

export interface Sesion {
  id: string;
  usuario: string;
  email: string;
  rol: Rol;
  activo: boolean;
  verificado: boolean;
  empleado: FichaEmpleado | null;
  turno: Turno | null;
}

export interface RespuestaSesion {
  token: string;
  sesion: Sesion;
}

export interface RespuestaRegistro {
  token?: string;
  sesion?: Sesion;
  requiereVerificacion?: boolean;
  usuario?: string;
  correoEnviado?: boolean;
}

export interface ConfigPublica {
  verificacionEmail: boolean;
}

export interface ResultadoFichaje {
  id: string;
  tipo: TipoMovimiento;
  fechaHora: string;
  llegoTarde: boolean;
  minutosTarde: number | null;
  sinUbicacion: boolean;
  dentro: boolean;
}

export interface MiFichaje {
  id: string;
  tipo: TipoMovimiento;
  fechaHora: string | null;
  llegoTarde: boolean;
  minutosTarde: number | null;
  conUbicacion: boolean;
}

export interface MiAviso {
  id: string;
  tipo: TipoAviso;
  fecha: string;
  mensaje: string;
  leida: boolean;
  creadaEn: string | null;
}

export interface Sucursal {
  id: string;
  nombre: string;
  codigo: string;
  direccion: string | null;
  personal: number;
}

export type EstadoEmpleado = "adentro" | "salio" | "ausente" | "sin_marcar";

export interface FilaEmpleado {
  id: string;
  nombre: string;
  legajo: string;
  area: string;
  rol: Rol | null;
  sucursalId: string;
  sucursal: string;
  dentro: boolean;
  estado: EstadoEmpleado;
  tardeHoy: boolean;
  avisoHoy: boolean;
  turno: Turno | null;
  ultimoMovimiento: { tipo: TipoMovimiento; fechaHora: string | null } | null;
}

export interface ResumenSucursal {
  id: string;
  nombre: string;
  personal: number;
  adentro: number;
  yaMarcaron: number;
  tardesHoy: number;
  ausentesHoy: number;
  ausentesAvisados: number;
  avisosSinLeer: number;
}

export interface Resumen {
  fecha: string;
  generadoEn: string;
  sucursales: ResumenSucursal[];
  total: {
    personal: number;
    adentro: number;
    yaMarcaron: number;
    tardesHoy: number;
    ausentesHoy: number;
    avisosSinLeer: number;
  };
}

export interface FilaComparativa {
  id: string;
  nombre: string;
  personal: number;
  jornadas: number;
  tardes: number;
  puntualidad: number | null;
  minutosPromedioTarde: number | null;
  avisosAusencia: number;
  avisosRetraso: number;
}

export interface Comparativa {
  dias: number;
  desde: string;
  hasta: string;
  sucursales: FilaComparativa[];
}

export interface Registro {
  id: string;
  tipo: TipoMovimiento;
  fechaHora: string | null;
  llegoTarde: boolean;
  minutosTarde: number | null;
  latitud: number | null;
  longitud: number | null;
  empleadoId: string;
  empleado: string;
  legajo: string;
  sucursalId: string;
  sucursal: string;
}

export interface Aviso {
  id: string;
  tipo: TipoAviso;
  origen: "empleado" | "sistema";
  fecha: string;
  mensaje: string;
  leida: boolean;
  creadaEn: string | null;
  empleado: string;
  legajo: string;
  sucursal: string;
}

export interface Cuenta {
  id: string;
  usuario: string;
  email: string;
  rol: Rol;
  activo: boolean;
  nombre: string | null;
  legajo: string | null;
  sucursal: string | null;
}
