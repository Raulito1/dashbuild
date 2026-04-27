import { Router } from "express";
import axios from "axios";
import { ping } from "../lib/redis";

const router = Router();

router.get("/", async (_req, res) => {
  const apiUrl = process.env.DASHBUILD_API_URL ?? "http://localhost:8000";

  const [redisPing, apiPing] = await Promise.allSettled([
    ping(),
    axios.get(`${apiUrl}/health`, { timeout: 3000 }),
  ]);

  const redisStatus = redisPing.status === "fulfilled" && redisPing.value ? "ok" : "error";
  const apiStatus = apiPing.status === "fulfilled" ? "ok" : "error";

  const httpStatus = redisStatus === "ok" && apiStatus === "ok" ? 200 : 503;

  res.status(httpStatus).json({
    status: httpStatus === 200 ? "ok" : "degraded",
    redis: redisStatus,
    api: apiStatus,
  });
});

export default router;
