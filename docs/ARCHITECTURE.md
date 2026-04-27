# DashBuild — Architecture Reference

## What DashBuild Is

A self-service BI and analytics platform. DashBuild is the **Shell host** — the canonical integration point other teams embed their Liveboards into. It owns auth, RBAC, the semantic data layer (Cube.dev), and the shared embed SDK. External teams bring their dashboards; DashBuild provides the data, context, and chrome.

---

## Current State (as of Step 8)

### Apps (Module Federation)

| App | Port | Role | MF Type | Exposes |
|-----|------|------|---------|---------|
| `apps/shell` | 5173 | Host / shell chrome | Host | — |
| `apps/studio` | 5174 | Chart builder (analyst+) | Remote | `./ChartBuilder` |
| `apps/pulse` | 5175 | Dashboard viewer | Remote | `./Dashboard` |
| `apps/ai` | 5176 | NL search / AI | Remote | `./Search` |
| `apps/bff` | 3001 | Node BFF (auth, cache, AI) | — | — |

### Services

| Service | Stack | Role |
|---------|-------|------|
| `services/api` | FastAPI 3.12 | RBAC, SQL builder, Snowflake queries |
| Postgres | v16 | Users, apps, charts, dashboards, schema registry |
| Redis | v7 | Query cache (5 min TTL), NL cache (1 hr), feedback queue |
| Snowflake | — | Primary data warehouse |

### Data Flow (current)

```
UI → BFF (/api/charts/execute)
  └─ Redis cache check
     └─ FastAPI /api/charts/execute
          ├─ JWT → UserContext (RBAC)
          ├─ validate_config() — table whitelist, columns, agg funcs
          ├─ 4-level FilterSet (app → role → dashboard → chart)
          ├─ build_query() → CTE SQL + parameterized bindings
          └─ SnowflakePool.execute_query() (ThreadPoolExecutor)
```

### Key Contracts

- **ChartConfig** — JSON contract between all layers (`packages/shared`)
- **FilterSet** — 4-level filter chain, enforced in FastAPI
- **ExecuteResponse** — `{ columns: ColumnDescriptor[], rows: unknown[][], meta }`
- **@dashbuild/embed** — external SDK: `DashBuildProvider`, `DashBuildChart`, `DashBuildDashboard`, `useDashBuildData()`

---

## Target State

### What Changes

1. **Cube.dev replaces direct Snowflake SQL** — semantic layer between the app and all data sources
2. **Multi-source connections** — Cube supports Snowflake, Postgres, BigQuery, Redshift, etc.
3. **Dynamic Liveboard registry** — external teams register their MFE remotes at runtime; shell discovers and loads them without a redeploy
4. **Integration standards** — `LiveboardManifest` contract every remote must satisfy

---

## Cube.dev Integration

### Why Cube

| Need | How Cube solves it |
|------|--------------------|
| Multi-DB sources | Single config, multiple datasource blocks |
| Pre-aggregations | Cube-managed rollups — queries run fast without custom caching |
| Semantic consistency | Data models define metric/dimension meaning once, all apps share it |
| Row-level security | Cube security context maps directly to DashBuild's FilterSet |
| REST + GraphQL APIs | BFF calls Cube REST; no raw SQL generation needed |

### New Service: `services/cube`

```
services/cube/
  cube.js                  # Cube config (datasources, jwt, cors)
  schema/                  # Cube data models
    Orders.js
    Revenue.js
    Users.js
    ...                    # one file per semantic entity
  docker-compose addition: cubejs service on port 4000
```

### Cube Config Outline (`services/cube/cube.js`)

```js
module.exports = {
  dbType: ({ securityContext }) => securityContext.dbType ?? 'snowflake',
  driverFactory: ({ securityContext }) => { /* per-app datasource resolution */ },
  contextToAppId: ({ securityContext }) => `DASHBUILD_${securityContext.appId}`,
  scheduledRefreshContexts: async () => [/* app contexts for pre-agg refresh */],
  queryRewrite: (query, { securityContext }) => {
    // maps DashBuild FilterSet → Cube row-level security filters
  },
};
```

### How FastAPI Changes

`services/api/app/sql/builder.py` is replaced by `services/api/app/cube/client.py`:

```python
# Translates ChartConfig → Cube REST Load API request
# POST http://cube:4000/cubejs-api/v1/load
# { query: { measures, dimensions, filters, timeDimensions, limit, order } }
```

The 4-level FilterSet still assembles in FastAPI and is injected into the Cube security context via the JWT, which Cube's `queryRewrite` applies as row-level filters. **RBAC and filter enforcement never move to the UI.**

### ChartConfig → Cube Query Mapping

| ChartConfig field | Cube field |
|-------------------|------------|
| `table` | Cube cube name (e.g. `Orders`) |
| `dimensions[]` | `query.dimensions` (e.g. `Orders.category`) |
| `measures[{col, agg}]` | `query.measures` (e.g. `Orders.revenue_sum`) |
| `filters[]` | `query.filters` |
| `order_by / order_dir` | `query.order` |
| `limit` | `query.limit` |

### Multi-Source Support

```js
// cube.js datasources block
datasources: {
  snowflake_prod: {
    type: 'snowflake',
    account: process.env.SNOWFLAKE_ACCOUNT,
    ...
  },
  postgres_ops: {
    type: 'postgres',
    host: process.env.PG_OPS_HOST,
    ...
  },
  bigquery_marketing: {
    type: 'bigquery',
    projectId: process.env.BQ_PROJECT,
    ...
  },
}
```

Each `App` record in Postgres can store a `datasource_key` that maps to a Cube datasource. The BFF passes this in the security context so Cube routes queries to the right source.

---

## Dynamic Liveboard Registry

### The Problem with Static Remotes

Currently, `apps/shell/vite.config.ts` hardcodes remote URLs:

```ts
remotes: {
  dashbuild_studio: { entry: 'http://localhost:5174/remoteEntry.js' },
  ...
}
```

A new team integrating their Liveboard today requires a DashBuild redeploy.

### Target: Runtime Remote Discovery

```
Shell boots
  └─ GET /api/apps (FastAPI)
       └─ Returns list of RegisteredApp[]
            └─ Shell dynamically imports each remote via
               import(/* @vite-ignore */ `${remoteEntry}`)
```

### `RegisteredApp` Schema (new Postgres table)

```sql
CREATE TABLE registered_apps (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id      UUID REFERENCES apps(id),
  remote_name TEXT NOT NULL UNIQUE,   -- e.g. "acme_sales"
  remote_url  TEXT NOT NULL,          -- e.g. "https://sales.acme.internal/remoteEntry.js"
  route_path  TEXT NOT NULL,          -- e.g. "/sales"
  label       TEXT NOT NULL,          -- sidebar label
  icon        TEXT,                   -- lucide icon name
  min_role    TEXT DEFAULT 'viewer',
  enabled     BOOLEAN DEFAULT true,
  created_at  TIMESTAMPTZ DEFAULT now()
);
```

### `LiveboardManifest` — Integration Contract

Every team's MFE **must** expose a `./manifest` module conforming to this type (from `@dashbuild/shared`):

```ts
export interface LiveboardManifest {
  name: string;          // matches remote_name in registry
  version: string;       // semver
  routes: {
    path: string;        // relative, e.g. "/overview"
    component: string;   // exposed module name, e.g. "./Overview"
    label: string;
    minRole: UserRole;
  }[];
  sharedDependencies: string[];  // must declare what they expect as singletons
}
```

### Shell Dynamic Loader

```ts
// apps/shell/src/lib/remoteLoader.ts
export async function loadRemote(app: RegisteredApp) {
  const container = await import(/* @vite-ignore */ app.remote_url);
  await container.init(__webpack_share_scopes__.default);
  return container;
}
```

Shell renders sidebar nav and routes from the registry response — no config file changes needed to add a new team.

---

## Integration Standards for External Teams

To add a Liveboard to DashBuild, an external team must:

### 1. Use `@dashbuild/embed` SDK

```tsx
import { DashBuildProvider, DashBuildChart } from '@dashbuild/embed';

export default function SalesDashboard() {
  return (
    <DashBuildProvider baseUrl={window.__DASHBUILD_API__} getToken={() => window.__DASHBUILD_TOKEN__}>
      <DashBuildChart chartId="uuid-of-published-chart" />
    </DashBuildProvider>
  );
}
```

The shell injects `__DASHBUILD_API__` and `__DASHBUILD_TOKEN__` into the window before loading remotes.

### 2. Expose `./manifest`

```ts
// src/manifest.ts — must be exposed in vite.config
export const manifest: LiveboardManifest = {
  name: 'acme_sales',
  version: '1.0.0',
  routes: [
    { path: '/overview', component: './Overview', label: 'Sales Overview', minRole: 'viewer' },
    { path: '/pipeline', component: './Pipeline', label: 'Pipeline', minRole: 'analyst' },
  ],
  sharedDependencies: ['react', 'react-dom', 'react-router-dom', '@reduxjs/toolkit', 'react-redux'],
};
```

### 3. Vite Config Requirements

```ts
federation({
  filename: 'remoteEntry.js',
  exposes: {
    './manifest': './src/manifest.ts',
    './Overview': './src/pages/Overview.tsx',
    // ... each route's component
  },
  shared: {
    react: { singleton: true },
    'react-dom': { singleton: true },
    // must match shell's shared list exactly
  },
})
```

### 4. Register via API or Admin UI

```bash
POST /api/apps/register
{
  "remote_name": "acme_sales",
  "remote_url": "https://sales.acme.internal/remoteEntry.js",
  "route_path": "/sales",
  "label": "Sales",
  "icon": "bar-chart-2",
  "min_role": "viewer"
}
```

---

## Updated Full Stack

```
Browser
  └─ apps/shell (5173) — MF Host, auth, nav, global store
       ├─ apps/studio (5174)  — chart builder [built-in remote]
       ├─ apps/pulse  (5175)  — dashboard viewer [built-in remote]
       ├─ apps/ai     (5176)  — NL search [built-in remote]
       └─ [external] acme_sales, team_ops, ...  [dynamic remotes]

  └─ apps/bff (3001) — BFF: auth proxy, Redis cache, AI bridge
       ├─ /api/nl-search       → Anthropic Claude → ChartConfig
       ├─ /api/charts/execute  → Redis → FastAPI → Cube REST
       ├─ /api/apps            → FastAPI app registry
       └─ /api/*               → FastAPI proxy

  └─ services/api (8000) — FastAPI: RBAC, Cube client, schema sync
       ├─ RBAC (JWT → UserContext → FilterSet)
       ├─ ChartConfig → Cube query translator
       ├─ App / Dashboard / Chart CRUD
       └─ Schema registry (synced from Cube introspection)

  └─ services/cube (4000) — Cube.dev: semantic layer
       ├─ Data models (schema/*.js)
       ├─ Pre-aggregations
       ├─ Row-level security (queryRewrite ← FilterSet from JWT)
       └─ Datasources: Snowflake (primary), Postgres, BigQuery, ...

  └─ Postgres (5432) — App registry, users, charts, dashboards, schema registry
  └─ Redis    (6379) — Query cache, NL cache, feedback queue, table usage
  └─ S3               — Export storage (CSV, PNG chart exports)
```

---

## RBAC — Unchanged Guarantees

Cube.dev does **not** replace RBAC enforcement. FastAPI still:
- Validates the JWT → UserContext
- Assembles the 4-level FilterSet
- Injects filters into the Cube security context JWT before forwarding to Cube
- Validates the ChartConfig against the table whitelist and allowed columns

Cube enforces the filters in `queryRewrite`. Neither the UI nor the BFF can bypass them.

---

## Migration Path (SQL Builder → Cube)

| Step | What |
|------|------|
| 1 | Add `services/cube` Docker service; define Snowflake schema files |
| 2 | Add `services/api/app/cube/client.py` — Cube REST API wrapper |
| 3 | Wire `ChartConfig → Cube query` translator alongside existing SQL builder |
| 4 | Feature-flag at the App level: `use_cube: bool` |
| 5 | Migrate built-in apps to Cube one at a time; validate parity |
| 6 | Remove SQL builder once all apps are on Cube |
| 7 | Add second datasource (Postgres ops); test cross-source routing |

---

## Packages

| Package | Purpose |
|---------|---------|
| `@dashbuild/shared` | Types: `ChartConfig`, `FilterSet`, `ExecuteResponse`, `LiveboardManifest`, `RegisteredApp` |
| `@dashbuild/embed` | SDK for external teams: `DashBuildProvider`, `DashBuildChart`, `DashBuildDashboard`, `useDashBuildData` |

---

## Environment Variables (target)

```env
# Existing
SNOWFLAKE_ACCOUNT, SNOWFLAKE_USER, SNOWFLAKE_PASSWORD, SNOWFLAKE_WAREHOUSE, SNOWFLAKE_DB, SNOWFLAKE_SCHEMA
ANTHROPIC_API_KEY
JWT_SECRET
CORS_ORIGINS
QUERY_CACHE_TTL_SECONDS

# New — Cube
CUBEJS_API_SECRET          # shared with FastAPI for JWT signing to Cube
CUBEJS_URL=http://cube:4000
CUBEJS_DB_TYPE=snowflake   # default datasource type

# New — multi-source (optional per deployment)
PG_OPS_HOST, PG_OPS_DB, PG_OPS_USER, PG_OPS_PASSWORD
BQ_PROJECT, BQ_KEY_FILE
```
