from uuid import UUID

from fastapi import APIRouter, Request, status
from pydantic import BaseModel, Field

from stustapay.core.http.auth_customer import CurrentAuthToken
from stustapay.core.http.context import ContextCustomerService
from stustapay.customer_portal.routers.common import get_customer_portal_base_url

router = APIRouter(prefix="/notifications", tags=["notifications"])


class DeviceRegistration(BaseModel):
    push_token: str = Field(
        min_length=16, max_length=256, pattern=r"^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$"
    )
    enabled: bool
    low_balance_cents: int | None = Field(default=None, gt=0, le=2_147_483_647, strict=True)


@router.put("/device", status_code=status.HTTP_204_NO_CONTENT)
async def register_device(
    payload: DeviceRegistration, token: CurrentAuthToken, request: Request, customer_service: ContextCustomerService
):
    await customer_service.register_push_device(
        token=token,
        push_token=payload.push_token,
        enabled=payload.enabled,
        low_balance_cents=payload.low_balance_cents,
        customer_portal_base_url=get_customer_portal_base_url(request),
    )


@router.delete("/device", status_code=status.HTTP_204_NO_CONTENT)
async def delete_device(token: CurrentAuthToken, request: Request, customer_service: ContextCustomerService):
    await customer_service.delete_push_device(
        token=token, customer_portal_base_url=get_customer_portal_base_url(request)
    )


class NotificationOrder(BaseModel):
    order_uuid: UUID


@router.get("/{notification_id}", response_model=NotificationOrder)
async def resolve_notification(
    notification_id: UUID,
    token: CurrentAuthToken,
    request: Request,
    customer_service: ContextCustomerService,
):
    order_uuid = await customer_service.resolve_push_notification(
        token=token, notification_id=notification_id, customer_portal_base_url=get_customer_portal_base_url(request)
    )
    return NotificationOrder(order_uuid=order_uuid)
