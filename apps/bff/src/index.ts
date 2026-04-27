import "dotenv/config";
import express from "express";
import { connect } from "./lib/redis";
import { errorHandler } from "./lib/errors";
import { validateJWT } from "./middleware/auth";
import healthRouter from "./routes/health";
import authRouter from "./routes/auth";
import aiRouter from "./routes/ai";
import schemaRouter from "./routes/schema";
import proxyRouter from "./routes/proxy";

const app = express();

const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS ?? "http://localhost:5173").split(",");

app.use((req, res, next) => {
  const origin = req.headers.origin ?? "";
  if (ALLOWED_ORIGINS.includes(origin) || ALLOWED_ORIGINS.includes("*")) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  }
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Health — no auth ──────────────────────────────────────────────────────────
app.use("/health", healthRouter);

// ── Public auth routes — no JWT ───────────────────────────────────────────────
app.use("/api/auth", authRouter);

// ── Authenticated routes ──────────────────────────────────────────────────────

// NL search (AI bridge)
app.use("/api/nl-search", validateJWT, aiRouter);

// Schema registry proxy
app.use("/api/schema", validateJWT, schemaRouter);

// Chart execute (cached) + catch-all FastAPI proxy
app.use("/api", validateJWT, proxyRouter);

// ── Error handler ─────────────────────────────────────────────────────────────
app.use(errorHandler);

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT ?? "3001", 10);

async function start(): Promise<void> {
  try {
    connect();
  } catch (err) {
    console.error("[startup] Redis connection failed:", err);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`[bff] listening on port ${PORT}`);
  });
}

start().catch((err) => {
  console.error("[startup] fatal error:", err);
  process.exit(1);
});
