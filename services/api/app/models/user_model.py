from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.postgres import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    email: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    app_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("apps.id"), nullable=True
    )
    role: Mapped[str] = mapped_column(Text, nullable=False)
    profile: Mapped[dict] = mapped_column(
        JSONB, nullable=False, server_default="{}"
    )
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    # Relationships
    app: Mapped["App"] = relationship(back_populates="users")  # noqa: F821
    charts: Mapped[list["Chart"]] = relationship(  # noqa: F821
        back_populates="owner", foreign_keys="Chart.owner_id"
    )
    dashboards: Mapped[list["Dashboard"]] = relationship(  # noqa: F821
        back_populates="owner", foreign_keys="Dashboard.owner_id"
    )
