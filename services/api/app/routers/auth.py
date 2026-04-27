from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt as _bcrypt
from fastapi import APIRouter, Depends, HTTPException
from jose import jwt
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.postgres import get_db
from app.models.user_model import User
from app.rbac.deps import JWT_ALGORITHM, JWT_SECRET

router = APIRouter(prefix="/auth", tags=["auth"])

JWT_EXPIRE_HOURS = int(os.environ.get("JWT_EXPIRE_HOURS", "24"))


def _verify_password(plain: str, hashed: str) -> bool:
    return _bcrypt.checkpw(plain.encode(), hashed.encode())


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class LoginUser(BaseModel):
    id: str
    email: str
    role: str
    app_id: str | None


class LoginResponse(BaseModel):
    token: str
    user: LoginUser


@router.post("/login", response_model=LoginResponse)
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)) -> LoginResponse:
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()

    if user is None or not _verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    expire = datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRE_HOURS)
    token = jwt.encode(
        {"sub": str(user.id), "email": user.email, "role": user.role, "exp": expire},
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )

    return LoginResponse(
        token=token,
        user=LoginUser(
            id=str(user.id),
            email=user.email,
            role=user.role,
            app_id=str(user.app_id) if user.app_id else None,
        ),
    )
