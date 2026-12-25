from typing import Any, cast

import aiohttp
import pytest
from pydantic import ValidationError

from stustapay.customer_portal.routers.notifications import DeviceRegistration


def test_expo_token_validation():
    assert DeviceRegistration(push_token="ExpoPushToken[abc-123_]", enabled=True).enabled
    for invalid in (0, -1, 0.5, True, 2**31):
        with pytest.raises(ValidationError):
            DeviceRegistration.model_validate(
                {"push_token": "ExpoPushToken[abc-123_]", "enabled": True, "low_balance_cents": invalid}
            )
    for token in (
        "",
        "https://example.org",
        "ExpoPushToken[]",
        "ExpoPushToken[bad token]",
        "ExpoPushToken[" + "a" * 256 + "]",
    ):
        with pytest.raises(ValidationError):
            DeviceRegistration(push_token=token, enabled=True)


@pytest.mark.asyncio
async def test_delivery_receipt_and_unregistered_device():
    from uuid import uuid4

    from stustapay.customer_portal.push import deliver_one

    class Connection:
        def __init__(self):
            self.row = {
                "order_id": 1,
                "session_id": 2,
                "attempts": 0,
                "receipt_id": None,
                "expired": False,
                "low_balance": False,
                "push_token": "ExpoPushToken[test]",
                "portal_url": "https://example.org",
                "uuid": uuid4(),
                "notification_reference": uuid4(),
            }
            self.commands = []

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        def acquire(self):
            return self

        def transaction(self):
            return self

        async def fetchrow(self, _query):
            return self.row

        async def execute(self, query, *args):
            self.commands.append((query, args))

    class Response:
        def __init__(self, result):
            self.result = result

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        def raise_for_status(self):
            pass

        async def json(self):
            return {"data": self.result}

    class Http:
        def __init__(self):
            self.calls = []
            self.result: dict[str, Any] = {"status": "ok", "id": "receipt"}

        def post(self, url, *, json, headers):
            self.calls.append((url, json, headers))
            return Response(self.result)

    db = Connection()
    http = Http()
    client = cast(aiohttp.ClientSession, http)
    assert await deliver_one(db, client)
    assert http.calls[0][1]["data"] == {
        "notification_id": str(db.row["notification_reference"]),
        "portal_url": "https://example.org",
    }
    assert str(db.row["uuid"]) not in str(http.calls[0][1])
    assert db.commands[-1][1][-1] == "receipt"
    db.row["low_balance"] = True
    assert await deliver_one(db, client)
    warning = http.calls[-1][1]
    assert warning["body"] == "Dein Guthaben ist niedrig."
    assert warning["data"] == {**http.calls[0][1]["data"], "low_balance": True}
    db.row["receipt_id"] = "receipt"
    http.result = {"receipt": {"status": "error", "details": {"error": "DeviceNotRegistered"}}}
    assert await deliver_one(db, client)
    assert "delete from customer_push_device" in db.commands[-1][0]

    db.row["receipt_id"] = "receipt"
    http.result = {"receipt": {"status": "error", "details": {"error": "MessageRateExceeded"}}}
    assert await deliver_one(db, client)
    assert any("receipt_id = null" in query for query, _ in db.commands)
    assert "attempts = attempts + 1" in db.commands[-1][0]
    calls = len(http.calls)
    db.row["expired"] = True
    assert await deliver_one(db, client)
    assert len(http.calls) == calls
    assert "delete from customer_push_outbox" in db.commands[-1][0]
