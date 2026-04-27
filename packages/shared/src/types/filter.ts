import type { FilterOp } from "./chart-config";

export type FilterScope = "app" | "role" | "dashboard" | "chart";

export interface Filter {
  column: string;
  op: FilterOp;
  value: unknown;
  scope: FilterScope;
}

export interface FilterSet {
  app_filters: Filter[];
  role_filters: Filter[];
  dashboard_filters: Filter[];
  chart_filters: Filter[];
}
