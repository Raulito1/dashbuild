from __future__ import annotations

from fastapi import HTTPException

from app.rbac.filter_set import Filter


def validate_user_filters(
    user_filters: list[Filter],
    role,      # AppRole ORM row
    schema,    # SchemaRegistry ORM row
) -> list[Filter]:
    """Validate user-supplied filters against the schema registry and role permissions.

    Checks (in order):
      a) Column must exist in schema_registry for this table
      b) Column must be in role.allowed_columns (if allowed_columns is not null)
      c) Column must have filterable=true in schema
      d) Filter value must not exceed the role's row_filter bounds for that column

    Returns the validated filters unchanged, or raises HTTPException(403).
    """
    schema_cols: dict[str, dict] = {
        col["name"]: col for col in (schema.columns or [])
    }
    role_filter_by_col = _index_role_filters(role)

    for uf in user_filters:
        # a) Column must exist in schema registry
        if uf.column not in schema_cols:
            raise HTTPException(
                status_code=403,
                detail=(
                    f"Column '{uf.column}' not found in schema registry "
                    f"for table '{schema.table_name}'"
                ),
            )

        col_meta = schema_cols[uf.column]

        # b) Column must be in role.allowed_columns (if restriction exists)
        if role.allowed_columns is not None and uf.column not in role.allowed_columns:
            raise HTTPException(
                status_code=403,
                detail=f"Column '{uf.column}' is not in the allowed columns for this role",
            )

        # c) Column must be filterable
        if not col_meta.get("filterable", False):
            raise HTTPException(
                status_code=403,
                detail=f"Column '{uf.column}' is not filterable",
            )

        # d) Value must be a subset of the role's row_filter for this column
        if uf.column in role_filter_by_col:
            role_filter = role_filter_by_col[uf.column]
            if not _is_subset(uf, role_filter):
                raise HTTPException(
                    status_code=403,
                    detail=(
                        f"Filter value for column '{uf.column}' exceeds role-level "
                        f"row filter bounds (op={role_filter.op!r}, value={role_filter.value!r})"
                    ),
                )

    return user_filters


# ──────────────────────────────────────────────────────────────────────────────
# Internal helpers
# ──────────────────────────────────────────────────────────────────────────────

def _index_role_filters(role) -> dict[str, Filter]:
    """Build a column → Filter lookup from role.row_filters (JSONB list of dicts)."""
    index: dict[str, Filter] = {}
    for rf in role.row_filters or []:
        if isinstance(rf, dict):
            f = Filter(
                column=rf["column"],
                op=rf["op"],
                value=rf["value"],
                scope="role",
            )
        else:
            f = rf  # already a Filter instance
        index[f.column] = f
    return index


def _is_subset(user_filter: Filter, role_filter: Filter) -> bool:
    """Return True if user_filter is a valid subset of role_filter."""
    u_op, u_val = user_filter.op, user_filter.value
    r_op, r_val = role_filter.op, role_filter.value

    if r_op == "=":
        # Role is pinned to a single value
        if u_op == "=":
            return u_val == r_val
        if u_op == "in":
            return isinstance(u_val, list) and all(v == r_val for v in u_val)
        return False

    if r_op == "in":
        r_set = set(r_val) if isinstance(r_val, list) else {r_val}
        if u_op == "=":
            return u_val in r_set
        if u_op == "in":
            return isinstance(u_val, list) and set(u_val).issubset(r_set)
        return False

    if r_op == "not_in":
        r_excl = set(r_val) if isinstance(r_val, list) else {r_val}
        if u_op == "=":
            return u_val not in r_excl
        if u_op == "in":
            return isinstance(u_val, list) and not set(u_val).intersection(r_excl)
        return False

    if r_op == "between":
        lo, hi = r_val[0], r_val[1]
        if u_op == "=":
            return lo <= u_val <= hi
        if u_op == "between":
            return u_val[0] >= lo and u_val[1] <= hi
        if u_op == ">=":
            return u_val >= lo
        if u_op == "<=":
            return u_val <= hi
        return False

    if r_op == ">=":
        if u_op in ("=", ">="):
            return u_val >= r_val
        return False

    if r_op == "<=":
        if u_op in ("=", "<="):
            return u_val <= r_val
        return False

    # Unknown role op — allow by default to avoid false positives
    return True
