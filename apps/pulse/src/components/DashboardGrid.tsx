import { useCallback } from "react";
import GridLayout, { type Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { Link } from "react-router-dom";
import type { SavedChart, LayoutItem } from "../types";
import type { ChartConfig } from "@dashbuild/shared";
import ChartCard from "./ChartCard";
import FilterBar from "./FilterBar";
import { useChartData } from "../hooks/useChartData";

// ─── Types ────────────────────────────────────────────────────────────────────

interface DashboardGridProps {
  charts: SavedChart[];
  layout: LayoutItem[];
  onLayoutChange: (layout: LayoutItem[]) => void;
  onUnpin: (chartId: string) => void;
  openFilterPanels: Record<string, boolean>;
  onToggleFilterPanel: (chartId: string) => void;
  canEdit: boolean;
}

// ─── Per-chart grid item ──────────────────────────────────────────────────────

function GridChartItem({
  chart,
  onUnpin,
  filterOpen,
  onToggleFilter,
  canEdit,
}: {
  chart: SavedChart;
  onUnpin: (id: string) => void;
  filterOpen: boolean;
  onToggleFilter: (id: string) => void;
  canEdit: boolean;
}) {
  const { data, columns, isLoading, isError } = useChartData(
    chart.config as ChartConfig,
    chart.id,
  );

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      {/* Title bar — this is the drag handle */}
      <div className="drag-handle flex cursor-grab items-center justify-between border-b border-gray-100 px-4 py-2 active:cursor-grabbing">
        <span className="truncate text-sm font-medium text-gray-800">
          {chart.title}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={() => onToggleFilter(chart.id)}
            title="Chart filters"
            className={`rounded px-2 py-1 text-xs ${
              filterOpen
                ? "bg-indigo-100 text-indigo-700"
                : "text-gray-400 hover:text-gray-600"
            }`}
          >
            Filter
          </button>
          {canEdit && (
            <Link
              to={`/builder/${chart.id}`}
              className="rounded px-2 py-1 text-xs text-gray-400 hover:text-indigo-600"
              onClick={(e) => e.stopPropagation()}
            >
              Edit
            </Link>
          )}
          <button
            onClick={() => onUnpin(chart.id)}
            title="Unpin chart"
            className="rounded px-2 py-1 text-xs text-gray-400 hover:text-red-500"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Per-chart filter panel */}
      {filterOpen && (
        <div className="border-b border-gray-100 bg-gray-50 px-4 py-2">
          <FilterBar
            table={(chart.config as ChartConfig).table}
            mode="chart"
            chartId={chart.id}
          />
        </div>
      )}

      {/* Chart body */}
      <div className="min-h-0 flex-1">
        <ChartCard
          config={chart.config as ChartConfig}
          data={data}
          columns={columns}
          isLoading={isLoading}
          isError={isError}
          title={chart.title}
        />
      </div>
    </div>
  );
}

// ─── Grid ─────────────────────────────────────────────────────────────────────

const COLS = 12;
const ROW_HEIGHT = 60;
const DEFAULT_W = 4;
const DEFAULT_H = 5;

export default function DashboardGrid({
  charts,
  layout,
  onLayoutChange,
  onUnpin,
  openFilterPanels,
  onToggleFilterPanel,
  canEdit,
}: DashboardGridProps) {
  // Build a layout array — existing entries from saved layout take priority.
  const layoutMap = new Map(layout.map((l) => [l.i, l]));
  const effectiveLayout: Layout[] = charts.map((chart, idx) => {
    const saved = layoutMap.get(chart.id);
    if (saved) return saved as Layout;
    const col = (idx * DEFAULT_W) % COLS;
    const row = Math.floor((idx * DEFAULT_W) / COLS) * DEFAULT_H;
    return { i: chart.id, x: col, y: row, w: DEFAULT_W, h: DEFAULT_H };
  });

  const handleLayoutChange = useCallback(
    (newLayout: Layout[]) => {
      onLayoutChange(newLayout as LayoutItem[]);
    },
    [onLayoutChange],
  );

  if (charts.length === 0) return null;

  return (
    <GridLayout
      className="layout"
      layout={effectiveLayout}
      cols={COLS}
      rowHeight={ROW_HEIGHT}
      width={1200}
      draggableHandle=".drag-handle"
      onLayoutChange={handleLayoutChange}
      margin={[16, 16]}
      containerPadding={[0, 0]}
    >
      {charts.map((chart) => (
        <div key={chart.id}>
          <GridChartItem
            chart={chart}
            onUnpin={onUnpin}
            filterOpen={!!openFilterPanels[chart.id]}
            onToggleFilter={onToggleFilterPanel}
            canEdit={canEdit}
          />
        </div>
      ))}
    </GridLayout>
  );
}
