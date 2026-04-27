import { useState, useEffect, useCallback, useRef } from "react";
import { useDashBuild } from "../context/DashBuildContext";
import type { Filter, Column, Row, ChartConfig } from "@dashbuild/shared";

export interface DashBuildDataResult {
  data: Row[] | null;
  columns: Column[];
  chartConfig: ChartConfig | null;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  refetch: () => void;
}

interface ChartRecord {
  id: string;
  title: string;
  config: ChartConfig;
}

interface ExecuteResponse {
  columns: Column[];
  rows: Row[];
  meta: { chart_type: string; title: string };
}

async function fetchWithAuth(
  url: string,
  getToken: () => string | Promise<string>,
  options: RequestInit = {},
): Promise<Response> {
  const token = await getToken();
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  if (res.status === 401) {
    // Try once more with a fresh token
    const freshToken = await getToken();
    return fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${freshToken}`,
        ...(options.headers as Record<string, string> | undefined),
      },
    });
  }

  return res;
}

export function useDashBuildData(
  chartId: string,
  filters?: Filter[],
): DashBuildDataResult {
  const { baseUrl, getToken } = useDashBuild();
  const [data, setData] = useState<Row[] | null>(null);
  const [columns, setColumns] = useState<Column[]>([]);
  const [chartConfig, setChartConfig] = useState<ChartConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fetchCountRef = useRef(0);

  const load = useCallback(async () => {
    const fetchId = ++fetchCountRef.current;
    setIsLoading(true);
    setIsError(false);
    setError(null);

    try {
      // 1. Fetch chart record to get its config
      const chartRes = await fetchWithAuth(
        `${baseUrl}/api/charts/${chartId}`,
        getToken,
      );
      if (!chartRes.ok) {
        throw new Error(`Failed to fetch chart: ${chartRes.status}`);
      }
      const chart: ChartRecord = await chartRes.json();

      if (fetchId !== fetchCountRef.current) return;

      // 2. Execute the query with merged filters
      const executeRes = await fetchWithAuth(
        `${baseUrl}/api/charts/execute`,
        getToken,
        {
          method: "POST",
          body: JSON.stringify({
            config: chart.config,
            dashboard_filters: [],
            chart_filters: filters ?? [],
          }),
        },
      );
      if (!executeRes.ok) {
        const body = await executeRes.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ??
            `Execute failed: ${executeRes.status}`,
        );
      }
      const result: ExecuteResponse = await executeRes.json();

      if (fetchId !== fetchCountRef.current) return;

      setChartConfig(chart.config);
      setColumns(result.columns);
      setData(result.rows);
    } catch (err) {
      if (fetchId !== fetchCountRef.current) return;
      setIsError(true);
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      if (fetchId === fetchCountRef.current) {
        setIsLoading(false);
      }
    }
  }, [baseUrl, chartId, getToken, JSON.stringify(filters ?? [])]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void load();
  }, [load]);

  return {
    data,
    columns,
    chartConfig,
    isLoading,
    isError,
    error,
    refetch: load,
  };
}
