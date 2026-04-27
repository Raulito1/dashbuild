import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { Filter } from "@dashbuild/shared";

interface FilterState {
  dashboardFilters: Filter[];
  chartFilters: Record<string, Filter[]>;
}

const initialState: FilterState = {
  dashboardFilters: [],
  chartFilters: {},
};

const filterSlice = createSlice({
  name: "filter",
  initialState,
  reducers: {
    setDashboardFilter(state, action: PayloadAction<Filter>) {
      const idx = state.dashboardFilters.findIndex(
        (f) => f.column === action.payload.column,
      );
      if (idx >= 0) {
        state.dashboardFilters[idx] = action.payload;
      } else {
        state.dashboardFilters.push(action.payload);
      }
    },
    removeDashboardFilter(state, action: PayloadAction<string>) {
      state.dashboardFilters = state.dashboardFilters.filter(
        (f) => f.column !== action.payload,
      );
    },
    setChartFilter(
      state,
      action: PayloadAction<{ chartId: string; filter: Filter }>,
    ) {
      const { chartId, filter } = action.payload;
      if (!state.chartFilters[chartId]) {
        state.chartFilters[chartId] = [];
      }
      const idx = state.chartFilters[chartId].findIndex(
        (f) => f.column === filter.column,
      );
      if (idx >= 0) {
        state.chartFilters[chartId][idx] = filter;
      } else {
        state.chartFilters[chartId].push(filter);
      }
    },
    clearChartFilter(
      state,
      action: PayloadAction<{ chartId: string; column: string }>,
    ) {
      const { chartId, column } = action.payload;
      if (state.chartFilters[chartId]) {
        state.chartFilters[chartId] = state.chartFilters[chartId].filter(
          (f) => f.column !== column,
        );
      }
    },
    clearAll(state) {
      state.dashboardFilters = [];
      state.chartFilters = {};
    },
  },
});

export const {
  setDashboardFilter,
  removeDashboardFilter,
  setChartFilter,
  clearChartFilter,
  clearAll,
} = filterSlice.actions;
export default filterSlice.reducer;
