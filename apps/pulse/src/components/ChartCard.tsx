import ReactECharts from "echarts-for-react";
import type { EChartsOption } from "echarts";
import type { ChartType, ColumnDescriptor, ColumnRole } from "@dashbuild/shared";

interface ChartCardProps {
  config: { chart_type: ChartType } | null;
  data: unknown[][];
  columns: ColumnDescriptor[];
  isLoading: boolean;
  isError?: boolean;
  title?: string;
  onRetry?: () => void;
}

function getCol(
  columns: ColumnDescriptor[],
  role: ColumnRole,
  nth = 0,
): ColumnDescriptor | undefined {
  return columns.filter((c) => c.role === role)[nth];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildOption(chartType: ChartType, data: unknown[][], columns: ColumnDescriptor[]): EChartsOption {
  // Cast helper: ECharts internal series types are overly strict about `data`
  const series = (s: object) => s as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (columns.length === 0 || data.length === 0) return {};

  const xCol = getCol(columns, "dimension");
  const yCol = getCol(columns, "measure");

  // Guard: charts other than "table" require at least one dimension and one measure.
  if (chartType !== "table" && (!xCol || !yCol)) return {};

  switch (chartType) {
    case "bar":
      return {
        tooltip: { trigger: "axis" },
        xAxis: { type: "category", data: data.map((r) => String(r[xCol!.index] ?? "")), axisLabel: { rotate: data.length > 12 ? 45 : 0 } },
        yAxis: { type: "value" },
        series: [series({ type: "bar", data: data.map((r) => r[yCol!.index]), itemStyle: { color: "#b7c4ff" } })],
      };

    case "line":
    case "area":
      return {
        tooltip: { trigger: "axis" },
        xAxis: { type: "category", data: data.map((r) => String(r[xCol!.index] ?? "")), boundaryGap: false },
        yAxis: { type: "value" },
        series: [series({ type: "line", smooth: true, areaStyle: chartType === "area" ? { opacity: 0.25 } : undefined, data: data.map((r) => r[yCol!.index]), lineStyle: { color: "#b7c4ff" }, itemStyle: { color: "#b7c4ff" } })],
      };

    case "pie":
      return {
        tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
        legend: { orient: "vertical", left: "left" },
        series: [series({ type: "pie", radius: ["40%", "65%"], data: data.map((r) => ({ name: String(r[xCol!.index] ?? ""), value: r[yCol!.index] })), emphasis: { itemStyle: { shadowBlur: 10, shadowOffsetX: 0, shadowColor: "rgba(0,0,0,0.5)" } } })],
      };

    case "scatter":
      return {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        tooltip: { trigger: "item", formatter: (params: any) => `${xCol!.label}: ${String(params.value[0])}<br/>${yCol!.label}: ${String(params.value[1])}` } as any,
        xAxis: { type: "value", name: xCol!.label },
        yAxis: { type: "value", name: yCol!.label },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        series: [series({ type: "scatter", data: data.map((r) => [r[xCol!.index], r[yCol!.index]]), itemStyle: { color: "#b7c4ff", opacity: 0.7 } })] as any,
      };

    default:
      return {};
  }
}

export default function ChartCard({
  config,
  data,
  columns,
  isLoading,
  isError = false,
  title,
  onRetry,
}: ChartCardProps) {
  if (isLoading) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {title && (
          <div className="mb-3 h-4 w-2/5 animate-pulse rounded bg-gray-200" />
        )}
        <div className="h-64 animate-pulse rounded-lg bg-gray-100" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 p-6">
        <p className="mb-3 text-sm text-red-600">Failed to load chart data.</p>
        {onRetry && (
          <button
            onClick={onRetry}
            className="rounded-md bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-700"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  const chartType = config?.chart_type ?? "bar";
  const isEmpty = data.length === 0;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      {title && (
        <h3 className="mb-3 text-sm font-semibold text-gray-700">{title}</h3>
      )}

      {chartType === "table" ? (
        <div className="max-h-80 overflow-auto rounded-lg border border-gray-100">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="sticky top-0 bg-gray-50">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className="whitespace-nowrap px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-gray-500"
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {data.map((row, ri) => (
                <tr key={ri} className="hover:bg-gray-50">
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className="whitespace-nowrap px-4 py-2 text-gray-700"
                    >
                      {row[col.index] === null || row[col.index] === undefined
                        ? <span className="text-gray-400">—</span>
                        : String(row[col.index])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {isEmpty && (
            <p className="py-10 text-center text-sm text-gray-400">
              No data returned
            </p>
          )}
        </div>
      ) : isEmpty ? (
        <div className="flex h-64 items-center justify-center rounded-lg bg-gray-50 text-sm text-gray-400">
          No data to display
        </div>
      ) : (
        <ReactECharts
          option={buildOption(chartType, data, columns)}
          style={{ height: 320 }}
          notMerge
          lazyUpdate
        />
      )}
    </div>
  );
}
