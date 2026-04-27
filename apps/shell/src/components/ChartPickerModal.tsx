import { useEffect, useRef, useState } from "react";
import type { ChartConfig } from "@dashbuild/shared";
import { useGetChartsQuery } from "../store/dashbuildApi";
import type { SavedChart } from "../types";

interface ChartPickerModalProps {
  /** IDs of charts already pinned to the dashboard (to show "Added" state). */
  pinnedIds: string[];
  onAdd: (chartId: string) => void;
  onClose: () => void;
}

export default function ChartPickerModal({
  pinnedIds,
  onAdd,
  onClose,
}: ChartPickerModalProps) {
  const [search, setSearch] = useState("");
  const overlayRef = useRef<HTMLDivElement>(null);
  const { data: charts = [], isLoading } = useGetChartsQuery();

  // Close on Escape
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Close on outside click
  function handleOverlayClick(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target === overlayRef.current) onClose();
  }

  const filtered: SavedChart[] = charts.filter((c) =>
    c.title.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={handleOverlayClick}
    >
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-base font-semibold text-gray-900">Add chart to dashboard</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600"
          >
            ✕
          </button>
        </div>

        {/* Search */}
        <div className="px-6 pt-4">
          <input
            type="text"
            placeholder="Search charts…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
            autoFocus
          />
        </div>

        {/* List */}
        <div className="max-h-80 overflow-y-auto px-6 py-3">
          {isLoading && (
            <p className="py-4 text-center text-sm text-gray-400">Loading…</p>
          )}

          {!isLoading && filtered.length === 0 && (
            <p className="py-4 text-center text-sm text-gray-400">No charts found.</p>
          )}

          {!isLoading && filtered.map((chart) => {
            const alreadyPinned = pinnedIds.includes(chart.id);
            return (
              <div
                key={chart.id}
                className="flex items-center justify-between border-b border-gray-50 py-3 last:border-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-800">
                    {chart.title}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-gray-400">
                    {(chart.config as ChartConfig).table} ·{" "}
                    {(chart.config as ChartConfig).chart_type} ·{" "}
                    {new Date(chart.created_at).toLocaleDateString()}
                  </p>
                </div>
                <button
                  onClick={() => !alreadyPinned && onAdd(chart.id)}
                  disabled={alreadyPinned}
                  className={`ml-4 shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
                    alreadyPinned
                      ? "cursor-default bg-gray-100 text-gray-400"
                      : "bg-indigo-600 text-white hover:bg-indigo-700"
                  }`}
                >
                  {alreadyPinned ? "Added" : "Add"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
