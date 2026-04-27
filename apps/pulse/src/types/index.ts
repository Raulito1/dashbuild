import type { ChartConfig, ColumnDescriptor } from "@dashbuild/shared";

export interface ColumnMeta {
  name: string;
  data_type: string;
  nullable: boolean;
}

export interface SavedChart {
  id: string;
  owner_id: string | null;
  app_id: string | null;
  title: string;
  config: ChartConfig;
  visibility: string;
  created_at: string;
}

/** Shape returned by BFF POST /api/charts/execute */
export interface ExecuteApiResult {
  data: {
    columns: ColumnDescriptor[];
    rows: unknown[][];
    meta: { chart_type: string; title: string | null };
  };
  cached: boolean;
}

export interface LoginResponse {
  token: string;
  user: {
    id: string;
    email: string;
    role: string;
    app_id: string;
  };
}

export interface LayoutItem {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Dashboard {
  id: string;
  owner_id: string | null;
  app_id: string | null;
  name: string;
  chart_ids: string[];
  layout: LayoutItem[];
  created_at: string;
}

export interface DashboardDetail extends Dashboard {
  charts: SavedChart[];
}
