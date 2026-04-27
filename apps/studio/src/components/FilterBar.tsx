import { useEffect, useRef, useState } from "react";
import type { FilterOp } from "@dashbuild/shared";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import {
  clearChartFilter,
  removeDashboardFilter,
  setChartFilter,
  setDashboardFilter,
} from "../store/filterSlice";
import { useGetDistinctValuesQuery } from "../store/dashbuildApi";
import type { ColumnMeta } from "../types";

// ─── Column-type helpers ──────────────────────────────────────────────────────

const DATE_TYPES = new Set([
  "DATE",
  "DATETIME",
  "TIMESTAMP",
  "TIMESTAMP_NTZ",
  "TIMESTAMP_LTZ",
  "TIMESTAMP_TZ",
  "TIME",
]);

const NUMERIC_TYPES = new Set([
  "NUMBER",
  "DECIMAL",
  "NUMERIC",
  "INT",
  "INTEGER",
  "BIGINT",
  "SMALLINT",
  "TINYINT",
  "BYTEINT",
  "FLOAT",
  "FLOAT4",
  "FLOAT8",
  "DOUBLE",
  "REAL",
]);

function isDateCol(col: ColumnMeta): boolean {
  return DATE_TYPES.has(col.data_type.toUpperCase().split("(")[0]);
}

function isNumericCol(col: ColumnMeta): boolean {
  return NUMERIC_TYPES.has(col.data_type.toUpperCase().split("(")[0]);
}

function isStringCol(col: ColumnMeta): boolean {
  return !isDateCol(col) && !isNumericCol(col);
}

// ─── Sub-components ───────────────────────────────────────────────────────────

interface FilterInputProps {
  col: ColumnMeta;
  table: string;
  activeValue: unknown;
  onChange: (op: FilterOp, value: unknown) => void;
  onClear: () => void;
}

/** Date range input — renders two date pickers for between. */
function DateRangeInput({ col, activeValue, onChange, onClear }: FilterInputProps) {
  const range = (activeValue as [string, string] | null) ?? ["", ""];
  return (
    <div className="flex items-center gap-1">
      <span className="text-xs font-medium text-gray-500">{col.name}</span>
      <input
        type="date"
        value={range[0]}
        className="rounded border border-gray-200 px-2 py-1 text-xs focus:border-indigo-400 focus:outline-none"
        onChange={(e) => onChange("between", [e.target.value, range[1]])}
      />
      <span className="text-xs text-gray-400">–</span>
      <input
        type="date"
        value={range[1]}
        className="rounded border border-gray-200 px-2 py-1 text-xs focus:border-indigo-400 focus:outline-none"
        onChange={(e) => onChange("between", [range[0], e.target.value])}
      />
      {Boolean(activeValue) && (
        <button
          onClick={onClear}
          className="text-gray-400 hover:text-gray-600"
          aria-label={`Clear ${col.name} filter`}
        >
          ✕
        </button>
      )}
    </div>
  );
}

/** Multi-select for low-cardinality strings. */
function MultiSelectInput({ col, table, activeValue, onChange, onClear }: FilterInputProps) {
  const [open, setOpen] = useState(false);
  const { data: options = [], isLoading } = useGetDistinctValuesQuery({
    table,
    column: col.name,
  });

  const selected = (activeValue as string[] | null) ?? [];

  function toggle(val: string) {
    const next = selected.includes(val)
      ? selected.filter((v) => v !== val)
      : [...selected, val];
    if (next.length === 0) {
      onClear();
    } else {
      onChange("in", next);
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1 rounded border px-2 py-1 text-xs ${
          selected.length > 0
            ? "border-indigo-400 bg-indigo-50 text-indigo-700"
            : "border-gray-200 bg-white text-gray-600"
        } hover:border-indigo-400`}
      >
        <span className="font-medium">{col.name}</span>
        {selected.length > 0 && (
          <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] text-white">
            {selected.length}
          </span>
        )}
        <span className="ml-1 text-gray-400">▾</span>
      </button>

      {open && (
        <div className="absolute left-0 top-full z-20 mt-1 max-h-48 w-48 overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg">
          {isLoading ? (
            <p className="px-3 py-2 text-xs text-gray-400">Loading…</p>
          ) : options.length === 0 ? (
            <p className="px-3 py-2 text-xs text-gray-400">No values found</p>
          ) : (
            <>
              {selected.length > 0 && (
                <button
                  onClick={() => { onClear(); setOpen(false); }}
                  className="w-full px-3 py-1.5 text-left text-xs text-red-500 hover:bg-red-50"
                >
                  Clear selection
                </button>
              )}
              {options.map((opt) => (
                <label
                  key={opt}
                  className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-gray-50"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(opt)}
                    onChange={() => toggle(opt)}
                    className="rounded border-gray-300 text-indigo-600"
                  />
                  <span className="text-xs text-gray-700">{opt}</span>
                </label>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Debounced search input for high-cardinality strings. */
function SearchInput({ col, activeValue, onChange, onClear }: FilterInputProps) {
  const [value, setValue] = useState((activeValue as string | null) ?? "");
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    timerRef.current = window.setTimeout(() => {
      if (value.trim()) {
        onChange("like", `%${value.trim()}%`);
      } else {
        onClear();
      }
    }, 300);
    return () => clearTimeout(timerRef.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="flex items-center gap-1">
      <span className="text-xs font-medium text-gray-500">{col.name}</span>
      <div className="relative">
        <input
          type="text"
          value={value}
          placeholder="Search…"
          className="rounded border border-gray-200 px-2 py-1 text-xs focus:border-indigo-400 focus:outline-none"
          onChange={(e) => setValue(e.target.value)}
        />
        {value && (
          <button
            onClick={() => { setValue(""); onClear(); }}
            className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Cardinality-aware wrapper ────────────────────────────────────────────────

const LOW_CARDINALITY_THRESHOLD = 30;

function StringFilterInput(props: FilterInputProps) {
  const { data: options, isLoading } = useGetDistinctValuesQuery({
    table: props.table,
    column: props.col.name,
  });

  if (isLoading) return null;

  const isLowCardinality =
    options !== undefined && options.length <= LOW_CARDINALITY_THRESHOLD;

  if (isLowCardinality) {
    return <MultiSelectInput {...props} />;
  }
  return <SearchInput {...props} />;
}

// ─── FilterBar ────────────────────────────────────────────────────────────────

interface FilterBarProps {
  table: string;
  mode: "dashboard" | "chart";
  chartId?: string;
}

export default function FilterBar({ table, mode, chartId }: FilterBarProps) {
  const dispatch = useAppDispatch();
  const allColumns = useAppSelector(
    (s) => s.schema.columnsByTable[table] ?? [],
  );

  const activeFilters = useAppSelector((s) =>
    mode === "dashboard"
      ? s.filter.dashboardFilters
      : s.filter.chartFilters[chartId ?? ""] ?? [],
  );

  // Only render columns that are filterable (dates + strings; skip numerics for now)
  const filterableCols = allColumns.filter(
    (col) => isDateCol(col) || isStringCol(col),
  );

  if (filterableCols.length === 0) return null;

  function handleChange(col: ColumnMeta, op: FilterOp, value: unknown) {
    const filter = { column: col.name, op, value, scope: mode } as const;
    if (mode === "dashboard") {
      dispatch(setDashboardFilter({ ...filter, scope: "dashboard" }));
    } else if (chartId) {
      dispatch(
        setChartFilter({ chartId, filter: { ...filter, scope: "chart" } }),
      );
    }
  }

  function handleClear(col: ColumnMeta) {
    if (mode === "dashboard") {
      dispatch(removeDashboardFilter(col.name));
    } else if (chartId) {
      dispatch(clearChartFilter({ chartId, column: col.name }));
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 bg-gray-50 px-4 py-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
        Filters
      </span>
      {filterableCols.map((col) => {
        const activeFilter = activeFilters.find((f) => f.column === col.name);
        const sharedProps: FilterInputProps = {
          col,
          table,
          activeValue: activeFilter?.value ?? null,
          onChange: (op, value) => handleChange(col, op, value),
          onClear: () => handleClear(col),
        };

        if (isDateCol(col)) {
          return <DateRangeInput key={col.name} {...sharedProps} />;
        }
        return <StringFilterInput key={col.name} {...sharedProps} />;
      })}
    </div>
  );
}
