import { type FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  DndContext,
  type DragEndEvent,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  PointerSensor,
} from "@dnd-kit/core";
import type { AggFunc, ChartConfig, ChartType } from "@dashbuild/shared";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import { fetchColumns, fetchSchema } from "../store/schemaSlice";
import {
  useGetChartQuery,
  useNlSearchMutation,
  useSaveChartMutation,
  useUpdateChartMutation,
} from "../store/dashbuildApi";
import { useChartData } from "../hooks/useChartData";
import ChartCard from "../components/ChartCard";
import FilterBar from "../components/FilterBar";
import type { ColumnMeta } from "../types";

// ─── Constants ────────────────────────────────────────────────────────────────

const CHART_TYPES: { type: ChartType; label: string; icon: string }[] = [
  { type: "bar", label: "Bar", icon: "▬" },
  { type: "line", label: "Line", icon: "📈" },
  { type: "area", label: "Area", icon: "◿" },
  { type: "pie", label: "Pie", icon: "◕" },
  { type: "scatter", label: "Scatter", icon: "⁘" },
  { type: "table", label: "Table", icon: "⊞" },
];

const AGG_FUNCS: AggFunc[] = ["COUNT", "SUM", "AVG", "MIN", "MAX"];

const NUMERIC_TYPES = new Set([
  "NUMBER", "DECIMAL", "NUMERIC", "INT", "INTEGER", "BIGINT",
  "SMALLINT", "TINYINT", "BYTEINT", "FLOAT", "FLOAT4", "FLOAT8", "DOUBLE", "REAL",
]);

function isMeasure(col: ColumnMeta): boolean {
  return NUMERIC_TYPES.has(col.data_type.toUpperCase().split("(")[0]);
}

// ─── Builder state ────────────────────────────────────────────────────────────

interface BuilderState {
  table: string;
  xAxis: string | null;
  yAxis: { column: string; agg: AggFunc } | null;
  groupBy: string | null;
  chartType: ChartType;
}

const DEFAULT_BUILDER: BuilderState = {
  table: "",
  xAxis: null,
  yAxis: null,
  groupBy: null,
  chartType: "bar",
};

function buildConfig(s: BuilderState): ChartConfig | null {
  if (!s.table || !s.xAxis || !s.yAxis) return null;
  const dimensions = [s.xAxis, ...(s.groupBy ? [s.groupBy] : [])];
  return {
    table: s.table,
    dimensions,
    measures: [{ column: s.yAxis.column, agg: s.yAxis.agg }],
    filters: [],
    chart_type: s.chartType,
    order_dir: "ASC",
    limit: 500,
  };
}

// ─── Drag-and-drop sub-components ─────────────────────────────────────────────

function DraggableColumn({ col }: { col: ColumnMeta }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `col-${col.name}`,
      data: col,
    });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px,${transform.y}px,0)`,
        zIndex: 50,
      }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={`cursor-grab rounded-md border px-2 py-1.5 text-xs select-none ${
        isDragging
          ? "border-indigo-400 bg-indigo-50 text-indigo-700 shadow-lg"
          : "border-gray-200 bg-white text-gray-700 hover:border-indigo-300 hover:bg-indigo-50"
      }`}
    >
      {col.name}
      <span className="ml-1.5 text-[10px] text-gray-400">
        {col.data_type.split("(")[0]}
      </span>
    </div>
  );
}

interface DropZoneProps {
  id: string;
  label: string;
  value: string | null;
  onClear: () => void;
  badge?: string;
  onBadgeClick?: () => void;
}

function DropZone({
  id,
  label,
  value,
  onClear,
  badge,
  onBadgeClick,
}: DropZoneProps) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className={`min-h-[60px] rounded-lg border-2 border-dashed p-2 transition-colors ${
        isOver
          ? "border-indigo-400 bg-indigo-50"
          : "border-gray-200 bg-gray-50 hover:border-gray-300"
      }`}
    >
      <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
        {label}
      </span>
      {value ? (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700">
            {value}
          </span>
          {badge && (
            <button
              onClick={onBadgeClick}
              className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-600 hover:bg-gray-200"
            >
              {badge}
            </button>
          )}
          <button
            onClick={onClear}
            className="ml-auto text-gray-400 hover:text-red-500"
            aria-label={`Clear ${label}`}
          >
            ✕
          </button>
        </div>
      ) : (
        <p className="mt-1 text-[11px] text-gray-400">Drop column here</p>
      )}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ChartBuilder() {
  const { chartId } = useParams<{ chartId: string }>();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();

  const tables = useAppSelector((s) => s.schema.tables);
  const columnsByTable = useAppSelector((s) => s.schema.columnsByTable);

  const [builder, setBuilder] = useState<BuilderState>(DEFAULT_BUILDER);
  const [executedConfig, setExecutedConfig] = useState<ChartConfig | null>(null);
  const [saveTitle, setSaveTitle] = useState("");
  const [saveVisibility, setSaveVisibility] = useState<"private" | "published">("private");
  const [nlQuery, setNlQuery] = useState("");
  const [showChartFilters, setShowChartFilters] = useState(false);

  // DnD sensors
  const sensors = useSensors(useSensor(PointerSensor));

  // Fetch schema on mount
  useEffect(() => {
    if (tables.length === 0) {
      void dispatch(fetchSchema());
    }
  }, [dispatch, tables.length]);

  // Load columns when table changes
  useEffect(() => {
    if (builder.table) {
      void dispatch(fetchColumns(builder.table));
    }
  }, [builder.table, dispatch]);

  // Load existing chart in edit mode
  const { data: existingChart } = useGetChartQuery(chartId ?? "", {
    skip: !chartId,
  });

  useEffect(() => {
    if (!existingChart) return;
    const cfg = existingChart.config as ChartConfig;
    setBuilder({
      table: cfg.table,
      xAxis: cfg.dimensions[0] ?? null,
      yAxis: cfg.measures[0]
        ? { column: cfg.measures[0].column, agg: cfg.measures[0].agg }
        : null,
      groupBy: cfg.dimensions[1] ?? null,
      chartType: cfg.chart_type,
    });
    setSaveTitle(existingChart.title);
    setSaveVisibility(existingChart.visibility as "private" | "published");
  }, [existingChart]);

  // Chart data
  const { data, columns, isLoading, isError } = useChartData(
    executedConfig,
    chartId ?? "builder-preview",
  );

  // Mutations
  const [saveChart, { isLoading: isSaving }] = useSaveChartMutation();
  const [updateChart, { isLoading: isUpdating }] = useUpdateChartMutation();
  const [nlSearch, { isLoading: isNlLoading }] = useNlSearchMutation();

  // ── Drag end ───────────────────────────────────────────────────────────────
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;
    const col = active.data.current as ColumnMeta;

    switch (over.id) {
      case "drop-xaxis":
        setBuilder((s) => ({ ...s, xAxis: col.name }));
        break;
      case "drop-yaxis":
        setBuilder((s) => ({
          ...s,
          yAxis: { column: col.name, agg: s.yAxis?.agg ?? "COUNT" },
        }));
        break;
      case "drop-groupby":
        setBuilder((s) => ({ ...s, groupBy: col.name }));
        break;
    }
  }

  // ── Run ────────────────────────────────────────────────────────────────────
  function handleRun() {
    const cfg = buildConfig(builder);
    if (cfg) setExecutedConfig(cfg);
  }

  // ── Save ───────────────────────────────────────────────────────────────────
  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cfg = buildConfig(builder);
    if (!cfg || !saveTitle.trim()) return;

    if (chartId) {
      await updateChart({
        id: chartId,
        title: saveTitle,
        config: cfg,
        visibility: saveVisibility,
      }).unwrap();
    } else {
      await saveChart({
        title: saveTitle,
        config: cfg,
        visibility: saveVisibility,
      }).unwrap();
    }
    navigate("/dashboard");
  }

  // ── NL search ──────────────────────────────────────────────────────────────
  async function handleNlSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!builder.table || !nlQuery.trim()) return;

    const cfg = await nlSearch({
      query: nlQuery,
      table: builder.table,
    }).unwrap();

    setBuilder({
      table: cfg.table,
      xAxis: cfg.dimensions[0] ?? null,
      yAxis: cfg.measures[0]
        ? { column: cfg.measures[0].column, agg: cfg.measures[0].agg }
        : null,
      groupBy: cfg.dimensions[1] ?? null,
      chartType: cfg.chart_type,
    });
    setNlQuery("");
  }

  // ── Derived values ─────────────────────────────────────────────────────────
  const cols = columnsByTable[builder.table] ?? [];
  const dimensions = cols.filter((c) => !isMeasure(c));
  const measures = cols.filter((c) => isMeasure(c));
  const canRun = Boolean(builder.table && builder.xAxis && builder.yAxis);
  const canSave = canRun && Boolean(saveTitle.trim());

  // ── Agg cycle helper ───────────────────────────────────────────────────────
  function cycleAgg() {
    setBuilder((s) => {
      if (!s.yAxis) return s;
      const idx = AGG_FUNCS.indexOf(s.yAxis.agg);
      const next = AGG_FUNCS[(idx + 1) % AGG_FUNCS.length];
      return { ...s, yAxis: { ...s.yAxis, agg: next ?? "COUNT" } };
    });
  }

  return (
    <div className="flex h-screen flex-col bg-gray-50">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-3">
        <div className="flex items-center gap-2">
          <span className="text-lg">👀</span>
          <h1 className="text-base font-semibold text-gray-900">
            {chartId ? "Edit chart" : "Chart builder"}
          </h1>
        </div>
        <button
          onClick={() => navigate("/dashboard")}
          className="text-sm text-gray-500 hover:text-gray-700"
        >
          ← Dashboard
        </button>
      </header>

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className="flex flex-1 overflow-hidden">
          {/* ── Left panel: table + column lists ── */}
          <aside className="flex w-64 flex-col border-r border-gray-200 bg-white">
            <div className="border-b border-gray-100 p-4">
              <label className="block text-xs font-semibold uppercase tracking-wide text-gray-400">
                Table
              </label>
              <select
                value={builder.table}
                onChange={(e) => {
                  setBuilder({ ...DEFAULT_BUILDER, table: e.target.value });
                  setExecutedConfig(null);
                }}
                className="mt-1 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
              >
                <option value="">Select a table…</option>
                {tables.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {builder.table && (
              <div className="flex-1 overflow-auto p-4 space-y-4">
                {/* Dimensions */}
                <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                    Dimensions
                  </p>
                  {dimensions.length === 0 ? (
                    <p className="text-xs text-gray-400">None</p>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {dimensions.map((col) => (
                        <DraggableColumn key={col.name} col={col} />
                      ))}
                    </div>
                  )}
                </div>

                {/* Measures */}
                <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                    Measures
                  </p>
                  {measures.length === 0 ? (
                    <p className="text-xs text-gray-400">None</p>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {measures.map((col) => (
                        <DraggableColumn key={col.name} col={col} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </aside>

          {/* ── Center panel ── */}
          <main className="flex flex-1 flex-col overflow-hidden">
            {/* Drop zones + chart type */}
            <div className="border-b border-gray-200 bg-white px-6 py-4">
              <div className="flex gap-4">
                {/* X Axis */}
                <div className="flex-1">
                  <DropZone
                    id="drop-xaxis"
                    label="X Axis"
                    value={builder.xAxis}
                    onClear={() =>
                      setBuilder((s) => ({ ...s, xAxis: null }))
                    }
                  />
                </div>

                {/* Y Axis */}
                <div className="flex-1">
                  <DropZone
                    id="drop-yaxis"
                    label="Y Axis"
                    value={builder.yAxis?.column ?? null}
                    badge={builder.yAxis?.agg}
                    onBadgeClick={cycleAgg}
                    onClear={() =>
                      setBuilder((s) => ({ ...s, yAxis: null }))
                    }
                  />
                </div>

                {/* Group By */}
                <div className="flex-1">
                  <DropZone
                    id="drop-groupby"
                    label="Group By (optional)"
                    value={builder.groupBy}
                    onClear={() =>
                      setBuilder((s) => ({ ...s, groupBy: null }))
                    }
                  />
                </div>
              </div>

              {/* Chart type + Run */}
              <div className="mt-4 flex items-center gap-3">
                <div className="flex gap-1 rounded-lg border border-gray-200 bg-gray-50 p-1">
                  {CHART_TYPES.map(({ type, label, icon }) => (
                    <button
                      key={type}
                      onClick={() =>
                        setBuilder((s) => ({ ...s, chartType: type }))
                      }
                      title={label}
                      className={`rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                        builder.chartType === type
                          ? "bg-white font-semibold text-indigo-600 shadow-sm"
                          : "text-gray-500 hover:text-gray-700"
                      }`}
                    >
                      {icon}
                      <span className="ml-1 text-xs">{label}</span>
                    </button>
                  ))}
                </div>

                <button
                  onClick={handleRun}
                  disabled={!canRun}
                  className="ml-auto rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Run
                </button>
              </div>
            </div>

            {/* Chart output */}
            <div className="flex-1 overflow-auto p-6">
              {executedConfig ? (
                <ChartCard
                  config={executedConfig}
                  data={data}
                  columns={columns}
                  isLoading={isLoading}
                  isError={isError}
                  onRetry={handleRun}
                />
              ) : (
                <div className="flex h-64 items-center justify-center rounded-xl border-2 border-dashed border-gray-200 text-sm text-gray-400">
                  Fill in X Axis + Y Axis, then click Run
                </div>
              )}
            </div>

            {/* Save form */}
            <form
              onSubmit={handleSave}
              className="flex items-center gap-3 border-t border-gray-200 bg-white px-6 py-3"
            >
              <input
                type="text"
                value={saveTitle}
                onChange={(e) => setSaveTitle(e.target.value)}
                placeholder="Chart title…"
                required
                className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
              />
              <select
                value={saveVisibility}
                onChange={(e) =>
                  setSaveVisibility(
                    e.target.value as "private" | "published",
                  )
                }
                className="rounded-lg border border-gray-200 px-2 py-2 text-sm focus:border-indigo-400 focus:outline-none"
              >
                <option value="private">Private</option>
                <option value="published">Published</option>
              </select>
              <button
                type="submit"
                disabled={!canSave || isSaving || isUpdating}
                className="rounded-lg bg-green-600 px-5 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSaving || isUpdating ? "Saving…" : chartId ? "Update" : "Save"}
              </button>
            </form>
          </main>

          {/* ── Right panel: filters + NL search ── */}
          <aside className="flex w-72 flex-col border-l border-gray-200 bg-white">
            {/* Chart filters */}
            <div className="border-b border-gray-100 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Chart filters
                </span>
                <button
                  onClick={() => setShowChartFilters((v) => !v)}
                  disabled={!builder.table}
                  className="text-xs text-indigo-600 hover:underline disabled:cursor-not-allowed disabled:text-gray-400"
                >
                  {showChartFilters ? "Hide" : "Add filter"}
                </button>
              </div>

              {showChartFilters && builder.table && (
                <div className="mt-2">
                  <FilterBar
                    table={builder.table}
                    mode="chart"
                    chartId={chartId ?? "builder-preview"}
                  />
                </div>
              )}
            </div>

            {/* NL search */}
            <div className="flex-1 p-4">
              <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                Natural language search
              </span>
              <form onSubmit={handleNlSearch} className="mt-2 space-y-2">
                <textarea
                  value={nlQuery}
                  onChange={(e) => setNlQuery(e.target.value)}
                  placeholder={
                    builder.table
                      ? `Ask about ${builder.table}…`
                      : "Select a table first"
                  }
                  disabled={!builder.table}
                  rows={4}
                  className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none disabled:bg-gray-50 disabled:text-gray-400"
                />
                <button
                  type="submit"
                  disabled={!builder.table || !nlQuery.trim() || isNlLoading}
                  className="w-full rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isNlLoading ? "Searching…" : "Search with AI"}
                </button>
              </form>
              <p className="mt-2 text-[10px] text-gray-400">
                AI will pre-fill the builder fields. Review before running.
              </p>
            </div>
          </aside>
        </div>
      </DndContext>
    </div>
  );
}
