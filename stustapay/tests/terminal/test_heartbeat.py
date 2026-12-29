# pylint: disable=unexpected-keyword-arg,missing-kwoa
import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sftkit.database import Connection
from sftkit.error import Unauthorized

from stustapay.administration.routers.terminal import router as admin_router
from stustapay.core.http.context import get_terminal_service
from stustapay.core.schema.terminal import Terminal
from stustapay.core.schema.tree import Node
from stustapay.core.service.terminal import TerminalService
from stustapay.terminalserver.router.base import router as terminal_router


async def test_terminal_heartbeat_lifecycle(
    terminal_service: TerminalService,
    terminal: Terminal,
    event_node: Node,
    event_admin_token: str,
    db_connection: Connection,
):
    # No till or cashier is required, including at the entrance.
    app = FastAPI()
    app.include_router(admin_router)
    app.include_router(terminal_router)
    app.dependency_overrides[get_terminal_service] = lambda: terminal_service
    registration = await terminal_service.register_terminal(registration_uuid=terminal.registration_uuid)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:

        async def status():
            response = await client.get(
                "/terminal", params={"node_id": event_node.id}, headers={"Authorization": f"Bearer {event_admin_token}"}
            )
            return response.raise_for_status().json()["entities"][str(terminal.id)]

        async def ping(token: str):
            response = await client.post("/heartbeat", headers={"Authorization": f"Bearer {token}"})
            assert response.status_code == 204

        assert (await client.post("/heartbeat")).status_code == 401
        with pytest.raises(Unauthorized):
            await terminal_service.heartbeat(token=event_admin_token)
        assert (await status())["is_online"] is None
        await ping(registration.token)
        online = await status()
        assert online["is_online"] is True
        assert online["last_heartbeat_at"] is not None
        await db_connection.execute(
            "update terminal_heartbeat set last_heartbeat_at=now()-interval '91 seconds' where terminal_id=$1",
            terminal.id,
        )
        assert (await status())["is_online"] is False
        await ping(registration.token)
        assert (await status())["is_online"] is True
        await terminal_service.logout_terminal_id(
            token=event_admin_token, node_id=event_node.id, terminal_id=terminal.id
        )
        logged_out = await status()
        assert logged_out["last_heartbeat_at"] is None
        replacement = await terminal_service.register_terminal(registration_uuid=logged_out["registration_uuid"])
        with pytest.raises(Unauthorized):
            await terminal_service.heartbeat(token=registration.token)
        assert (await status())["is_online"] is None
        await ping(replacement.token)
        assert (await status())["is_online"] is True
