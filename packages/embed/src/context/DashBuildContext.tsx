import React, {
  createContext,
  useContext,
  type ReactNode,
} from "react";

export interface DashBuildConfig {
  baseUrl: string;
  getToken: () => string | Promise<string>;
  theme?: "light" | "dark";
}

const DashBuildContext = createContext<DashBuildConfig | null>(null);

export function DashBuildProvider({
  config,
  children,
}: {
  config: DashBuildConfig;
  children: ReactNode;
}) {
  return (
    <DashBuildContext.Provider value={config}>{children}</DashBuildContext.Provider>
  );
}

export function useDashBuild(): DashBuildConfig {
  const ctx = useContext(DashBuildContext);
  if (!ctx) {
    throw new Error("useDashBuild must be used inside a <DashBuildProvider>");
  }
  return ctx;
}
