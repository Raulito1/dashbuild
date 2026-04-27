import { Router, Request, Response, NextFunction } from "express";
import Anthropic from "@anthropic-ai/sdk";
import axios from "axios";
import crypto from "crypto";
import { z } from "zod";
import { getCache, setCache, getClient } from "../lib/redis";
import { DashBuildError } from "../lib/errors";
import {
  buildSchemaContext,
  buildPrompt,
  buildSystemPrompt,
  parseChartConfig,
  trackTableUsage,
} from "../services/aibridge";
import type { ChartConfig } from "@dashbuild/shared";

const router = Router();

const NL_CACHE_TTL = 60 * 60; // 1 hour
const NL_FEEDBACK_KEY = "nl_feedback";

const NlSearchBodySchema = z.object({
  query: z.string().min(1, "query must not be empty"),
  tableHint: z.string().optional(),
});

const NlFeedbackBodySchema = z.object({
  query: z.string(),
  chartConfig: z.record(z.unknown()),
  accepted: z.boolean(),
});

interface TableEntry {
  table_name: string;
  label?: string;
}

let _anthropic: Anthropic | null = null;

function getAnthropic(): Anthropic {
  if (!_anthropic) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new DashBuildError("ANTHROPIC_API_KEY is not configured", 500);
    _anthropic = new Anthropic({ apiKey });
  }
  return _anthropic;
}

function nlCacheKey(query: string, appId: string): string {
  return (
    "nl-search:" +
    crypto
      .createHash("sha256")
      .update(JSON.stringify({ query, appId }))
      .digest("hex")
  );
}

function userHeaders(req: Request): Record<string, string> {
  const user = req.user!;
  return {
    "X-User-Id": user.userId,
    "X-User-Role": user.role,
    "X-App-Id": user.appId,
    Authorization: req.headers.authorization ?? "",
  };
}

// POST /api/nl-search
router.post(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = NlSearchBodySchema.safeParse(req.body);
    if (!parsed.success) {
      next(new DashBuildError(`Invalid request body: ${parsed.error.message}`, 400));
      return;
    }

    const { query, tableHint } = parsed.data;
    const appId = req.user!.appId;
    const cacheKey = nlCacheKey(query, appId);

    // Cache hit
    const cached = await getCache<ChartConfig>(cacheKey);
    if (cached !== null) {
      res.json({ config: cached, cached: true });
      return;
    }

    const apiBase = process.env.DASHBUILD_API_URL ?? "http://localhost:8000";
    const headers = userHeaders(req);

    // Fetch available tables to build schema context
    let allTables: string[] = [];
    try {
      const tablesResp = await axios.get<TableEntry[]>(
        `${apiBase}/api/schema/tables`,
        { headers },
      );
      allTables = tablesResp.data.map((t) => t.table_name);
    } catch {
      // Proceed with empty table list — FastAPI will enforce at execute time
    }

    // Filter by tableHint if provided
    const targetTables =
      tableHint && allTables.length > 0
        ? allTables.filter((t) =>
            t.toLowerCase().includes(tableHint.toLowerCase()),
          )
        : allTables;

    const schemaContext = await buildSchemaContext(
      appId,
      targetTables,
      apiBase,
      headers,
    );

    const messages = buildPrompt(query, schemaContext);
    const systemPrompt = buildSystemPrompt();

    let rawText: string;
    try {
      const response = await getAnthropic().messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: 1000,
        system: systemPrompt,
        messages,
      });

      const textBlock = response.content.find((b) => b.type === "text");
      if (!textBlock || textBlock.type !== "text") {
        next(new DashBuildError("AI returned no text content", 502));
        return;
      }
      rawText = textBlock.text.trim();
    } catch (err) {
      if (err instanceof Anthropic.APIError) {
        next(new DashBuildError(`AI API error: ${err.message}`, 502));
        return;
      }
      next(err);
      return;
    }

    let config: ChartConfig;
    try {
      config = parseChartConfig(rawText);
    } catch (err) {
      next(err);
      return;
    }

    // Validate table belongs to this app's whitelist
    if (allTables.length > 0 && !allTables.includes(config.table)) {
      next(
        new DashBuildError(
          `Table "${config.table}" is not available for your app`,
          400,
        ),
      );
      return;
    }

    // Track table usage for schema context prioritization
    await trackTableUsage(appId, config.table);

    await setCache(cacheKey, config, NL_CACHE_TTL);
    res.json({ config, cached: false });
  },
);

// POST /api/nl-search/feedback — no auth required, just log for future fine-tuning
router.post(
  "/feedback",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = NlFeedbackBodySchema.safeParse(req.body);
    if (!parsed.success) {
      next(new DashBuildError(`Invalid feedback body: ${parsed.error.message}`, 400));
      return;
    }

    const entry = {
      ...parsed.data,
      timestamp: new Date().toISOString(),
    };

    try {
      await getClient().lpush(NL_FEEDBACK_KEY, JSON.stringify(entry));
    } catch (err) {
      console.error("[nl-feedback] Redis write failed:", err);
    }

    res.json({ ok: true });
  },
);

export default router;
