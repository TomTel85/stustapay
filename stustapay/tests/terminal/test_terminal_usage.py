# pylint: disable=attribute-defined-outside-init,unexpected-keyword-arg,missing-kwoa

from datetime import datetime, timedelta, timezone

from sftkit.database import Connection

from stustapay.core.schema.entry import NewEntryArea
from stustapay.core.schema.sumup import SumUpEnvironment
from stustapay.core.schema.terminal import AppDisplayMode, NewTerminal, Terminal, TerminalLoginMode, TerminalMode
from stustapay.core.schema.tree import Node
from stustapay.core.service.entry import EntryService
from stustapay.core.service.terminal import TerminalService
from stustapay.payment.sumup.api import SumUpOAuthToken


async def test_terminal_registration_flow(
    terminal_service: TerminalService,
    event_node: Node,
    event_admin_token: str,
    terminal_token: str,
):
    terminal_config = await terminal_service.get_terminal_config(token=terminal_token)
    assert terminal_config is not None

    # logout till from terminal
    await terminal_service.logout_terminal(token=terminal_token)

    # logout till from admin
    logged_out = await terminal_service.logout_terminal_id(
        token=event_admin_token, node_id=event_node.id, terminal_id=terminal_config.id
    )
    assert logged_out


async def test_terminal_config_event_identity_survives_rename(
    db_connection: Connection,
    terminal_service: TerminalService,
    terminal_token: str,
    event_node: Node,
):
    original = await terminal_service.get_terminal_config(token=terminal_token)
    assert original is not None
    assert original.event_node_id == event_node.id

    await db_connection.execute("update node set name = $1 where id = $2", "Renamed event", event_node.id)
    renamed = await terminal_service.get_terminal_config(token=terminal_token)
    assert renamed is not None
    assert renamed.event_name == "Renamed event"
    assert renamed.event_node_id == original.event_node_id

    # Persisted configurations from older backends remain readable.
    legacy_payload = renamed.model_dump(exclude={"event_node_id"})
    assert type(renamed).model_validate(legacy_payload).event_node_id is None


async def test_cash_drawer_override_roundtrip(
    terminal_service: TerminalService,
    terminal_token: str,
    terminal: Terminal,
    event_admin_token: str,
    event_node: Node,
):
    assert terminal.cash_drawer_enabled is None
    for setting in (True, False, None):
        updated = await terminal_service.update_terminal(
            token=event_admin_token,
            node_id=event_node.id,
            terminal_id=terminal.id,
            terminal=NewTerminal(name=terminal.name, cash_drawer_enabled=setting),
        )
        assert updated.cash_drawer_enabled is setting
        # Older administration clients omit the field when editing an unrelated detail.
        await terminal_service.update_terminal(
            token=event_admin_token,
            node_id=event_node.id,
            terminal_id=terminal.id,
            terminal=NewTerminal(name="Renamed terminal", login_mode=terminal.login_mode),
        )
        config = await terminal_service.get_terminal_config(token=terminal_token)
        assert config is not None
        assert config.cash_drawer_enabled is setting


async def test_terminal_self_service_roundtrip(
    terminal_service: TerminalService,
    event_node: Node,
    event_admin_token: str,
):
    terminal = await terminal_service.create_terminal(
        token=event_admin_token,
        node_id=event_node.id,
        terminal=NewTerminal(
            login_mode=TerminalLoginMode.personal,
            name="Self Service",
            description="",
            self_service=True,
            app_display_mode=AppDisplayMode.day,
            cash_drawer_enabled=True,
        ),
    )

    assert terminal.self_service is True
    assert terminal.app_display_mode == AppDisplayMode.day

    fetched_terminal = await terminal_service.get_terminal(
        token=event_admin_token,
        node_id=event_node.id,
        terminal_id=terminal.id,
    )

    assert fetched_terminal is not None
    assert fetched_terminal.self_service is True
    assert fetched_terminal.app_display_mode == AppDisplayMode.day
    assert fetched_terminal.cash_drawer_enabled is True

    updated_terminal = await terminal_service.update_terminal(
        token=event_admin_token,
        node_id=event_node.id,
        terminal_id=terminal.id,
        terminal=NewTerminal(
            login_mode=TerminalLoginMode.personal,
            name="Self Service",
            description="",
            self_service=False,
            app_display_mode=AppDisplayMode.night,
        ),
    )

    assert updated_terminal.self_service is False
    assert updated_terminal.app_display_mode is None


async def test_terminal_config_exposes_self_service_flag(
    terminal_service: TerminalService,
    terminal_token: str,
    terminal: Terminal,
    event_admin_token: str,
    event_node: Node,
):
    updated_terminal = await terminal_service.update_terminal(
        token=event_admin_token,
        node_id=event_node.id,
        terminal_id=terminal.id,
        terminal=NewTerminal(
            login_mode=TerminalLoginMode.personal,
            name="Test Terminal",
            description="",
            self_service=True,
            app_display_mode=AppDisplayMode.night,
        ),
    )

    assert updated_terminal.self_service is True
    assert updated_terminal.app_display_mode == AppDisplayMode.night

    terminal_config = await terminal_service.get_terminal_config(token=terminal_token)
    assert terminal_config is not None
    assert terminal_config.self_service is True
    assert terminal_config.app_display_mode == AppDisplayMode.night


async def test_terminal_config_exposes_resolved_sumup_merchant_code(
    db_connection: Connection,
    terminal_service: TerminalService,
    terminal_token: str,
    event_node: Node,
    monkeypatch,
):
    await db_connection.execute(
        "update event set "
        "sumup_affiliate_key = $1, "
        "sumup_merchant_code = $2, "
        "sumup_oauth_client_id = $3, "
        "sumup_oauth_client_secret = $4, "
        "sumup_oauth_refresh_token = $5 "
        "where id = (select event_id from node where id = $6)",
        "sup_afk_terminal",
        "TERMINAL-MERCHANT",
        "terminal-client-id",
        "terminal-client-secret",
        "terminal-refresh-token",
        event_node.id,
    )

    async def fake_fetch_new_oauth_token(client_id: str, client_secret: str, refresh_token: str):
        assert client_id == "terminal-client-id"
        assert client_secret == "terminal-client-secret"
        assert refresh_token == "terminal-refresh-token"
        return SumUpOAuthToken(
            access_token="terminal-access-token",
            refresh_token=refresh_token,
            expires_in=3600,
            token_type="bearer",
            expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
        )

    monkeypatch.setattr("stustapay.core.service.terminal.fetch_new_oauth_token", fake_fetch_new_oauth_token)

    terminal_service.config.core.sumup_enabled = True
    try:
        terminal_config = await terminal_service.get_terminal_config(token=terminal_token)
    finally:
        terminal_service.config.core.sumup_enabled = False

    assert terminal_config is not None
    assert terminal_config.till is not None
    assert terminal_config.till.sumup_secrets is not None
    assert terminal_config.till.sumup_secrets.sumup_merchant_code == "TERMINAL-MERCHANT"


async def test_terminal_config_exposes_tap_to_pay_flags(
    db_connection: Connection,
    terminal_service: TerminalService,
    terminal_token: str,
    terminal: Terminal,
    event_node: Node,
    monkeypatch,
):
    await db_connection.execute(
        "update event set "
        "sumup_payment_enabled = true, "
        "sumup_affiliate_key = $1, "
        "sumup_merchant_code = $2, "
        "sumup_oauth_client_id = $3, "
        "sumup_oauth_client_secret = $4, "
        "sumup_oauth_refresh_token = $5 "
        "where id = (select event_id from node where id = $6)",
        "sup_afk_terminal",
        "TERMINAL-MERCHANT",
        "terminal-client-id",
        "terminal-client-secret",
        "terminal-refresh-token",
        event_node.id,
    )
    await db_connection.execute(
        "update till_profile set enable_card_payment = true, tap_to_pay_enabled = true "
        "where id = (select active_profile_id from till where terminal_id = $1)",
        terminal.id,
    )

    async def fake_fetch_new_oauth_token(client_id: str, client_secret: str, refresh_token: str):
        assert client_id == "terminal-client-id"
        assert client_secret == "terminal-client-secret"
        assert refresh_token == "terminal-refresh-token"
        return SumUpOAuthToken(
            access_token="terminal-access-token",
            refresh_token=refresh_token,
            expires_in=3600,
            token_type="bearer",
            expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
        )

    monkeypatch.setattr("stustapay.core.service.terminal.fetch_new_oauth_token", fake_fetch_new_oauth_token)

    terminal_service.config.core.sumup_enabled = True
    try:
        terminal_config = await terminal_service.get_terminal_config(token=terminal_token)
    finally:
        terminal_service.config.core.sumup_enabled = False

    assert terminal_config is not None
    assert terminal_config.till is not None
    assert terminal_config.till.tap_to_pay_enabled is True
    assert terminal_config.till.tap_to_pay_available is True


async def test_terminal_config_exposes_static_sandbox_key(
    db_connection: Connection,
    terminal_service: TerminalService,
    terminal_token: str,
    terminal: Terminal,
    event_node: Node,
):
    await db_connection.execute(
        "insert into node_sumup_link "
        "(node_id, environment, auth_method, merchant_code, merchant_name, api_key, refresh_token) "
        "values (0, 'sandbox', 'api_key', 'SANDBOX-MERCHANT', 'Sandbox Merchant', 'sandbox-key', null)"
    )
    await db_connection.execute(
        "update event set "
        "sumup_payment_enabled = true, "
        "tap_to_pay_enabled = true, "
        "sumup_environment = 'sandbox', "
        "sumup_affiliate_key = 'sup_afk_terminal' "
        "where id = (select event_id from node where id = $1)",
        event_node.id,
    )
    await db_connection.execute(
        "update till_profile set enable_card_payment = true, tap_to_pay_enabled = true "
        "where id = (select active_profile_id from till where terminal_id = $1)",
        terminal.id,
    )

    terminal_service.config.core.sumup_enabled = True
    try:
        terminal_config = await terminal_service.get_terminal_config(token=terminal_token)
    finally:
        terminal_service.config.core.sumup_enabled = False

    assert terminal_config is not None
    assert terminal_config.till is not None
    assert terminal_config.till.tap_to_pay_available is True
    assert terminal_config.till.sumup_secrets is not None
    assert terminal_config.till.sumup_secrets.sumup_api_key == "sandbox-key"
    assert terminal_config.till.sumup_secrets.sumup_api_key_expires_at is None
    assert terminal_config.till.sumup_secrets.sumup_environment == SumUpEnvironment.sandbox


async def test_terminal_config_disables_sumup_and_tap_to_pay_when_sumup_is_globally_disabled(
    db_connection: Connection,
    terminal_service: TerminalService,
    terminal_token: str,
    terminal: Terminal,
    event_node: Node,
    monkeypatch,
):
    await db_connection.execute(
        "update event set "
        "sumup_payment_enabled = true, "
        "tap_to_pay_enabled = true, "
        "sumup_affiliate_key = $1, "
        "sumup_merchant_code = $2, "
        "sumup_oauth_client_id = $3, "
        "sumup_oauth_client_secret = $4, "
        "sumup_oauth_refresh_token = $5 "
        "where id = (select event_id from node where id = $6)",
        "sup_afk_terminal",
        "TERMINAL-MERCHANT",
        "terminal-client-id",
        "terminal-client-secret",
        "terminal-refresh-token",
        event_node.id,
    )
    await db_connection.execute(
        "update till_profile set enable_card_payment = true, tap_to_pay_enabled = true "
        "where id = (select active_profile_id from till where terminal_id = $1)",
        terminal.id,
    )

    async def fake_fetch_new_oauth_token(client_id: str, client_secret: str, refresh_token: str):
        assert client_id == "terminal-client-id"
        assert client_secret == "terminal-client-secret"
        assert refresh_token == "terminal-refresh-token"
        return SumUpOAuthToken(
            access_token="terminal-access-token",
            refresh_token=refresh_token,
            expires_in=3600,
            token_type="bearer",
            expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
        )

    monkeypatch.setattr("stustapay.core.service.terminal.fetch_new_oauth_token", fake_fetch_new_oauth_token)

    terminal_service.config.core.sumup_enabled = True
    try:
        terminal_service.config.core.sumup_enabled = False
        terminal_config = await terminal_service.get_terminal_config(token=terminal_token)
    finally:
        terminal_service.config.core.sumup_enabled = False

    assert terminal_config is not None
    assert terminal_config.till is not None
    assert terminal_config.till.sumup_payment_enabled is False
    assert terminal_config.till.sumup_secrets is None
    assert terminal_config.till.tap_to_pay_enabled is True
    assert terminal_config.till.tap_to_pay_available is False


async def test_entry_and_exit_terminals_clear_self_service(
    entry_service: EntryService,
    terminal_service: TerminalService,
    event_admin_token: str,
    event_node: Node,
):
    area = await entry_service.create_entry_area(
        token=event_admin_token,
        node_id=event_node.id,
        area=NewEntryArea(name="Main Entry", description="Gate A"),
    )

    entry_terminal = await terminal_service.create_terminal(
        token=event_admin_token,
        node_id=event_node.id,
        terminal=NewTerminal(
            login_mode=TerminalLoginMode.personal,
            name="Entry Terminal",
            description="",
            mode=TerminalMode.entry,
            entry_area_id=area.id,
            self_service=True,
            app_display_mode=AppDisplayMode.day,
            cash_drawer_enabled=True,
        ),
    )

    assert entry_terminal.self_service is False
    assert entry_terminal.app_display_mode is None
    assert entry_terminal.cash_drawer_enabled is None

    exit_terminal = await terminal_service.create_terminal(
        token=event_admin_token,
        node_id=event_node.id,
        terminal=NewTerminal(
            login_mode=TerminalLoginMode.personal,
            name="Exit Terminal",
            description="",
            mode=TerminalMode.exit,
            entry_area_id=area.id,
            self_service=True,
            app_display_mode=AppDisplayMode.night,
        ),
    )

    assert exit_terminal.self_service is False
    assert exit_terminal.app_display_mode is None
