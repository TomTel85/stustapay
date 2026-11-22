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
