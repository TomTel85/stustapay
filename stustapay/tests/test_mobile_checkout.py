from datetime import datetime, timedelta, timezone

import pytest

from stustapay.core import jwt
from stustapay.customer_portal.routers.mobile_checkout import read_checkout_ticket, render_checkout


def test_mobile_checkout_ticket_rejects_wrong_scope_and_expiry():
    for payload in (
        {"kind": "customer", "exp": (datetime.now(timezone.utc) + timedelta(minutes=5)).timestamp()},
        {"kind": "mobile_checkout", "exp": (datetime.now(timezone.utc) - timedelta(seconds=1)).timestamp()},
    ):
        token = jwt.encode(payload, "test-key", algorithm="HS256")
        with pytest.raises(jwt.InvalidTokenError):
            read_checkout_ticket(token, "test-key", "HS256")


def test_mobile_checkout_does_not_embed_account_login_credentials():
    html = render_checkout("checkout-id", "00000000-0000-0000-0000-000000000000")
    assert "checkout-id" in html
    assert "teamfestlichpay://checkout" in html
    assert "Authorization" not in html
    assert "referrer" in html


def test_mobile_checkout_marks_the_same_browser_tab_before_loading_sumup():
    order_uuid = "bccb68b1-8273-4f4f-9f4f-e7a8a0779b98"
    html = render_checkout("checkout-id", order_uuid)

    marker = f'sessionStorage.setItem("stustapay:mobile-checkout", "{order_uuid}")'
    assert marker in html
    assert html.index(marker) < html.index("SumUpCard.mount")


@pytest.mark.parametrize("status", ["PENDING", "PAID"])
async def test_mobile_checkout_returns_actual_checkout_amount_and_status(monkeypatch, status):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock
    from uuid import uuid4

    from stustapay.customer_portal.routers import mobile_checkout
    from stustapay.payment.sumup.api import SumUpCheckoutStatus

    order_uuid = uuid4()
    checkout = SimpleNamespace(id="checkout-id", amount=20.0, status=SumUpCheckoutStatus(status))
    config = SimpleNamespace(secret_key="test-key", jwt_token_algorithm="HS256")
    request = SimpleNamespace(state=SimpleNamespace(context=SimpleNamespace(config=SimpleNamespace(core=config))))
    service = SimpleNamespace(
        sumup=SimpleNamespace(
            create_online_topup_checkout=AsyncMock(return_value=(checkout, order_uuid)),
            resume_online_topup_checkout=AsyncMock(return_value=checkout),
        ),
        get_api_config=AsyncMock(return_value=SimpleNamespace(google_pay_merchant_id="", google_pay_merchant_name="")),
    )
    monkeypatch.setattr(mobile_checkout, "get_customer_portal_base_url", lambda request: "https://example.test")

    created = await mobile_checkout.create_mobile_checkout(
        token="token",
        request=request,
        customer_service=service,
        payload=mobile_checkout.MobileCheckoutPayload(amount=40),
    )
    resumed = await mobile_checkout.resume_mobile_checkout(
        order_uuid=order_uuid, token="token", request=request, customer_service=service
    )
    for response in (created, resumed):
        assert response.amount == 20.0
        assert response.status == SumUpCheckoutStatus(status)
        assert response.order_uuid == order_uuid
