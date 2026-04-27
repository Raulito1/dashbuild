
---

## Step 1 — Infra
```
You are building DashBuild, an internal analytics platform. Read CLAUDE.md first.

Task: set up local development infrastructure.

Create infra/docker-compose.yml with these services:
- postgres:16 on port 5432, database name "dashbuild", user "dashbuild", password "dashbuild"
- redis:7-alpine on port 6379
- dashbuild-api: builds from services/api, port 8000, depends on postgres + redis
- dashbuild-bff: builds from apps/bff, port 3001, depends on redis
All services share a network called "dashbuild-network".
Include volume mounts so postgres data persists across restarts.

Create infra/postgres/init.sql that creates all MVP tables:

apps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  table_whitelist text[] NOT NULL DEFAULT '{}',
  locked_filters jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz DEFAULT now()
)

users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  app_id uuid REFERENCES apps(id),
  role text NOT NULL,
  profile jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz DEFAULT now()
)

app_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid REFERENCES apps(id),
  role text NOT NULL,
  row_filters jsonb NOT NULL DEFAULT '[]',
  allowed_columns text[],
  can_build bool DEFAULT false,
  can_publish bool DEFAULT false,
  can_export bool DEFAULT false,
  can_nl_search bool DEFAULT false,
  UNIQUE(app_id, role)
)

charts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES users(id),
  app_id uuid REFERENCES apps(id),
  title text NOT NULL,
  config jsonb NOT NULL,
  visibility text NOT NULL DEFAULT 'private',
  created_at timestamptz DEFAULT now()
)

dashboards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES users(id),
  app_id uuid REFERENCES apps(id),
  name text NOT NULL,
  chart_ids uuid[] NOT NULL DEFAULT '{}',
  layout jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz DEFAULT now()
)

schema_registry (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid REFERENCES apps(id),
  table_name text NOT NULL,
  label text NOT NULL,
  columns jsonb NOT NULL DEFAULT '[]',
  synced_at timestamptz DEFAULT now(),
  UNIQUE(app_id, table_name)
)

Seed data — insert after table creation:
- One app: name="HR Portal", id is fixed uuid "11111111-1111-1111-1111-111111111111",
  table_whitelist='{FACT_HEADCOUNT,DIM_EMPLOYEE}'
- Four users, one per role, all belonging to the HR Portal app:
  platform_admin@dashbuild.internal, app_admin@dashbuild.internal,
  analyst@dashbuild.internal, viewer@dashbuild.internal
- Four app_roles rows for the HR Portal app — one per role with
  appropriate permissions:
  platform_admin: all booleans true, no row filters
  app_admin: all booleans true, no row filters
  analyst: can_build=true, can_export=true, can_nl_search=true
  viewer: all booleans false

Also create:
- infra/postgres/Dockerfile that copies init.sql into docker-entrypoint-initdb.d/
- A root Makefile with these targets:
  up: docker-compose -f infra/docker-compose.yml up -d
  down: docker-compose -f infra/docker-compose.yml down
  logs: docker-compose -f infra/docker-compose.yml logs -f
  reset: docker-compose -f infra/docker-compose.yml down -v && make up
  psql: docker exec -it dashbuild-postgres psql -U dashbuild -d dashbuild

After creating all files verify the compose file is valid YAML with no
syntax errors. Show me the final file tree of infra/.
```

---

## Step 2 — Snowflake connection + schema sync
```
You are building DashBuild. Read CLAUDE.md first. We are on Step 2.

Task: Snowflake connection pool and schema sync.

In services/api create the following:

1. app/db/snowflake.py
   - SnowflakePool class that manages a pool of connections using
     ThreadPoolExecutor(max_workers=10)
   - connect() reads credentials from env vars:
     SNOWFLAKE_ACCOUNT, SNOWFLAKE_USER, SNOWFLAKE_PASSWORD,
     SNOWFLAKE_WAREHOUSE, SNOWFLAKE_DATABASE, SNOWFLAKE_SCHEMA
   - async execute_query(sql: str, params: dict) -> list[dict]
     runs the query in the executor, returns list of row dicts
   - Singleton instance exported as snowflake_pool
   - Proper error handling — catch snowflake.connector.errors.DatabaseError
     and raise a clean HTTPException(500)

2. app/db/postgres.py
   - Async SQLAlchemy engine using asyncpg
   - Connection string from POSTGRES_URL env var
   - get_db() async generator for FastAPI Depends
   - Base declarative class

3. app/models/ — SQLAlchemy ORM models matching the tables from init.sql:
   app_model.py, user_model.py, chart_model.py, dashboard_model.py,
   schema_model.py, app_role_model.py

4. scripts/sync-snowflake.py
   Standalone script (not FastAPI) that:
   - Connects to Snowflake using the same credentials
   - Takes --app-id and --tables as CLI args (comma separated)
     e.g. python sync-snowflake.py --app-id=<uuid> --tables=FACT_HEADCOUNT,DIM_EMPLOYEE
   - For each table queries INFORMATION_SCHEMA.COLUMNS to get:
     column_name, data_type, is_nullable
   - Maps data_type to one of: date, number, string
   - Sets filterable=True for all non-numeric columns by default
   - Detects cardinality: runs COUNT(DISTINCT col) — if > 50 set "high",
     else "low" (skip this for columns with type=number)
   - Sets role="dimension" for string/date columns, role="measure" for number
   - Upserts into schema_registry table in Postgres
   - Prints a summary table of synced columns when done

5. services/api/requirements.txt with all needed packages pinned to
   compatible versions:
   fastapi, uvicorn[standard], snowflake-connector-python,
   sqlalchemy[asyncio], asyncpg, redis, pydantic, python-jose[cryptography],
   httpx, boto3, apscheduler, python-dotenv, alembic

6. services/api/Dockerfile:
   FROM python:3.12-slim
   Copies requirements.txt, runs pip install, copies app/
   CMD uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

7. services/api/app/main.py:
   Basic FastAPI app, include a /health endpoint that checks both
   Snowflake and Postgres connectivity and returns their status.

Show the complete file for each one. Do not truncate.
```

---

## Step 3 — RBAC system
```
You are building DashBuild. Read CLAUDE.md first. We are on Step 3.

Task: build the full RBAC system in services/api/app/rbac/

This is the most critical layer. Every protected route uses it.
The system assembles a FilterSet with 4 levels and validates
all user-supplied filters before they reach the SQL builder.

Create these files in full:

1. app/rbac/filter_set.py
   FilterSet dataclass:
   - app_filters: list[Filter]       # level 1 — locked, from apps.locked_filters
   - role_filters: list[Filter]      # level 2 — locked, from app_roles.row_filters
   - dashboard_filters: list[Filter] # level 3 — user supplied, validated
   - chart_filters: list[Filter]     # level 4 — user supplied, validated

   Filter dataclass:
   - column: str
   - op: Literal["=", "!=", "in", "not_in", "between", ">=", "<=", "like"]
   - value: Any
   - scope: Literal["app", "role", "dashboard", "chart"]

2. app/rbac/resolver.py
   - resolve_dynamic_values(filters: list[Filter], user_profile: dict) -> list[Filter]
   - Replaces $user.X tokens in filter values with actual values from
     user profile dict. e.g. value="$user.region" + profile={"region":"EMEA"}
     becomes value="EMEA"
   - Raises HTTPException(403) if a required profile key is missing

3. app/rbac/validator.py
   - validate_user_filters(
       user_filters: list[Filter],
       role: app_roles row,
       schema: schema_registry row
     ) -> list[Filter]
   - Checks each user-supplied filter:
     a) Column must exist in schema_registry for this table
     b) Column must be in role.allowed_columns (if allowed_columns is not null)
     c) Column must have filterable=true in schema
     d) Value must not exceed role row_filter bounds (if role has a
        row_filter on the same column, user value must be a subset)
   - Returns validated filters or raises HTTPException(403) with
     a clear message explaining which check failed

4. app/rbac/deps.py
   - get_current_user(token: str = Depends(oauth2_scheme)) -> UserContext
     Decodes JWT, loads user + role + app from Postgres, returns UserContext
   - get_filter_set(
       chart_config: ChartConfig,
       dashboard_filters: list[Filter] = [],
       chart_filters: list[Filter] = [],
       user: UserContext = Depends(get_current_user),
       db: AsyncSession = Depends(get_db)
     ) -> FilterSet
     Assembles all 4 levels:
     1. Loads app.locked_filters from Postgres → level 1
     2. Loads app_roles.row_filters, resolves $user.X → level 2
     3. Validates dashboard_filters against role + schema → level 3
     4. Validates chart_filters against role + schema → level 4
     Returns complete FilterSet

   - UserContext dataclass: user_id, email, role, app_id, profile,
     can_build, can_publish, can_export, can_nl_search

5. app/rbac/__init__.py exports: FilterSet, Filter, UserContext,
   get_current_user, get_filter_set

6. tests/rbac/test_deps.py
   Unit tests covering:
   - Valid JWT returns correct UserContext
   - Expired JWT raises 401
   - User from wrong app raises 403
   - Dynamic $user.region resolved correctly
   - User filter on disallowed column raises 403
   - User filter value outside role bounds raises 403
   - All 4 filter levels assembled in correct order
   Use pytest + pytest-asyncio. Mock Postgres with AsyncMock.

Show every file in full. Do not truncate any file.
```

---

## Step 4 — SQL builder
```
You are building DashBuild. Read CLAUDE.md first. We are on Step 4.

Task: build the ChartConfig → SQL builder in services/api/app/sql/

This converts a validated ChartConfig + FilterSet into safe parameterized
Snowflake SQL using CTEs. Never use f-strings for SQL values.
All user-supplied values go through query parameters.

ChartConfig shape (define as Pydantic model in app/schemas/chart_config.py):
{
  "table": "FACT_HEADCOUNT",
  "dimensions": ["HIRE_DATE", "REGION"],
  "measures": [{"column": "HEADCOUNT", "agg": "SUM"}],
  "filters": [],
  "chart_type": "bar",
  "order_by": "HIRE_DATE",
  "order_dir": "ASC",
  "limit": 500
}

Create these files:

1. app/schemas/chart_config.py
   Pydantic v2 models:
   - AggregatedMeasure: column, agg (Literal SUM/AVG/COUNT/MIN/MAX)
   - ChartConfig: table, dimensions, measures, chart_type, order_by,
     order_dir, limit (max 5000)
   - ChartRequest: config: ChartConfig, dashboard_filters, chart_filters

2. app/sql/builder.py
   build_query(config: ChartConfig, filter_set: FilterSet) -> tuple[str, dict]
   Returns (sql_string, params_dict) ready for Snowflake execution.

   Structure:
   WITH
     -- CTE 1: apply all locked filters (levels 1+2) as base
     base AS (
       SELECT <dimensions + measure columns>
       FROM <table>
       WHERE <level1 filters> AND <level2 filters>
     ),
     -- CTE 2: apply user filters (levels 3+4)
     filtered AS (
       SELECT * FROM base
       WHERE <level3 filters> AND <level4 filters>
     ),
     -- CTE 3: aggregate
     aggregated AS (
       SELECT <dimensions>, <AGG(measure) AS measure_label>
       FROM filtered
       GROUP BY <dimensions>
     )
   SELECT * FROM aggregated
   ORDER BY <order_by> <order_dir>
   LIMIT <limit>

   Rules:
   - All filter values become %(param_name)s placeholders
   - param names are auto-generated: f"p_{col}_{index}"
   - "in" / "not_in" operators expand to %(p_col_0)s, %(p_col_1)s...
   - "between" becomes %(p_col_low)s AND %(p_col_high)s
   - Column names are validated against schema_registry before inclusion
     raise HTTPException(400) if unknown column referenced
   - Never interpolate table name directly — validate it against
     app.table_whitelist first, raise HTTPException(403) if not in list

3. app/sql/validator.py
   validate_config(config: ChartConfig, app: App, schema: SchemaRegistry)
   - Table in app.table_whitelist
   - All dimension/measure columns exist in schema_registry
   - Measure columns have role="measure" in schema
   - Dimension columns have role="dimension" in schema
   - limit <= 5000
   Raises HTTPException(400) with specific message per failure.

4. app/routers/charts.py
   POST /api/charts/execute
   - Depends(get_current_user), Depends(get_filter_set)
   - Calls validate_config → build_query → snowflake_pool.execute_query
   - Returns { columns: [...], rows: [...], meta: { chart_type, title } }

   GET /api/charts/{chart_id}
   GET /api/charts (list for current user's app)
   POST /api/charts (save a chart)
   PATCH /api/charts/{chart_id}
   DELETE /api/charts/{chart_id}

5. tests/sql/test_builder.py
   Unit tests:
   - Simple bar chart config produces correct CTE structure
   - All 4 filter levels appear in correct CTE
   - "in" operator expands correctly to multiple params
   - "between" operator produces correct bounds params
   - Unknown column raises 400
   - Table not in whitelist raises 403
   - Limit > 5000 raises 400
   - No SQL injection possible via filter values (parametrized check)

Show every file in full. Do not truncate.
```

---

## Step 5 — Node BFF
```
You are building DashBuild. Read CLAUDE.md first. We are on Step 5.

Task: build the Node Express BFF in apps/bff/

This layer handles auth, proxies to FastAPI, caches results in Redis,
and contains the AI bridge for NL search.

Create these files:

1. apps/bff/src/index.ts — Express app entry point
   Registers all middleware and routes, starts on PORT env var (default 3001)

2. apps/bff/src/middleware/auth.ts
   - validateJWT middleware
   - Reads Authorization: Bearer <token> header
   - Verifies signature using JWT_SECRET env var
   - Attaches { userId, email, role, appId } to req.user
   - Returns 401 with clear message if missing/invalid/expired
   - Skips validation for /health route

3. apps/bff/src/lib/redis.ts
   - ioredis client singleton
   - connect() reads REDIS_URL env var
   - Typed helper: getCache<T>(key): Promise<T | null>
   - setCache<T>(key, value, ttlSeconds): Promise<void>
   - deleteCache(key): Promise<void>
   - generateQueryKey(config: ChartConfig, userId: string): string
     uses crypto.createHash("sha256") on JSON.stringify({config, userId})

4. apps/bff/src/routes/proxy.ts
   POST /api/charts/execute
   - Auth required
   - Check Redis cache first using generateQueryKey
   - Cache hit: return immediately with { data: cached, cached: true }
   - Cache miss: forward to DASHBUILD_API_URL/api/charts/execute
     with user context headers: X-User-Id, X-User-Role, X-App-Id
   - Cache the result with TTL from QUERY_CACHE_TTL_SECONDS env var (default 300)
   - Forward all other /api/* routes to FastAPI without caching

5. apps/bff/src/routes/ai.ts
   POST /api/nl-search
   - Auth required
   - Body: { query: string, tableHint?: string }
   - Check Redis cache: hash(query + appId) with 1hr TTL
   - Build prompt:
     System: "You are a data query assistant for an internal analytics platform.
     Return ONLY a valid JSON ChartConfig object. No explanation, no markdown,
     no code blocks. Just the raw JSON."
     User prompt includes:
     - The natural language query
     - Available tables for this app (from schema registry)
     - Columns for each table with their roles and types
     - ChartConfig schema definition
   - Call Anthropic API claude-sonnet-4-6 with max_tokens=1000
   - Parse response, validate it matches ChartConfig schema with Zod
   - Validate that referenced table is in user's app whitelist
   - Cache and return ChartConfig or 400 if parse fails

6. apps/bff/src/routes/schema.ts
   GET /api/schema/tables — returns tables for user's app
   GET /api/schema/tables/:tableName/columns — returns filterable columns

7. apps/bff/src/routes/health.ts
   GET /health — returns { status: ok, redis: ok/error, api: ok/error }
   checks Redis ping and FastAPI /health

8. apps/bff/src/lib/errors.ts
   DashBuildError class extending Error with statusCode
   Express error handler middleware

9. apps/bff/tsconfig.json, apps/bff/package.json with all deps,
   apps/bff/Dockerfile

Use strict TypeScript throughout.
All request bodies validated with Zod before processing.
No any types — use @dashbuild/shared types for ChartConfig and Filter.

Show every file in full. Do not truncate.
```

---

## Step 6 — Chart builder UI
```
You are building DashBuild. Read CLAUDE.md first. We are on Step 6.

Task: build the chart builder page and chart rendering in apps/web/

This is the core user-facing feature. User picks a table, drags columns
to axes, picks chart type, runs query, sees chart, saves it.

Create these files:

1. apps/web/src/lib/api.ts
   Typed API client using fetch:
   - Base URL from VITE_API_BASE_URL env var
   - Attaches Authorization header from auth store automatically
   - apiGet<T>, apiPost<T>, apiPatch<T>, apiDelete<T> helpers
   - Throws typed PeekrApiError on non-2xx responses

2. apps/web/src/store/authSlice.ts
   RTK slice: { user, token, isAuthenticated }
   Actions: setAuth, clearAuth
   Persisted to localStorage

3. apps/web/src/store/schemaSlice.ts
   RTK slice: { tables, columnsByTable, loading }
   Thunk: fetchSchema() — calls GET /api/schema/tables

4. apps/web/src/store/filterSlice.ts
   RTK slice:
   - dashboardFilters: Filter[]  (global, affects all charts)
   - chartFilters: Record<chartId, Filter[]>  (per chart)
   Actions: setDashboardFilter, setChartFilter, clearChartFilter, clearAll

5. apps/web/src/hooks/useChartData.ts
   Custom hook:
   - Takes ChartConfig + chartId
   - Merges dashboardFilters + chartFilters[chartId] from store
   - Calls POST /api/charts/execute via RTK Query
   - Returns { data, columns, isLoading, isError, isCached }

6. apps/web/src/components/ChartCard.tsx
   Renders a single chart using echarts-for-react.
   Supports chart_type: bar, line, pie, table (use plain HTML table for table type).
   Props: config, data, columns, isLoading, title
   Shows a skeleton loader while isLoading.
   Error state shows a clear message with a retry button.

7. apps/web/src/components/FilterBar.tsx
   Global dashboard filter bar.
   Reads filterable columns for current table from schema store.
   Renders:
   - Date columns → date range picker (two date inputs)
   - Low cardinality string → multi-select dropdown
     (fetches distinct values from GET /api/schema/tables/:table/distinct/:col)
   - High cardinality string → search input with 300ms debounce
   On change dispatches setDashboardFilter to store.

8. apps/web/src/pages/ChartBuilder.tsx
   Full chart builder page:
   Left panel:
   - Table selector dropdown (from schema store)
   - On table select: show two column lists — Dimensions and Measures
   - Each column is draggable (use @dnd-kit/core)
   Center panel:
   - Drop zones: X Axis, Y Axis, Group By (optional)
   - Chart type selector: bar / line / pie / table (icon buttons)
   - Run button — disabled if X + Y not filled
   - Chart renders below using ChartCard
   Right panel:
   - Chart filters (add filter button, shows FilterBar scoped to this chart)
   - NL search bar (textarea + search button)
     On submit: POST /api/nl-search, result pre-fills the builder
   Bottom:
   - Save chart form: title input + visibility select (private/team/org)
     Save button calls POST /api/charts

9. apps/web/src/pages/Login.tsx
   Simple email + password form.
   POST /api/auth/login → receives JWT → dispatches setAuth.
   Redirects to /dashboard on success.

10. apps/web/src/routes/index.tsx
    React Router v6 setup:
    / → redirect to /dashboard
    /login → Login page (public)
    /dashboard → Dashboard page (protected)
    /builder → ChartBuilder page (protected, analyst+ only)
    /builder/:chartId → Edit existing chart
    /admin → Admin page (protected, app_admin+ only)
    RoleGuard component wraps protected routes, redirects to /login if
    no token, redirects to /dashboard if insufficient role.

11. apps/web/src/main.tsx and apps/web/src/App.tsx wiring everything together.

Use Tailwind CSS utility classes for all styling.
No custom CSS files — Tailwind only.
All components fully typed with TypeScript.
No any types.

Show every file in full. Do not truncate.
```

---

## Step 7 — Dashboard + filters
```
You are building DashBuild. Read CLAUDE.md first. We are on Step 7.

Task: build the dashboard page with pinned charts and global filters.

Create these files:

1. apps/web/src/store/dashboardSlice.ts
   RTK slice:
   { dashboards, activeDashboard, layout, loading }
   Thunks:
   - fetchDashboards() — GET /api/dashboards
   - saveDashboard(name, chartIds) — POST /api/dashboards
   - updateLayout(dashboardId, layout) — PATCH /api/dashboards/:id
   - pinChart(dashboardId, chartId) — adds chartId to dashboard
   - unpinChart(dashboardId, chartId) — removes chartId

2. apps/web/src/pages/Dashboard.tsx
   Main dashboard page:
   - Top bar: dashboard name · dashboard selector dropdown ·
     "New dashboard" button · "Add chart" button (opens chart picker modal)
   - Global FilterBar component below top bar
     (applies to all charts on this dashboard)
   - react-grid-layout grid of ChartCard components
     Each card: title · chart render · "Edit" link → /builder/:chartId ·
     "Unpin" button · per-chart filter toggle button
   - Per-chart filter panel: slides open below the card when toggled,
     shows FilterBar scoped to that chart's table
   - Layout changes auto-saved with 1s debounce via updateLayout thunk
   - Empty state: friendly message with a "Build your first chart" button

3. apps/web/src/components/DashboardGrid.tsx
   Wraps react-grid-layout.
   Props: charts, layout, onLayoutChange, onUnpin
   Each item in the grid is a ChartCard.
   Responsive: 12 column grid, default chart size 4 cols x 3 rows.
   Drag handle on the card title bar only (not the whole card).

4. apps/web/src/components/ChartPickerModal.tsx
   Modal to add an existing saved chart to the dashboard.
   Shows a searchable list of the user's saved charts + team charts.
   Each row: chart title · table name · chart type · created date · Add button.
   Search filters client-side by title.
   Close on outside click or Escape key.

5. apps/web/src/components/RoleGuard.tsx
   HOC + wrapper component:
   - Takes requiredRole: "analyst" | "app_admin" | "platform_admin"
   - Reads current role from auth store
   - Role hierarchy: viewer < analyst < app_admin < platform_admin
   - If user role rank < required rank: render fallback prop or null
   - Used to hide "Build chart" button from viewers etc.

6. apps/api/app/routers/dashboards.py
   GET /api/dashboards — list dashboards for user's app
   POST /api/dashboards — create dashboard
   GET /api/dashboards/:id — get with chart configs expanded
   PATCH /api/dashboards/:id — update name or layout
   DELETE /api/dashboards/:id — only owner or app_admin can delete
   POST /api/dashboards/:id/pin — add chartId to chart_ids array
   DELETE /api/dashboards/:id/pin/:chartId — remove from chart_ids
   All routes require get_current_user Depends.
   RBAC: viewer can read, analyst can create/own, app_admin can manage all.

Show every file in full. Do not truncate.
```

---

## Step 8 — AI bridge + @dashbuild/embed SDK
```
You are building DashBuild. Read CLAUDE.md first. We are on Step 8.

Task: wire the AI bridge fully and build the @dashbuild/embed SDK.
This step has two parts — complete both.

PART A — AI bridge (apps/bff/src/services/aibridge.ts already stubbed)

Flesh out the full implementation:

1. apps/bff/src/services/aibridge.ts
   buildSchemaContext(appId: string, tables: string[]): Promise<string>
   - Loads schema_registry rows for this app from FastAPI
   - Formats them into a compact string for the prompt:
     TABLE: FACT_HEADCOUNT
     COLUMNS:
       HIRE_DATE (date, dimension, filterable)
       REGION (string, dimension, filterable, cardinality: low)
       HEADCOUNT (number, measure, agg: SUM)
   - Keeps context under 2000 tokens — if schema is large, include
     only the top 5 most recently used tables (track in Redis counter)

   buildPrompt(query: string, schemaContext: string): Message[]
   - System message: strict instruction to return only raw JSON ChartConfig,
     no markdown, no explanation, no code fences
   - Include the ChartConfig TypeScript interface as part of the system message
     so the model knows the exact shape to return
   - User message: the natural language query + schema context

   parseChartConfig(response: string): ChartConfig
   - Strip any accidental markdown fences
   - JSON.parse
   - Validate with Zod ChartConfig schema
   - Throw DashBuildError(400, "Could not parse chart config") on failure

2. Update apps/bff/src/routes/ai.ts to use the full aibridge implementation.
   Add a POST /api/nl-search/feedback endpoint:
   Body: { query, chartConfig, accepted: boolean }
   Stores feedback in Redis list "nl_feedback" for future fine-tuning review.
   No auth required — just log it.

PART B — @dashbuild/embed SDK

Create the full embed package in packages/embed/src/:

1. packages/embed/src/context/DashBuildContext.tsx
   React context:
   interface PeekrConfig {
     baseUrl: string
     getToken: () => string | Promise<string>
     theme?: "light" | "dark"
   }
   DashBuildProvider: wraps children, makes config available via useDashBuild() hook.
   useDashBuild(): PeekrConfig — throws if used outside provider.

2. packages/embed/src/hooks/useDashBuildData.ts
   Generic data hook:
   useDashBuildData(chartId: string, filters?: Filter[]): {
     data: Row[] | null
     columns: Column[]
     isLoading: boolean
     isError: boolean
     error: string | null
     refetch: () => void
   }
   - Calls baseUrl/api/charts/execute with token from getToken()
   - Handles token refresh (calls getToken() again on 401)
   - Merges passed filters into request

3. packages/embed/src/components/DashBuildChart.tsx
   Props:
   - chartId: string
   - filters?: Filter[]
   - height?: number (default 300)
   - onPointClick?: (point: DataPoint) => void
   - className?: string
   Uses useDashBuildData internally.
   Renders echarts-for-react with the chart type from config.
   Skeleton loader while loading.
   Error boundary with retry button.

4. packages/embed/src/components/DashBuildDashboard.tsx
   Props:
   - dashboardId: string
   - globalFilters?: Filter[]
   - className?: string
   Fetches dashboard config from baseUrl/api/dashboards/:id
   Renders a responsive CSS grid of DashBuildChart components.
   Passes globalFilters down to each chart.

5. packages/embed/src/index.ts
   Exports: DashBuildProvider, DashBuildChart, DashBuildDashboard, useDashBuild, useDashBuildData
   Also re-exports Filter and ChartConfig types from @dashbuild/shared.

6. packages/embed/package.json
   name: "@dashbuild/embed"
   peerDependencies: react ^19, react-dom ^19
   dependencies: echarts-for-react, echarts
   devDependencies: typescript, vite, @vitejs/plugin-react
   exports: { ".": "./dist/index.js" }
   scripts: build (vite build --lib), dev (vite build --watch)

7. packages/embed/vite.config.ts
   Library mode build outputting ESM + CJS.
   Externalize react, react-dom, echarts.

8. packages/embed/README.md
   Quick start example:
   Installation, DashBuildProvider setup, DashBuildChart usage, useDashBuildData usage.
   Include the 👀 emoji prominently.

Also update packages/shared/src/index.ts to export:
- ChartConfig interface
- Filter interface
- FilterScope type
- ChartType type
- UserRole type
- Column interface
- Row type

Show every file in full. Do not truncate.