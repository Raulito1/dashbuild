from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ARRAY, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.postgres import Base


class App(Base):
    __tablename__ = "apps"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    table_whitelist: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, server_default="{}"
    )
    locked_filters: Mapped[dict] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    # Relationships
    users: Mapped[list["User"]] = relationship(back_populates="app")  # noqa: F821
    app_roles: Mapped[list["AppRole"]] = relationship(back_populates="app")  # noqa: F821
    charts: Mapped[list["Chart"]] = relationship(back_populates="app")  # noqa: F821
    dashboards: Mapped[list["Dashboard"]] = relationship(back_populates="app")  # noqa: F821
    schema_entries: Mapped[list["SchemaRegistry"]] = relationship(back_populates="app")  # noqa: F821
