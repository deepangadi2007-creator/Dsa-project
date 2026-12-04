const path = require("path");
const express = require("express");
const cors = require("cors");
const { initDatabase, dbGet } = require("./db");

const authRoutes = require("./routes/auth");
const donationRoutes = require("./routes/donations");
const requestRoutes = require("./routes/requests");
const dashboardRoutes = require("./routes/dashboard");

const app = express();
const PORT = process.env.PORT || 3000;
const FRONTEND_DIR = path.join(__dirname, "..", "frontend");

app.use(
  cors({
    origin: "*",
    methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  })
);
app.use(express.json({ limit: "1mb" }));
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

/* Health check endpoint */
app.get("/api/health", async (_req, res) => {
  try {
    await dbGet("SELECT 1 AS ok");
    return res.json({
      status: "ok",
      database: "connected",
      service: "FoodLoop Node.js + Express + SQLite API"
    });
  } catch (err) {
    return res.status(503).json({
      status: "error",
      database: "disconnected",
      error: err.message
    });
  }
});

/* API routes */
app.use("/api/auth", authRoutes);
app.use("/api/donations", donationRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/dashboard", dashboardRoutes);

/* Handle unknown API endpoints cleanly with JSON 404 */
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});

/* Serve the existing static frontend pages with no-store so updates take effect immediately */
app.use(
  express.static(FRONTEND_DIR, {
    setHeaders: (res) => {
      res.setHeader("Cache-Control", "no-store");
    }
  })
);

app.get("/", (_req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, "index.html"));
});

/* Central error handler */
app.use((err, _req, res, _next) => {
  console.error("Unhandled server error:", err);
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({ error: "Malformed JSON payload." });
  }
  return res.status(500).json({ error: "Internal server error." });
});

initDatabase()
  .then(() => {
    const server = app.listen(PORT, () => {
      console.log(`FoodLoop server running at http://localhost:${PORT}`);
      console.log(`API health check: http://localhost:${PORT}/api/health`);
      console.log(`Serving frontend from: ${FRONTEND_DIR}`);
    });

    server.on("error", (err) => {
      if (err && err.code === "EADDRINUSE") {
        console.error(`Port ${PORT} is already in use. Stop the existing process or set PORT to a free port.`);
      } else {
        console.error("Server failed to start:", err);
      }
      process.exit(1);
    });
  })
  .catch((err) => {
    console.error("Failed to initialize SQLite database:", err);
    process.exit(1);
  });
