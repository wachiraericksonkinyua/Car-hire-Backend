# Gari Poa — Project & Tech Overview

## What the project is

**Gari Poa** is a car hire management platform for Kenya. It allows customers
to hire vehicles and lets staff manage the fleet, bookings and related records.

- **Scope:** single-tenant MVP — all application data lives in PostgreSQL.
- **Money:** stored as integer Kenyan Shillings (KES, no floats).
- **Datetimes:** stored as `TIMESTAMPTZ`, returned as UTC ISO strings.

## Tech stack

### Backend (`backend/`)

- **Python 3.12** + **FastAPI** (ASGI)
- **Async SQLAlchemy** (async ORM) + **PostgreSQL**
- **Alembic** for database migrations
- **Pydantic** for request/response schemas
- **JWT** for access-token auth, **Fernet** for PII encryption

### Frontend

- **React 19** + **Vite**
- Two apps sharing one package:
  - `frontend/apps/web` — customer website
  - `frontend/apps/admin` — staff workspace
- Shared code in `frontend/packages/frontend`

### Infra & tooling

- **Docker Compose** for PostgreSQL (app on host port 5433, test DB included)
- **pytest** — backend tests run against PostgreSQL only (never SQLite)
- API base path: `/api/v1`

## Quick reference

| Layer | Tech |
|---|---|
| API framework | FastAPI |
| Database | PostgreSQL (async SQLAlchemy) |
| Auth | JWT + Fernet encryption |
| Validation | Pydantic |
| Frontend | React 19 + Vite |
| Tests | pytest (PostgreSQL), Playwright (e2e) |

For setup, testing and full API/auth details see the [README](README.md).
