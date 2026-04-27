# 👀 DashBuild — Claude Code context

## What this is
Internal analytics platform replacing ThoughtSpot.
React 19 + Vite frontend · Node Express BFF · FastAPI backend · Snowflake · Postgres · Redis · S3.

## Repo structure
- apps/web        — React 19 + Vite SPA
- apps/bff        — Node Express BFF (auth, proxy, AI bridge)
- services/api    — FastAPI Python 3.12 (RBAC, SQL builder, scheduler)
- packages/embed  — @dashbuild/embed React SDK
- packages/shared — @dashbuild/shared TS types
- infra/          — docker-compose, postgres init
- scripts/        — onboarding + sync utilities

## Key concepts
- ChartConfig     — the JSON contract between all layers
- Schema registry — Postgres table storing Snowflake column metadata
- FilterSet       — 4-level filter chain (app → role → dashboard → chart)
- RBAC            — enforced in FastAPI via Depends(), never in the UI

## Python conventions (services/api)
- FastAPI with Depends() for RBAC on every protected route
- SQLAlchemy async for Postgres
- Snowflake queries run in ThreadPoolExecutor (not natively async)
- Pydantic v2 for all request/response schemas
- CTE patterns for all SQL — no raw string concatenation
- Parameterized queries only — never f-string SQL

## TypeScript conventions (apps/bff, apps/web, packages/)
- Strict TypeScript throughout
- Zod for runtime validation at BFF layer
- RTK Query for data fetching in web
- RTK slices for UI state

## RBAC roles
- platform_admin  — full access across all apps
- app_admin       — full access within their app
- analyst         — build/save charts, no PII, no publish
- viewer          — read published dashboards only

## Anthropic API usage — minimal
Only 3 places: NL search → ChartConfig, chart title suggestions, anomaly narration.
Never generate SQL directly from AI. Always go through ChartConfig → SQL builder.

## Environment
- FastAPI runs on port 8000
- BFF runs on port 3001
- Web runs on port 5173 (proxies /api → bff)
- Postgres on 5432
- Redis on 6379

## Current build step
Update this line as you progress:
CURRENT STEP: 8 — AI bridge + @dashbuild/embed SDK
