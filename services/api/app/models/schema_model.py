from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.postgres import Base


class SchemaRegistry(Base):
    __tablename__ = "schema_registry"
    __table_args__ = (
        UniqueConstraint("app_id", "table_name", name="uq_schema_registry_app_table"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    app_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("apps.id"), nullable=True
    )
    table_name: Mapped[str] = mapped_column(Text, nullable=False)
    label: Mapped[str] = mapped_column(Text, nullable=False)
    columns: Mapped[list] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    synced_at: Mapped[datetime] = mapped_column(server_default=func.now())

    # Relationships
    app: Mapped["App"] = relationship(back_populates="schema_entries")  # noqa: F821
