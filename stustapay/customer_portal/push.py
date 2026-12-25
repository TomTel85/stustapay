"""Durable Expo push delivery for customer sessions."""

import asyncio
import logging
import os
from typing import Any

import aiohttp
import asyncpg

logger = logging.getLogger(__name__)
EXPO_API = "https://exp.host/--/api/v2/push"


async def deliver_one(pool: asyncpg.Pool, http: aiohttp.ClientSession) -> bool:
    async with pool.acquire() as conn, conn.transaction():
        row = await conn.fetchrow(
            "select q.order_id, q.session_id, q.attempts, q.receipt_id, "
            "q.created_at <= now() - interval '24 hours' as expired, "
            "d.push_token, d.portal_url, o.notification_reference, "
            "q.crossed_threshold_cents = d.low_balance_cents and a.balance * 100 < d.low_balance_cents as low_balance "
            "from customer_push_outbox q join customer_push_device d on d.session_id = q.session_id "
            "join ordr o on o.id = q.order_id join account a on a.id = o.customer_account_id "
            "where q.next_attempt <= now() and d.enabled "
            "order by q.next_attempt for update of q, d skip locked limit 1"
        )
        if row is None:
            return False
        if row["expired"]:
            await conn.execute(
                "delete from customer_push_outbox where order_id = $1 and session_id = $2",
                row["order_id"],
                row["session_id"],
            )
            return True
        headers = {}
        if access_token := os.environ.get("EXPO_ACCESS_TOKEN"):
            headers["Authorization"] = f"Bearer {access_token}"
        receipt_id = row["receipt_id"]
        endpoint = "getReceipts" if receipt_id else "send"
        payload: dict[str, Any] = (
            {"ids": [receipt_id]}
            if receipt_id
            else {
                "to": row["push_token"],
                "title": "teamfestlichPay",
                "body": "Dein Guthaben ist niedrig." if row["low_balance"] else "Eine Buchung wurde erfasst.",
                "data": {
                    "notification_id": str(row["notification_reference"]),
                    "portal_url": row["portal_url"],
                    **({"low_balance": True} if row["low_balance"] else {}),
                },
            }
        )
        try:
            async with http.post(f"{EXPO_API}/{endpoint}", json=payload, headers=headers) as response:
                response.raise_for_status()
                result = (await response.json())["data"]
            if receipt_id:
                result = result.get(receipt_id)
                if result is None:
                    await conn.execute(
                        "update customer_push_outbox set next_attempt = now() + interval '15 minutes' "
                        "where order_id = $1 and session_id = $2",
                        row["order_id"],
                        row["session_id"],
                    )
                    return True
            if result.get("status") == "ok":
                if receipt_id:
                    await conn.execute(
                        "delete from customer_push_outbox where order_id = $1 and session_id = $2",
                        row["order_id"],
                        row["session_id"],
                    )
                else:
                    await conn.execute(
                        "update customer_push_outbox set receipt_id = $3, next_attempt = now() + interval '15 minutes' "
                        "where order_id = $1 and session_id = $2",
                        row["order_id"],
                        row["session_id"],
                        result["id"],
                    )
            elif result.get("details", {}).get("error") == "DeviceNotRegistered":
                await conn.execute("delete from customer_push_device where session_id = $1", row["session_id"])
            elif receipt_id and result.get("details", {}).get("error") not in (
                "MessageRateExceeded",
                "DeviceRateExceeded",
            ):
                await conn.execute(
                    "delete from customer_push_outbox where order_id = $1 and session_id = $2",
                    row["order_id"],
                    row["session_id"],
                )
            else:
                if receipt_id:
                    await conn.execute(
                        "update customer_push_outbox set receipt_id = null where order_id = $1 and session_id = $2",
                        row["order_id"],
                        row["session_id"],
                    )
                raise ValueError("Expo rejected notification")
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, KeyError, TypeError):
            logger.warning("Expo notification delivery failed; will retry")
            await conn.execute(
                "update customer_push_outbox set attempts = attempts + 1, "
                "next_attempt = now() + make_interval(secs => least(3600, 2 ^ least(attempts + 1, 12))::int) "
                "where order_id = $1 and session_id = $2",
                row["order_id"],
                row["session_id"],
            )
        return True


async def run_push_service(pool: asyncpg.Pool) -> None:
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as http:
        while True:
            try:
                if not await deliver_one(pool, http):
                    await asyncio.sleep(5)
            except Exception:  # pylint: disable=broad-except
                logger.exception("Push worker failed")
                await asyncio.sleep(5)
