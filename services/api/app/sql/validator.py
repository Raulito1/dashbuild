"""Validate a ChartConfig against the App whitelist and SchemaRegistry.

All checks that can be performed before SQL generation happen here so that
build_query() can be a pure construction function.
"""

from __future__ import annotations

from fastapi import HTTPException

from app.models.app_model import App
from app.models.schema_model import SchemaRegistry
from app.schemas.chart_config import ChartConfig


def validate_config(
    config: ChartConfig,
    app: App,
    schema: SchemaRegistry,
) -> None:
    """Raise HTTPException for any invalid aspect of *config*.

    Checks (in order):
    1. config.table is in app.table_whitelist            → 403
    2. config.limit <= 5000                               → 400
    3. All dimension columns exist in schema_registry     → 400
    4. All dimension columns have role="dimension"        → 400
    5. All measure columns exist in schema_registry       → 400
    6. All measure columns have role="measure"            → 400
    """
    # 1. Table whitelist
    whitelist: list[str] = app.table_whitelist or []
    if config.table not in whitelist:
        raise HTTPException(
            status_code=403,
            detail=(
                f"Table '{config.table}' is not in the app's table whitelist. "
                f"Allowed tables: {whitelist}"
            ),
        )

    # 2. Limit cap (Pydantic enforces le=5000, but double-check defensively)
    if config.limit > 5000:
        raise HTTPException(
            status_code=400,
            detail=f"limit must be ≤ 5000, got {config.limit}",
        )

    # Build a lookup from column name → column metadata dict
    col_meta: dict[str, dict] = {
        col["name"]: col for col in (schema.columns or [])
    }

    # 3+4. Dimensions
    for dim in config.dimensions:
        if dim not in col_meta:
            raise HTTPException(
                status_code=400,
                detail=f"Unknown column '{dim}' — not found in schema registry for table '{config.table}'",
            )
        if col_meta[dim].get("role") != "dimension":
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Column '{dim}' has role='{col_meta[dim].get('role')}' in the schema; "
                    "expected role='dimension'"
                ),
            )

    # 5+6. Measures
    for measure in config.measures:
        col = measure.column
        if col not in col_meta:
            raise HTTPException(
                status_code=400,
                detail=f"Unknown column '{col}' — not found in schema registry for table '{config.table}'",
            )
        if col_meta[col].get("role") != "measure":
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Column '{col}' has role='{col_meta[col].get('role')}' in the schema; "
                    "expected role='measure'"
                ),
            )
