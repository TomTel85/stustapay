import asyncio
import logging
from collections.abc import AsyncIterator
from datetime import datetime

import aiohttp
import asyncpg
from pydantic import BaseModel
from sftkit.database import Connection
from sftkit.error import ServiceException

from stustapay.core.config import Config
from stustapay.core.schema.tree import Node
from stustapay.core.service.tree.common import fetch_node, fetch_restricted_event_settings_for_node
from stustapay.ticket_shop.ticket_provider import ExternalTicket, TicketProvider


class PretixError(ServiceException):
    id = "PretixError"

    def __init__(self, msg: str):
        self.msg = msg


class _PretixErrorFormat(BaseModel):
    code: str
    message: str | None = None
    error: str | None = None


class PretixListApiResponse(BaseModel):
    next: str | None = None
    results: list[dict]


class PretixOrderPosition(BaseModel):
    id: int
    positionid: int
    item: int
    secret: str


class PretixOrder(BaseModel):
    code: str
    event: str
    positions: list[PretixOrderPosition]
    datetime: datetime


class PretixApi:
    def __init__(self, base_url: str, organizer: str, event: str, api_key: str):
        self.organizer = organizer
        self.event = event
        self.api_key = api_key

        self.base_url = f"{base_url}/api/v1/organizers/{organizer}/events/{event}"

    def _get_pretix_auth_headers(self) -> dict:
        return {
            "Accept": "application/json",
            "Content-Type": "application/json",
            "Authorization": f"Token {self.api_key}",
        }

    async def _get(self, url: str, query: dict | None = None) -> dict:
        async with aiohttp.ClientSession(trust_env=True, headers=self._get_pretix_auth_headers()) as session:
            try:
                async with session.get(url, params=query, timeout=aiohttp.ClientTimeout(total=10)) as response:
                    if not response.ok:
                        resp = await response.json()
                        err = _PretixErrorFormat.model_validate(resp)
                        raise PretixError(f"Pretix API returned an error: {err.code} - {err.message}")
                    # ignore content type as responses may be text/plain
                    return await response.json(content_type=None)
            except asyncio.TimeoutError as e:
                raise PretixError("Pretix API timeout") from e
            except Exception as e:  # pylint: disable=bare-except
                if isinstance(e, PretixError):
                    raise e
                raise PretixError("Pretix API returned an unknown error") from e

    async def fetch_orders(self) -> AsyncIterator[PretixOrder]:
        page = 1
        while True:
            resp = await self._get(f"{self.base_url}/orders/", {"page": page, "status": "p"})
            batch = PretixListApiResponse.model_validate(resp)
            for item in batch.results:
                yield PretixOrder.model_validate(item)
            if not batch.next:
                return
            page += 1


class PretixTicketProvider(TicketProvider):
    def __init__(self, config: Config, db_pool: asyncpg.Pool):
        super().__init__(config, db_pool)
        self.logger = logging.getLogger("pretix_ticket_provider")

    async def _synchronize_tickets_for_node(self, conn: Connection, node: Node):
        event_settings = await fetch_restricted_event_settings_for_node(conn=conn, node_id=node.id)
        assert event_settings.pretix_presale_enabled
        assert event_settings.pretix_shop_url is not None
        assert event_settings.pretix_api_key is not None
        assert event_settings.pretix_organizer is not None
        assert event_settings.pretix_event is not None
        assert event_settings.pretix_ticket_ids is not None
        api = PretixApi(
            base_url=event_settings.pretix_shop_url,
            api_key=event_settings.pretix_api_key,
            organizer=event_settings.pretix_organizer,
            event=event_settings.pretix_event,
        )
        pretix_ticket_product_ids = event_settings.pretix_ticket_ids
        async for order in api.fetch_orders():
            self.logger.debug(f"Importing ticket from pretix order {order.code}")
            async with conn.transaction(isolation="serializable"):
                for position in order.positions:
                    if position.item in pretix_ticket_product_ids:
                        await self.store_external_ticket(
                            conn=conn,
                            node=node,
                            ticket=ExternalTicket(created_at=order.datetime, ticket_code=position.secret),
                        )

    async def synchronize_tickets(self):
        pretix_enabled = self.config.core.pretix_enabled
        if not pretix_enabled:
            self.logger.info(
                "Pretix integration is disabled for this SSP instance, disabling pretix ticket synchronization"
            )
            return

        self.logger.info("Starting periodic job to synchronize pretix tickets")
        while True:
            await asyncio.sleep(self.config.core.pretix_synchronization_interval.total_seconds())
            try:
                await self.synchronize_events()
            except Exception:
                self.logger.exception("Could not load Pretix events")

    async def synchronize_events(self):
        rows = await self.db_pool.fetch(
            "select n.id from node n join event e on n.event_id = e.id where e.pretix_presale_enabled"
        )
        for row in rows:
            try:
                async with self.db_pool.acquire() as conn:
                    node = await fetch_node(conn=conn, node_id=row["id"])
                    if node is not None:
                        await self._synchronize_tickets_for_node(conn=conn, node=node)
            except Exception:
                self.logger.exception("Pretix synchronization failed for node %s", row["id"])
