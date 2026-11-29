"""Store M-Pesa result details and terminal payment states.

Revision ID: a6c3e9f1d4b8
Revises: d9e4a6b8c2f1
Create Date: 2026-11-29
"""

from typing import Sequence, Union

from alembic import op

revision: str = "a6c3e9f1d4b8"
down_revision: Union[str, Sequence[str], None] = "d9e4a6b8c2f1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        for value in ("Paid", "Cancelled", "Timeout"):
            op.execute(
                f"ALTER TYPE public.payment_status "
                f"ADD VALUE IF NOT EXISTS '{value}'"
            )

    op.execute(
        """
        ALTER TABLE public.payments
            ADD COLUMN IF NOT EXISTS merchant_request_id varchar(100),
            ADD COLUMN IF NOT EXISTS result_code integer,
            ADD COLUMN IF NOT EXISTS result_desc varchar(255),
            ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE public.payments
            DROP COLUMN IF EXISTS updated_at,
            DROP COLUMN IF EXISTS result_desc,
            DROP COLUMN IF EXISTS result_code,
            DROP COLUMN IF EXISTS merchant_request_id
        """
    )
    # PostgreSQL cannot remove values from an enum type.
