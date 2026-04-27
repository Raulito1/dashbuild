import type { ReactNode } from "react";
import { useAppSelector } from "../store/hooks";

type Role = "viewer" | "analyst" | "app_admin" | "platform_admin";

const ROLE_LEVELS: Record<string, number> = {
  viewer: 0,
  analyst: 1,
  app_admin: 2,
  platform_admin: 3,
};

interface RoleGuardProps {
  /** Minimum role required to render children. */
  requiredRole: Role;
  /** Rendered when the user's role is insufficient. Defaults to null. */
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Component-level role guard — conditionally renders children based on the
 * current user's role rank.  For route-level protection see routes/index.tsx.
 */
export default function RoleGuard({
  requiredRole,
  fallback = null,
  children,
}: RoleGuardProps) {
  const role = useAppSelector((s) => s.auth.user?.role ?? "viewer");
  const userLevel = ROLE_LEVELS[role] ?? -1;
  const requiredLevel = ROLE_LEVELS[requiredRole] ?? 0;

  if (userLevel < requiredLevel) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
