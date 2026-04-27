export type AggFunc = "SUM" | "AVG" | "COUNT" | "MIN" | "MAX";
export type OrderDir = "ASC" | "DESC";
export type ChartType = "bar" | "line" | "pie" | "table" | "scatter" | "area";
export type FilterOp = "=" | "!=" | "in" | "not_in" | "between" | ">=" | "<=" | "like";

export interface AggregatedMeasure {
  column: string;
  agg: AggFunc;
}

export interface FilterInput {
  column: string;
  op: FilterOp;
  value: unknown;
}

export interface ChartConfig {
  table: string;
  dimensions: string[];
  measures: AggregatedMeasure[];
  filters: FilterInput[];
  chart_type: ChartType;
  order_by?: string | null;
  order_dir: OrderDir;
  limit: number;
}

export interface ChartRequest {
  config: ChartConfig;
  dashboard_filters: FilterInput[];
  chart_filters: FilterInput[];
}

// ── Execute response ──────────────────────────────────────────────────────────

export type ColumnRole = "dimension" | "measure";
export type ColumnDtype = "string" | "number" | "date";

export interface ColumnDescriptor {
  key: string;     // alias string e.g. "revenue_sum"
  label: string;   // human-readable e.g. "Revenue (Sum)"
  role: ColumnRole;
  dtype: ColumnDtype;
  index: number;   // position in the row array
}

export interface ExecuteResponse {
  columns: ColumnDescriptor[];
  rows: unknown[][];
  meta: Record<string, unknown>;
}
