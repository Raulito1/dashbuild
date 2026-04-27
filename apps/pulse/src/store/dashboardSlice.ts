import { createSlice, createAsyncThunk, type PayloadAction } from "@reduxjs/toolkit";
import { apiGet, apiPost, apiPatch, apiDelete } from "../lib/api";
import type { Dashboard, DashboardDetail, LayoutItem } from "../types";

// ─── State ────────────────────────────────────────────────────────────────────

interface DashboardState {
  dashboards: Dashboard[];
  activeDashboard: DashboardDetail | null;
  layout: LayoutItem[];
  loading: boolean;
  error: string | null;
}

const initialState: DashboardState = {
  dashboards: [],
  activeDashboard: null,
  layout: [],
  loading: false,
  error: null,
};

// ─── Thunks ───────────────────────────────────────────────────────────────────

export const fetchDashboards = createAsyncThunk(
  "dashboard/fetchAll",
  async () => apiGet<Dashboard[]>("/api/dashboards"),
);

export const fetchDashboard = createAsyncThunk(
  "dashboard/fetchOne",
  async (id: string) => apiGet<DashboardDetail>(`/api/dashboards/${id}`),
);

export const saveDashboard = createAsyncThunk(
  "dashboard/save",
  async ({ name, chartIds }: { name: string; chartIds: string[] }) =>
    apiPost<Dashboard>("/api/dashboards", { name, chart_ids: chartIds }),
);

export const updateLayout = createAsyncThunk(
  "dashboard/updateLayout",
  async ({ dashboardId, layout }: { dashboardId: string; layout: LayoutItem[] }) =>
    apiPatch<Dashboard>(`/api/dashboards/${dashboardId}`, { layout }),
);

export const pinChart = createAsyncThunk(
  "dashboard/pinChart",
  async ({ dashboardId, chartId }: { dashboardId: string; chartId: string }) =>
    apiPost<Dashboard>(`/api/dashboards/${dashboardId}/pin`, { chart_id: chartId }),
);

export const unpinChart = createAsyncThunk(
  "dashboard/unpinChart",
  async ({ dashboardId, chartId }: { dashboardId: string; chartId: string }) => {
    await apiDelete(`/api/dashboards/${dashboardId}/pin/${chartId}`);
    return { dashboardId, chartId };
  },
);

// ─── Slice ────────────────────────────────────────────────────────────────────

const dashboardSlice = createSlice({
  name: "dashboard",
  initialState,
  reducers: {
    setActiveDashboard(state, action: PayloadAction<DashboardDetail | null>) {
      state.activeDashboard = action.payload;
      state.layout = action.payload?.layout ?? [];
    },
    setLayout(state, action: PayloadAction<LayoutItem[]>) {
      state.layout = action.payload;
    },
  },
  extraReducers: (builder) => {
    // fetchDashboards
    builder
      .addCase(fetchDashboards.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchDashboards.fulfilled, (state, action) => {
        state.loading = false;
        state.dashboards = action.payload;
      })
      .addCase(fetchDashboards.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message ?? "Failed to fetch dashboards";
      });

    // fetchDashboard (single, with charts expanded)
    builder
      .addCase(fetchDashboard.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchDashboard.fulfilled, (state, action) => {
        state.loading = false;
        state.activeDashboard = action.payload;
        state.layout = action.payload.layout ?? [];
      })
      .addCase(fetchDashboard.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message ?? "Failed to fetch dashboard";
      });

    // saveDashboard
    builder.addCase(saveDashboard.fulfilled, (state, action) => {
      state.dashboards.unshift(action.payload);
    });

    // updateLayout — update in-place in dashboards list, no activeDashboard change
    builder.addCase(updateLayout.fulfilled, (state, action) => {
      const idx = state.dashboards.findIndex((d) => d.id === action.payload.id);
      if (idx >= 0) state.dashboards[idx] = action.payload;
    });

    // pinChart — refresh active dashboard's chart_ids
    builder.addCase(pinChart.fulfilled, (state, action) => {
      const idx = state.dashboards.findIndex((d) => d.id === action.payload.id);
      if (idx >= 0) state.dashboards[idx] = action.payload;
      // activeDashboard chart_ids will be refreshed on next fetchDashboard
    });

    // unpinChart — remove chart from active dashboard
    builder.addCase(unpinChart.fulfilled, (state, action) => {
      const { dashboardId, chartId } = action.payload;
      if (state.activeDashboard?.id === dashboardId) {
        state.activeDashboard = {
          ...state.activeDashboard,
          chart_ids: state.activeDashboard.chart_ids.filter((id) => id !== chartId),
          charts: state.activeDashboard.charts.filter((c) => c.id !== chartId),
        };
      }
    });
  },
});

export const { setActiveDashboard, setLayout } = dashboardSlice.actions;
export default dashboardSlice.reducer;
