/**
 * Typed fetch helpers for the DashBuild BFF.
 *
 * Token injection is set up lazily: call `configureApi` once after the Redux
 * store is created (see store/index.ts).
 */

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

type GetTokenFn = () => string | null;
let getToken: GetTokenFn = () => null;

/** Wire up the token getter (called from store/index.ts). */
export function configureApi(tokenGetter: GetTokenFn): void {
  getToken = tokenGetter;
}

// ─── Error type ──────────────────────────────────────────────────────────────

export class DashBuildApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(message);
    this.name = "DashBuildApiError";
  }
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

function authHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      // ignore parse error — keep body as null
    }
    throw new DashBuildApiError(
      `HTTP ${res.status}: ${res.statusText}`,
      res.status,
      body,
    );
  }
  return res.json() as Promise<T>;
}

// ─── Public API helpers ───────────────────────────────────────────────────────

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      ...authHeaders(),
      "Content-Type": "application/json",
    },
  });
  return handleResponse<T>(res);
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: {
      ...authHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "PATCH",
    headers: {
      ...authHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

export async function apiDelete(path: string): Promise<void> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      // ignore
    }
    throw new DashBuildApiError(
      `HTTP ${res.status}: ${res.statusText}`,
      res.status,
      body,
    );
  }
}
