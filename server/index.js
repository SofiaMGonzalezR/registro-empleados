require("dotenv").config();
// La nube suele correr en horario UTC. Fijamos SIEMPRE la zona horaria del negocio (por defecto Argentina)
// para que las horas guardadas, la tolerancia y los "llegó tarde" usen el horario local.
process.env.TZ = process.env.ZONA_HORARIA || "America/Argentina/Buenos_Aires";

const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const { pool } = require("./db");
const { asegurarEsquema } = require("./esquema");
const { requiereLogin, requiereAdmin } = require("./sesion");
const { verificacionActiva } = require("./correo");

const app = express();
app.set("trust proxy", 1); // Render pone un proxy delante: así vemos la IP real de cada visita
app.use(cors());
app.use(express.json({ limit: "100kb" }));

// --- Rutas públicas ---
app.get("/api/salud", (req, res) => res.json({ ok: true }));
app.get("/api/config", (req, res) => res.json({ verificacionEmail: verificacionActiva() }));
app.use("/api/auth", require("./rutas/auth"));

// --- Desde acá hace falta iniciar sesión ---
app.use("/api", requiereLogin);
app.use("/api", require("./rutas/personal"));
app.use("/api/admin", requiereAdmin, require("./rutas/admin"));
app.use("/api", (req, res) => res.status(404).json({ error: "Ruta no encontrada." }));

// --- Pantallas (React compilado) ---
const carpetaPantallas = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(path.join(carpetaPantallas, "index.html"))) {
  app.use(express.static(carpetaPantallas));
  app.get("*", (req, res) => res.sendFile(path.join(carpetaPantallas, "index.html")));
} else {
  app.get("/", (req, res) =>
    res
      .status(200)
      .send("La API está funcionando, pero faltan las pantallas. Ejecutá 'npm run build' para compilarlas.")
  );
}

// Cuerpo mal formado (JSON roto) y errores no previstos
app.use((err, req, res, next) => {
  if (err && err.type === "entity.parse.failed") return res.status(400).json({ error: "El pedido no tiene un formato válido." });
  console.error(err);
  res.status(500).json({ error: "Error del servidor." });
});

const PUERTO = process.env.PORT || 3000;

asegurarEsquema(pool)
  .then(() => {
    console.log("Base de datos lista.");
    app.listen(PUERTO, () => console.log("Servidor escuchando en el puerto " + PUERTO));
  })
  .catch((err) => {
    console.error("No se pudo preparar la base de datos:", err.message);
    process.exit(1);
  });
