from __future__ import annotations

import os
import asyncio
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import snowflake.connector
import snowflake.connector.errors
from fastapi import HTTPException


class SnowflakePool:
    """Manages a pool of Snowflake connections via ThreadPoolExecutor."""

    def __init__(self, max_workers: int = 10) -> None:
        self._executor = ThreadPoolExecutor(max_workers=max_workers)
        self._credentials: dict[str, str] = {}

    def connect(self) -> None:
        """Load credentials from environment variables."""
        required = (
            "SNOWFLAKE_ACCOUNT",
            "SNOWFLAKE_USER",
            "SNOWFLAKE_PASSWORD",
            "SNOWFLAKE_WAREHOUSE",
            "SNOWFLAKE_DATABASE",
            "SNOWFLAKE_SCHEMA",
        )
        missing = [k for k in required if not os.environ.get(k)]
        if missing:
            raise RuntimeError(
                f"Missing required Snowflake env vars: {', '.join(missing)}"
            )
        self._credentials = {k: os.environ[k] for k in required}

    def _new_connection(self) -> snowflake.connector.SnowflakeConnection:
        return snowflake.connector.connect(
            account=self._credentials["SNOWFLAKE_ACCOUNT"],
            user=self._credentials["SNOWFLAKE_USER"],
            password=self._credentials["SNOWFLAKE_PASSWORD"],
            warehouse=self._credentials["SNOWFLAKE_WAREHOUSE"],
            database=self._credentials["SNOWFLAKE_DATABASE"],
            schema=self._credentials["SNOWFLAKE_SCHEMA"],
        )

    def _run_query(self, sql: str, params: dict[str, Any]) -> list[dict[str, Any]]:
        """Executes a query synchronously; intended to be run in the thread pool."""
        try:
            conn = self._new_connection()
            try:
                cur = conn.cursor(snowflake.connector.DictCursor)
                cur.execute(sql, params)
                return cur.fetchall()
            finally:
                conn.close()
        except snowflake.connector.errors.DatabaseError as exc:
            raise HTTPException(
                status_code=500,
                detail=f"Snowflake query failed: {exc.msg}",
            ) from exc

    async def execute_query(
        self, sql: str, params: dict[str, Any] | None = None
    ) -> list[dict[str, Any]]:
        """Async wrapper — runs the blocking query inside the thread pool executor."""
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(
            self._executor,
            self._run_query,
            sql,
            params or {},
        )

    async def ping(self) -> bool:
        """Returns True if Snowflake is reachable."""
        try:
            await self.execute_query("SELECT 1 AS ok")
            return True
        except HTTPException:
            return False

    def shutdown(self) -> None:
        self._executor.shutdown(wait=False)


# ---------------------------------------------------------------------------
# Singleton
# ---------------------------------------------------------------------------
snowflake_pool = SnowflakePool()
