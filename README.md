# Dash Build

> build dashboards that illuminate your data

Dash Build is an internal analytics platform that lets teams build, explore, and share data dashboards powered by natural-language AI search. It replaces point-and-click BI tools with a composable micro-frontend architecture backed by Snowflake and Cube.dev.

---

## Apps

| App | Port | Description |
|-----|------|-------------|
| `apps/shell` | 5173 | Module Federation host — routing, auth shell, nav |
| `apps/studio` | 5174 | Chart builder — drag-and-drop axes, AI-assisted config |
| `apps/pulse` | 5175 | Pulse dashboards — pinned charts, grid layout, filters |
| `apps/ai` | 5176 | AI search — natural language → chart config via Claude |
| `apps/bff` | 3001 | Node Express BFF — auth proxy, Redis cache, AI bridge |

## Packages

| Package | Description |
|---------|-------------|
| `@dashbuild/shared` | Shared TypeScript types: ChartConfig, FilterSet, Column, UserRole |

## Services

| Service | Port | Description |
|---------|------|-------------|
| `services/api` | 8000 | FastAPI — RBAC, SQL builder, Snowflake connector |
| Postgres | 5432 | Schema registry, dashboards, users, charts |
| Redis | 6379 | Query result cache, NL search cache |

---

## Stack

- **Frontend** — React 19, Vite 6, Module Federation (`@module-federation/vite`), TailwindCSS, Redux Toolkit, ECharts
- **Shell** — Module Federation host consuming studio / pulse / ai as remotes
- **BFF** — Node 22 + Express, JWT auth, ioredis, Anthropic SDK
- **API** — FastAPI (Python 3.12), SQLAlchemy async, Snowflake connector, Cube.dev semantic layer
- **Data** — Snowflake (warehouse), Cube.dev (metrics layer), Postgres (app metadata)
- **Infra** — Docker Compose, pnpm workspaces

---

## Quick start

### Prerequisites

- Node 20+ and pnpm 9+
- Python 3.12+
- Docker + Docker Compose

### 1. Install

```bash
pnpm install
```

### 2. Environment

```bash
cp .env.example .env
# fill in ANTHROPIC_API_KEY, Snowflake creds, JWT_SECRET
```

### 3. Start infrastructure

```bash
make up
```

### 4. Start services (separate terminals)

```bash
# FastAPI
cd services/api
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# BFF
cd apps/bff && pnpm dev

# Shell + remotes (all in parallel)
cd apps/shell  && pnpm dev
cd apps/studio && pnpm dev
cd apps/pulse  && pnpm dev
cd apps/ai     && pnpm dev
```

Open http://localhost:5173

### Dev seed credentials

```
platform_admin@dashbuild.internal / dashbuild123
app_admin@dashbuild.internal      / dashbuild123
analyst@dashbuild.internal        / dashbuild123
viewer@dashbuild.internal         / dashbuild123
```

---

## Module Federation

The shell loads studio, pulse, and ai as runtime remotes. Each remote exposes a single page component:

| Remote | Scope | Exposes |
|--------|-------|---------|
| `apps/studio` | `dashbuild_studio` | `./ChartBuilder` |
| `apps/pulse`  | `dashbuild_pulse`  | `./Dashboard` |
| `apps/ai`     | `dashbuild_ai`     | `./Search` |

Shared singletons: `react`, `react-dom`, `react-router-dom`, `@reduxjs/toolkit`, `react-redux`, `echarts`.

---

## Routes

| Path | Remote | Min role |
|------|--------|----------|
| `/ai/*` | `dashbuild_ai` | viewer |
| `/pulse/*` | `dashbuild_pulse` | viewer |
| `/studio/*` | `dashbuild_studio` | analyst |
| `/studio/:chartId` | `dashbuild_studio` | analyst |
| `/admin` | shell (local) | app_admin |

---

## `@dashbuild/shared` types

```typescript
ChartConfig    // table, dimensions, measures, filters, chart_type, limit
FilterSet      // 4-level filter chain: app → role → dashboard → chart
Column         // name, label, data_type, role, filterable, cardinality
UserRole       // platform_admin | app_admin | analyst | viewer
```

---

## Makefile

```bash
make up     # Start Postgres + Redis
make down   # Stop containers
make logs   # Follow container logs
make reset  # Wipe volumes and restart
make psql   # Open psql shell
```

---

## RBAC

Four roles, enforced in FastAPI via `Depends()` guards — never in the UI alone:

| Role | Capabilities |
|------|-------------|
| `platform_admin` | Full access across all apps |
| `app_admin` | Full access within their app |
| `analyst` | Build and save charts, no PII, no publish |
| `viewer` | Read published dashboards only |

---

## AI search

Natural language query → Anthropic Claude Sonnet → `ChartConfig` JSON → FastAPI SQL builder → Snowflake.

Claude never generates SQL directly. All data access goes through `ChartConfig` → SQL builder → RBAC filter chain.
