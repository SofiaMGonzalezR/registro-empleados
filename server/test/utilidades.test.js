// Pruebas de la lógica de horarios y validaciones. No necesitan base de datos.
// Ejecutar con:  npm test

const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../utilidades");

const turno = (hora, tolerancia) => ({ hora_entrada: hora, tolerancia_minutos: tolerancia });
const a = (h, m, s = 0) => new Date(2026, 10, 30, h, m, s); // lunes 30/11/2026

test("llegar a horario o dentro de la tolerancia no es llegar tarde", () => {
  assert.deepEqual(U.evaluarPuntualidad(turno("08:00:00", 10), a(7, 55)), { llegoTarde: false, minutosTarde: null });
  assert.deepEqual(U.evaluarPuntualidad(turno("08:00:00", 10), a(8, 0)), { llegoTarde: false, minutosTarde: null });
  assert.deepEqual(U.evaluarPuntualidad(turno("08:00:00", 10), a(8, 10, 0)), { llegoTarde: false, minutosTarde: null });
});

test("pasada la tolerancia es llegada tarde y los minutos se cuentan desde la hora de entrada", () => {
  const r = U.evaluarPuntualidad(turno("08:00:00", 10), a(8, 25));
  assert.equal(r.llegoTarde, true);
  assert.equal(r.minutosTarde, 25);
});

test("sin tolerancia, un minuto después ya es tarde (mínimo 1 minuto)", () => {
  const r = U.evaluarPuntualidad(turno("08:00:00", 0), a(8, 0, 20));
  assert.equal(r.llegoTarde, true);
  assert.equal(r.minutosTarde, 1);
});

test("horaValida acepta HH:MM y rechaza el resto", () => {
  assert.equal(U.horaValida("08:30"), true);
  assert.equal(U.horaValida("23:59"), true);
  assert.equal(U.horaValida("24:00"), false);
  assert.equal(U.horaValida("8:30"), false);
  assert.equal(U.horaValida("08:60"), false);
  assert.equal(U.horaValida(830), false);
});

test("diaValido rechaza fechas que no existen", () => {
  assert.equal(U.diaValido("2026-11-30"), true);
  assert.equal(U.diaValido("2026-02-30"), false);
  assert.equal(U.diaValido("30/11/2026"), false);
  assert.equal(U.diaValido(null), false);
});

test("esDiaLaborable: lunes a viernes", () => {
  assert.equal(U.esDiaLaborable(new Date(2026, 10, 30)), true); // lunes
  assert.equal(U.esDiaLaborable(new Date(2026, 11, 4)), true); // viernes
  assert.equal(U.esDiaLaborable(new Date(2026, 11, 5)), false); // sábado
  assert.equal(U.esDiaLaborable(new Date(2026, 11, 6)), false); // domingo
});

test("coordenada descarta valores vacíos, no numéricos o fuera de rango", () => {
  assert.equal(U.coordenada(null, 90), null);
  assert.equal(U.coordenada("", 90), null);
  assert.equal(U.coordenada("abc", 90), null);
  assert.equal(U.coordenada(91, 90), null);
  assert.equal(U.coordenada(-34.6037, 90), -34.6037);
  assert.equal(U.coordenada("-58.3816", 180), -58.3816);
});

test("fechas: formato de la base y conversión a ISO", () => {
  const d = new Date(2026, 10, 9, 8, 5, 3);
  assert.equal(U.fechaSql(d), "2026-11-09 08:05:03");
  assert.equal(U.diaSql(d), "2026-11-09");
  assert.equal(U.inicioDiaSiguiente(new Date(2026, 10, 30)), "2026-12-01 00:00:00");
  assert.equal(new Date(U.sqlAIso("2026-11-09 08:05:03")).getHours(), 8);
  assert.equal(U.sqlAIso(null), null);
  assert.equal(U.horaCorta("08:30:00"), "08:30");
});

test("emailValido", () => {
  assert.equal(U.emailValido("persona@correo.com"), true);
  assert.equal(U.emailValido("sin-arroba.com"), false);
  assert.equal(U.emailValido("a b@c.com"), false);
});

test("el código de sucursal tiene 6 caracteres sin letras confundibles", () => {
  for (let i = 0; i < 200; i++) {
    const c = U.generarCodigoSucursal();
    assert.match(c, /^[A-HJ-NP-Z2-9]{6}$/);
  }
});

test("los ids no se repiten", () => {
  const ids = new Set();
  for (let i = 0; i < 1000; i++) ids.add(U.uid());
  assert.equal(ids.size, 1000);
});
