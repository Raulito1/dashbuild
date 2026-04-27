from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.db.postgres import AsyncSessionLocal
from app.db.snowflake import snowflake_pool
from app.routers import auth, charts, dashboards

app = FastAPI(title="DashBuild API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(auth.router)
app.include_router(charts.router)
app.include_router(dashboards.router)


@app.on_event("startup")
async def startup() -> None:
    try:
        snowflake_pool.connect()
    except RuntimeError as exc:
        # Snowflake creds not configured — degraded mode (auth + postgres still work)
        import logging
        logging.getLogger(__name__).warning("Snowflake unavailable: %s", exc)


@app.on_event("shutdown")
async def shutdown() -> None:
    snowflake_pool.shutdown()


@app.get("/health")
async def health() -> dict:
    """
    Checks connectivity to both Postgres and Snowflake.
    Returns individual status for each so callers can tell which is unhealthy.
    """
    postgres_ok = False
    postgres_error: str | None = None
    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
        postgres_ok = True
    except Exception as exc:
        postgres_error = str(exc)

    try:
        snowflake_ok = await snowflake_pool.ping()
    except Exception:
        snowflake_ok = False

    status = "ok" if (postgres_ok and snowflake_ok) else "degraded"

    return {
        "status": status,
        "postgres": {"ok": postgres_ok, "error": postgres_error},
        "snowflake": {"ok": snowflake_ok},
    }
