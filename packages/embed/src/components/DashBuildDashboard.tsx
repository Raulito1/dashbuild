import React, { useEffect, useState } from "react";
import { DashBuildChart } from "./DashBuildChart";
import { useDashBuild } from "../context/DashBuildContext";
import type { Filter } from "@dashbuild/shared";

interface DashboardConfig {
  id: string;
  name: string;
  chart_ids: string[];
  layout: Array<{ chartId: string; x: number; y: number; w: number; h: number }>;
}

export interface DashBuildDashboardProps {
  dashboardId: string;
  globalFilters?: Filter[];
  className?: string;
}

export function DashBuildDashboard({
  dashboardId,
  globalFilters,
  className,
}: DashBuildDashboardProps) {
  const { baseUrl, getToken } = useDashBuild();
  const [dashboard, setDashboard] = useState<DashboardConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const token = await getToken();
        const res = await fetch(`${baseUrl}/api/dashboards/${dashboardId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Failed to load dashboard: ${res.status}`);
        const data: DashboardConfig = await res.json();
        if (!cancelled) setDashboard(data);
      } catch (err) {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [baseUrl, dashboardId, getToken]);

  if (isLoading) {
    return (
      <div
        className={className}
        style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}
      >
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            style={{
              height: 300,
              background: "#f1f5f9",
              borderRadius: 8,
              animation: "pulse 1.5s ease-in-out infinite",
            }}
          />
        ))}
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div
        className={className}
        style={{
          padding: 24,
          background: "#fef2f2",
          borderRadius: 8,
          color: "#dc2626",
          fontSize: 14,
        }}
      >
        {error ?? "Dashboard not found"}
      </div>
    );
  }

  return (
    <div
      className={className}
      style={{
        display: "grid",
        gap: 16,
        gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
      }}
    >
      {dashboard.chart_ids.map((chartId) => (
        <DashBuildChart
          key={chartId}
          chartId={chartId}
          filters={globalFilters}
          height={300}
        />
      ))}
    </div>
  );
}
