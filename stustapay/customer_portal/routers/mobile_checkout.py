"""A scoped checkout capability lets native customers pay without exporting their login token."""

import json
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

from stustapay.core.http.auth_customer import CurrentAuthToken
from stustapay.core.http.context import ContextCustomerService
from stustapay.core.jwt import InvalidTokenError, decode, encode
from stustapay.customer_portal.routers.common import get_customer_portal_base_url
from stustapay.payment.sumup.api import SumUpCheckout, SumUpCheckoutStatus

router = APIRouter(prefix="/mobile", tags=["mobile"])


class MobileCheckoutPayload(BaseModel):
    amount: float = Field(gt=0, allow_inf_nan=False)


class MobileCheckoutResponse(BaseModel):
    url: str
    order_uuid: UUID
    amount: float
    status: SumUpCheckoutStatus


def read_checkout_ticket(ticket: str, key: str, algorithm: str) -> dict:
    payload = decode(ticket, key, algorithms=[algorithm])
    if payload.get("kind") != "mobile_checkout" or not payload.get("exp"):
        raise InvalidTokenError("Invalid checkout scope")
    if not isinstance(payload.get("checkout_id"), str) or not isinstance(payload.get("order_uuid"), str):
        raise InvalidTokenError("Missing checkout")
    return payload


def render_checkout(checkout_id: str, order_uuid: str, google_pay: dict | None = None) -> str:
    checkout_json = json.dumps(checkout_id).replace("<", "\\u003c")
    order_uuid = str(UUID(order_uuid))
    order_json = json.dumps(order_uuid)
    return_url = json.dumps(f"teamfestlichpay://checkout?order_uuid={order_uuid}")
    wallet_options = (
        "googlePay:" + json.dumps(google_pay).replace("<", "\\u003c") + ","
        if google_pay
        else "onPaymentMethodsLoad:function(methods){return methods.filter(function(method){return method!=='google_pay';});},"
    )
    return f"""<!doctype html><html lang="de"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>TeamFestlichPay aufladen</title>
<style>body{{font:17px system-ui;margin:24px auto;padding:0 20px;max-width:520px}}
a{{color:#1768bc}}#status{{line-height:1.5}}</style>
<h1>Guthaben aufladen</h1><div id="sumup-card"></div>
<p id="status" role="status">Die Zahlung wird bei SumUp abgeschlossen.</p>
<a href={return_url}>Zurück zur App</a>
<script>
try {{ sessionStorage.setItem("stustapay:mobile-checkout", {order_json}); }} catch {{}}
</script>
<script src="https://gateway.sumup.com/gateway/ecom/card/v2/sdk.js"></script>
<script>
SumUpCard.mount({{{wallet_options}id:'sumup-card',checkoutId:{checkout_json},locale:'de',country:'DE',
 onResponse:function(type){{
  if(type==='success'){{window.location.href={return_url};}}
  if(type==='error'||type==='fail'){{document.getElementById('status').textContent=
   'Zahlung nicht bestätigt. Kehre zur App zurück, um den Status zu prüfen.';}}
 }} }});
</script></html>"""


@router.post("/checkout", response_model=MobileCheckoutResponse)
async def create_mobile_checkout(
    token: CurrentAuthToken,
    request: Request,
    customer_service: ContextCustomerService,
    payload: MobileCheckoutPayload,
):
    portal = get_customer_portal_base_url(request)
    checkout, order_uuid = await customer_service.sumup.create_online_topup_checkout(
        token=token, amount=payload.amount, customer_portal_base_url=portal
    )
    return await mobile_checkout_response(request, customer_service, portal, checkout, order_uuid)


@router.post("/checkout/{order_uuid}/resume", response_model=MobileCheckoutResponse)
async def resume_mobile_checkout(
    order_uuid: UUID,
    token: CurrentAuthToken,
    request: Request,
    customer_service: ContextCustomerService,
):
    portal = get_customer_portal_base_url(request)
    checkout = await customer_service.sumup.resume_online_topup_checkout(
        token=token, order_uuid=order_uuid, customer_portal_base_url=portal
    )
    return await mobile_checkout_response(request, customer_service, portal, checkout, order_uuid)


async def mobile_checkout_response(
    request: Request, customer_service: ContextCustomerService, portal: str, checkout: SumUpCheckout, order_uuid: UUID
) -> MobileCheckoutResponse:
    public_config = await customer_service.get_api_config(base_url=portal)
    google_pay = (
        {"merchantId": public_config.google_pay_merchant_id, "merchantName": public_config.google_pay_merchant_name}
        if public_config.google_pay_merchant_id and public_config.google_pay_merchant_name
        else None
    )
    config = request.state.context.config.core
    ticket = encode(
        {
            "kind": "mobile_checkout",
            "google_pay": google_pay,
            "checkout_id": checkout.id,
            "order_uuid": str(order_uuid),
            "exp": (datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp(),
        },
        config.secret_key,
        algorithm=config.jwt_token_algorithm,
    )
    return MobileCheckoutResponse(
        url=f"{portal}/api/mobile/checkout?ticket={ticket}",
        order_uuid=order_uuid,
        amount=checkout.amount,
        status=checkout.status,
    )


@router.get("/checkout", response_class=HTMLResponse, include_in_schema=False)
async def show_mobile_checkout(request: Request, ticket: str):
    config = request.state.context.config.core
    try:
        payload = read_checkout_ticket(ticket, config.secret_key, config.jwt_token_algorithm)
        html = render_checkout(payload["checkout_id"], payload["order_uuid"], payload.get("google_pay"))
    except (InvalidTokenError, ValueError) as exc:
        raise HTTPException(status_code=403, detail="Checkout link expired or invalid") from exc
    return HTMLResponse(
        html,
        headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff"},
    )
