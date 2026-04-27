import axios from "axios";
import { z } from "zod";
import type { MessageParam } from "@anthropic-ai/sdk/resources";
import { getClient } from "../lib/redis";
import { DashBuildError } from "../lib/errors";
import type { ChartConfig } from "@dashbuild/shared";

const REDIS_TABLE_USAGE_PREFIX = "table-usage:";
const MAX_SCHEMA_TABLES = 5;

interface SchemaColumn {
  column_name: string;
  data_type?: string;
  role?: string;
  filterable?: boolean;
  cardinality?: string;
}

interface SchemaTable {
  table_name: string;
  label?: string;
}

export const ChartConfigSchema = z.object({
  table: z.string(),
  dimensions: z.array(z.string()).default([]),
  measures: z
    .array(
      z.object({
        column: z.string(),
        agg: z.enum(["SUM", "AVG", "COUNT", "MIN", "MAX"]),
      }),
    )
    .default([]),
  filters: z
    .array(
      z.object({
        column: z.string(),
        op: z.enum(["=", "!=", "in", "not_in", "between", ">=", "<=", "like"]),
        value: z.unknown(),
      }),
    )
    .default([]),
  chart_type: z
    .enum(["bar", "line", "pie", "table", "scatter", "area"])
    .default("bar"),
  order_by: z.string().nullable().optional(),
  order_dir: z.enum(["ASC", "DESC"]).default("ASC"),
  limit: z.number().int().min(1).max(5000).default(500),
});

/**
 * Builds a compact schema context string for the AI prompt.
 * Tracks table usage in Redis and limits to the top MAX_SCHEMA_TABLES most-used tables.
 */
export async function buildSchemaContext(
  appId: string,
  tables: string[],
  apiBase: string,
  authHeaders: Record<string, string>,
): Promise<string> {
  const redis = getClient();
  const usageKey = `${REDIS_TABLE_USAGE_PREFIX}${appId}`;

  // Determine which tables to include — prefer most recently used
  let targetTableNames = tables;
  try {
    const topUsed = await redis.zrevrange(usageKey, 0, MAX_SCHEMA_TABLES - 1);
    const topInWhitelist = topUsed.filter((t) => tables.includes(t));
    if (topInWhitelist.length > 0) {
      // Fill remaining slots with non-top tables
      const remaining = tables
        .filter((t) => !topInWhitelist.includes(t))
        .slice(0, MAX_SCHEMA_TABLES - topInWhitelist.length);
      targetTableNames = [...topInWhitelist, ...remaining];
    }
  } catch {
    // Redis failure — fall through with all tables
  }

  targetTableNames = targetTableNames.slice(0, MAX_SCHEMA_TABLES);

  const lines: string[] = [];

  for (const tableName of targetTableNames) {
    lines.push(`TABLE: ${tableName}`);
    lines.push("COLUMNS:");

    try {
      const colResp = await axios.get<SchemaColumn[]>(
        `${apiBase}/api/schema/tables/${encodeURIComponent(tableName)}/columns`,
        { headers: authHeaders },
      );

      for (const col of colResp.data) {
        const attrs: string[] = [
          col.data_type ?? "unknown",
          col.role ?? "unknown",
        ];
        if (col.filterable) attrs.push("filterable");
        if (col.cardinality) attrs.push(`cardinality: ${col.cardinality}`);
        if (col.role === "measure") attrs.push("agg: SUM");
        lines.push(`  ${col.column_name} (${attrs.join(", ")})`);
      }
    } catch {
      lines.push("  (columns unavailable)");
    }

    lines.push("");
  }

  return lines.join("\n").trim();
}

/** Increments the usage counter for a table in Redis. */
export async function trackTableUsage(
  appId: string,
  tableName: string,
): Promise<void> {
  try {
    const redis = getClient();
    await redis.zincrby(`${REDIS_TABLE_USAGE_PREFIX}${appId}`, 1, tableName);
  } catch {
    // Non-fatal
  }
}

const CHART_CONFIG_INTERFACE = `
interface AggregatedMeasure {
  column: string;
  agg: "SUM" | "AVG" | "COUNT" | "MIN" | "MAX";
}

interface FilterInput {
  column: string;
  op: "=" | "!=" | "in" | "not_in" | "between" | ">=" | "<=" | "like";
  value: unknown;
}

interface ChartConfig {
  table: string;           // Must be one of the available tables listed
  dimensions: string[];    // Non-aggregated grouping columns
  measures: AggregatedMeasure[];
  filters: FilterInput[];  // Optional row filters
  chart_type: "bar" | "line" | "pie" | "table" | "scatter" | "area";
  order_by?: string | null;
  order_dir: "ASC" | "DESC";
  limit: number;           // 1–5000
}
`.trim();

/**
 * Builds the Anthropic messages array for an NL search request.
 */
export function buildPrompt(
  query: string,
  schemaContext: string,
): MessageParam[] {
  const systemContent = [
    "You are a data query assistant for an internal analytics platform.",
    "Return ONLY a valid JSON ChartConfig object matching the interface below.",
    "No explanation. No markdown. No code fences. Just raw JSON.",
    "",
    "ChartConfig TypeScript interface:",
    CHART_CONFIG_INTERFACE,
  ].join("\n");

  const userContent = [
    `Natural language query: "${query}"`,
    "",
    "Available schema:",
    schemaContext,
  ].join("\n");

  return [
    // System message is passed separately to the API — this is the user turn only.
    // The system prompt is set via the `system` field in messages.create().
    // We return both as a tuple: [systemPrompt, userMessage]
    // Caller should destructure accordingly.
    { role: "user" as const, content: userContent },
  ];
}

/** System prompt string for the AI messages.create() call. */
export function buildSystemPrompt(): string {
  return [
    "You are a data query assistant for an internal analytics platform.",
    "Return ONLY a valid JSON ChartConfig object matching the interface below.",
    "No explanation. No markdown. No code fences. Just raw JSON.",
    "",
    "ChartConfig TypeScript interface:",
    CHART_CONFIG_INTERFACE,
  ].join("\n");
}

/**
 * Parses and validates the AI response into a ChartConfig.
 * Strips accidental markdown fences before parsing.
 */
export function parseChartConfig(response: string): ChartConfig {
  // Strip markdown code fences if the model included them despite instructions
  const stripped = response
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    throw new DashBuildError("Could not parse chart config", 400);
  }

  const result = ChartConfigSchema.safeParse(parsed);
  if (!result.success) {
    throw new DashBuildError("Could not parse chart config", 400);
  }

  return result.data as ChartConfig;
}
