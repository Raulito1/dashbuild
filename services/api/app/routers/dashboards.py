"""Dashboard routes: CRUD + pin/unpin charts."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.postgres import get_db
from app.models.chart_model import Chart
from app.models.dashboard_model import Dashboard
from app.rbac.deps import UserContext, get_current_user
from app.schemas.chart_config import ChartResponse
from app.schemas.dashboard import (
    DashboardCreateRequest,
    DashboardDetailResponse,
    DashboardResponse,
    DashboardUpdateRequest,
    PinChartRequest,
)

router = APIRouter(prefix="/api/dashboards", tags=["dashboards"])


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────


def _is_admin(user: UserContext) -> bool:
    return user.role in ("app_admin", "platform_admin")


async def _get_dashboard_or_404(
    dashboard_id: uuid.UUID,
    user: UserContext,
    db: AsyncSession,
) -> Dashboard:
    result = await db.execute(
        select(Dashboard).where(
            Dashboard.id == dashboard_id,
            Dashboard.app_id == user.app_id,
        )
    )
    dashboard = result.scalar_one_or_none()
    if dashboard is None:
        raise HTTPException(status_code=404, detail="Dashboard not found")
    return dashboard


# ──────────────────────────────────────────────────────────────────────────────
# List / create
# ──────────────────────────────────────────────────────────────────────────────


@router.get("", response_model=list[DashboardResponse])
async def list_dashboards(
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[DashboardResponse]:
    result = await db.execute(
        select(Dashboard)
        .where(Dashboard.app_id == user.app_id)
        .order_by(Dashboard.created_at.desc())
    )
    dashboards = result.scalars().all()
    return [DashboardResponse.model_validate(d) for d in dashboards]


@router.post("", response_model=DashboardResponse, status_code=201)
async def create_dashboard(
    body: DashboardCreateRequest,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DashboardResponse:
    # viewer cannot create dashboards
    if user.role == "viewer":
        raise HTTPException(status_code=403, detail="Viewers cannot create dashboards")

    dashboard = Dashboard(
        owner_id=user.user_id,
        app_id=user.app_id,
        name=body.name,
        chart_ids=[str(cid) for cid in body.chart_ids],
        layout=[],
    )
    db.add(dashboard)
    await db.commit()
    await db.refresh(dashboard)
    return DashboardResponse.model_validate(dashboard)


# ──────────────────────────────────────────────────────────────────────────────
# Get single (with charts expanded)
# ──────────────────────────────────────────────────────────────────────────────


@router.get("/{dashboard_id}", response_model=DashboardDetailResponse)
async def get_dashboard(
    dashboard_id: uuid.UUID,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DashboardDetailResponse:
    dashboard = await _get_dashboard_or_404(dashboard_id, user, db)

    # Expand chart configs
    charts: list[ChartResponse] = []
    if dashboard.chart_ids:
        chart_uuids = [
            uid if isinstance(uid, uuid.UUID) else uuid.UUID(str(uid))
            for uid in dashboard.chart_ids
        ]
        result = await db.execute(
            select(Chart).where(
                Chart.id.in_(chart_uuids),
                Chart.app_id == user.app_id,
            )
        )
        chart_rows = result.scalars().all()
        # Preserve the order from chart_ids
        chart_map = {str(c.id): c for c in chart_rows}
        charts = [
            ChartResponse.model_validate(chart_map[str(cid)])
            for cid in chart_uuids
            if str(cid) in chart_map
        ]

    return DashboardDetailResponse(
        id=dashboard.id,
        owner_id=dashboard.owner_id,
        app_id=dashboard.app_id,
        name=dashboard.name,
        chart_ids=dashboard.chart_ids,
        layout=dashboard.layout or [],
        created_at=dashboard.created_at,
        charts=charts,
    )


# ──────────────────────────────────────────────────────────────────────────────
# Update
# ──────────────────────────────────────────────────────────────────────────────


@router.patch("/{dashboard_id}", response_model=DashboardResponse)
async def update_dashboard(
    dashboard_id: uuid.UUID,
    body: DashboardUpdateRequest,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DashboardResponse:
    dashboard = await _get_dashboard_or_404(dashboard_id, user, db)

    # Only owner or admin may update
    if dashboard.owner_id != user.user_id and not _is_admin(user):
        raise HTTPException(status_code=403, detail="You do not own this dashboard")

    if body.name is not None:
        dashboard.name = body.name
    if body.layout is not None:
        dashboard.layout = body.layout

    await db.commit()
    await db.refresh(dashboard)
    return DashboardResponse.model_validate(dashboard)


# ──────────────────────────────────────────────────────────────────────────────
# Delete
# ──────────────────────────────────────────────────────────────────────────────


@router.delete("/{dashboard_id}", status_code=200)
async def delete_dashboard(
    dashboard_id: uuid.UUID,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    dashboard = await _get_dashboard_or_404(dashboard_id, user, db)

    if dashboard.owner_id != user.user_id and not _is_admin(user):
        raise HTTPException(status_code=403, detail="You do not own this dashboard")

    await db.delete(dashboard)
    await db.commit()
    return {"deleted": str(dashboard_id)}


# ──────────────────────────────────────────────────────────────────────────────
# Pin / unpin
# ──────────────────────────────────────────────────────────────────────────────


@router.post("/{dashboard_id}/pin", response_model=DashboardResponse)
async def pin_chart(
    dashboard_id: uuid.UUID,
    body: PinChartRequest,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DashboardResponse:
    dashboard = await _get_dashboard_or_404(dashboard_id, user, db)

    if dashboard.owner_id != user.user_id and not _is_admin(user):
        raise HTTPException(status_code=403, detail="You do not own this dashboard")

    # Verify the chart belongs to the same app
    chart_result = await db.execute(
        select(Chart).where(Chart.id == body.chart_id, Chart.app_id == user.app_id)
    )
    if chart_result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Chart not found")

    current_ids = [str(cid) for cid in (dashboard.chart_ids or [])]
    if str(body.chart_id) not in current_ids:
        current_ids.append(str(body.chart_id))
        dashboard.chart_ids = current_ids  # type: ignore[assignment]

    await db.commit()
    await db.refresh(dashboard)
    return DashboardResponse.model_validate(dashboard)


@router.delete("/{dashboard_id}/pin/{chart_id}", response_model=DashboardResponse)
async def unpin_chart(
    dashboard_id: uuid.UUID,
    chart_id: uuid.UUID,
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DashboardResponse:
    dashboard = await _get_dashboard_or_404(dashboard_id, user, db)

    if dashboard.owner_id != user.user_id and not _is_admin(user):
        raise HTTPException(status_code=403, detail="You do not own this dashboard")

    dashboard.chart_ids = [  # type: ignore[assignment]
        cid for cid in (dashboard.chart_ids or []) if str(cid) != str(chart_id)
    ]

    await db.commit()
    await db.refresh(dashboard)
    return DashboardResponse.model_validate(dashboard)
