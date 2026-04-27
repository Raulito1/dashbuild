#!/usr/bin/env python3
"""
sync-snowflake.py
Standalone script — NOT part of the FastAPI app.

Usage:
    python sync-snowflake.py --app-id=<uuid> --tables=FACT_HEADCOUNT,DIM_EMPLOYEE

Reads Snowflake INFORMATION_SCHEMA.COLUMNS for each requested table,
maps types, detects cardinality for non-numeric columns, and upserts
results into the Postgres schema_registry table.
"""
from __future__ import annotations

import argparse
import os
import uuid
from datetime import datetime, timezone
from typing import Any

import psycopg2
import psycopg2.extras
import snowflake.connector
import snowflake.connector.errors
from dotenv import load_dotenv

load_dotenv()

# ---------------------------------------------------------------------------
# Type mapping
# ---------------------------------------------------------------------------
_NUMBER_PREFIXES = (
    "NUMBER", "NUMERIC", "DECIMAL", "INT", "INTEGER", "BIGINT", "SMALLINT",
    "TINYINT", "BYTEINT", "FLOAT", "FLOAT4", "FLOAT8", "DOUBLE", "REAL",
)
_DATE_PREFIXES = (
    "DATE", "DATETIME", "TIME", "TIMESTAMP", "TIMESTAMP_LTZ",
    "TIMESTAMP_NTZ", "TIMESTAMP_TZ",
)


def map_type(snowflake_type: str) -> str:
    upper = snowflake_type.upper()
    for prefix in _NUMBER_PREFIXES:
        if upper.startswith(prefix):
            return "number"
    for prefix in _DATE_PREFIXES:
        if upper.startswith(prefix):
            return "date"
    return "string"


# ---------------------------------------------------------------------------
# Snowflake helpers
# ---------------------------------------------------------------------------
def sf_connect() -> snowflake.connector.SnowflakeConnection:
    required = (
        "SNOWFLAKE_ACCOUNT", "SNOWFLAKE_USER", "SNOWFLAKE_PASSWORD",
        "SNOWFLAKE_WAREHOUSE", "SNOWFLAKE_DATABASE", "SNOWFLAKE_SCHEMA",
    )
    missing = [k for k in required if not os.environ.get(k)]
    if missing:
        raise SystemExit(f"Missing env vars: {', '.join(missing)}")

    return snowflake.connector.connect(
        account=os.environ["SNOWFLAKE_ACCOUNT"],
        user=os.environ["SNOWFLAKE_USER"],
        password=os.environ["SNOWFLAKE_PASSWORD"],
        warehouse=os.environ["SNOWFLAKE_WAREHOUSE"],
        database=os.environ["SNOWFLAKE_DATABASE"],
        schema=os.environ["SNOWFLAKE_SCHEMA"],
    )


def fetch_columns(
    conn: snowflake.connector.SnowflakeConnection,
    table_name: str,
) -> list[dict[str, Any]]:
    """Returns column metadata from INFORMATION_SCHEMA.COLUMNS."""
    cur = conn.cursor(snowflake.connector.DictCursor)
    cur.execute(
        """
        SELECT
            COLUMN_NAME,
            DATA_TYPE,
            IS_NULLABLE
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = %s
        ORDER BY ORDINAL_POSITION
        """,
        (table_name.upper(),),
    )
    return cur.fetchall()


def fetch_cardinality(
    conn: snowflake.connector.SnowflakeConnection,
    table_name: str,
    column_name: str,
) -> int:
    """Runs COUNT(DISTINCT col) for a single column."""
    cur = conn.cursor()
    # Table and column identifiers cannot be parameterised in Snowflake SQL;
    # we validate them against INFORMATION_SCHEMA before reaching this point
    # so they are safe to interpolate here.
    cur.execute(
        f'SELECT COUNT(DISTINCT "{column_name}") FROM "{table_name}"'  # noqa: S608
    )
    row = cur.fetchone()
    return int(row[0]) if row else 0


# ---------------------------------------------------------------------------
# Postgres upsert
# ---------------------------------------------------------------------------
def pg_connect() -> psycopg2.extensions.connection:
    url = os.environ.get("POSTGRES_URL")
    if not url:
        raise SystemExit("POSTGRES_URL env var is not set")
    # psycopg2 does not accept the asyncpg driver prefix
    url = url.replace("postgresql+asyncpg://", "postgresql://").replace(
        "postgres+asyncpg://", "postgresql://"
    )
    return psycopg2.connect(url)


def upsert_schema(
    pg: psycopg2.extensions.connection,
    app_id: str,
    table_name: str,
    columns: list[dict[str, Any]],
) -> None:
    """Upserts a single table's column metadata into schema_registry."""
    import json

    with pg.cursor() as cur:
        cur.execute(
            """
            INSERT INTO schema_registry (id, app_id, table_name, label, columns, synced_at)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (app_id, table_name)
            DO UPDATE SET
                label      = EXCLUDED.label,
                columns    = EXCLUDED.columns,
                synced_at  = EXCLUDED.synced_at
            """,
            (
                str(uuid.uuid4()),
                app_id,
                table_name,
                table_name.replace("_", " ").title(),
                json.dumps(columns),
                datetime.now(tz=timezone.utc),
            ),
        )
    pg.commit()


# ---------------------------------------------------------------------------
# Pretty-print summary
# ---------------------------------------------------------------------------
def print_summary(table_name: str, columns: list[dict[str, Any]]) -> None:
    col_w = max(len(c["name"]) for c in columns) + 2
    header = (
        f"{'COLUMN':<{col_w}}  {'TYPE':<8}  {'ROLE':<10}  "
        f"{'FILTERABLE':<12}  {'CARDINALITY'}"
    )
    print(f"\n  Table: {table_name}")
    print("  " + "-" * len(header))
    print("  " + header)
    print("  " + "-" * len(header))
    for c in columns:
        print(
            f"  {c['name']:<{col_w}}  {c['type']:<8}  {c['role']:<10}  "
            f"{'yes' if c['filterable'] else 'no':<12}  "
            f"{c.get('cardinality', 'n/a')}"
        )
    print()


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main() -> None:
    parser = argparse.ArgumentParser(description="Sync Snowflake schema to Postgres")
    parser.add_argument("--app-id", required=True, help="UUID of the DashBuild app")
    parser.add_argument(
        "--tables",
        required=True,
        help="Comma-separated list of Snowflake table names",
    )
    args = parser.parse_args()

    table_names = [t.strip().upper() for t in args.tables.split(",") if t.strip()]
    if not table_names:
        raise SystemExit("--tables must contain at least one table name")

    print(f"Connecting to Snowflake…")
    sf = sf_connect()

    print(f"Connecting to Postgres…")
    pg = pg_connect()

    for table_name in table_names:
        print(f"\nProcessing {table_name}…")

        try:
            raw_cols = fetch_columns(sf, table_name)
        except snowflake.connector.errors.DatabaseError as exc:
            print(f"  ERROR fetching columns: {exc.msg}")
            continue

        if not raw_cols:
            print(f"  No columns found for {table_name} — skipping")
            continue

        columns: list[dict[str, Any]] = []
        for raw in raw_cols:
            col_name: str = raw["COLUMN_NAME"]
            sf_type: str = raw["DATA_TYPE"]
            is_nullable: str = raw["IS_NULLABLE"]

            mapped = map_type(sf_type)
            role = "measure" if mapped == "number" else "dimension"
            filterable = mapped != "number"

            cardinality: str | None = None
            if mapped != "number":
                try:
                    count = fetch_cardinality(sf, table_name, col_name)
                    cardinality = "high" if count > 50 else "low"
                except snowflake.connector.errors.DatabaseError:
                    cardinality = "unknown"

            columns.append(
                {
                    "name": col_name,
                    "type": mapped,
                    "raw_type": sf_type,
                    "is_nullable": is_nullable == "YES",
                    "role": role,
                    "filterable": filterable,
                    "cardinality": cardinality,
                }
            )

        upsert_schema(pg, args.app_id, table_name, columns)
        print_summary(table_name, columns)
        print(f"  ✓ Upserted {len(columns)} columns for {table_name}")

    sf.close()
    pg.close()
    print("\nSync complete.")


if __name__ == "__main__":
    main()
