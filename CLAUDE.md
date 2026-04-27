# 👀 DashBuild — Claude Code context

## What this is
Self-service BI and analytics platform replacing ThoughtSpot.
DashBuild is the **Shell host** — the canonical integration point other teams embed Liveboards into.
React 19 + Vite (Module Federation) · Node Express BFF · FastAPI backend · Cube.dev · Snowflake (+ multi-source) · Postgres · Redis · S3.

Full architecture: see `docs/ARCHITECTURE.md`

## Repo structure
- apps/shell       — MF Host: auth, nav, global store, dynamic remote loader (port 5173)
- apps/studio      — MF Remote: chart builder, analyst+ (port 5174)
- apps/pulse       — MF Remote: dashboard viewer (port 5175)
- apps/ai          — MF Remote: NL search / AI bridge (port 5176)
- apps/bff         — Node Express BFF (auth, Redis cache, AI bridge) (port 3001)
- services/api     — FastAPI Python 3.12 (RBAC, Cube client, app registry)
- services/cube    — Cube.dev semantic layer (port 4000) [target]
- packages/embed   — @dashbuild/embed React SDK (external teams use this)
- packages/shared  — @dashbuild/shared TS types (ChartConfig, FilterSet, LiveboardManifest)
- infra/           — docker-compose, postgres init
- scripts/         — onboarding + sync utilities
- docs/            — ARCHITECTURE.md, integration guides

## Key concepts
- ChartConfig        — JSON contract between all layers
- LiveboardManifest  — contract every external MFE remote must expose as `./manifest`
- Schema registry    — Postgres table storing Snowflake/Cube column metadata
- FilterSet          — 4-level filter chain (app → role → dashboard → chart)
- RBAC               — enforced in FastAPI via Depends(), never in the UI
- Dynamic registry   — `registered_apps` Postgres table; shell discovers remotes at runtime

## Module Federation
- Shell is the host. Static built-in remotes: studio (5174), pulse (5175), ai (5176)
- External teams register via `POST /api/apps/register` — no shell redeploy needed
- Shell fetches `GET /api/apps` at boot, dynamically imports remotes
- All remotes must expose `./manifest` (LiveboardManifest) and declare shared singletons
- `/new-liveboard` slash command scaffolds integration for new teams

## Cube.dev (semantic layer — target)
- Sits between FastAPI and all data sources (Snowflake primary, + Postgres, BigQuery, etc.)
- FastAPI translates ChartConfig → Cube REST Load API query
- FilterSet injected into Cube security context JWT → queryRewrite enforces row-level security
- Pre-aggregations replace custom Redis query cache for heavy queries
- `services/cube/schema/*.js` defines semantic data models (one file per entity)
- SQL builder (builder.py) migrates to cube/client.py per-app via `use_cube` feature flag

## Python conventions (services/api)
- FastAPI with Depends() for RBAC on every protected route
- SQLAlchemy async for Postgres
- Cube queries via httpx async client to Cube REST API (port 4000)
- Snowflake queries (legacy path) run in ThreadPoolExecutor
- Pydantic v2 for all request/response schemas
- Parameterized queries only — never f-string SQL

## TypeScript conventions (apps/, packages/)
- Strict TypeScript throughout
- Zod for runtime validation at BFF layer
- RTK Query for data fetching in all apps
- RTK slices for UI state (auth, schema, filter, dashboard) — mirrored across all remotes

## RBAC roles
- platform_admin  — full access across all apps, bypasses AppRole checks
- app_admin       — full access within their app, can publish + export
- analyst         — build/save charts, restricted columns, no publish
- viewer          — read published dashboards only, subject to locked filters

## Anthropic API usage — minimal
Only 3 places: NL search → ChartConfig, chart title suggestions, anomaly narration.
Never generate SQL directly from AI. Always go through ChartConfig → Cube/SQL builder.

## Environment
- Shell    port 5173 (proxies /api → bff)
- Studio   port 5174
- Pulse    port 5175
- AI app   port 5176
- BFF      port 3001
- FastAPI  port 8000
- Cube.dev port 4000
- Postgres port 5432
- Redis    port 6379

## Current build step
Update this line as you progress:
CURRENT STEP: 9 — Cube.dev integration + dynamic Liveboard registry
