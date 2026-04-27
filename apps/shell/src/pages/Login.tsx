import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLoginMutation } from "../store/dashbuildApi";
import { setAuth } from "../store/authSlice";
import { useAppDispatch } from "../store/hooks";

export default function Login() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [login, { isLoading, isError }] = useLoginMutation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLocalError(null);
    try {
      const result = await login({ email, password }).unwrap();
      dispatch(
        setAuth({
          token: result.token,
          user: {
            id: result.user.id,
            email: result.user.email,
            role: result.user.role,
            app_id: result.user.app_id,
          },
        }),
      );
      navigate("/search");
    } catch {
      setLocalError("Invalid email or password. Please try again.");
    }
  }

  const errorMessage = isError || localError ? (localError ?? "Login failed. Please try again.") : null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      {/* Background glow */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_30%,_rgba(63,100,222,0.15)_0%,_transparent_60%)] pointer-events-none" />

      <div className="relative w-full max-w-sm animate-fade-in">
        {/* Card */}
        <div className="bg-surface-container-lowest ghost-border rounded-xl p-8">
          {/* Brand */}
          <div className="mb-8 text-center">
            <div className="w-14 h-14 mx-auto mb-4 flex items-center justify-center bg-primary-container/20 rounded-xl">
              <span className="text-3xl">👀</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-on-surface">DashBuild</h1>
            <p className="mt-1 text-sm text-on-surface-variant">Sign in to your workspace</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-on-surface-variant mb-1.5 uppercase tracking-widest">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-surface-container border-none ghost-border rounded px-4 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant/40 focus:outline-none focus:ring-1 ring-primary/40 transition-all"
                placeholder="you@dashbuild.internal"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-on-surface-variant mb-1.5 uppercase tracking-widest">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-surface-container border-none ghost-border rounded px-4 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant/40 focus:outline-none focus:ring-1 ring-primary/40 transition-all"
                placeholder="••••••••"
              />
            </div>

            {errorMessage && (
              <p className="rounded bg-error-container/20 border border-error/20 px-4 py-2.5 text-sm text-error">
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-primary-container text-on-primary-container rounded px-4 py-2.5 text-sm font-semibold tracking-wide hover:opacity-90 active:scale-95 transition-all disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading ? "Signing in…" : "Sign in"}
            </button>
          </form>

          {/* Dev hint */}
          <p className="mt-6 text-center text-[10px] text-on-surface-variant/40 font-mono">
            dev: *@dashbuild.internal / dashbuild123
          </p>
        </div>
      </div>
    </div>
  );
}
