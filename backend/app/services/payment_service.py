"""M-Pesa payment logic: STK Push initiation and callback fulfilment."""

import base64
import logging
from datetime import datetime
from datetime import timedelta
from urllib.parse import urlsplit
from uuid import UUID

import httpx
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import SessionLocal
from app.core.config import get_settings
from app.models.booking import Booking, BookingStatus
from app.models.payment import Payment, PaymentStatus
from app.services.audit_service import record_audit, snapshot
from app.services.availability_service import has_booking_conflict
from app.utils.time import as_utc, utc_now

logger = logging.getLogger("autohire.payments")
_last_reconcile_db_error: str | None = None
_stk_query_retry_state: dict[UUID, tuple[int, datetime]] = {}
_STK_QUERY_RETRY_BASE_SECONDS = 60
_STK_QUERY_RETRY_MAX_SECONDS = 900


def _defer_stk_query(payment: Payment) -> int:
    now = utc_now()
    attempts, _ = _stk_query_retry_state.get(payment.id, (0, now))
    attempts = min(attempts + 1, 5)
    delay = min(
        _STK_QUERY_RETRY_BASE_SECONDS * (2 ** (attempts - 1)),
        _STK_QUERY_RETRY_MAX_SECONDS,
    )
    _stk_query_retry_state[payment.id] = (
        attempts,
        now + timedelta(seconds=delay),
    )
    payment.updated_at = now
    return delay


class PaymentError(Exception):
    """Base class for payment-related failures."""


class BookingNotFoundError(PaymentError):
    """The booking being paid for does not exist."""


class PaymentNotFoundError(PaymentError):
    """No payment matches the callback's CheckoutRequestID."""


class BookingNotPayableError(PaymentError):
    """The booking is not in a state that can be paid online."""


class HoldExpiredError(PaymentError):
    """The reservation hold has already expired."""


class DuplicatePaymentError(PaymentError):
    """A completed payment already exists for this booking."""


class DuplicateReceiptError(PaymentError):
    """This M-Pesa receipt has already been used on another payment."""


class MpesaRequestError(PaymentError):
    """Safaricom rejected the request or returned an unexpected response."""


def _require_mpesa_config() -> None:
    """Fail with a clear message when Daraja credentials are missing."""
    settings = get_settings()
    missing = [
        name
        for name, value in {
            "MPESA_CONSUMER_KEY": settings.MPESA_CONSUMER_KEY,
            "MPESA_CONSUMER_SECRET": settings.MPESA_CONSUMER_SECRET,
            "MPESA_PASSKEY": settings.MPESA_PASSKEY,
            "MPESA_CALLBACK_URL": settings.MPESA_CALLBACK_URL,
        }.items()
        if not value
    ]
    if missing:
        raise MpesaRequestError(
            "Missing M-Pesa settings: " + ", ".join(missing)
        )
    callback = urlsplit(settings.MPESA_CALLBACK_URL)
    if (
        callback.scheme != "https"
        or not callback.hostname
        or callback.hostname.lower() == "localhost"
        or callback.hostname.lower().endswith(".localhost")
        or callback.hostname in {"127.0.0.1", "::1"}
    ):
        raise MpesaRequestError(
            "MPESA_CALLBACK_URL must be a public HTTPS URL"
        )


async def _get_access_token() -> str:
    """Ask Safaricom for an OAuth bearer token (client credentials)."""
    settings = get_settings()

    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.get(
            f"{settings.MPESA_BASE_URL}/oauth/v1/generate",
            params={"grant_type": "client_credentials"},
            auth=(
                settings.MPESA_CONSUMER_KEY,
                settings.MPESA_CONSUMER_SECRET,
            ),
        )
        response.raise_for_status()
        return response.json()["access_token"]


async def _send_stk_push(
    phone: str,
    amount: int,
    booking_id: UUID,
) -> dict:
    """POST the STK Push request to Safaricom.

    Kept as a separate function so tests can monkeypatch it and avoid
    making real network calls.
    """
    _require_mpesa_config()
    settings = get_settings()

    timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
    password = base64.b64encode(
        f"{settings.MPESA_SHORTCODE}{settings.MPESA_PASSKEY}{timestamp}".encode()
    ).decode()

    token = await _get_access_token()
    body = {
        "BusinessShortCode": settings.MPESA_SHORTCODE,
        "Password": password,
        "Timestamp": timestamp,
        "TransactionType": settings.MPESA_TRANSACTION_TYPE,
        "Amount": amount,
        "PartyA": phone,
        "PartyB": settings.MPESA_SHORTCODE,
        "PhoneNumber": phone,
        "CallBackURL": settings.MPESA_CALLBACK_URL,
        "AccountReference": str(booking_id),
        "TransactionDesc": "Car hire booking payment",
    }

    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.post(
            f"{settings.MPESA_BASE_URL}/mpesa/stkpush/v1/processrequest",
            headers={"Authorization": f"Bearer {token}"},
            json=body,
        )
        response.raise_for_status()
        return response.json()


async def _query_stk_status(checkout_request_id: str) -> dict:
    """Ask Daraja for a status when an STK callback has not arrived."""
    _require_mpesa_config()
    settings = get_settings()
    timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
    password = base64.b64encode(
        f"{settings.MPESA_SHORTCODE}{settings.MPESA_PASSKEY}{timestamp}".encode()
    ).decode()
    token = await _get_access_token()
    body = {
        "BusinessShortCode": settings.MPESA_SHORTCODE,
        "Password": password,
        "Timestamp": timestamp,
        "CheckoutRequestID": checkout_request_id,
    }

    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.post(
            f"{settings.MPESA_BASE_URL}/mpesa/stkpushquery/v1/query",
            headers={"Authorization": f"Bearer {token}"},
            json=body,
        )
        response.raise_for_status()
        return response.json()


async def initiate_stk_push(
    db: AsyncSession,
    booking_id: UUID,
    phone: str,
) -> Payment:
    """Start an STK Push for the booking's server-computed total."""
    booking = await db.get(Booking, booking_id)
    if booking is None:
        raise BookingNotFoundError("Booking not found")

    if booking.status != BookingStatus.RESERVED:
        raise BookingNotPayableError(
            "Only Reserved bookings can be paid online"
        )

    if as_utc(booking.hold_expires_at) <= utc_now():
        raise HoldExpiredError(
            "The reservation hold has expired; recheck availability"
        )

    completed = await db.scalar(
        select(Payment.id).where(
            Payment.booking_id == booking.id,
            Payment.status.in_({PaymentStatus.PAID, PaymentStatus.COMPLETED}),
        )
    )
    if completed is not None:
        raise DuplicatePaymentError("This booking is already paid")

    pending = await db.scalar(
        select(Payment.id).where(
            Payment.booking_id == booking.id,
            Payment.status == PaymentStatus.PENDING,
        )
    )
    if pending is not None:
        raise DuplicatePaymentError("A payment request is already pending")

    amount_due = booking.total_kes

    try:
        result = await _send_stk_push(phone, amount_due, booking_id)
    except httpx.HTTPError as exc:
        raise MpesaRequestError(f"Safaricom request failed: {exc}") from exc

    checkout_id = result.get("CheckoutRequestID")
    if not checkout_id:
        raise MpesaRequestError("Safaricom response had no CheckoutRequestID")

    payment = Payment(
        booking_id=booking.id,
        # Expected amount at initiation; the callback replaces this with the
        # amount actually paid.
        amount_kes=amount_due,
        amount_due_kes=amount_due,
        phone=phone,
        checkout_request_id=checkout_id,
        merchant_request_id=result.get("MerchantRequestID"),
        status=PaymentStatus.PENDING,
    )
    db.add(payment)
    await db.flush()
    await db.refresh(payment)
    return payment


_PAYMENT_AUDIT_FIELDS = [
    "status",
    "amount_kes",
    "amount_due_kes",
    "amount_mismatch",
    "mpesa_receipt",
    "refund_required",
    "result_code",
    "result_desc",
]


async def _record_payment_event(
    db: AsyncSession,
    payment: Payment,
    *,
    action: str,
    before: dict,
    request_id: str | None,
) -> None:
    await record_audit(
        db,
        actor_id=None,
        action=action,
        entity="payment",
        entity_id=str(payment.id),
        before=before,
        after=snapshot(payment, _PAYMENT_AUDIT_FIELDS),
        request_id=request_id,
    )


async def _fulfil_booking(
    db: AsyncSession,
    payment: Payment,
    booking: Booking,
) -> str:
    """Decide whether a paid booking can be confirmed. Returns the action."""
    if booking.status in {BookingStatus.CANCELLED, BookingStatus.COMPLETED}:
        payment.refund_required = True
        return "payment.refund-required"

    if booking.status == BookingStatus.CONFIRMED:
        return "payment.completed"

    if booking.status in {
        BookingStatus.CHECKED_OUT,
        BookingStatus.OVERDUE,
    }:
        return "payment.completed"

    hold_expired = (
        booking.status == BookingStatus.EXPIRED
        or as_utc(booking.hold_expires_at) <= utc_now()
    )

    if not hold_expired and booking.status == BookingStatus.RESERVED:
        booking.status = BookingStatus.CONFIRMED
        return "booking.confirm"

    # Late payment after hold expiry: only confirm if the car is still free.
    conflict = await has_booking_conflict(
        db,
        vehicle_id=booking.vehicle_id,
        pickup_at=booking.pickup_at,
        block_until=booking.block_until,
        exclude_booking_id=booking.id,
    )
    if not conflict and booking.status in {
        BookingStatus.RESERVED,
        BookingStatus.EXPIRED,
    }:
        booking.status = BookingStatus.CONFIRMED
        return "booking.late-confirm"

    payment.refund_required = True
    return "payment.refund-required"


async def handle_mpesa_callback(
    db: AsyncSession,
    payload: dict,
    *,
    request_id: str | None = None,
) -> Payment:
    """Process Safaricom's webhook idempotently and fulfil the booking."""
    callback = payload.get("Body", {}).get("stkCallback", {})
    checkout_id = callback.get("CheckoutRequestID")
    if not checkout_id:
        raise MpesaRequestError("Missing CheckoutRequestID")

    payment = await db.scalar(
        select(Payment)
        .where(Payment.checkout_request_id == checkout_id)
        .with_for_update()
    )
    if payment is None:
        raise PaymentNotFoundError("Unknown CheckoutRequestID")

    items = (callback.get("CallbackMetadata") or {}).get("Item") or []
    metadata = {
        item.get("Name"): item.get("Value")
        for item in items
        if isinstance(item, dict)
    }
    receipt_value = metadata.get("MpesaReceiptNumber")
    receipt = str(receipt_value) if receipt_value else None
    paid_value = metadata.get("Amount")
    paid = int(paid_value) if paid_value is not None else None

    result_code = int(callback.get("ResultCode", -1))
    # Idempotency: repeated callbacks for an already-final payment are
    # accepted without changing the booking or writing another audit entry.
    if payment.status in {PaymentStatus.PAID, PaymentStatus.COMPLETED}:
        if receipt is None or payment.mpesa_receipt == receipt:
            return payment
        raise DuplicateReceiptError(
            "A different receipt was already recorded for this checkout"
        )
    if payment.status in {
        PaymentStatus.FAILED,
        PaymentStatus.CANCELLED,
        PaymentStatus.TIMEOUT,
        PaymentStatus.MISMATCHED,
    }:
        return payment

    if result_code == 0 and receipt is not None:
        duplicate = await db.scalar(
            select(Payment.id).where(
                Payment.mpesa_receipt == receipt,
                Payment.id != payment.id,
            )
        )
        if duplicate is not None:
            raise DuplicateReceiptError(
                "This M-Pesa receipt is already used by another payment"
            )

    before = snapshot(payment, _PAYMENT_AUDIT_FIELDS)
    payment.raw_callback = payload
    payment.merchant_request_id = (
        callback.get("MerchantRequestID") or payment.merchant_request_id
    )
    payment.result_code = result_code
    payment.result_desc = callback.get("ResultDesc")

    if result_code != 0:
        payment.status = payment_status_from_result_code(result_code)
        await _record_payment_event(
            db,
            payment,
            action=f"payment.{payment.status.value.lower()}",
            before=before,
            request_id=request_id,
        )
        await db.flush()
        await db.refresh(payment)
        return payment

    if paid is None:
        payment.amount_mismatch = True
        payment.status = PaymentStatus.MISMATCHED
        if receipt is not None:
            payment.mpesa_receipt = receipt
        await _record_payment_event(
            db,
            payment,
            action="payment.mismatch",
            before=before,
            request_id=request_id,
        )
        await db.flush()
        await db.refresh(payment)
        return payment

    payment.amount_kes = paid
    if receipt is not None:
        payment.mpesa_receipt = receipt

    # Never confirm a booking when the amount is wrong.
    if paid != payment.amount_due_kes:
        payment.amount_mismatch = True
        payment.status = PaymentStatus.MISMATCHED
        await _record_payment_event(
            db,
            payment,
            action="payment.mismatch",
            before=before,
            request_id=request_id,
        )
        await db.flush()
        await db.refresh(payment)
        return payment

    payment.amount_mismatch = False
    payment.status = PaymentStatus.PAID
    payment.refund_required = False

    booking = await db.get(Booking, payment.booking_id)
    if booking is None:
        raise PaymentNotFoundError("Booking for this payment no longer exists")

    action = await _fulfil_booking(db, payment, booking)
    await _record_payment_event(
        db,
        payment,
        action=action,
        before=before,
        request_id=request_id,
    )

    await db.flush()
    await db.refresh(payment)
    return payment


def payment_status_from_result_code(result_code: int) -> PaymentStatus:
    if result_code == 0:
        return PaymentStatus.PAID
    if result_code == 1032:
        return PaymentStatus.CANCELLED
    if result_code == 1037:
        return PaymentStatus.TIMEOUT
    return PaymentStatus.FAILED


def payment_status_message(
    status: PaymentStatus,
    result_code: int | None = None,
    result_desc: str | None = None,
) -> str:
    if status in {PaymentStatus.PAID, PaymentStatus.COMPLETED}:
        return "Payment received."
    if status == PaymentStatus.PENDING:
        return "Check your phone and enter your M-Pesa PIN."
    if status == PaymentStatus.CANCELLED:
        return "You cancelled the M-Pesa request."
    if status == PaymentStatus.TIMEOUT:
        return "We didn't get your PIN in time."
    if result_code == 2001:
        return "The M-Pesa PIN was incorrect. Please try again."
    if result_code == 1:
        return "There are insufficient M-Pesa funds for this payment."
    if status == PaymentStatus.MISMATCHED:
        return "The amount paid could not be verified. Please contact support."
    return result_desc or "M-Pesa payment failed. Please try again."


async def reconcile_stale_pending_payments(db: AsyncSession) -> int:
    """Query pending STK requests after 60 seconds without a callback."""
    now = utc_now()
    cutoff = now - timedelta(seconds=60)
    deferred_ids = [
        payment_id
        for payment_id, (_, retry_at) in _stk_query_retry_state.items()
        if retry_at > now
    ]
    for payment_id, (_, retry_at) in list(_stk_query_retry_state.items()):
        if retry_at < now - timedelta(hours=1):
            _stk_query_retry_state.pop(payment_id, None)

    statement = (
        select(Payment)
        .where(
            Payment.status == PaymentStatus.PENDING,
            Payment.updated_at <= cutoff,
        )
        .order_by(Payment.updated_at)
        .limit(25)
        .with_for_update(skip_locked=True)
    )
    if deferred_ids:
        statement = statement.where(Payment.id.not_in(deferred_ids))
    payments = (await db.scalars(statement)).all()
    reconciled = 0

    for payment in payments:
        try:
            response = await _query_stk_status(payment.checkout_request_id)
        except httpx.HTTPStatusError as exc:
            delay = _defer_stk_query(payment)
            logger.warning(
                "M-Pesa status query returned HTTP %s; payment remains PENDING; "
                "retrying in %s seconds (payment_id=%s)",
                exc.response.status_code,
                delay,
                payment.id,
            )
            continue
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            delay = _defer_stk_query(payment)
            logger.warning(
                "M-Pesa status query had a transient %s; payment remains PENDING; "
                "retrying in %s seconds (payment_id=%s)",
                type(exc).__name__,
                delay,
                payment.id,
            )
            continue
        except (httpx.HTTPError, MpesaRequestError, ValueError) as exc:
            delay = _defer_stk_query(payment)
            logger.warning(
                "M-Pesa status query could not be completed (%s); payment remains "
                "PENDING; retrying in %s seconds (payment_id=%s)",
                type(exc).__name__,
                delay,
                payment.id,
            )
            continue

        try:
            result_code = int(response["ResultCode"])
        except (KeyError, TypeError, ValueError) as exc:
            delay = _defer_stk_query(payment)
            logger.warning(
                "M-Pesa status query returned an invalid result (%s); payment "
                "remains PENDING; retrying in %s seconds (payment_id=%s)",
                type(exc).__name__,
                delay,
                payment.id,
            )
            continue

        _stk_query_retry_state.pop(payment.id, None)
        before = snapshot(payment, _PAYMENT_AUDIT_FIELDS)
        payment.result_code = result_code
        payment.result_desc = response.get("ResultDesc")
        payment.status = payment_status_from_result_code(result_code)
        if result_code == 0:
            payment.amount_kes = payment.amount_due_kes
            booking = await db.get(Booking, payment.booking_id)
            if booking is not None:
                action = await _fulfil_booking(db, payment, booking)
                await _record_payment_event(
                    db,
                    payment,
                    action=action,
                    before=before,
                    request_id=None,
                )
        else:
            await _record_payment_event(
                db,
                payment,
                action=f"payment.{payment.status.value.lower()}",
                before=before,
                request_id=None,
            )
        reconciled += 1

    await db.flush()
    return reconciled


async def reconcile_stale_pending_payments_job() -> int:
    global _last_reconcile_db_error
    try:
        async with SessionLocal() as db:
            async with db.begin():
                reconciled = await reconcile_stale_pending_payments(db)
    except SQLAlchemyError as exc:
        error_key = f"{type(exc).__name__}: {exc}"
        if error_key != _last_reconcile_db_error:
            logger.error(
                "Payment reconciliation stopped by a database error: %s",
                error_key,
            )
            _last_reconcile_db_error = error_key
        return 0

    if _last_reconcile_db_error is not None:
        logger.info("Payment reconciliation database error has cleared")
        _last_reconcile_db_error = None
    return reconciled
