from __future__ import annotations

import os
import uuid
from dataclasses import dataclass

from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from jose import ExpiredSignatureError, JWTError, jwt
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.postgres import get_db
from app.models.app_model import App
from app.models.app_role_model import AppRole
from app.models.schema_model import SchemaRegistry
from app.models.user_model import User
from app.rbac.filter_set import Filter, FilterSet
from app.rbac.resolver import resolve_dynamic_values
from app.rbac.validator import validate_user_filters

JWT_ALGORITHM = "HS256"
JWT_SECRET = os.environ.get("JWT_SECRET", "")

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")


# ──────────────────────────────────────────────────────────────────────────────
# Public types
# ──────────────────────────────────────────────────────────────────────────────


@dataclass
class UserContext:
    user_id: uuid.UUID
    email: str
    role: str
    app_id: uuid.UUID | None
    profile: dict
    can_build: bool
    can_publish: bool
    can_export: bool
    can_nl_search: bool


class ChartConfig(BaseModel):
    """Minimal ChartConfig contract consumed by the RBAC layer.

    The full ChartConfig (axes, aggregations, visualisation type, etc.) lives in
    the chart builder layer.  RBAC only needs to know which table is being queried
    so it can load the correct schema registry entry.
    """

    table: str


# ──────────────────────────────────────────────────────────────────────────────
# FastAPI dependencies
# ──────────────────────────────────────────────────────────────────────────────


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> UserContext:
    """Decode the JWT bearer token and return a populated UserContext.

    Raises:
        HTTPException(401): invalid or expired token, or user not found.
    """
    payload = _decode_token(token)

    user_id_raw = payload.get("sub")
    if not user_id_raw:
        raise HTTPException(status_code=401, detail="Token is missing subject (sub)")

    try:
        user_id = uuid.UUID(str(user_id_raw))
    except ValueError:
        raise HTTPException(status_code=401, detail="Token subject is not a valid UUID")

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=401, detail="User not found")

    role_result = await db.execute(
        select(AppRole).where(
            AppRole.app_id == user.app_id,
            AppRole.role == user.role,
        )
    )
    app_role = role_result.scalar_one_or_none()

    can_build = app_role.can_build if app_role else False
    can_publish = app_role.can_publish if app_role else False
    can_export = app_role.can_export if app_role else False
    can_nl_search = app_role.can_nl_search if app_role else False

    # platform_admin bypasses all AppRole permission flags
    if user.role == "platform_admin":
        can_build = can_publish = can_export = can_nl_search = True

    return UserContext(
        user_id=user.id,
        email=user.email,
        role=user.role,
        app_id=user.app_id,
        profile=user.profile or {},
        can_build=can_build,
        can_publish=can_publish,
        can_export=can_export,
        can_nl_search=can_nl_search,
    )


async def get_filter_set(
    chart_config: ChartConfig,
    dashboard_filters: list[Filter] = [],
    chart_filters: list[Filter] = [],
    user: UserContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FilterSet:
    """Assemble the complete 4-level FilterSet for a chart request.

    Level 1 — app:       locked_filters from the App row (immutable)
    Level 2 — role:      row_filters from AppRole, $user.X tokens resolved
    Level 3 — dashboard: user-supplied, validated against role + schema
    Level 4 — chart:     user-supplied, validated against role + schema
    """
    # Level 1: app locked filters
    app_result = await db.execute(select(App).where(App.id == user.app_id))
    app = app_result.scalar_one_or_none()
    if app is None:
        raise HTTPException(status_code=403, detail="App not found for this user")

    app_filters = _parse_filters(app.locked_filters, scope="app")

    # Level 2: role row filters with dynamic token resolution
    role_result = await db.execute(
        select(AppRole).where(
            AppRole.app_id == user.app_id,
            AppRole.role == user.role,
        )
    )
    app_role = role_result.scalar_one_or_none()

    raw_role_filters = _parse_filters(
        app_role.row_filters if app_role else [], scope="role"
    )
    role_filters = resolve_dynamic_values(raw_role_filters, user.profile)

    # Load schema registry for the target table (needed for levels 3 + 4)
    schema_result = await db.execute(
        select(SchemaRegistry).where(
            SchemaRegistry.app_id == user.app_id,
            SchemaRegistry.table_name == chart_config.table,
        )
    )
    schema = schema_result.scalar_one_or_none()
    if schema is None:
        raise HTTPException(
            status_code=403,
            detail=f"Table '{chart_config.table}' not found in schema registry",
        )

    # Level 3: dashboard filters — validate if there is a role to check against
    validated_dashboard = (
        validate_user_filters(dashboard_filters, app_role, schema)
        if app_role
        else list(dashboard_filters)
    )

    # Level 4: chart filters — same validation
    validated_chart = (
        validate_user_filters(chart_filters, app_role, schema)
        if app_role
        else list(chart_filters)
    )

    return FilterSet(
        app_filters=app_filters,
        role_filters=role_filters,
        dashboard_filters=validated_dashboard,
        chart_filters=validated_chart,
    )


# ──────────────────────────────────────────────────────────────────────────────
# Private helpers
# ──────────────────────────────────────────────────────────────────────────────


def _decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token has expired")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")


def _parse_filters(raw: list[dict] | None, scope) -> list[Filter]:
    """Deserialize a list of raw filter dicts (stored as JSONB) into Filter objects."""
    return [
        Filter(column=f["column"], op=f["op"], value=f["value"], scope=scope)
        for f in (raw or [])
    ]
