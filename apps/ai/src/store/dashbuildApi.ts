import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type { ChartConfig, ChartRequest } from "@dashbuild/shared";
import type {
  ColumnMeta,
  ExecuteApiResult,
  LoginResponse,
  SavedChart,
} from "../types";

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

export const dashbuildApi = createApi({
  reducerPath: "api",
  baseQuery: fetchBaseQuery({
    baseUrl: BASE_URL,
    prepareHeaders: (headers, { getState }) => {
      // Inline type — avoids circular import with store/index.ts
      const token = (getState() as { auth: { token: string | null } }).auth
        .token;
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      return headers;
    },
  }),
  tagTypes: ["Chart"],
  endpoints: (builder) => ({
    // ── Auth ───────────────────────────────────────────────────────────────
    login: builder.mutation<
      LoginResponse,
      { email: string; password: string }
    >({
      query: (body) => ({
        url: "/api/auth/login",
        method: "POST",
        body,
      }),
    }),

    // ── Chart execution ────────────────────────────────────────────────────
    executeChart: builder.query<ExecuteApiResult, ChartRequest>({
      query: (body) => ({
        url: "/api/charts/execute",
        method: "POST",
        body,
      }),
    }),

    // ── Saved chart CRUD ───────────────────────────────────────────────────
    getCharts: builder.query<SavedChart[], void>({
      query: () => "/api/charts",
      providesTags: ["Chart"],
    }),

    getChart: builder.query<SavedChart, string>({
      query: (id) => `/api/charts/${id}`,
      providesTags: (_result, _err, id) => [{ type: "Chart", id }],
    }),

    saveChart: builder.mutation<
      SavedChart,
      { title: string; config: ChartConfig; visibility: "private" | "published" }
    >({
      query: (body) => ({
        url: "/api/charts",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Chart"],
    }),

    updateChart: builder.mutation<
      SavedChart,
      {
        id: string;
        title?: string;
        config?: ChartConfig;
        visibility?: "private" | "published";
      }
    >({
      query: ({ id, ...body }) => ({
        url: `/api/charts/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_result, _err, { id }) => [
        { type: "Chart", id },
        "Chart",
      ],
    }),

    deleteChart: builder.mutation<void, string>({
      query: (id) => ({
        url: `/api/charts/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["Chart"],
    }),

    // ── Schema ─────────────────────────────────────────────────────────────
    getTables: builder.query<string[], void>({
      query: () => "/api/schema/tables",
    }),

    getColumns: builder.query<ColumnMeta[], string>({
      query: (table) => `/api/schema/tables/${table}/columns`,
    }),

    getDistinctValues: builder.query<
      string[],
      { table: string; column: string }
    >({
      query: ({ table, column }) =>
        `/api/schema/tables/${table}/distinct/${column}`,
    }),

    // ── NL search ──────────────────────────────────────────────────────────
    nlSearch: builder.mutation<
      ChartConfig,
      { query: string; table: string }
    >({
      query: (body) => ({
        url: "/api/nl-search",
        method: "POST",
        body,
      }),
    }),
  }),
});

export const {
  useLoginMutation,
  useExecuteChartQuery,
  useGetChartsQuery,
  useGetChartQuery,
  useSaveChartMutation,
  useUpdateChartMutation,
  useDeleteChartMutation,
  useGetTablesQuery,
  useGetColumnsQuery,
  useGetDistinctValuesQuery,
  useNlSearchMutation,
} = dashbuildApi;
