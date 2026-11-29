"""M-Pesa payment endpoints."""

import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.permissions import Permission, require_permission
from app.models.booking import Booking
from app.models.payment import Payment
from app.schemas.common import SuccessEnvelope
from app.schemas.payment import (
    MpesaStkRequest,
    PaymentStatusResponse,
)
from app.services.payment_service import (
    BookingNotFoundError,
    BookingNotPayableError,
    DuplicatePaymentError,
    DuplicateReceiptError,
    HoldExpiredError,
    MpesaRequestError,
    PaymentNotFoundError,
    handle_mpesa_callback,
    initiate_stk_push,
    payment_status_message,
)
from app.utils.phone import mask_phone

router = APIRouter(prefix="/payments", tags=["payments"])
logger = logging.getLogger("autohire.payments")


def _payment_status_data(payment: Payment, booking: Booking | None):
    return PaymentStatusResponse(
        payment_id=payment.id,
        booking_id=payment.booking_id,
        checkout_request_id=payment.checkout_request_id,
        status=payment.status.value,
        message=payment_status_message(
            payment.status, payment.result_code, payment.result_desc
        ),
        result_code=payment.result_code,
        result_desc=payment.result_desc,
        booking_status=booking.status.value if booking else None,
        amount_due_kes=payment.amount_due_kes,
        amount_paid_kes=payment.amount_kes,
        amount_mismatch=payment.amount_mismatch,
        refund_required=payment.refund_required,
        mpesa_receipt=payment.mpesa_receipt,
        phone_masked=mask_phone(payment.phone),
        created_at=payment.created_at,
    )


@router.post("/stk-push")
async def stk_push(
    data: MpesaStkRequest,
    _payload: dict = Depends(require_permission(Permission.PAYMENT_INITIATE)),
    db: AsyncSession = Depends(get_db),
):
    """Ask Safaricom to prompt the customer's phone for payment."""
    try:
        payment = await initiate_stk_push(
            db,
            booking_id=data.booking_id,
            phone=data.phone_number,
        )
    except BookingNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        )
    except (BookingNotPayableError, HoldExpiredError, DuplicatePaymentError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        )
    except MpesaRequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        )

    return {
        "data": {
            "payment_id": payment.id,
            "checkout_request_id": payment.checkout_request_id,
            "status": payment.status.value,
        }
    }


@router.get(
    "/{checkout_request_id}",
    response_model=SuccessEnvelope[PaymentStatusResponse],
)
async def get_payment_status(
    checkout_request_id: str,
    _payload: dict = Depends(require_permission(Permission.PAYMENT_INITIATE)),
    db: AsyncSession = Depends(get_db),
):
    """Poll the locally recorded status of an M-Pesa payment."""
    payment = await db.scalar(
        select(Payment).where(
            Payment.checkout_request_id == checkout_request_id
        )
    )
    if payment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment not found",
        )

    booking = await db.get(Booking, payment.booking_id)
    return {
        "data": _payment_status_data(payment, booking)
    }


@router.get(
    "/{payment_id}/status",
    response_model=SuccessEnvelope[PaymentStatusResponse],
)
async def get_payment_status_by_id(
    payment_id: UUID,
    _payload: dict = Depends(require_permission(Permission.PAYMENT_INITIATE)),
    db: AsyncSession = Depends(get_db),
):
    payment = await db.get(Payment, payment_id)
    if payment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment not found",
        )
    booking = await db.get(Booking, payment.booking_id)
    return {"data": _payment_status_data(payment, booking)}


@router.post("/mpesa/callback")
async def mpesa_callback(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Public webhook Safaricom calls when a payment finishes."""
    try:
        payload = await request.json()
        logger.info("Raw M-Pesa callback payload: %s", payload)
        if not isinstance(payload, dict):
            raise ValueError("M-Pesa callback payload must be a JSON object")
        payment = await handle_mpesa_callback(
            db, payload,
            request_id=getattr(request.state, "request_id", None),
        )
    except (PaymentNotFoundError, DuplicateReceiptError, MpesaRequestError, ValueError):
        logger.exception("M-Pesa callback was not applied")
    except Exception:
        logger.exception("Unexpected error while processing M-Pesa callback")
    else:
        logger.info(
            "M-Pesa callback accepted",
            extra={"payment_id": str(payment.id), "status": payment.status.value},
        )
    return {"ResultCode": 0, "ResultDesc": "Accepted"}
