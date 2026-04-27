import { skipToken } from "@reduxjs/toolkit/query";
import type { ChartConfig, ChartRequest, FilterInput, ColumnDescriptor, ColumnRole } from "@dashbuild/shared";
import { useAppSelector } from "../store/hooks";
import { useExecuteChartQuery } from "../store/dashbuildApi";

export interface ChartDataResult {
  data: unknown[][];
  columns: ColumnDescriptor[];
  /** Returns the nth descriptor matching `role`, or undefined if none exists. */
  getCol: (role: ColumnRole, nth?: number) => ColumnDescriptor | undefined;
  isLoading: boolean;
  isError: boolean;
  isCached: boolean;
}

/**
 * Executes a ChartConfig against the BFF, merging dashboard and per-chart
 * filters from the Redux store automatically.
 *
 * Pass `null` as `config` to skip execution (e.g. before the user clicks Run).
 */
export function useChartData(
  config: ChartConfig | null,
  chartId: string,
): ChartDataResult {
  const dashboardFilters = useAppSelector((s) => s.filter.dashboardFilters);
  const chartFiltersForId = useAppSelector(
    (s) => s.filter.chartFilters[chartId] ?? [],
  );

  const request: ChartRequest | typeof skipToken = config
    ? {
        config,
        dashboard_filters: dashboardFilters.map(
          (f): FilterInput => ({ column: f.column, op: f.op, value: f.value }),
        ),
        chart_filters: chartFiltersForId.map(
          (f): FilterInput => ({ column: f.column, op: f.op, value: f.value }),
        ),
      }
    : skipToken;

  const { data, isLoading, isError } = useExecuteChartQuery(request);

  const columns: ColumnDescriptor[] = data?.data.columns ?? [];

  const getCol = (role: ColumnRole, nth = 0): ColumnDescriptor | undefined =>
    columns.filter((c) => c.role === role)[nth];

  return {
    data: data?.data.rows ?? [],
    columns,
    getCol,
    isLoading,
    isError,
    isCached: data?.cached ?? false,
  };
}
