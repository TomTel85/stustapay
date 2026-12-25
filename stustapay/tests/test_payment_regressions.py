from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, call
from uuid import uuid4

import pytest

from stustapay.bon.generator import GeneratorWorker
from stustapay.core.schema.product import Product
from stustapay.core.service.order import order
from stustapay.core.service.order.pending_order import check_topup_capacity
from stustapay.ticket_shop import pretix


@pytest.mark.parametrize(("quantity", "vouchers", "expected"), [(3, 0, 0), (-1, 1, 8.80)])
async def test_exact_balance_and_voucher_returns(monkeypatch, quantity, vouchers, expected):
    service = order.OrderService(db_pool=None, config=Mock(), auth_service=Mock())
    product = Product(
        node_id=1,
        id=1,
        name="Juice",
        price=2.2,
        tax_rate_id=1,
        tax_name="VAT",
        tax_rate=19.0,
        fixed_price=True,
        type="user_defined",
        restrictions=[],
        is_locked=False,
        is_returnable=True,
        price_in_vouchers=1,
        price_per_voucher=2.2,
    )
    customer = SimpleNamespace(balance=6.60, restriction=None, id=1, vouchers=vouchers, is_vip=False)
    monkeypatch.setattr(service, "_fetch_customer_by_user_tag", AsyncMock(return_value=customer))
    monkeypatch.setattr(
        service,
        "_get_products_from_buttons",
        AsyncMock(return_value=[order.BookedProduct(product=product, quantity=quantity)]),
    )
    monkeypatch.setattr(order, "fetch_discount_product", AsyncMock(return_value=product))
    sale = order.InternalNewSale(
        uuid=uuid4(),
        buttons=[order.BookedButton(id=1, is_product=False, quantity=quantity)],
        customer_tag_uid=1,
        payment_method="tag",
    )
    result = await service._check_sale(  # pylint: disable=protected-access
        conn=SimpleNamespace(fetchval=AsyncMock(return_value=False)),
        node=Mock(),
        new_sale=sale,
        till=Mock(active_profile_id=1),
        event_settings=Mock(post_payment_allowed=False, max_account_balance=100),
    )
    assert result.new_balance == expected
    assert result.used_vouchers == 0


async def test_pending_topups_reserve_capacity_until_settlement():
    conn = Mock(fetchrow=AsyncMock(return_value={"balance": 120, "cap": 150}), fetchval=AsyncMock(return_value=20))
    await check_topup_capacity(conn, 1, 10)
    with pytest.raises(order.InvalidArgument, match="pending payments"):
        await check_topup_capacity(conn, 1, 10.01)

    # Settlement consumes its own reservation. It must still respect the current balance.
    await check_topup_capacity(conn, 1, 20, settling=True)
    conn.fetchrow.return_value = {"balance": 130.01, "cap": 150}
    with pytest.raises(order.InvalidArgument):
        await check_topup_capacity(conn, 1, 20, settling=True)


async def test_pretix_fetches_all_pages(monkeypatch):
    api = pretix.PretixApi("https://example.test", "org", "event", "test")
    item = {"event": "event", "positions": [], "datetime": "2026-01-01T00:00:00Z"}
    get = AsyncMock(
        side_effect=[
            {"count": 2, "next": "page2", "results": [dict(item, code="A")]},
            {"count": 2, "next": None, "results": [dict(item, code="B")]},
        ]
    )
    monkeypatch.setattr(api, "_get", get)
    assert [record.code async for record in api.fetch_orders()] == ["A", "B"]
    assert get.await_args_list[1].args[1] == {"page": 2, "status": "p"}


async def test_pretix_continues_after_one_event_fails(monkeypatch):
    pool = SimpleNamespace(fetch=AsyncMock(return_value=[{"id": 1}, {"id": 2}]), acquire=lambda: nullcontext(None))
    provider = pretix.PretixTicketProvider(config=Mock(), db_pool=pool)
    monkeypatch.setattr(pretix, "fetch_node", AsyncMock(side_effect=["first", "second"]))
    sync = AsyncMock(side_effect=[pretix.PretixError("offline"), None])
    monkeypatch.setattr(provider, "_synchronize_tickets_for_node", sync)
    await provider.synchronize_events()
    assert sync.await_args_list == [call(conn=None, node="first"), call(conn=None, node="second")]


async def test_receipt_recovery_continues_after_one_failure(monkeypatch):
    worker = GeneratorWorker(config=Mock())
    worker.pool = SimpleNamespace(fetch=AsyncMock(side_effect=[[{"id": 1}, {"id": 2}], [{"id": 1}]]))
    process = AsyncMock(side_effect=[ValueError(), None, None])
    monkeypatch.setattr(worker, "process_bon", process)
    await worker.cleanup_pending_bons()
    await worker.cleanup_pending_bons()
    assert process.await_args_list == [call(order_id=1), call(order_id=2), call(order_id=1)]
