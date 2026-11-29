"""Pydantic schemas for authentication requests and responses."""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr


class LoginRequest(BaseModel):
    """Customer/staff login accepts an email or a Kenyan phone number."""

    email: str | None = None
    identifier: str | None = None
    password: str


class RegisterRequest(BaseModel):
    full_name: str
    phone: str
    email: EmailStr
    password: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    password: str


class UserResponse(BaseModel):
    """Public user data we are comfortable returning to the browser.

    Note: `password_hash` is intentionally absent.
    """

    # `from_attributes=True` lets us validate directly from a SQLAlchemy
    # `User` object (`UserResponse.model_validate(user)`).
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    full_name: str
    role: str
    is_active: bool
    phone: str | None = None
    avatar_url: str | None = None


class TokenResponse(BaseModel):
    """Access token held in memory by the client, plus the current user."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse
