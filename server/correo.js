// Envío de mails con la API de Brevo (por HTTPS; no usa el puerto SMTP, que muchas nubes bloquean).
// Variables: BREVO_API_KEY, MAIL_REMITENTE (un remitente verificado en Brevo) y MAIL_NOMBRE.

function correoConfigurado() {
  return !!(process.env.BREVO_API_KEY && process.env.MAIL_REMITENTE);
}

// La verificación por email se exige solo si se pidió (VERIFICAR_EMAIL=true) y el correo está configurado.
function verificacionActiva() {
  return process.env.VERIFICAR_EMAIL === "true" && correoConfigurado();
}

async function enviarEmail(destinatario, asunto, texto) {
  if (!correoConfigurado()) throw new Error("El correo no está configurado (faltan BREVO_API_KEY y MAIL_REMITENTE).");
  const nombre = (process.env.MAIL_NOMBRE || "Registro de empleados").replace(/[<>"\r\n]/g, "");
  const respuesta = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "api-key": process.env.BREVO_API_KEY,
    },
    body: JSON.stringify({
      sender: { name: nombre, email: process.env.MAIL_REMITENTE },
      to: [{ email: destinatario }],
      subject: asunto,
      textContent: texto,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!respuesta.ok) {
    const detalle = await respuesta.text();
    throw new Error("Brevo " + respuesta.status + ": " + detalle);
  }
}

module.exports = { enviarEmail, correoConfigurado, verificacionActiva };
