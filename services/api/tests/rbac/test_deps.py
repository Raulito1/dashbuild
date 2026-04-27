"""Unit tests for the RBAC layer (app/rbac/).

All Postgres interaction is mocked via AsyncMock so no live database is needed.
Run with: pytest tests/rbac/test_deps.py
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException
from jose import jwt

from app.rbac.deps import (
    JWT_ALGORITHM,
    JWT_SECRET,
    ChartConfig,
    UserContext,
    get_current_user,
    get_filter_set,
)
from app.rbac.filter_set import Filter, FilterSet
from app.rbac.resolver import resolve_dynamic_values
from app.rbac.validator import validate_user_filters

# ──────────────────────────────────────────────────────────────────────────────
# Shared fixtures / factories
# ──────────────────────────────────────────────────────────────────────────────

APP_ID = uuid.uuid4()
USER_ID = uuid.uuid4()


def _make_token(sub: str, *, expired: bool = False) -> str:
    exp = datetime.now(timezone.utc) + (
        timedelta(seconds=-10) if expired else timedelta(hours=1)
    )
    return jwt.encode({"sub": sub, "exp": exp}, JWT_SECRET, algorithm=JWT_ALGORITHM)


def _make_user_orm(role: str = "analyst") -> MagicMock:
    u = MagicMock()
    u.id = USER_ID
    u.email = "alice@example.com"
    u.app_id = APP_ID
    u.role = role
    u.profile = {"region": "EMEA", "team": "sales"}
    return u


def _make_app_role_orm(
    role: str = "analyst",
    row_filters: list | None = None,
    allowed_columns: list[str] | None = None,
    *,
    can_build: bool = True,
    can_publish: bool = False,
    can_export: bool = False,
    can_nl_search: bool = False,
) -> MagicMock:
    ar = MagicMock()
    ar.app_id = APP_ID
    ar.role = role
    ar.row_filters = row_filters or []
    ar.allowed_columns = allowed_columns
    ar.can_build = can_build
    ar.can_publish = can_publish
    ar.can_export = can_export
    ar.can_nl_search = can_nl_search
    return ar


def _make_app_orm(locked_filters: list | None = None) -> MagicMock:
    a = MagicMock()
    a.id = APP_ID
    a.locked_filters = locked_filters or []
    return a


def _make_schema_orm(columns: list | None = None) -> MagicMock:
    s = MagicMock()
    s.app_id = APP_ID
    s.table_name = "sales_orders"
    s.columns = columns or [
        {"name": "region", "type": "string", "filterable": True},
        {"name": "amount", "type": "number", "filterable": True},
        {"name": "status", "type": "string", "filterable": True},
        {"name": "ssn", "type": "string", "filterable": False},  # PII — not filterable
    ]
    return s


def _exec_result(value) -> MagicMock:
    """Return a mock that mimics an SQLAlchemy execute() result."""
    r = MagicMock()
    r.scalar_one_or_none.return_value = value
    return r


def _make_db(*execute_returns) -> AsyncMock:
    """Return an AsyncMock DB session whose execute() yields values in order."""
    db = AsyncMock()
    db.execute.side_effect = [_exec_result(v) for v in execute_returns]
    return db


def _make_user_ctx(role: str = "analyst") -> UserContext:
    return UserContext(
        user_id=USER_ID,
        email="alice@example.com",
        role=role,
        app_id=APP_ID,
        profile={"region": "EMEA", "team": "sales"},
        can_build=True,
        can_publish=False,
        can_export=False,
        can_nl_search=False,
    )


# ──────────────────────────────────────────────────────────────────────────────
# get_current_user
# ──────────────────────────────────────────────────────────────────────────────


class TestGetCurrentUser:
    async def test_valid_jwt_returns_correct_user_context(self):
        token = _make_token(str(USER_ID))
        user = _make_user_orm("analyst")
        app_role = _make_app_role_orm("analyst", can_build=True, can_publish=False)
        db = _make_db(user, app_role)

        ctx = await get_current_user(token=token, db=db)

        assert isinstance(ctx, UserContext)
        assert ctx.user_id == USER_ID
        assert ctx.email == "alice@example.com"
        assert ctx.role == "analyst"
        assert ctx.app_id == APP_ID
        assert ctx.profile == {"region": "EMEA", "team": "sales"}
        assert ctx.can_build is True
        assert ctx.can_publish is False
        assert ctx.can_export is False
        assert ctx.can_nl_search is False

    async def test_expired_jwt_raises_401(self):
        token = _make_token(str(USER_ID), expired=True)
        db = _make_db()  # should never be called

        with pytest.raises(HTTPException) as exc_info:
            await get_current_user(token=token, db=db)

        assert exc_info.value.status_code == 401
        assert "expired" in exc_info.value.detail.lower()

    async def test_invalid_token_raises_401(self):
        db = _make_db()

        with pytest.raises(HTTPException) as exc_info:
            await get_current_user(token="not.a.valid.jwt", db=db)

        assert exc_info.value.status_code == 401

    async def test_unknown_user_id_raises_401(self):
        token = _make_token(str(uuid.uuid4()))
        db = _make_db(None)  # user not found

        with pytest.raises(HTTPException) as exc_info:
            await get_current_user(token=token, db=db)

        assert exc_info.value.status_code == 401
        assert "not found" in exc_info.value.detail.lower()

    async def test_platform_admin_gets_all_permissions(self):
        """platform_admin receives all permission flags regardless of AppRole row."""
        token = _make_token(str(USER_ID))
        user = _make_user_orm("platform_admin")
        db = _make_db(user, None)  # no AppRole row needed

        ctx = await get_current_user(token=token, db=db)

        assert ctx.can_build is True
        assert ctx.can_publish is True
        assert ctx.can_export is True
        assert ctx.can_nl_search is True

    async def test_permissions_come_from_app_role(self):
        """Permissions are read from the AppRole row for non-admin users."""
        token = _make_token(str(USER_ID))
        user = _make_user_orm("viewer")
        app_role = _make_app_role_orm(
            "viewer",
            can_build=False,
            can_publish=False,
            can_export=True,
            can_nl_search=False,
        )
        db = _make_db(user, app_role)

        ctx = await get_current_user(token=token, db=db)

        assert ctx.can_build is False
        assert ctx.can_export is True


# ──────────────────────────────────────────────────────────────────────────────
# resolver — resolve_dynamic_values
# ──────────────────────────────────────────────────────────────────────────────


class TestResolver:
    def test_resolves_user_region_token(self):
        filters = [Filter(column="region", op="=", value="$user.region", scope="role")]
        resolved = resolve_dynamic_values(filters, {"region": "EMEA"})
        assert resolved[0].value == "EMEA"

    def test_resolves_token_inside_list_value(self):
        filters = [
            Filter(
                column="region",
                op="in",
                value=["$user.region", "GLOBAL"],
                scope="role",
            )
        ]
        resolved = resolve_dynamic_values(filters, {"region": "APAC"})
        assert resolved[0].value == ["APAC", "GLOBAL"]

    def test_missing_profile_key_raises_403(self):
        filters = [Filter(column="region", op="=", value="$user.region", scope="role")]

        with pytest.raises(HTTPException) as exc_info:
            resolve_dynamic_values(filters, {})

        assert exc_info.value.status_code == 403
        assert "region" in exc_info.value.detail

    def test_non_token_value_is_unchanged(self):
        filters = [Filter(column="status", op="=", value="active", scope="role")]
        resolved = resolve_dynamic_values(filters, {})
        assert resolved[0].value == "active"

    def test_numeric_value_is_unchanged(self):
        filters = [Filter(column="amount", op=">=", value=1000, scope="role")]
        resolved = resolve_dynamic_values(filters, {})
        assert resolved[0].value == 1000


# ──────────────────────────────────────────────────────────────────────────────
# validator — validate_user_filters
# ──────────────────────────────────────────────────────────────────────────────


class TestValidator:
    def _filter(self, column, op="=", value="EMEA", scope="dashboard"):
        return Filter(column=column, op=op, value=value, scope=scope)

    def test_valid_filter_passes(self):
        schema = _make_schema_orm()
        role = _make_app_role_orm()
        result = validate_user_filters([self._filter("region")], role, schema)
        assert len(result) == 1

    def test_unknown_column_raises_403(self):
        schema = _make_schema_orm()
        role = _make_app_role_orm()

        with pytest.raises(HTTPException) as exc_info:
            validate_user_filters([self._filter("nonexistent")], role, schema)

        assert exc_info.value.status_code == 403
        assert "nonexistent" in exc_info.value.detail

    def test_disallowed_column_raises_403(self):
        """Column exists in schema but is not in role.allowed_columns."""
        schema = _make_schema_orm()
        role = _make_app_role_orm(allowed_columns=["status"])  # region NOT allowed

        with pytest.raises(HTTPException) as exc_info:
            validate_user_filters([self._filter("region")], role, schema)

        assert exc_info.value.status_code == 403
        assert "allowed columns" in exc_info.value.detail.lower()

    def test_non_filterable_column_raises_403(self):
        schema = _make_schema_orm()
        role = _make_app_role_orm()

        with pytest.raises(HTTPException) as exc_info:
            validate_user_filters([self._filter("ssn")], role, schema)  # filterable=False

        assert exc_info.value.status_code == 403
        assert "filterable" in exc_info.value.detail.lower()

    def test_filter_within_role_in_bounds_passes(self):
        schema = _make_schema_orm()
        role = _make_app_role_orm(
            row_filters=[{"column": "region", "op": "in", "value": ["EMEA", "APAC"]}]
        )
        result = validate_user_filters([self._filter("region", op="=", value="EMEA")], role, schema)
        assert len(result) == 1

    def test_filter_outside_role_eq_bound_raises_403(self):
        """Role pins region=EMEA; user tries region=AMERICAS → rejected."""
        schema = _make_schema_orm()
        role = _make_app_role_orm(
            row_filters=[{"column": "region", "op": "=", "value": "EMEA"}]
        )

        with pytest.raises(HTTPException) as exc_info:
            validate_user_filters(
                [self._filter("region", op="=", value="AMERICAS")], role, schema
            )

        assert exc_info.value.status_code == 403
        assert "bounds" in exc_info.value.detail.lower()

    def test_filter_outside_role_in_bounds_raises_403(self):
        """Role allows in=[EMEA, APAC]; user tries in=[EMEA, AMERICAS] → rejected."""
        schema = _make_schema_orm()
        role = _make_app_role_orm(
            row_filters=[{"column": "region", "op": "in", "value": ["EMEA", "APAC"]}]
        )

        with pytest.raises(HTTPException) as exc_info:
            validate_user_filters(
                [self._filter("region", op="in", value=["EMEA", "AMERICAS"])],
                role,
                schema,
            )

        assert exc_info.value.status_code == 403

    def test_multiple_valid_filters_all_pass(self):
        schema = _make_schema_orm()
        role = _make_app_role_orm()
        filters = [
            self._filter("region"),
            self._filter("status", value="active"),
        ]
        result = validate_user_filters(filters, role, schema)
        assert len(result) == 2

    def test_allowed_columns_none_means_all_allowed(self):
        """When allowed_columns is None the column check is skipped."""
        schema = _make_schema_orm()
        role = _make_app_role_orm(allowed_columns=None)
        result = validate_user_filters([self._filter("amount", op=">=", value=0)], role, schema)
        assert len(result) == 1


# ──────────────────────────────────────────────────────────────────────────────
# get_filter_set — integration of all 4 levels
# ──────────────────────────────────────────────────────────────────────────────


class TestGetFilterSet:
    async def test_all_4_levels_assembled_in_correct_order(self):
        user_ctx = _make_user_ctx()
        app = _make_app_orm(
            locked_filters=[{"column": "tenant", "op": "=", "value": "acme"}]
        )
        app_role = _make_app_role_orm(
            row_filters=[{"column": "region", "op": "=", "value": "$user.region"}]
        )
        schema = _make_schema_orm()
        db = _make_db(app, app_role, schema)

        dashboard_filters = [Filter(column="status", op="=", value="active", scope="dashboard")]
        chart_filters = [Filter(column="amount", op=">=", value=100, scope="chart")]

        fs = await get_filter_set(
            chart_config=ChartConfig(table="sales_orders"),
            dashboard_filters=dashboard_filters,
            chart_filters=chart_filters,
            user=user_ctx,
            db=db,
        )

        assert isinstance(fs, FilterSet)

        # Level 1 — app locked filter
        assert len(fs.app_filters) == 1
        assert fs.app_filters[0].column == "tenant"
        assert fs.app_filters[0].scope == "app"

        # Level 2 — role filter with $user.region resolved to "EMEA"
        assert len(fs.role_filters) == 1
        assert fs.role_filters[0].column == "region"
        assert fs.role_filters[0].value == "EMEA"
        assert fs.role_filters[0].scope == "role"

        # Level 3 — dashboard
        assert len(fs.dashboard_filters) == 1
        assert fs.dashboard_filters[0].column == "status"
        assert fs.dashboard_filters[0].scope == "dashboard"

        # Level 4 — chart
        assert len(fs.chart_filters) == 1
        assert fs.chart_filters[0].column == "amount"
        assert fs.chart_filters[0].scope == "chart"

    async def test_user_from_wrong_app_raises_403(self):
        """App row not found → 403, not 401."""
        user_ctx = _make_user_ctx()
        db = _make_db(None)  # App.scalar_one_or_none() returns None

        with pytest.raises(HTTPException) as exc_info:
            await get_filter_set(
                chart_config=ChartConfig(table="sales_orders"),
                user=user_ctx,
                db=db,
            )

        assert exc_info.value.status_code == 403
        assert "app not found" in exc_info.value.detail.lower()

    async def test_dynamic_region_resolved_in_role_filters(self):
        user_ctx = _make_user_ctx()
        app = _make_app_orm()
        app_role = _make_app_role_orm(
            row_filters=[{"column": "region", "op": "=", "value": "$user.region"}]
        )
        schema = _make_schema_orm()
        db = _make_db(app, app_role, schema)

        fs = await get_filter_set(
            chart_config=ChartConfig(table="sales_orders"),
            user=user_ctx,
            db=db,
        )

        assert fs.role_filters[0].value == "EMEA"

    async def test_user_filter_on_disallowed_column_raises_403(self):
        user_ctx = _make_user_ctx()
        app = _make_app_orm()
        app_role = _make_app_role_orm(allowed_columns=["status"])  # region NOT allowed
        schema = _make_schema_orm()
        db = _make_db(app, app_role, schema)

        with pytest.raises(HTTPException) as exc_info:
            await get_filter_set(
                chart_config=ChartConfig(table="sales_orders"),
                dashboard_filters=[
                    Filter(column="region", op="=", value="EMEA", scope="dashboard")
                ],
                user=user_ctx,
                db=db,
            )

        assert exc_info.value.status_code == 403

    async def test_user_filter_value_outside_role_bounds_raises_403(self):
        user_ctx = _make_user_ctx()
        app = _make_app_orm()
        app_role = _make_app_role_orm(
            row_filters=[{"column": "region", "op": "=", "value": "EMEA"}]
        )
        schema = _make_schema_orm()
        db = _make_db(app, app_role, schema)

        with pytest.raises(HTTPException) as exc_info:
            await get_filter_set(
                chart_config=ChartConfig(table="sales_orders"),
                chart_filters=[
                    Filter(column="region", op="=", value="AMERICAS", scope="chart")
                ],
                user=user_ctx,
                db=db,
            )

        assert exc_info.value.status_code == 403

    async def test_unknown_table_raises_403(self):
        user_ctx = _make_user_ctx()
        app = _make_app_orm()
        app_role = _make_app_role_orm()
        db = _make_db(app, app_role, None)  # schema not found

        with pytest.raises(HTTPException) as exc_info:
            await get_filter_set(
                chart_config=ChartConfig(table="nonexistent_table"),
                user=user_ctx,
                db=db,
            )

        assert exc_info.value.status_code == 403
        assert "schema registry" in exc_info.value.detail.lower()

    async def test_empty_filters_produce_empty_levels_3_and_4(self):
        user_ctx = _make_user_ctx()
        app = _make_app_orm()
        app_role = _make_app_role_orm()
        schema = _make_schema_orm()
        db = _make_db(app, app_role, schema)

        fs = await get_filter_set(
            chart_config=ChartConfig(table="sales_orders"),
            user=user_ctx,
            db=db,
        )

        assert fs.dashboard_filters == []
        assert fs.chart_filters == []
