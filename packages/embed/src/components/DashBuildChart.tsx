import React, { useMemo } from "react";
import ReactECharts from "echarts-for-react";
import { useDashBuildData } from "../hooks/useDashBuildData";
import type { Filter, Row, Column } from "@dashbuild/shared";

export interface DataPoint {
  dimensions: string[];
  values: Record<string, string | number | boolean | null>;
}

export interface DashBuildChartProps {
  chartId: string;
  filters?: Filter[];
  height?: number;
  onPointClick?: (point: DataPoint) => void;
  className?: string;
}

function buildEchartsOption(
  chartType: string,
  columns: Column[],
  rows: Row[],
): object {
  const dimensionCols = columns.filter((c) => c.role === "dimension");
  const measureCols = columns.filter((c) => c.role === "measure");

  if (chartType === "pie") {
    const dimKey = dimensionCols[0]?.name ?? columns[0]?.name ?? "";
    const measKey = measureCols[0]?.name ?? columns[1]?.name ?? "";
    return {
      tooltip: { trigger: "item" },
      series: [
        {
          type: "pie",
          radius: "60%",
          data: rows.map((r) => ({
            name: String(r[dimKey] ?? ""),
            value: r[measKey] ?? 0,
          })),
        },
      ],
    };
  }

  const xKey = dimensionCols[0]?.name ?? columns[0]?.name ?? "";
  const seriesKeys =
    measureCols.length > 0
      ? measureCols.map((c) => c.name)
      : columns.slice(1).map((c) => c.name);

  const xData = rows.map((r) => String(r[xKey] ?? ""));
  const eType =
    chartType === "area" ? "line" : chartType === "scatter" ? "scatter" : chartType;

  return {
    tooltip: { trigger: "axis" },
    xAxis: { type: "category", data: xData },
    yAxis: { type: "value" },
    series: seriesKeys.map((key) => ({
      name: key,
      type: eType,
      ...(chartType === "area" ? { areaStyle: {} } : {}),
      data: rows.map((r) => r[key] ?? null),
    })),
  };
}

function TableChart({ columns, rows }: { columns: Column[]; rows: Row[] }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.name}
                style={{
                  textAlign: "left",
                  padding: "6px 8px",
                  borderBottom: "2px solid #e2e8f0",
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                }}
              >
                {col.label ?? col.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} style={{ background: i % 2 === 0 ? "#fff" : "#f8fafc" }}>
              {columns.map((col) => (
                <td
                  key={col.name}
                  style={{ padding: "5px 8px", borderBottom: "1px solid #e2e8f0" }}
                >
                  {String(row[col.name] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DashBuildChart({
  chartId,
  filters,
  height = 300,
  onPointClick,
  className,
}: DashBuildChartProps) {
  const { data, columns, chartConfig, isLoading, isError, error, refetch } =
    useDashBuildData(chartId, filters);

  const echartsOption = useMemo(() => {
    if (!data || !chartConfig || chartConfig.chart_type === "table") return null;
    return buildEchartsOption(chartConfig.chart_type, columns, data);
  }, [data, columns, chartConfig]);

  if (isLoading) {
    return (
      <div
        className={className}
        style={{
          height,
          background: "#f1f5f9",
          borderRadius: 8,
          animation: "pulse 1.5s ease-in-out infinite",
        }}
      />
    );
  }

  if (isError) {
    return (
      <div
        className={className}
        style={{
          height,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#fef2f2",
          borderRadius: 8,
          gap: 8,
          color: "#dc2626",
          fontSize: 14,
        }}
      >
        <span>{error ?? "Failed to load chart"}</span>
        <button
          onClick={refetch}
          style={{
            padding: "4px 12px",
            borderRadius: 4,
            border: "1px solid #dc2626",
            background: "transparent",
            color: "#dc2626",
            cursor: "pointer",
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data || !chartConfig) return null;

  if (chartConfig.chart_type === "table") {
    return (
      <div className={className} style={{ height, overflowY: "auto" }}>
        <TableChart columns={columns} rows={data} />
      </div>
    );
  }

  return (
    <div className={className}>
      <ReactECharts
        option={echartsOption!}
        style={{ height }}
        onEvents={
          onPointClick
            ? {
                click: (params: { name: string; data: unknown; seriesName: string }) => {
                  const point: DataPoint = {
                    dimensions: [params.name],
                    values: { [params.seriesName]: params.data as string | number | boolean | null },
                  };
                  onPointClick(point);
                },
              }
            : undefined
        }
      />
    </div>
  );
}
