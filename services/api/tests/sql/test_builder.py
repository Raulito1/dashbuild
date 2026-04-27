"""Unit tests for the ChartConfig → SQL builder and config validator.

All tests are synchronous and require no live database or Snowflake connection.
App and SchemaRegistry objects are created with SimpleNamespace so we avoid
the SQLAlchemy session machinery.
"""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.rbac.filter_set import Filter, FilterSet
from app.schemas.chart_config import AggregatedMeasure, ChartConfig
from app.sql.builder import build_query
from app.sql.validator import validate_config

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_app(tables: list[str] = None) -> SimpleNamespace:
    return SimpleNamespace(table_whitelist=tables or ["FACT_HEADCOUNT"])


def _make_schema(columns: list[dict] = None) -> SimpleNamespace:
    if columns is None:
        columns = [
            {"name": "HIRE_DATE", "role": "dimension", "type": "date", "filterable": True},
            {"name": "REGION", "role": "dimension", "type": "string", "filterable": True},
            {"name": "HEADCOUNT", "role": "measure", "type": "number", "filterable": False},
            {"name": "SALARY", "role": "measure", "type": "number", "filterable": False},
        ]
    return SimpleNamespace(columns=columns)


def _empty_filter_set() -> FilterSet:
    return FilterSet()


def _make_bar_config(**overrides) -> ChartConfig:
    defaults = dict(
        table="FACT_HEADCOUNT",
        dimensions=["HIRE_DATE", "REGION"],
        measures=[AggregatedMeasure(column="HEADCOUNT", agg="SUM")],
        chart_type="bar",
        order_by="HIRE_DATE",
        order_dir="ASC",
        limit=500,
    )
    defaults.update(overrides)
    return ChartConfig(**defaults)


# ---------------------------------------------------------------------------
# 1. Simple bar chart config produces correct CTE structure
# ---------------------------------------------------------------------------


def test_simple_bar_chart_produces_cte_structure():
    config = _make_bar_config()
    sql, params = build_query(config, _empty_filter_set())

    # All three CTEs must appear in the correct order
    assert "WITH" in sql
    base_pos = sql.index("base AS")
    filtered_pos = sql.index("filtered AS")
    agg_pos = sql.index("aggregated AS")
    assert base_pos < filtered_pos < agg_pos

    # Final SELECT must reference aggregated
    assert "SELECT * FROM aggregated" in sql

    # ORDER BY and LIMIT present
    assert "ORDER BY HIRE_DATE ASC" in sql
    assert "LIMIT %(p_limit)s" in sql
    assert params["p_limit"] == 500


def test_bar_chart_base_cte_references_table():
    config = _make_bar_config()
    sql, _ = build_query(config, _empty_filter_set())
    assert "FROM FACT_HEADCOUNT" in sql


def test_bar_chart_aggregated_cte_contains_sum():
    config = _make_bar_config()
    sql, _ = build_query(config, _empty_filter_set())
    assert "SUM(HEADCOUNT)" in sql


def test_bar_chart_aggregated_cte_group_by_dimensions():
    config = _make_bar_config()
    sql, _ = build_query(config, _empty_filter_set())
    assert "GROUP BY HIRE_DATE, REGION" in sql


# ---------------------------------------------------------------------------
# 2. All 4 filter levels appear in the correct CTEs
# ---------------------------------------------------------------------------


def test_four_filter_levels_placed_in_correct_ctes():
    config = _make_bar_config()
    filter_set = FilterSet(
        app_filters=[Filter(column="APP_COL", op="=", value="app_val", scope="app")],
        role_filters=[Filter(column="ROLE_COL", op="=", value="role_val", scope="role")],
        dashboard_filters=[Filter(column="DASH_COL", op="=", value="dash_val", scope="dashboard")],
        chart_filters=[Filter(column="CHART_COL", op="=", value="chart_val", scope="chart")],
    )
    sql, params = build_query(config, filter_set)

    # Split the SQL into sections
    base_end = sql.index("filtered AS")
    filtered_end = sql.index("aggregated AS")

    base_section = sql[:base_end]
    filtered_section = sql[base_end:filtered_end]

    # Levels 1+2 must be in base CTE (not in filtered)
    assert "APP_COL" in base_section
    assert "ROLE_COL" in base_section
    assert "APP_COL" not in filtered_section
    assert "ROLE_COL" not in filtered_section

    # Levels 3+4 must be in filtered CTE
    assert "DASH_COL" in filtered_section
    assert "CHART_COL" in filtered_section

    # All four values must be parameterized (not appear as literals)
    assert "app_val" not in sql
    assert "role_val" not in sql
    assert "dash_val" not in sql
    assert "chart_val" not in sql

    # All four values must appear in params
    assert "app_val" in params.values()
    assert "role_val" in params.values()
    assert "dash_val" in params.values()
    assert "chart_val" in params.values()


# ---------------------------------------------------------------------------
# 3. "in" operator expands correctly to multiple params
# ---------------------------------------------------------------------------


def test_in_operator_expands_to_individual_params():
    config = _make_bar_config()
    filter_set = FilterSet(
        app_filters=[
            Filter(column="REGION", op="in", value=["EMEA", "APAC", "AMER"], scope="app")
        ]
    )
    sql, params = build_query(config, filter_set)

    assert "REGION IN (" in sql
    # Each value must be its own placeholder
    assert "%(p_REGION_0_0)s" in sql
    assert "%(p_REGION_0_1)s" in sql
    assert "%(p_REGION_0_2)s" in sql
    assert params["p_REGION_0_0"] == "EMEA"
    assert params["p_REGION_0_1"] == "APAC"
    assert params["p_REGION_0_2"] == "AMER"
    # Raw values must not be interpolated into the SQL
    assert "EMEA" not in sql
    assert "APAC" not in sql
    assert "AMER" not in sql


def test_not_in_operator_expands_correctly():
    config = _make_bar_config()
    filter_set = FilterSet(
        app_filters=[
            Filter(column="REGION", op="not_in", value=["EMEA"], scope="app")
        ]
    )
    sql, params = build_query(config, filter_set)

    assert "REGION NOT IN (" in sql
    assert "%(p_REGION_0_0)s" in sql
    assert params["p_REGION_0_0"] == "EMEA"


# ---------------------------------------------------------------------------
# 4. "between" operator produces correct bounds params
# ---------------------------------------------------------------------------


def test_between_operator_produces_low_high_params():
    config = _make_bar_config()
    filter_set = FilterSet(
        app_filters=[
            Filter(
                column="HIRE_DATE",
                op="between",
                value=["2023-01-01", "2023-12-31"],
                scope="app",
            )
        ]
    )
    sql, params = build_query(config, filter_set)

    assert "HIRE_DATE BETWEEN %(p_HIRE_DATE_0_low)s AND %(p_HIRE_DATE_0_high)s" in sql
    assert params["p_HIRE_DATE_0_low"] == "2023-01-01"
    assert params["p_HIRE_DATE_0_high"] == "2023-12-31"
    # Raw values must not appear in SQL
    assert "2023-01-01" not in sql
    assert "2023-12-31" not in sql


# ---------------------------------------------------------------------------
# 5. Unknown column raises 400
# ---------------------------------------------------------------------------


def test_unknown_dimension_raises_400():
    config = _make_bar_config(dimensions=["NONEXISTENT_COL", "REGION"])
    app = _make_app()
    schema = _make_schema()

    with pytest.raises(HTTPException) as exc_info:
        validate_config(config, app, schema)

    assert exc_info.value.status_code == 400
    assert "NONEXISTENT_COL" in exc_info.value.detail


def test_unknown_measure_raises_400():
    config = _make_bar_config(
        measures=[AggregatedMeasure(column="GHOST_COLUMN", agg="SUM")]
    )
    app = _make_app()
    schema = _make_schema()

    with pytest.raises(HTTPException) as exc_info:
        validate_config(config, app, schema)

    assert exc_info.value.status_code == 400
    assert "GHOST_COLUMN" in exc_info.value.detail


def test_dimension_with_measure_role_raises_400():
    """A column that exists but has the wrong role must be rejected."""
    config = _make_bar_config(dimensions=["HEADCOUNT"])  # HEADCOUNT is a measure
    app = _make_app()
    schema = _make_schema()

    with pytest.raises(HTTPException) as exc_info:
        validate_config(config, app, schema)

    assert exc_info.value.status_code == 400
    assert "HEADCOUNT" in exc_info.value.detail


# ---------------------------------------------------------------------------
# 6. Table not in whitelist raises 403
# ---------------------------------------------------------------------------


def test_table_not_in_whitelist_raises_403():
    config = _make_bar_config(table="SECRET_TABLE")
    app = _make_app(tables=["FACT_HEADCOUNT", "DIM_EMPLOYEE"])
    schema = _make_schema()

    with pytest.raises(HTTPException) as exc_info:
        validate_config(config, app, schema)

    assert exc_info.value.status_code == 403
    assert "SECRET_TABLE" in exc_info.value.detail


def test_empty_whitelist_raises_403():
    config = _make_bar_config()
    app = _make_app(tables=[])
    schema = _make_schema()

    with pytest.raises(HTTPException) as exc_info:
        validate_config(config, app, schema)

    assert exc_info.value.status_code == 403


# ---------------------------------------------------------------------------
# 7. Limit > 5000 raises 400 (Pydantic + validator guard)
# ---------------------------------------------------------------------------


def test_pydantic_rejects_limit_over_5000():
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        ChartConfig(
            table="FACT_HEADCOUNT",
            dimensions=[],
            measures=[],
            limit=9999,
        )


def test_validator_rejects_limit_over_5000_if_bypassed():
    """Defensive check: validator also rejects over-limit configs."""
    # Construct a config object bypassing Pydantic validation
    config = ChartConfig.model_construct(
        table="FACT_HEADCOUNT",
        dimensions=[],
        measures=[],
        chart_type="bar",
        order_by=None,
        order_dir="ASC",
        limit=9999,
    )
    app = _make_app()
    schema = _make_schema()

    with pytest.raises(HTTPException) as exc_info:
        validate_config(config, app, schema)

    assert exc_info.value.status_code == 400
    assert "5000" in exc_info.value.detail


# ---------------------------------------------------------------------------
# 8. No SQL injection via filter values (parameterized check)
# ---------------------------------------------------------------------------


def test_sql_injection_via_filter_value_is_parameterized():
    """A malicious filter value must never appear verbatim in the SQL string."""
    malicious_value = "'; DROP TABLE FACT_HEADCOUNT; --"
    config = _make_bar_config()
    filter_set = FilterSet(
        chart_filters=[
            Filter(column="REGION", op="=", value=malicious_value, scope="chart")
        ]
    )
    sql, params = build_query(config, filter_set)

    # The literal injection string must NOT be in the SQL
    assert malicious_value not in sql
    # It must only appear as a param value
    assert malicious_value in params.values()


def test_sql_injection_via_in_list_is_parameterized():
    malicious = ["legit", "'; DELETE FROM users; --"]
    config = _make_bar_config()
    filter_set = FilterSet(
        chart_filters=[
            Filter(column="REGION", op="in", value=malicious, scope="chart")
        ]
    )
    sql, params = build_query(config, filter_set)

    for v in malicious:
        assert v not in sql
    assert all(v in params.values() for v in malicious)


def test_valid_config_passes_validation():
    config = _make_bar_config()
    app = _make_app()
    schema = _make_schema()
    # Should not raise
    validate_config(config, app, schema)
