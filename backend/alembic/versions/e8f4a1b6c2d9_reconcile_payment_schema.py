"""Reconcile payment columns and enum values for drifted databases.

Revision ID: e8f4a1b6c2d9
Revises: c7d2e4f8a1b3
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "e8f4a1b6c2d9"
down_revision: Union[str, Sequence[str], None] = "c7d2e4f8a1b3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_names() -> set[str]:
    inspector = sa.inspect(op.get_bind())
    return {column["name"] for column in inspector.get_columns("payments")}


def upgrade() -> None:
    bind = op.get_bind()
    existing = _column_names()

    missing_columns = {
        "amount_due_kes": sa.Column("amount_due_kes", sa.Integer(), nullable=True),
        "amount_mismatch": sa.Column(
            "amount_mismatch",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        "refund_required": sa.Column(
            "refund_required",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        "mpesa_receipt": sa.Column("mpesa_receipt", sa.String(length=50), nullable=True),
        "merchant_request_id": sa.Column(
            "merchant_request_id", sa.String(length=100), nullable=True
        ),
        "result_code": sa.Column("result_code", sa.Integer(), nullable=True),
        "result_desc": sa.Column("result_desc", sa.String(length=255), nullable=True),
        "raw_callback": sa.Column(
            "raw_callback", postgresql.JSONB(astext_type=sa.Text()), nullable=True
        ),
        "updated_at": sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    }

    for name, column in missing_columns.items():
        if name not in existing:
            op.add_column("payments", column)

    if "amount_due_kes" not in existing:
        op.execute(
            "UPDATE payments SET amount_due_kes = amount_kes "
            "WHERE amount_due_kes IS NULL"
        )
        op.alter_column(
            "payments",
            "amount_due_kes",
            existing_type=sa.Integer(),
            nullable=False,
        )

    enum_exists = bind.scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_status')")
    )
    if not enum_exists:
        op.execute(
            "CREATE TYPE payment_status AS ENUM "
            "('Pending', 'Paid', 'Completed', 'Failed', 'Cancelled', 'Timeout', 'Mismatched')"
        )
    else:
        for value in (
            "Pending",
            "Paid",
            "Completed",
            "Failed",
            "Cancelled",
            "Timeout",
            "Mismatched",
        ):
            op.execute(
                f"ALTER TYPE payment_status ADD VALUE IF NOT EXISTS '{value}'"
            )

    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS ix_payments_mpesa_receipt "
        "ON payments (mpesa_receipt)"
    )


def downgrade() -> None:
    # This migration repairs potentially drifted production schemas. Dropping
    # columns or enum values could destroy live payment data, so it is forward-only.
    pass
