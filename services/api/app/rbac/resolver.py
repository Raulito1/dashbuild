from __future__ import annotations

import re

from fastapi import HTTPException

from app.rbac.filter_set import Filter

_TOKEN_RE = re.compile(r"^\$user\.(.+)$")


def resolve_dynamic_values(filters: list[Filter], user_profile: dict) -> list[Filter]:
    """Replace $user.X tokens in filter values with actual values from the user profile.

    Raises HTTPException(403) if a required profile key is missing.
    """
    resolved: list[Filter] = []
    for f in filters:
        value = _resolve_value(f.value, user_profile)
        resolved.append(Filter(column=f.column, op=f.op, value=value, scope=f.scope))
    return resolved


def _resolve_value(value: object, profile: dict) -> object:
    if isinstance(value, str):
        m = _TOKEN_RE.match(value)
        if m:
            key = m.group(1)
            if key not in profile:
                raise HTTPException(
                    status_code=403,
                    detail=f"User profile is missing required field: '{key}'",
                )
            return profile[key]
        return value

    if isinstance(value, list):
        return [_resolve_value(v, profile) for v in value]

    return value
