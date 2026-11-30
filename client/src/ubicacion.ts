export interface Ubicacion {
  latitud: number;
  longitud: number;
}

// Pide la ubicación del dispositivo. Si no se puede (sin permiso, sin GPS, demora), devuelve null
// y el fichaje se registra igual, sin ubicación.
export function obtenerUbicacion(): Promise<Ubicacion | null> {
  return new Promise((resolver) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      resolver(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (posicion) => resolver({ latitud: posicion.coords.latitude, longitud: posicion.coords.longitude }),
      () => resolver(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  });
}
