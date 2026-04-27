from __future__ import annotations

import uuid

from sqlalchemy import ARRAY, Boolean, ForeignKey, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.postgres import Base


class AppRole(Base):
    __tablename__ = "app_roles"
    __table_args__ = (UniqueConstraint("app_id", "role", name="uq_app_roles_app_role"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    app_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("apps.id"), nullable=True
    )
    role: Mapped[str] = mapped_column(Text, nullable=False)
    row_filters: Mapped[dict] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    allowed_columns: Mapped[list[str] | None] = mapped_column(
        ARRAY(Text), nullable=True
    )
    can_build: Mapped[bool] = mapped_column(Boolean, server_default="false")
    can_publish: Mapped[bool] = mapped_column(Boolean, server_default="false")
    can_export: Mapped[bool] = mapped_column(Boolean, server_default="false")
    can_nl_search: Mapped[bool] = mapped_column(Boolean, server_default="false")

    # Relationships
    app: Mapped["App"] = relationship(back_populates="app_roles")  # noqa: F821
