"""Reconcile payment columns and enum values for drifted databases.

Revision ID: e8f4a1b6c2d9
Revises: c7d2e4f8a1b3
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "e8f4a1b6c2d9"
down_revision: Union[str, Sequence[str], None] = "c7d2e4f8a1b3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE public.payments
            ADD COLUMN IF NOT EXISTS amount_due_kes integer,
            ADD COLUMN IF NOT EXISTS amount_mismatch boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS refund_required boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS mpesa_receipt varchar(50),
            ADD COLUMN IF NOT EXISTS merchant_request_id varchar(100),
            ADD COLUMN IF NOT EXISTS result_code integer,
            ADD COLUMN IF NOT EXISTS result_desc varchar(255),
            ADD COLUMN IF NOT EXISTS raw_callback jsonb,
            ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()
        """
    )
    op.execute(
        """
        UPDATE public.payments
        SET amount_due_kes = amount_kes
        WHERE amount_due_kes IS NULL
        """
    )
    op.execute(
        """
        UPDATE public.payments
        SET amount_mismatch = false
        WHERE amount_mismatch IS NULL
        """
    )
    op.execute(
        """
        UPDATE public.payments
        SET refund_required = false
        WHERE refund_required IS NULL
        """
    )
    op.execute(
        """
        UPDATE public.payments
        SET updated_at = now()
        WHERE updated_at IS NULL
        """
    )
    op.execute(
        """
        ALTER TABLE public.payments
            ALTER COLUMN amount_due_kes SET NOT NULL,
            ALTER COLUMN amount_mismatch SET DEFAULT false,
            ALTER COLUMN amount_mismatch SET NOT NULL,
            ALTER COLUMN refund_required SET DEFAULT false,
            ALTER COLUMN refund_required SET NOT NULL,
            ALTER COLUMN updated_at SET DEFAULT now(),
            ALTER COLUMN updated_at SET NOT NULL
        """
    )

    enum_exists = op.get_bind().scalar(
        sa.text("SELECT to_regtype('public.payment_status') IS NOT NULL")
    )
    with op.get_context().autocommit_block():
        if not enum_exists:
            op.execute(
                """
                CREATE TYPE public.payment_status AS ENUM
                    ('Pending', 'Paid', 'Completed', 'Failed',
                     'Cancelled', 'Timeout', 'Mismatched')
                """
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
                    f"ALTER TYPE public.payment_status "
                    f"ADD VALUE IF NOT EXISTS '{value}'"
                )

    op.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS ix_payments_mpesa_receipt
        ON public.payments (mpesa_receipt)
        """
    )


def downgrade() -> None:
    # This migration repairs potentially drifted production schemas. Dropping
    # columns or enum values could destroy live payment data, so it is forward-only.
    pass
