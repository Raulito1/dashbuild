from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

FilterOp = Literal["=", "!=", "in", "not_in", "between", ">=", "<=", "like"]
FilterScope = Literal["app", "role", "dashboard", "chart"]


@dataclass
class Filter:
    column: str
    op: FilterOp
    value: Any
    scope: FilterScope


@dataclass
class FilterSet:
    app_filters: list[Filter] = field(default_factory=list)       # level 1 — locked, from apps.locked_filters
    role_filters: list[Filter] = field(default_factory=list)      # level 2 — locked, from app_roles.row_filters
    dashboard_filters: list[Filter] = field(default_factory=list) # level 3 — user supplied, validated
    chart_filters: list[Filter] = field(default_factory=list)     # level 4 — user supplied, validated
