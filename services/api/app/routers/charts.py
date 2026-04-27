"""Chart routes: execute queries + CRUD for saved charts."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.postgres import get_db
from app.db.snowflake import snowflake_pool
from app.models.app_model import App
from app.models.chart_model import Chart
from app.models.schema_model import SchemaRegistry
from app.rbac.deps import UserContext, get_current_user
from app.rbac.deps import ChartConfig as _MinimalChartConfig
from app.rbac.deps import get_filter_set
from app.rbac.filter_set import Filter
from app.schemas.chart_config import (
    ChartConfig,
    ChartRequest,
    ChartResponse,
    ChartSaveRequest,
    ChartUpdateRequest,
    ColumnDescriptor,
    ExecuteResponse,
)
from app.sql.builder import build_query
from app.sql.validator import validate_config

# ---------------------------------------------------------------------------
# Descriptor helpers
# ---------------------------------------------------------------------------

_DATE_KEYWORDS = {"date", "month", "year", "period", "day", "week", "quarter", "time"}


def _dimension_dtype(col_name: str) -> str:
    lower = col_name.lower()
    if any(kw in lower for kw in _DATE_KEYWORDS):
        return "date"
    return "string"


def _humanize(key: str) -> str:
    return key.replace("_", " ").title()


def _build_descriptors(config: ChartConfig) -> list[ColumnDescriptor]:
    """Build typed ColumnDescriptors from a ChartConfig.

    Dimension aliases are the raw column name (verbatim, matching the SQL
    builder's output). Measure aliases follow the same
    ``{column_lower}_{agg_lower}`` pattern used in builder.py so that
    descriptor keys always match the SQL column alias.
    """
    descriptors: list[ColumnDescriptor] = []

    for idx, dim in enumerate(config.dimensions):
        descriptors.append(
            ColumnDescriptor(
                key=dim,
                label=_humanize(dim),
                role="dimension",
                dtype=_dimension_dtype(dim),
                index=idx,
            )
        )

    for j, m in enumerate(config.measures):
        alias = f"{m.column.lower()}_{m.agg.lower()}"
        label = f"{_humanize(m.column)} ({m.agg.title()})"
        descriptors.append(
            ColumnDescriptor(
                key=alias,
                label=label,
                role="measure",
                dtype="number",
                index=len(config.dimensions) + j,
            )
        )

    return descriptors

router = APIRouter(prefix="/api/charts", tags=["charts"])


# ──────────────────────────────────────────────────────────────────────────────
# Query execution
# ──────────────────────────────────────────────────────────────────────────────


@router.post("/execute", response_model=ExecuteResponse)
async def execute_chart(
    request: ChartRequest,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExecuteResponse:
    """Execute a ChartConfig against Snowflake and return tabular results."""
    # Load app + schema for validation
    app_result = await db.execute(select(App).where(App.id == user.app_id))
    app = app_result.scalar_one_or_none()
    if app is None:
        raise HTTPException(status_code=403, detail="App not found for this user")

    schema_result = await db.execute(
        select(SchemaRegistry).where(
            SchemaRegistry.app_id == user.app_id,
            SchemaRegistry.table_name == request.config.table,
        )
    )
    schema = schema_result.scalar_one_or_none()
    if schema is None:
        raise HTTPException(
            status_code=403,
            detail=f"Table '{request.config.table}' not found in schema registry",
        )

    validate_config(request.config, app, schema)

    # Build the 4-level FilterSet via the RBAC dependency (called directly)
    minimal_config = _MinimalChartConfig(table=request.config.table)
    dashboard_filters = [
        Filter(column=f.column, op=f.op, value=f.value, scope="dashboard")
        for f in request.dashboard_filters
    ]
    chart_filters = [
        Filter(column=f.column, op=f.op, value=f.value, scope="chart")
        for f in request.chart_filters
    ]
    filter_set = await get_filter_set(
        chart_config=minimal_config,
        dashboard_filters=dashboard_filters,
        chart_filters=chart_filters,
        user=user,
        db=db,
    )

    sql, params = build_query(request.config, filter_set)

    # Build descriptors from config so they're always consistent with the
    # SQL alias formula, even when the result set is empty.
    descriptors = _build_descriptors(request.config)

    rows_raw = await snowflake_pool.execute_query(sql, params)

    if not rows_raw:
        return ExecuteResponse(
            columns=descriptors,
            rows=[],
            meta={"chart_type": request.config.chart_type, "title": None},
        )

    rows = [list(row.values()) for row in rows_raw]

    return ExecuteResponse(
        columns=descriptors,
        rows=rows,
        meta={"chart_type": request.config.chart_type, "title": None},
    )


# ──────────────────────────────────────────────────────────────────────────────
# Saved chart CRUD
# ──────────────────────────────────────────────────────────────────────────────


@router.get("", response_model=list[ChartResponse])
async def list_charts(
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ChartResponse]:
    """Return all charts visible to the current user within their app."""
    result = await db.execute(
        select(Chart).where(Chart.app_id == user.app_id).order_by(Chart.created_at.desc())
    )
    charts = result.scalars().all()
    return [ChartResponse.model_validate(c) for c in charts]


@router.get("/{chart_id}", response_model=ChartResponse)
async def get_chart(
    chart_id: uuid.UUID,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChartResponse:
    result = await db.execute(
        select(Chart).where(Chart.id == chart_id, Chart.app_id == user.app_id)
    )
    chart = result.scalar_one_or_none()
    if chart is None:
        raise HTTPException(status_code=404, detail="Chart not found")
    return ChartResponse.model_validate(chart)


@router.post("", response_model=ChartResponse, status_code=201)
async def save_chart(
    body: ChartSaveRequest,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChartResponse:
    if not user.can_build:
        raise HTTPException(status_code=403, detail="Insufficient permissions to create charts")

    chart = Chart(
        owner_id=user.user_id,
        app_id=user.app_id,
        title=body.title,
        config=body.config.model_dump(),
        visibility=body.visibility,
    )
    db.add(chart)
    await db.commit()
    await db.refresh(chart)
    return ChartResponse.model_validate(chart)


@router.patch("/{chart_id}", response_model=ChartResponse)
async def update_chart(
    chart_id: uuid.UUID,
    body: ChartUpdateRequest,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChartResponse:
    if not user.can_build:
        raise HTTPException(status_code=403, detail="Insufficient permissions to update charts")

    result = await db.execute(
        select(Chart).where(Chart.id == chart_id, Chart.app_id == user.app_id)
    )
    chart = result.scalar_one_or_none()
    if chart is None:
        raise HTTPException(status_code=404, detail="Chart not found")

    # Only the owner or a platform_admin / app_admin may update
    if chart.owner_id != user.user_id and user.role not in ("platform_admin", "app_admin"):
        raise HTTPException(status_code=403, detail="You do not own this chart")

    if body.title is not None:
        chart.title = body.title
    if body.config is not None:
        chart.config = body.config.model_dump()
    if body.visibility is not None:
        if body.visibility == "published" and not user.can_publish:
            raise HTTPException(status_code=403, detail="Insufficient permissions to publish charts")
        chart.visibility = body.visibility

    await db.commit()
    await db.refresh(chart)
    return ChartResponse.model_validate(chart)


@router.delete("/{chart_id}", status_code=200)
async def delete_chart(
    chart_id: uuid.UUID,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if not user.can_build:
        raise HTTPException(status_code=403, detail="Insufficient permissions to delete charts")

    result = await db.execute(
        select(Chart).where(Chart.id == chart_id, Chart.app_id == user.app_id)
    )
    chart = result.scalar_one_or_none()
    if chart is None:
        raise HTTPException(status_code=404, detail="Chart not found")

    if chart.owner_id != user.user_id and user.role not in ("platform_admin", "app_admin"):
        raise HTTPException(status_code=403, detail="You do not own this chart")

    await db.delete(chart)
    await db.commit()
    return {"deleted": str(chart_id)}
