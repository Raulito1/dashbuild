import { type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import { clearAuth } from "../store/authSlice";

interface NavItem {
  to: string;
  icon: string;
  label: string;
  iconFilled?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/ai",     icon: "auto_awesome",          label: "AI Search",   iconFilled: true },
  { to: "/pulse",  icon: "insights",              label: "Pulse" },
  { to: "/studio", icon: "data_exploration",      label: "Studio" },
  { to: "/admin",  icon: "admin_panel_settings",  label: "Admin" },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const user = useAppSelector((s) => s.auth.user);

  function handleSignOut() {
    dispatch(clearAuth());
    navigate("/login");
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-on-background">
      {/* ── Side Nav ──────────────────────────────────────────────────────── */}
      <aside className="group fixed left-0 top-0 z-50 flex h-full w-16 hover:w-64 flex-col items-center py-4 bg-surface-container-lowest border-r border-outline-variant/15 transition-all duration-300 overflow-hidden">
        {/* Logo */}
        <div className="mb-8 flex items-center px-4 w-full shrink-0">
          <div className="w-8 h-8 flex items-center justify-center bg-primary-container rounded shrink-0">
            <span className="text-lg leading-none">📊</span>
          </div>
          <div className="ml-4 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap overflow-hidden">
            <span className="font-black text-primary text-lg tracking-tight">Dash Build</span>
            <span className="block text-[10px] font-medium tracking-widest uppercase text-on-surface-variant/70">
              build dashboards that illuminate your data
            </span>
          </div>
        </div>

        {/* Nav links */}
        <nav className="flex flex-col gap-1 w-full px-2 flex-grow">
          {NAV_ITEMS.map(({ to, icon, label, iconFilled }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center h-10 w-full rounded text-sm transition-all duration-200 ease-in-out ` +
                (isActive
                  ? "text-primary bg-primary-container/20 border-r-2 border-primary"
                  : "text-on-surface-variant opacity-70 hover:bg-surface-bright/50 hover:text-on-surface hover:opacity-100")
              }
            >
              {({ isActive }) => (
                <>
                  <div className="w-12 flex justify-center shrink-0">
                    <span
                      className="material-symbols-outlined"
                      style={isActive && iconFilled ? { fontVariationSettings: "'FILL' 1" } : undefined}
                    >
                      {icon}
                    </span>
                  </div>
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap text-xs font-medium tracking-widest uppercase">
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Bottom: sign out + user */}
        <div className="mt-auto w-full px-2 border-t border-outline-variant/15 pt-4 space-y-1">
          <button
            onClick={handleSignOut}
            className="flex items-center h-10 w-full rounded text-on-surface-variant opacity-70 hover:bg-surface-bright/50 hover:text-on-surface hover:opacity-100 transition-all duration-200"
          >
            <div className="w-12 flex justify-center shrink-0">
              <span className="material-symbols-outlined">logout</span>
            </div>
            <span className="opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap text-xs font-medium tracking-widest uppercase">
              Sign Out
            </span>
          </button>

          {/* User avatar */}
          <div className="flex items-center h-10 px-2 gap-3">
            <div className="w-8 h-8 rounded-full bg-primary-container/40 ghost-border flex items-center justify-center text-[11px] font-bold text-primary shrink-0">
              {user?.email?.[0]?.toUpperCase() ?? "U"}
            </div>
            <div className="opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap overflow-hidden">
              <p className="text-xs font-medium text-on-surface truncate max-w-[140px]">{user?.email}</p>
              <p className="text-[10px] text-on-surface-variant capitalize">{user?.role?.replace("_", " ")}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* ── Top Header ────────────────────────────────────────────────────── */}
      <div className="flex flex-col flex-1 ml-16 overflow-hidden">
        <header className="flex justify-between items-center h-14 px-6 sticky top-0 z-40 bg-surface/80 backdrop-blur-md border-b border-outline-variant/15 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-lg">📊</span>
            <h1 className="font-bold text-on-surface tracking-tight text-sm">Dash Build</h1>
          </div>
          <div className="flex items-center gap-3">
            <button className="flex items-center gap-2 px-3 py-1.5 text-on-primary-container bg-primary-container text-xs font-medium rounded tracking-wide active:scale-95 transition-transform">
              <span className="material-symbols-outlined" style={{ fontSize: 14 }}>auto_awesome</span>
              AI Search
            </button>
            <div className="flex items-center gap-3 ml-2 border-l border-outline-variant/15 pl-3">
              <span className="material-symbols-outlined text-on-surface-variant hover:text-primary cursor-pointer transition-colors">notifications</span>
            </div>
          </div>
        </header>

        {/* ── Page content ────────────────────────────────────────────────── */}
        <main className="flex-1 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
