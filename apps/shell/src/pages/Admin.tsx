import { Link } from "react-router-dom";
import { useAppSelector } from "../store/hooks";

export default function Admin() {
  const user = useAppSelector((s) => s.auth.user);

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-4">
        <div className="flex items-center gap-2">
          <span className="text-xl">👀</span>
          <h1 className="text-lg font-semibold text-gray-900">Admin</h1>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/dashboard" className="text-sm text-indigo-600 hover:underline">
            ← Dashboard
          </Link>
          <span className="text-sm text-gray-500">{user?.email}</span>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-3xl">
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-gray-900">
              Administration
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Manage users, roles, and app settings.
            </p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-gray-100 bg-gray-50 p-4">
                <h3 className="text-sm font-medium text-gray-700">Role</h3>
                <p className="mt-1 text-xs text-gray-500 capitalize">
                  {user?.role?.replace("_", " ") ?? "—"}
                </p>
              </div>
              <div className="rounded-lg border border-gray-100 bg-gray-50 p-4">
                <h3 className="text-sm font-medium text-gray-700">App ID</h3>
                <p className="mt-1 font-mono text-xs text-gray-500">
                  {user?.app_id ?? "—"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
