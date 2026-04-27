from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from app.schemas.chart_config import ChartResponse


# ──────────────────────────────────────────────────────────────────────────────
# Request schemas
# ──────────────────────────────────────────────────────────────────────────────


class DashboardCreateRequest(BaseModel):
    name: str
    chart_ids: list[uuid.UUID] = Field(default_factory=list)


class DashboardUpdateRequest(BaseModel):
    name: str | None = None
    layout: list[Any] | None = None


class PinChartRequest(BaseModel):
    chart_id: uuid.UUID


# ──────────────────────────────────────────────────────────────────────────────
# Response schemas
# ──────────────────────────────────────────────────────────────────────────────


class DashboardResponse(BaseModel):
    id: uuid.UUID
    owner_id: uuid.UUID | None
    app_id: uuid.UUID | None
    name: str
    chart_ids: list[uuid.UUID]
    layout: list[Any]
    created_at: datetime

    model_config = {"from_attributes": True}


class DashboardDetailResponse(BaseModel):
    """Dashboard with chart configs expanded (for rendering)."""

    id: uuid.UUID
    owner_id: uuid.UUID | None
    app_id: uuid.UUID | None
    name: str
    chart_ids: list[uuid.UUID]
    layout: list[Any]
    created_at: datetime
    charts: list[ChartResponse]

    model_config = {"from_attributes": True}
