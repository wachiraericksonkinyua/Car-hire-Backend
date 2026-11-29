"""Store M-Pesa result details and terminal payment states.

Revision ID: a6c3e9f1d4b8
Revises: d9e4a6b8c2f1
Create Date: 2026-11-29
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "a6c3e9f1d4b8"
down_revision: Union[str, Sequence[str], None] = "d9e4a6b8c2f1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    for value in ("Paid", "Cancelled", "Timeout"):
        op.execute(
            f"ALTER TYPE payment_status ADD VALUE IF NOT EXISTS '{value}'"
        )
    op.add_column(
        "payments",
        sa.Column("merchant_request_id", sa.String(length=100), nullable=True),
    )
    op.add_column("payments", sa.Column("result_code", sa.Integer(), nullable=True))
    op.add_column(
        "payments", sa.Column("result_desc", sa.String(length=255), nullable=True)
    )
    op.add_column(
        "payments",
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )


def downgrade() -> None:
    op.drop_column("payments", "updated_at")
    op.drop_column("payments", "result_desc")
    op.drop_column("payments", "result_code")
    op.drop_column("payments", "merchant_request_id")
    # PostgreSQL cannot remove values from an enum type.
