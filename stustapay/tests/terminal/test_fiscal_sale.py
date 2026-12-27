"""One managed SIGN DE TSS, five physical NFC tills and an excluded top-up till."""

# pylint: disable=redefined-outer-name,unexpected-keyword-arg,missing-kwoa
import asyncio
from uuid import uuid4

import pytest
from sftkit.error import InvalidArgument, Unauthorized

from stustapay.bon.bon import fetch_order
from stustapay.core.schema.fiskaly import NewFiskalyProvisioningJob
from stustapay.core.schema.order import Button, NewSale, PaymentMethod
from stustapay.core.schema.tree import NewNode
from stustapay.core.schema.tse import Tse
from stustapay.dsfinvk.generator import Generator
from stustapay.tests import test_fiskaly_onboarding as onboarding
from stustapay.tests.terminal import test_sale
from stustapay.tse.fiskaly.client import FiskalyClient
from stustapay.tse.fiskaly.config import FiskalyLivePilot
from stustapay.tse.fiskaly.onboarding import FiskalyOnboardingRunner, resolve_managed_config
from stustapay.tse.fiskaly.signing import FiskalySigner
from stustapay.tse.fiskaly.worker import FiskalyWorker

setup = onboarding.setup
provider = onboarding.provider
sign_bridge = onboarding.sign_bridge
sale_products = test_sale.sale_products


@pytest.mark.usefixtures("sign_bridge")
async def test_live_nfc_pilot(
    setup,
    provider,
    terminal_token,
    terminal_service,
    tree_service,
    till,
    global_admin_token,
    create_terminal_token,
    db_connection,
    setup_test_db_pool,
    order_service,
    sale_products,
    customer,
    event,
    tax_rate_ust,
):
    service, config, remote, site, test_job = setup
    conn = db_connection
    node_id = test_job.event_node_id
    await conn.execute("delete from fiskaly_provisioning_job where id=$1", test_job.id)
    tokens = [terminal_token] + [await create_terminal_token() for _ in range(4)]
    topup = await create_terminal_token()
    ids = [(await terminal_service.get_terminal_config(token=token)).till.id for token in tokens]
    scope = await tree_service.create_node(
        token=global_admin_token, node_id=node_id, new_node=NewNode(name="NFC sales", description="")
    )
    await conn.execute("update till set node_id=$1 where id=any($2::bigint[])", scope.id, ids)
    management = config.fiskaly.management
    management.environments["LIVE"] = management.environments["TEST"].model_copy(update={"environment": "LIVE"})
    management.live_pilot = FiskalyLivePilot(
        site_id=site.id, event_node_id=node_id, scope_node_id=scope.id, till_ids=ids
    )
    request = NewFiskalyProvisioningJob(
        site_id=site.id, event_node_id=node_id, scope_node_id=scope.id, environment="LIVE"
    )
    with pytest.raises(InvalidArgument, match="overlaps the LIVE pilot"):
        await service.start_provisioning(
            token=global_admin_token, node_id=node_id, request=request.model_copy(update={"environment": "TEST"})
        )
    with pytest.raises(InvalidArgument, match="approved managed"):
        await service.start_provisioning(
            token=global_admin_token, node_id=node_id, request=request.model_copy(update={"scope_node_id": node_id})
        )
    with pytest.raises(InvalidArgument, match="online-only NFC"):
        await service.start_provisioning(token=global_admin_token, node_id=node_id, request=request)
    assert not remote.creations

    await conn.execute(
        "update till_profile set allow_top_up=false,allow_cash_out=false,allow_ticket_sale=false,allow_ticket_vouchers=false,"
        "layout_id=(select layout_id from till_profile where id=$2) "
        "where id in (select active_profile_id from till where id=any($1::bigint[]))",
        ids,
        till.active_profile_id,
    )
    await conn.execute("update tax_rate set name='ust (Copy 3)' where id=$1", tax_rate_ust.id)
    await conn.execute(
        "update event set start_date=now(),end_date=now()+interval '1 day' "
        "where id=(select event_id from node where id=$1)",
        node_id,
    )
    # A sixth NFC till under the same stand must never acquire a LIVE client implicitly.
    spare = await create_terminal_token()
    spare_id = (await terminal_service.get_terminal_config(token=spare)).till.id
    await conn.execute(
        "update till set node_id=$1,active_profile_id=$2 where id=$3", scope.id, till.active_profile_id, spare_id
    )
    provider.master["_env"] = "LIVE"
    # All five logical terminals are assigned but the devices have not arrived.
    devices = [await conn.fetchval("select terminal_id from till where id=$1", tid) for tid in ids]
    await conn.execute(
        "update terminal set session_uuid=null,registration_uuid=gen_random_uuid() where id=any($1::bigint[])",
        devices,
    )
    job = await service.start_provisioning(token=global_admin_token, node_id=node_id, request=request)
    await FiskalyOnboardingRunner(config).process(conn, job.id)
    state = await conn.fetchrow("select * from fiskaly_provisioning_job where id=$1", job.id)
    assert state["status"] == "ready", state["last_error"]
    assert not provider.created_clients
    assert not (await terminal_service.get_terminal_config(token=spare)).till.fiskaly_checkout_required
    assert not (await terminal_service.get_terminal_config(token=topup)).till.fiskaly_checkout_required
    with pytest.raises(InvalidArgument):
        await order_service.start_sale(token=topup, order_uuid=uuid4())
    tse = await conn.fetch_one(Tse, "select * from tse where id=$1", state["tse_id"])
    cloud = await resolve_managed_config(conn, config, job.id)
    worker = FiskalyWorker(tse, cloud)

    async def issue(device):
        token, _ = await terminal_service.issue_headwind_terminal_token(
            token=global_admin_token, node_id=node_id, terminal_id=device
        )
        return token

    tokens = [await issue(device) for device in devices]
    async with FiskalyClient(cloud) as client:
        signer = FiskalySigner(client)
        await worker.configure(conn, signer, refresh=True)
        assert not provider.created_clients  # Issuance alone is not device contact.
        assert (await terminal_service.get_terminal_config(token=tokens[0])).till.fiskaly_checkout_required
        stale = tokens[0]
        terminal_token = tokens[0] = await issue(devices[0])
        with pytest.raises(Unauthorized):
            await terminal_service.get_terminal_config(token=stale)
        await worker.configure(conn, signer, refresh=True)
        assert not provider.created_clients
        for _ in range(2):
            assert (await terminal_service.get_terminal_config(token=terminal_token)).till.fiskaly_checkout_required
        with pytest.raises(InvalidArgument, match="register or checkout unavailable"):
            await order_service.start_sale(token=terminal_token, order_uuid=uuid4())
        await worker.configure(conn, signer, refresh=True)
        assert len(provider.created_clients) == 1
        for token in tokens[1:]:
            assert (await terminal_service.get_terminal_config(token=token)).till.fiskaly_checkout_required
        await worker.configure(conn, signer, refresh=True)
        assert len(provider.created_clients) == 5
    worker.start(setup_test_db_pool)
    try:
        sale = NewSale(
            uuid=uuid4(),
            payment_method=PaymentMethod.tag,
            customer_tag_uid=customer.tag.uid,
            buttons=[Button(till_button_id=sale_products.beer_button.id, quantity=1)],
        )
        with pytest.raises(InvalidArgument, match="confirmed fiscal start"):
            await order_service.book_sale(token=terminal_token, new_sale=sale)
        sales = [sale] + [sale.model_copy(update={"uuid": uuid4()}) for _ in tokens[1:]]
        await asyncio.gather(
            *(
                order_service.start_sale(token=token, order_uuid=draft.uuid)
                for token, draft in zip(tokens, sales, strict=True)
            )
        )
        await order_service.start_sale(token=terminal_token, order_uuid=sale.uuid)
        assert len(provider.transactions) == 5
        assert all(tx["state"] == "ACTIVE" for tx in provider.transactions.values())
        with pytest.raises(InvalidArgument):
            await order_service.start_sale(token=tokens[1], order_uuid=sale.uuid)
        await conn.execute("update tax_rate set rate=0.11 where id=$1", tax_rate_ust.id)
        with pytest.raises(InvalidArgument, match="Unsupported fiscal tax rate"):
            await order_service.book_sale(token=terminal_token, new_sale=sale)
        assert not await conn.fetchval("select exists(select 1 from ordr where uuid=$1)", sale.uuid)
        await conn.execute("update tax_rate set rate=0.19 where id=$1", tax_rate_ust.id)
        for token, draft in zip(tokens, sales, strict=True):
            await order_service.check_sale(token=token, new_sale=draft)
            await order_service.book_sale(token=token, new_sale=draft)
        first = await order_service.book_sale(token=terminal_token, new_sale=sale)
        with pytest.raises(InvalidArgument, match="original register"):
            await order_service.cancel_sale(token=topup, order_id=first.id)
        await order_service.cancel_sale(token=terminal_token, order_id=first.id)
        refund = sale.model_copy(
            update={"uuid": uuid4(), "buttons": [Button(till_button_id=sale_products.deposit_button.id, quantity=-1)]}
        )
        await order_service.start_sale(token=terminal_token, order_uuid=refund.uuid)
        await order_service.book_sale(token=terminal_token, new_sale=refund)
        abandoned = uuid4()
        await order_service.start_sale(token=terminal_token, order_uuid=abandoned)
        await order_service.cancel_pending_order(token=terminal_token, order_uuid=abandoned, allow_checkout=True)
        worker.notify_maybe_orders_available()
        async with asyncio.timeout(6):
            while await conn.fetchval("select count(*) from fiskaly_checkout where tse_id=$1 and not finished", tse.id):
                await asyncio.sleep(0.05)
        states = [tx["state"] for tx in provider.transactions.values()]
        assert states.count("FINISHED") == 7 and states.count("CANCELLED") == 1
        status = (await service.site_status(token=global_admin_token, node_id=node_id, site_id=site.id))[0]
        assert {r.till_id for r in status.registers if r.registered} == set(ids)
        assert sum(r.signed for r in status.registers) == 7
        assert all(r.pending == 0 and r.failed == 0 for r in status.registers)
        receipt = await fetch_order(conn=conn, order_id=first.id)
        assert receipt is not None
        assert receipt.tse_qr_code_text and "Unbar" in receipt.tse_qr_code_text
        generator = Generator(config, node_id, "unused.zip", "unused.xml", "unused.dtd", False)
        await generator.einzelaufzeichnungsmodul(conn, till.z_nr, first.booked_at, till.id, event)
        assert len(generator.c.records["transactions_tse.csv"]) == 3
        assert all(row.data["TSE_ID"] is not None for row in generator.c.records["transactions_tse.csv"])
        await conn.execute("update fiskaly_provisioning_job set paused=true where id=$1", job.id)
        with pytest.raises(InvalidArgument, match="register or checkout unavailable"):
            await order_service.start_sale(token=terminal_token, order_uuid=uuid4())
        await conn.execute("update fiskaly_provisioning_job set paused=false where id=$1", job.id)
        await conn.execute("update till_profile set allow_top_up=true where id=$1", till.active_profile_id)
        with pytest.raises(InvalidArgument, match="register or checkout unavailable"):
            await order_service.start_sale(token=terminal_token, order_uuid=uuid4())
    finally:
        await worker.stop()
