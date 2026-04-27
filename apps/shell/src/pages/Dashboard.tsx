import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import {
  fetchDashboards,
  fetchDashboard,
  saveDashboard,
  updateLayout,
  pinChart,
  unpinChart,
  setActiveDashboard,
} from "../store/dashboardSlice";
import FilterBar from "../components/FilterBar";
import DashboardGrid from "../components/DashboardGrid";
import ChartPickerModal from "../components/ChartPickerModal";
import RoleGuard from "../components/RoleGuard";
import type { LayoutItem } from "../types";

export default function Dashboard() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.auth.user);
  const { dashboards, activeDashboard, layout, loading } = useAppSelector(
    (s) => s.dashboard,
  );

  const [showPicker, setShowPicker] = useState(false);
  const [openFilterPanels, setOpenFilterPanels] = useState<Record<string, boolean>>({});
  const [newDashboardName, setNewDashboardName] = useState("");
  const [showNewForm, setShowNewForm] = useState(false);

  const layoutDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load dashboard list on mount
  useEffect(() => {
    dispatch(fetchDashboards());
  }, [dispatch]);

  // Auto-select the first dashboard once list loads
  useEffect(() => {
    if (dashboards.length > 0 && !activeDashboard) {
      dispatch(fetchDashboard(dashboards[0].id));
    }
  }, [dashboards, activeDashboard, dispatch]);

  // Determine unique tables from the active dashboard's charts
  const tables = activeDashboard
    ? [...new Set(activeDashboard.charts.map((c) => c.config.table))]
    : [];

  // ─── Handlers ─────────────────────────────────────────────────────────────

  function handleSelectDashboard(id: string) {
    const found = dashboards.find((d) => d.id === id);
    if (!found || found.id === activeDashboard?.id) return;
    dispatch(setActiveDashboard(null));
    dispatch(fetchDashboard(id));
  }

  async function handleCreateDashboard() {
    if (!newDashboardName.trim()) return;
    await dispatch(saveDashboard({ name: newDashboardName.trim(), chartIds: [] }));
    setNewDashboardName("");
    setShowNewForm(false);
    // Re-fetch list
    dispatch(fetchDashboards());
  }

  function handleLayoutChange(newLayout: LayoutItem[]) {
    if (!activeDashboard) return;
    if (layoutDebounce.current) clearTimeout(layoutDebounce.current);
    layoutDebounce.current = setTimeout(() => {
      dispatch(updateLayout({ dashboardId: activeDashboard.id, layout: newLayout }));
    }, 1000);
  }

  function handleUnpin(chartId: string) {
    if (!activeDashboard) return;
    dispatch(unpinChart({ dashboardId: activeDashboard.id, chartId }));
  }

  async function handleAddChart(chartId: string) {
    if (!activeDashboard) return;
    await dispatch(pinChart({ dashboardId: activeDashboard.id, chartId }));
    // Refresh the active dashboard to get the expanded chart
    dispatch(fetchDashboard(activeDashboard.id));
    setShowPicker(false);
  }

  const handleToggleFilterPanel = useCallback((chartId: string) => {
    setOpenFilterPanels((prev) => ({ ...prev, [chartId]: !prev[chartId] }));
  }, []);

  const canEdit =
    user?.role === "analyst" ||
    user?.role === "app_admin" ||
    user?.role === "platform_admin";

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="flex h-full flex-col">
      {/* Sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/15 bg-surface-container-lowest px-6 py-3 shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-xs font-black uppercase tracking-widest text-on-surface-variant">
            {activeDashboard?.name ?? "Dashboards"}
          </span>

          {dashboards.length > 0 && (
            <select
              value={activeDashboard?.id ?? ""}
              onChange={(e) => handleSelectDashboard(e.target.value)}
              className="bg-surface-container ghost-border rounded px-3 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-1 ring-primary/40"
            >
              {dashboards.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          <RoleGuard requiredRole="analyst">
            {showNewForm ? (
              <form
                onSubmit={(e) => { e.preventDefault(); handleCreateDashboard(); }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  placeholder="Dashboard name…"
                  value={newDashboardName}
                  onChange={(e) => setNewDashboardName(e.target.value)}
                  autoFocus
                  className="bg-surface-container ghost-border rounded px-3 py-1.5 text-xs text-on-surface placeholder:text-on-surface-variant/40 focus:outline-none focus:ring-1 ring-primary/40"
                />
                <button type="submit" className="bg-primary-container text-on-primary-container rounded px-3 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity">
                  Create
                </button>
                <button type="button" onClick={() => setShowNewForm(false)} className="text-xs text-on-surface-variant hover:text-on-surface">
                  Cancel
                </button>
              </form>
            ) : (
              <button
                onClick={() => setShowNewForm(true)}
                className="ghost-border rounded px-3 py-1.5 text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-all"
              >
                + New
              </button>
            )}
          </RoleGuard>

          {activeDashboard && (
            <RoleGuard requiredRole="analyst">
              <button
                onClick={() => setShowPicker(true)}
                className="bg-primary-container text-on-primary-container rounded px-4 py-1.5 text-xs font-medium hover:opacity-90 active:scale-95 transition-all"
              >
                + Add chart
              </button>
            </RoleGuard>
          )}
        </div>
      </div>

      {/* Filter bar */}
      {tables.length > 0 && (
        <div className="border-b border-outline-variant/15 bg-surface-container-lowest px-6 py-2">
          {tables.map((table) => (
            <FilterBar key={table} table={table} mode="dashboard" />
          ))}
        </div>
      )}

      {/* Main area */}
      <main className="flex-1 overflow-auto p-6">
        {loading && !activeDashboard && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-64 animate-pulse rounded bg-surface-container-low" />
            ))}
          </div>
        )}

        {!loading && dashboards.length === 0 && (
          <div className="flex h-64 flex-col items-center justify-center text-center gap-4">
            <span className="text-4xl opacity-30">👀</span>
            <p className="text-on-surface-variant text-sm">No dashboards yet.</p>
            <RoleGuard requiredRole="analyst">
              <button
                onClick={() => setShowNewForm(true)}
                className="bg-primary-container text-on-primary-container rounded px-5 py-2 text-sm font-medium hover:opacity-90"
              >
                Create your first dashboard
              </button>
            </RoleGuard>
          </div>
        )}

        {!loading && activeDashboard && activeDashboard.charts.length === 0 && (
          <div className="flex h-64 flex-col items-center justify-center text-center gap-4">
            <span className="text-4xl opacity-30">📊</span>
            <p className="text-on-surface-variant text-sm">This dashboard has no charts yet.</p>
            <RoleGuard requiredRole="analyst">
              <div className="flex gap-3">
                <button
                  onClick={() => setShowPicker(true)}
                  className="bg-primary-container text-on-primary-container rounded px-5 py-2 text-sm font-medium hover:opacity-90"
                >
                  Add a chart
                </button>
                <Link
                  to="/builder"
                  className="ghost-border rounded px-5 py-2 text-sm font-medium text-primary hover:bg-surface-container transition-all"
                >
                  Build your first chart
                </Link>
              </div>
            </RoleGuard>
          </div>
        )}

        {activeDashboard && activeDashboard.charts.length > 0 && (
          <DashboardGrid
            charts={activeDashboard.charts}
            layout={layout}
            onLayoutChange={handleLayoutChange}
            onUnpin={handleUnpin}
            openFilterPanels={openFilterPanels}
            onToggleFilterPanel={handleToggleFilterPanel}
            canEdit={canEdit}
          />
        )}
      </main>

      {showPicker && activeDashboard && (
        <ChartPickerModal
          pinnedIds={activeDashboard.chart_ids}
          onAdd={handleAddChart}
          onClose={() => setShowPicker(false)}
        />
      )}
    </div>
  );
}
