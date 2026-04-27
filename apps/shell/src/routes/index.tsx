import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAppSelector } from "../store/hooks";
import AppShell from "../components/AppShell";
import Login from "../pages/Login";
import Admin from "../pages/Admin";

// ─── Remote lazy imports (Module Federation) ──────────────────────────────────

const ChartBuilder = lazy(() => import("dashbuild_studio/ChartBuilder"));
const Dashboard = lazy(() => import("dashbuild_pulse/Dashboard"));
const Search = lazy(() => import("dashbuild_ai/Search"));

// ─── Role helpers ─────────────────────────────────────────────────────────────

const ROLE_LEVELS: Record<string, number> = {
  viewer: 0,
  analyst: 1,
  app_admin: 2,
  platform_admin: 3,
};

function hasMinRole(userRole: string, minRole: string): boolean {
  return (ROLE_LEVELS[userRole] ?? -1) >= (ROLE_LEVELS[minRole] ?? 0);
}

// ─── Guards ──────────────────────────────────────────────────────────────────

interface RoleGuardProps {
  children: ReactNode;
  minRole?: string;
}

function RoleGuard({ children, minRole }: RoleGuardProps) {
  const { isAuthenticated, user } = useAppSelector((s) => s.auth);

  if (!isAuthenticated) return <Navigate to="/login" replace />;

  if (minRole && user && !hasMinRole(user.role, minRole)) {
    return <Navigate to="/ai" replace />;
  }

  return <>{children}</>;
}

function ShellGuard({ children, minRole }: RoleGuardProps) {
  return (
    <RoleGuard minRole={minRole}>
      <AppShell>{children}</AppShell>
    </RoleGuard>
  );
}

const RemoteFallback = () => (
  <div className="flex h-full items-center justify-center text-on-surface-variant text-sm">
    Loading…
  </div>
);

// ─── Routes ──────────────────────────────────────────────────────────────────

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<Login />} />

      {/* Redirect root → /ai */}
      <Route path="/" element={<Navigate to="/ai" replace />} />

      {/* /ai/* — AI search (remote: dashbuild_ai) */}
      <Route
        path="/ai/*"
        element={
          <ShellGuard>
            <Suspense fallback={<RemoteFallback />}>
              <Search />
            </Suspense>
          </ShellGuard>
        }
      />

      {/* /pulse/* — Dashboards (remote: dashbuild_pulse) */}
      <Route
        path="/pulse/*"
        element={
          <ShellGuard>
            <Suspense fallback={<RemoteFallback />}>
              <Dashboard />
            </Suspense>
          </ShellGuard>
        }
      />

      {/* /studio/* — Chart builder (remote: dashbuild_studio, analyst+) */}
      <Route
        path="/studio/*"
        element={
          <ShellGuard minRole="analyst">
            <Suspense fallback={<RemoteFallback />}>
              <ChartBuilder />
            </Suspense>
          </ShellGuard>
        }
      />
      <Route
        path="/studio/:chartId"
        element={
          <ShellGuard minRole="analyst">
            <Suspense fallback={<RemoteFallback />}>
              <ChartBuilder />
            </Suspense>
          </ShellGuard>
        }
      />

      {/* /admin — app_admin+ (local component) */}
      <Route
        path="/admin"
        element={
          <ShellGuard minRole="app_admin">
            <Admin />
          </ShellGuard>
        }
      />

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/ai" replace />} />
    </Routes>
  );
}
