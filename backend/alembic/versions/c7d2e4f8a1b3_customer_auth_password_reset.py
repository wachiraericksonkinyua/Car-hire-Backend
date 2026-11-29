"""Add customer auth role and password reset tokens.

Revision ID: c7d2e4f8a1b3
Revises: a6c3e9f1d4b8
"""

from typing import Sequence, Union

from alembic import op

revision: str = "c7d2e4f8a1b3"
down_revision: Union[str, Sequence[str], None] = "a6c3e9f1d4b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute(
            "ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'customer'"
        )

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
            id uuid PRIMARY KEY,
            user_id uuid NOT NULL
                REFERENCES public.users(id) ON DELETE CASCADE,
            token_hash varchar(128) NOT NULL UNIQUE,
            expires_at timestamptz NOT NULL,
            used_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_password_reset_tokens_user_id
        ON public.password_reset_tokens (user_id)
        """
    )
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_password_reset_tokens_token_hash
        ON public.password_reset_tokens (token_hash)
        """
    )


def downgrade() -> None:
    op.execute(
        "DROP INDEX IF EXISTS public.ix_password_reset_tokens_token_hash"
    )
    op.execute(
        "DROP INDEX IF EXISTS public.ix_password_reset_tokens_user_id"
    )
    op.execute("DROP TABLE IF EXISTS public.password_reset_tokens")
