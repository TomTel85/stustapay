"""Run the customer portal and real checkout API against a local SumUp simulator.

Start the normal customer portal frontend on port 4300 and a disposable
PostgreSQL instance on port 55434 with the usual stustapay_test credentials.
Run `python3 -m tools.topup_e2e` from the repository root, then open
http://127.0.0.1:4310/topup. Each restart creates a fresh checkout fixture.
"""

import asyncio
import secrets
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import asyncpg
from aiohttp import ClientSession, ClientTimeout, WSMsgType, web

from stustapay.core.config import Config
from stustapay.core.schema.tree import SumUpEnvironment
from stustapay.core.service.sumup_link import upsert_node_sumup_api_key_link
from stustapay.core.service.tree.common import fetch_node
from stustapay.customer_portal.server import Api
from stustapay.festivalsimulator.database_setup import DatabaseSetup
from stustapay.payment.sumup.api import SUMUP_CHECKOUT_URL, SumUpApi, SumUpError
from tools.companion_e2e_seed import PIN, UID, config_for

HOST = "127.0.0.1"
PORT = 4310
API_PORT = 9182
DB_PORT = 55434
PORTAL = f"http://{HOST}:{PORT}"
UPSTREAM = "http://localhost:4300"
SDK_URL = b"https://gateway.sumup.com/gateway/ecom/card/v2/sdk.js"
WIDGET = Path(__file__).with_name("topup_e2e_widget.js")
HOP_HEADERS = {"connection", "content-encoding", "content-length", "keep-alive", "transfer-encoding", "upgrade"}


async def seed(config: Config) -> None:
    setup = DatabaseSetup(
        config=config,
        n_cocktail_tills=0,
        n_beer_tills=0,
        n_topup_tills=0,
        n_entry_tills=0,
        n_cashiers=0,
        n_tags=10,
        n_events=1,
    )
    await setup.run()
    pool = setup.db_pool
    assert pool is not None
    try:
        async with pool.acquire() as conn, conn.transaction():
            node = await fetch_node(conn=conn, node_id=setup.event_node_id)
            assert node is not None
            parent = await fetch_node(conn=conn, node_id=node.parent)
            assert parent is not None
            await upsert_node_sumup_api_key_link(
                conn,
                node=parent,
                environment=SumUpEnvironment.sandbox,
                merchant_code="LOCAL_QA",
                merchant_name="Local top-up QA",
                api_key="local-fixture",
            )
            await conn.execute(
                "update event set customer_portal_url=$1, sumup_topup_enabled=true, sumup_environment='sandbox', "
                "sepa_enabled=false where id=(select event_id from node where id=$2)",
                PORTAL,
                node.id,
            )
            await conn.execute("update node set name='Local top-up QA' where id=$1", node.id)
            tag = await conn.fetchval(
                "update user_tag set uid=$1, pin=$2 where id=(select id from user_tag where node_id=$3 "
                "and uid is null order by id limit 1) returning id",
                UID,
                PIN,
                node.id,
            )
            assert tag is not None
            await conn.execute(
                "insert into account (node_id,user_tag_id,balance,type) values ($1,$2,0,'private')", node.id, tag
            )
    finally:
        await pool.close()


async def serve(config: Config) -> None:
    checkouts = {}

    async def get(_client, url, query=None):
        if url.endswith("/payment-methods"):
            return {"available_payment_methods": [{"id": "card"}]}
        if url == SUMUP_CHECKOUT_URL:
            return [
                checkout
                for checkout in checkouts.values()
                if checkout["checkout_reference"] == (query or {}).get("checkout_reference")
            ]
        if url.startswith(f"{SUMUP_CHECKOUT_URL}/"):
            checkout = checkouts.get(url.rsplit("/", 1)[-1])
            if checkout is not None:
                return checkout
        raise SumUpError("Unknown local checkout request", status=404)

    async def post(_client, url, data, query=None):
        if url != SUMUP_CHECKOUT_URL or data.merchant_code != "LOCAL_QA":
            raise SumUpError("Unknown local checkout request", status=404)
        checkout_id = str(uuid4())
        checkout = {
            **data.model_dump(mode="json"),
            "id": checkout_id,
            "status": "PENDING",
            "date": datetime.now(timezone.utc).isoformat(),
        }
        checkouts[checkout_id] = checkout
        return checkout

    async def deactivate(_client, checkout_id):
        checkout = checkouts.get(checkout_id)
        if checkout is None or checkout["status"] != "PENDING":
            raise SumUpError("Cannot deactivate this checkout", status=409)
        checkout["status"] = "EXPIRED"

    async def change_checkout(request):
        if request.headers.get("Origin") != PORTAL:
            raise web.HTTPForbidden()
        checkout = checkouts.get(request.match_info["checkout_id"])
        if checkout is None:
            raise web.HTTPNotFound()
        status = (await request.json()).get("status")
        if status not in {"PAID", "FAILED"} or checkout["status"] != "PENDING":
            raise web.HTTPConflict()
        checkout["status"] = status
        return web.json_response({"status": status, "redirect_url": checkout["redirect_url"]})

    async with ClientSession(timeout=ClientTimeout(total=30), skip_auto_headers={"Accept-Encoding"}) as client:

        async def proxy(request):
            is_api = request.path.startswith("/api/")
            path = request.raw_path
            upstream = UPSTREAM
            if is_api:
                upstream = f"http://{HOST}:{API_PORT}"
                path = path.removeprefix("/api")
            headers = {
                k: v for k, v in request.headers.items() if k.lower() not in HOP_HEADERS | {"accept-encoding", "host"}
            }
            headers["X-Customer-Portal-Base-Url"] = PORTAL
            async with client.request(
                request.method, upstream + path, headers=headers, data=await request.read(), allow_redirects=False
            ) as response:
                body = await response.read()
                reply_headers = {k: v for k, v in response.headers.items() if k.lower() not in HOP_HEADERS}
                if response.content_type == "text/html":
                    body = body.replace(SDK_URL, b"/_topup_qa/widget.js")
                elif request.path == "/polyfills.js":
                    body = body.replace(
                        b"hostname=localhost&port=4300&pathname=%2Fws",
                        f"hostname={HOST}&port={PORT}&pathname=%2Fws".encode(),
                    )
                return web.Response(body=body, status=response.status, headers=reply_headers)

        async def watch(request: web.Request) -> web.WebSocketResponse:
            if request.headers.get("Origin") != PORTAL:
                raise web.HTTPForbidden()
            async with client.ws_connect(UPSTREAM + "/ws", origin=UPSTREAM) as upstream:
                socket = web.WebSocketResponse()
                await socket.prepare(request)

                async def forward_updates():
                    try:
                        async for message in upstream:
                            if message.type == WSMsgType.TEXT:
                                await socket.send_str(message.data)
                    finally:
                        await socket.close()

                updates = asyncio.create_task(forward_updates())
                try:
                    async for _ in socket:
                        pass
                finally:
                    updates.cancel()
                    await asyncio.gather(updates, return_exceptions=True)
                return socket

        async def widget(_request: web.Request) -> web.FileResponse:
            return web.FileResponse(WIDGET)

        frontend = web.Application()
        frontend.router.add_get("/_topup_qa/widget.js", widget)
        frontend.router.add_post("/_topup_qa/{checkout_id}", change_checkout)
        frontend.router.add_get("/ws", watch)
        frontend.router.add_route("*", "/{path:.*}", proxy)
        runner = web.AppRunner(frontend, shutdown_timeout=2)
        await runner.setup()
        try:
            await web.TCPSite(runner, HOST, PORT).start()
            print(f"Local checkout: {PORTAL}/topup. Test chip: {UID:X}, PIN: {PIN}", flush=True)
            with (
                patch.object(SumUpApi, "_get", get),
                patch.object(SumUpApi, "_post", post),
                patch.object(SumUpApi, "deactivate_checkout", deactivate),
            ):
                await Api(config).run()
        finally:
            await runner.cleanup()


async def main() -> None:
    name = "stustapay_companion_e2e_" + secrets.token_hex(8)
    config = config_for(name)
    config.database.port = DB_PORT
    config.core.sumup_enabled = True
    config.customerportal.base_url = PORTAL + "/api"
    admin = await asyncpg.connect(
        host=HOST, port=DB_PORT, user="stustapay_test", password="stustapay_test", database="stustapay_test"
    )
    try:
        await admin.execute(f'CREATE DATABASE "{name}"')
        try:
            await seed(config)
            await serve(config)
        finally:
            await admin.execute(f'DROP DATABASE "{name}" WITH (FORCE)')
    finally:
        await admin.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
