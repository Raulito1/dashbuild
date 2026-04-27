from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

AggFunc = Literal["SUM", "AVG", "COUNT", "MIN", "MAX"]
OrderDir = Literal["ASC", "DESC"]
ChartType = Literal["bar", "line", "pie", "table", "scatter", "area"]
FilterOp = Literal["=", "!=", "in", "not_in", "between", ">=", "<=", "like"]


class AggregatedMeasure(BaseModel):
    column: str
    agg: AggFunc


class FilterInput(BaseModel):
    """User-supplied filter in a chart or dashboard request body."""

    column: str
    op: FilterOp
    value: Any


class ChartConfig(BaseModel):
    table: str
    dimensions: list[str] = Field(default_factory=list)
    measures: list[AggregatedMeasure] = Field(default_factory=list)
    filters: list[FilterInput] = Field(default_factory=list)
    chart_type: ChartType = "bar"
    order_by: str | None = None
    order_dir: OrderDir = "ASC"
    limit: int = Field(default=500, ge=1, le=5000)


class ChartRequest(BaseModel):
    """Full execute request: chart config + caller-supplied filter levels."""

    config: ChartConfig
    dashboard_filters: list[FilterInput] = Field(default_factory=list)
    chart_filters: list[FilterInput] = Field(default_factory=list)


# ──────────────────────────────────────────────────────────────────────────────
# Chart CRUD request / response schemas
# ──────────────────────────────────────────────────────────────────────────────


class ChartSaveRequest(BaseModel):
    title: str
    config: ChartConfig
    visibility: Literal["private", "published"] = "private"


class ChartUpdateRequest(BaseModel):
    title: str | None = None
    config: ChartConfig | None = None
    visibility: Literal["private", "published"] | None = None


class ChartResponse(BaseModel):
    id: uuid.UUID
    owner_id: uuid.UUID | None
    app_id: uuid.UUID | None
    title: str
    config: dict
    visibility: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ColumnDescriptor(BaseModel):
    key: str                                        # alias string e.g. "revenue_sum"
    label: str                                      # human-readable e.g. "Revenue (Sum)"
    role: Literal["dimension", "measure"]
    dtype: Literal["string", "number", "date"]
    index: int                                      # position in the row array


class ExecuteResponse(BaseModel):
    columns: list[ColumnDescriptor]                 # replaces list[str]
    rows: list[list[Any]]
    meta: dict
