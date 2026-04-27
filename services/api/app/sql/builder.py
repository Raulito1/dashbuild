"""ChartConfig → parameterized Snowflake SQL builder.

All user-supplied values are emitted as %(param_name)s placeholders; column
and table identifiers are never interpolated from untrusted input (they are
validated by validate_config before this function is called).
"""

from __future__ import annotations

import re
import textwrap
from typing import Any

from app.rbac.filter_set import Filter, FilterSet
from app.schemas.chart_config import ChartConfig

# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def build_query(config: ChartConfig, filter_set: FilterSet) -> tuple[str, dict]:
    """Convert a validated ChartConfig + FilterSet into (sql, params).

    Returns a tuple of:
      - sql: ready-to-execute Snowflake SQL string with %(name)s placeholders
      - params: dict mapping placeholder names to their safe, parameterized values

    CTE layout
    ----------
    base       — raw columns from table, locked filters applied (levels 1+2)
    filtered   — user-supplied filters applied (levels 3+4)
    aggregated — GROUP BY + aggregate expressions
    """
    params: dict[str, Any] = {}

    # ---- locked filters: app (level 1) + role (level 2) ----
    locked = filter_set.app_filters + filter_set.role_filters
    locked_where, params = _build_where_clause(locked, params, base_offset=0)

    # ---- user filters: dashboard (level 3) + chart (level 4) ----
    user = filter_set.dashboard_filters + filter_set.chart_filters
    user_where, params = _build_where_clause(user, params, base_offset=len(locked))

    # ---- SELECT columns for base CTE (raw, unaggregated) ----
    raw_cols: list[str] = list(config.dimensions) + [m.column for m in config.measures]
    base_select = ", ".join(raw_cols) if raw_cols else "*"

    # ---- SELECT for aggregated CTE ----
    agg_parts: list[str] = list(config.dimensions)
    for m in config.measures:
        label = f"{m.column.lower()}_{m.agg.lower()}"
        agg_parts.append(f"{m.agg}({m.column}) AS {label}")
    agg_select = ", ".join(agg_parts) if agg_parts else "*"

    # ---- GROUP BY ----
    group_by_clause = (
        f"GROUP BY {', '.join(config.dimensions)}" if config.dimensions else ""
    )

    # ---- ORDER BY ----
    if config.order_by:
        order_clause = f"ORDER BY {config.order_by} {config.order_dir}"
    else:
        order_clause = ""

    # ---- LIMIT — always parameterized ----
    params["p_limit"] = config.limit

    # ---- assemble CTEs ----
    base_where = f"WHERE {locked_where}" if locked_where else ""
    filtered_where = f"WHERE {user_where}" if user_where else ""

    sql = textwrap.dedent(f"""\
        WITH
          base AS (
            SELECT {base_select}
            FROM {config.table}
            {base_where}
          ),
          filtered AS (
            SELECT * FROM base
            {filtered_where}
          ),
          aggregated AS (
            SELECT {agg_select}
            FROM filtered
            {group_by_clause}
          )
        SELECT * FROM aggregated
        {order_clause}
        LIMIT %(p_limit)s""")

    # Collapse runs of blank lines that arise when optional clauses are empty
    sql = _collapse_blank_lines(sql)

    return sql, params


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------


def _safe_param_name(col: str) -> str:
    """Sanitize a column name for use as a %(param_name)s placeholder key."""
    return re.sub(r"[^a-zA-Z0-9_]", "_", col)


def _build_where_clause(
    filters: list[Filter],
    params: dict[str, Any],
    base_offset: int,
) -> tuple[str, dict]:
    """Emit AND-joined predicates for a list of filters.

    Param names follow the convention:
      single value:  p_{col}_{global_idx}
      in / not_in:   p_{col}_{global_idx}_{value_idx}
      between:       p_{col}_{global_idx}_low / p_{col}_{global_idx}_high

    ``base_offset`` ensures param names are globally unique across CTEs when
    the same column appears in multiple filter levels.
    """
    if not filters:
        return "", params

    clauses: list[str] = []

    for i, f in enumerate(filters):
        col = f.column
        safe = _safe_param_name(col)
        idx = base_offset + i

        if f.op in ("=", "!=", ">=", "<=", "like"):
            pname = f"p_{safe}_{idx}"
            clauses.append(f"{col} {f.op} %({pname})s")
            params[pname] = f.value

        elif f.op in ("in", "not_in"):
            values: list = f.value if isinstance(f.value, list) else [f.value]
            placeholders = []
            for j, v in enumerate(values):
                pname = f"p_{safe}_{idx}_{j}"
                placeholders.append(f"%({pname})s")
                params[pname] = v
            op_str = "IN" if f.op == "in" else "NOT IN"
            clauses.append(f"{col} {op_str} ({', '.join(placeholders)})")

        elif f.op == "between":
            bounds: list = f.value if isinstance(f.value, list) else [f.value, f.value]
            pname_low = f"p_{safe}_{idx}_low"
            pname_high = f"p_{safe}_{idx}_high"
            clauses.append(f"{col} BETWEEN %({pname_low})s AND %({pname_high})s")
            params[pname_low] = bounds[0]
            params[pname_high] = bounds[1]

    return " AND ".join(clauses), params


def _collapse_blank_lines(sql: str) -> str:
    """Remove consecutive blank lines produced by empty optional clauses."""
    lines = sql.splitlines()
    result: list[str] = []
    prev_blank = False
    for line in lines:
        is_blank = not line.strip()
        if is_blank and prev_blank:
            continue
        result.append(line)
        prev_blank = is_blank
    return "\n".join(result)
