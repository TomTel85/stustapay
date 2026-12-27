"""Start before payment. Only the controller talks to SIGN DE."""

import asyncio
from uuid import UUID

import asyncpg
from sftkit.database import Connection
from sftkit.error import InvalidArgument

from stustapay.core.schema.order import OrderType, PaymentMethod


async def queue_checkout(conn: Connection, till_id: int, terminal_id: int, sale_id: UUID) -> UUID:
    await conn.execute("select pg_advisory_xact_lock(hashtextextended($1,0))", str(sale_id))
    tx = await conn.fetchval(
        "insert into fiskaly_checkout as x(sale_uuid,till_id,terminal_id,tse_id,client_id,transaction_id) "
        "select $1,till_id,terminal_id,tse_id,client_id,gen_random_uuid() from fiskaly_checkout_register "
        "where till_id=$2 and terminal_id=$3 and not exists(select 1 from ordr where uuid=$1) "
        "on conflict(sale_uuid) do update set next_attempt=x.next_attempt "
        "where (x.till_id,x.terminal_id,x.tse_id,x.client_id)="
        "(excluded.till_id,excluded.terminal_id,excluded.tse_id,excluded.client_id) "
        "and not x.finished and not x.abort_requested returning transaction_id",
        sale_id,
        till_id,
        terminal_id,
    )
    if tx is None:
        raise InvalidArgument("Fiscal register or checkout unavailable")
    await conn.execute("select pg_notify('tse_signature',$1)", str(sale_id))
    return tx


async def wait_for_start(pool: asyncpg.Pool, sale_id: UUID, transaction_id: UUID) -> None:
    # The queue transaction must commit before the controller can claim it.
    deadline = asyncio.get_running_loop().time() + 10
    while asyncio.get_running_loop().time() < deadline:
        row = await pool.fetchrow(
            "select started_at,last_error from fiskaly_checkout where sale_uuid=$1 and transaction_id=$2 "
            "and not abort_requested and not finished",
            sale_id,
            transaction_id,
        )
        if row is None or row["last_error"]:
            raise InvalidArgument("Fiscal start failed. Cancel the cart and check the TSE.")
        if row["started_at"] is not None:
            return
        await asyncio.sleep(0.1)
    raise InvalidArgument("Fiscal start timed out. Retry with the same cart.")


async def require_live_checkout(
    conn: Connection, till_id: int | None, sale_id: UUID, order_type: OrderType, payment: PaymentMethod
) -> bool:
    if till_id is None or order_type in {OrderType.cashier_shift_start, OrderType.cashier_shift_end}:
        return False
    if not await conn.fetchval(
        "select exists(select 1 from fiskaly_provisioning_job j where j.environment='LIVE' and "
        "($1=any(j.live_till_ids) or exists(select 1 from fiskaly_checkout x "
        "where x.sale_uuid=$2 and x.tse_id=j.tse_id)))",
        till_id,
        sale_id,
    ):
        return False
    if order_type not in {OrderType.sale, OrderType.cancel_sale} or payment != PaymentMethod.tag:
        raise InvalidArgument("This fiscal register only accepts NFC sales and cancellations")
    await conn.execute("select pg_advisory_xact_lock(hashtextextended($1,0))", str(sale_id))
    if not await conn.fetchval(
        "select true from fiskaly_checkout x join fiskaly_checkout_register r "
        "using(till_id,terminal_id,tse_id,client_id) where x.sale_uuid=$1 and x.till_id=$2 "
        "and r.environment='LIVE' and x.started_at is not null and not x.finished and not x.abort_requested "
        "for update of x",
        sale_id,
        till_id,
    ):
        raise InvalidArgument("A confirmed fiscal start is required before booking")
    return True
