from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, JSON
from sqlalchemy.orm import Mapped, mapped_column

from database import Base


class Institution(Base):
    __tablename__ = "institutions"

    institution_id: Mapped[str] = mapped_column(
        String(50), primary_key=True
    )

    institution_name: Mapped[str] = mapped_column(
        String(200), nullable=False
    )

    institution_type: Mapped[str] = mapped_column(
        String(50), nullable=False
    )

    email: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False, index=True
    )

    address: Mapped[str] = mapped_column(
        Text, nullable=False
    )

    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="PENDING"
    )

    fabric_tx_id: Mapped[str | None] = mapped_column(
        String(128), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )



class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    email: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False, index=True
    )

    full_name: Mapped[str] = mapped_column(
        String(150), nullable=False
    )

    password_hash: Mapped[str] = mapped_column(
        String(255), nullable=False
    )

    role: Mapped[str] = mapped_column(
        String(30), nullable=False, index=True
    )

    institution_id: Mapped[str | None] = mapped_column(
        ForeignKey("institutions.institution_id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )

    student_id: Mapped[str | None] = mapped_column(
        String(100), nullable=True, index=True
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class CredentialQRToken(Base):
    __tablename__ = "credential_qr_tokens"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    credential_id: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        index=True
    )

    token_hash: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        unique=True
    )

    created_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False
    )

    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    event_type: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        index=True
    )

    credential_id: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        index=True
    )

    institution_id: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
        index=True
    )

    actor_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    actor_role: Mapped[str | None] = mapped_column(
        String(30),
        nullable=True
    )

    description: Mapped[str] = mapped_column(
        String(300),
        nullable=False
    )

    transaction_id: Mapped[str | None] = mapped_column(
        String(128),
        nullable=True
    )

    details: Mapped[dict | None] = mapped_column(
        JSON,
        nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True
    )
