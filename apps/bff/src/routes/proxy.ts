import { Router, Request, Response, NextFunction } from "express";
import axios, { Method } from "axios";
import { z } from "zod";
import type { ChartConfig } from "@dashbuild/shared";
import { getCache, setCache, generateQueryKey } from "../lib/redis";
import { DashBuildError } from "../lib/errors";

const router = Router();

const FilterOpSchema = z.enum(["=", "!=", "in", "not_in", "between", ">=", "<=", "like"]);

const FilterInputSchema = z.object({
  column: z.string(),
  op: FilterOpSchema,
  value: z.unknown(),
});

const AggregatedMeasureSchema = z.object({
  column: z.string(),
  agg: z.enum(["SUM", "AVG", "COUNT", "MIN", "MAX"]),
});

const ChartConfigSchema = z.object({
  table: z.string(),
  dimensions: z.array(z.string()).default([]),
  measures: z.array(AggregatedMeasureSchema).default([]),
  filters: z.array(FilterInputSchema).default([]),
  chart_type: z.enum(["bar", "line", "pie", "table", "scatter", "area"]).default("bar"),
  order_by: z.string().nullable().optional(),
  order_dir: z.enum(["ASC", "DESC"]).default("ASC"),
  limit: z.number().int().min(1).max(5000).default(500),
});

const ChartRequestSchema = z.object({
  config: ChartConfigSchema,
  dashboard_filters: z.array(FilterInputSchema).default([]),
  chart_filters: z.array(FilterInputSchema).default([]),
});

const apiUrl = (): string =>
  process.env.DASHBUILD_API_URL ?? "http://localhost:8000";

const cacheTtl = (): number => {
  const raw = process.env.QUERY_CACHE_TTL_SECONDS;
  const parsed = raw ? parseInt(raw, 10) : NaN;
  return isNaN(parsed) ? 300 : parsed;
};

function userHeaders(req: Request): Record<string, string> {
  const user = req.user!;
  return {
    "X-User-Id": user.userId,
    "X-User-Role": user.role,
    "X-App-Id": user.appId,
  };
}

// POST /api/charts/execute — cached proxy
router.post(
  "/charts/execute",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = ChartRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new DashBuildError(`Invalid request body: ${parsed.error.message}`, 400));
      return;
    }

    const chartReq = parsed.data;
    const config = chartReq.config as ChartConfig;
    const cacheKey = generateQueryKey(config, req.user!.userId);

    // Cache hit
    const cached = await getCache<unknown>(cacheKey);
    if (cached !== null) {
      res.json({ data: cached, cached: true });
      return;
    }

    // Cache miss — forward to FastAPI
    try {
      const response = await axios.post(
        `${apiUrl()}/api/charts/execute`,
        chartReq,
        { headers: userHeaders(req) },
      );

      await setCache(cacheKey, response.data, cacheTtl());
      res.json({ data: response.data, cached: false });
    } catch (err) {
      if (axios.isAxiosError(err) && err.response) {
        res.status(err.response.status).json(err.response.data);
        return;
      }
      next(new DashBuildError("Failed to execute chart query", 502));
    }
  },
);

// Catch-all: forward all other /api/* routes to FastAPI without caching
router.all(
  "*",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const response = await axios({
        method: req.method as Method,
        url: `${apiUrl()}/api${req.path}`,
        params: req.query,
        data: req.body,
        headers: {
          ...userHeaders(req),
          "Content-Type": "application/json",
        },
        validateStatus: () => true, // let all status codes through
      });

      res.status(response.status).json(response.data);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response) {
        res.status(err.response.status).json(err.response.data);
        return;
      }
      next(new DashBuildError("Upstream request failed", 502));
    }
  },
);

export default router;
