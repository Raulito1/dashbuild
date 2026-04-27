export { DashBuildProvider, useDashBuild } from "./context/DashBuildContext";
export type { DashBuildConfig } from "./context/DashBuildContext";

export { useDashBuildData } from "./hooks/useDashBuildData";
export type { DashBuildDataResult } from "./hooks/useDashBuildData";

export { DashBuildChart } from "./components/DashBuildChart";
export type { DashBuildChartProps, DataPoint } from "./components/DashBuildChart";

export { DashBuildDashboard } from "./components/DashBuildDashboard";
export type { DashBuildDashboardProps } from "./components/DashBuildDashboard";

// Re-export shared types
export type {
  Filter,
  FilterScope,
  ChartConfig,
  ChartType,
  Column,
  Row,
  UserRole,
} from "@dashbuild/shared";
