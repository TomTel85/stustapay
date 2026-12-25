from collections import defaultdict
from datetime import datetime, timedelta
from uuid import UUID

from sftkit.database import Connection
from sftkit.error import InvalidArgument

from stustapay.core.schema.account import AccountType
from stustapay.core.schema.order import (
    Button,
    CompletedSale,
    CompletedTicketSale,
    CompletedTopUp,
    CustomerRegistration,
    OrderType,
    PaymentMethod,
    PendingOrder,
    PendingOrderType,
    PendingSale,
    PendingSaleBase,
    PendingTicketSale,
    PendingTopUp,
    get_source_account,
    get_target_account,
)
from stustapay.core.schema.product import ProductType
from stustapay.core.schema.till import Till
from stustapay.core.schema.tree import Node
from stustapay.core.service.account import get_system_account_for_node
from stustapay.core.service.order.age_checks import find_oldest_customer
from stustapay.core.service.order.booking import (
    BookingIdentifier,
    NewLineItem,
    OrderInfo,
    book_order,
    cents,
)
from stustapay.core.service.product import fetch_top_up_product
from stustapay.core.service.till.common import get_cash_register_account_id
from stustapay.core.service.transaction import book_transaction
from stustapay.core.service.user_tag import ensure_private_account_creation_allowed


async def fetch_pending_order(conn: Connection, uuid: UUID) -> PendingOrder:
    return await conn.fetch_one(
        PendingOrder, "select * from pending_sumup_order where uuid = $1 and status = 'pending'", uuid
    )


async def check_topup_capacity(
    conn: Connection, account_id: int, amount: float, *, replacing: UUID | None = None, settling: bool = False
) -> None:
    # New checkouts reserve capacity until resolved. A paid checkout only needs room for its own credit.
    row = await conn.fetchrow(
        "select a.balance, case when t.is_vip then e.vip_max_account_balance else e.max_account_balance end as cap "
        "from account a join node n on n.id=a.node_id join node en on en.id=n.event_node_id "
        "join event e on e.id=en.event_id join user_tag t on t.id=a.user_tag_id "
        "where a.id=$1 for update of a",
        account_id,
    )
    if row is None:
        raise InvalidArgument("Top-up account has no active wristband")
    reserved = 0
    if not settling:
        reserved = await conn.fetchval(
            "select coalesce(sum(((order_content #>> '{}')::json ->> 'amount')::numeric), 0) "
            "from pending_sumup_order where status='pending' and order_type='topup' "
            "and (order_content #>> '{}')::json ->> 'customer_account_id' = $1 "
            "and uuid is distinct from $2",
            str(account_id),
            replacing,
        )
    if cents(row["balance"]) + cents(reserved) + cents(amount) > cents(row["cap"]):
        raise InvalidArgument(f"Resulting balance would be more than {row['cap']}€ including pending payments")


async def fetch_pending_online_topup_for_customer(conn: Connection, customer_account_id: int) -> PendingOrder | None:
    # The database codec stores model_dump_json() as a JSON string; unwrap it before filtering.
    return await conn.fetch_maybe_one(
        PendingOrder,
        "select pso.* from pending_sumup_order pso "
        "where pso.status = 'pending' "
        "  and pso.order_type = 'topup' "
        "  and pso.cashier_id is null "
        "  and (pso.order_content #>> '{}')::json ->> 'payment_method' = 'sumup_online' "
        "  and (pso.order_content #>> '{}')::json ->> 'customer_account_id' = $1 "
        "  and not exists (select 1 from shared_topup_order sto where sto.order_uuid = pso.uuid) "
        "order by pso.created_at desc limit 1",
        str(customer_account_id),
    )


async def is_shared_topup_order(conn: Connection, order_uuid: UUID) -> bool:
    return await conn.fetchval("select exists(select 1 from shared_topup_order where order_uuid = $1)", order_uuid)


async def fetch_order_by_uuid(conn: Connection, uuid: UUID) -> PendingOrder:
    return await conn.fetch_one(PendingOrder, "select * from pending_sumup_order where uuid = $1", uuid)


async def fetch_order_by_uuid_for_update(conn: Connection, uuid: UUID) -> PendingOrder:
    return await conn.fetch_one(PendingOrder, "select * from pending_sumup_order where uuid = $1 for update", uuid)


SUMUP_INITIAL_CHECK_TIMEOUT = timedelta(seconds=20)


async def claim_pending_orders(conn: Connection, limit: int) -> list[PendingOrder]:
    return await conn.fetch_many(
        PendingOrder,
        "with due as ("
        "  select uuid from pending_sumup_order "
        "  where status = 'pending' "
        "    and coalesce(last_checked + make_interval(secs => check_interval), created_at + $1::interval) <= now() "
        "  order by coalesce(last_checked + make_interval(secs => check_interval), created_at + $1::interval), uuid "
        "  limit $2 for update skip locked"
        ") update pending_sumup_order o "
        "set last_checked = now(), check_interval = least(greatest(o.check_interval * 2, 30), 60) "
        "from due where o.uuid = due.uuid returning o.*",
        SUMUP_INITIAL_CHECK_TIMEOUT,
        limit,
    )


async def save_pending_ticket_sale(
    conn: Connection, till_id: int, node_id: int, cashier_id: int, ticket_sale: CompletedTicketSale, terminal_id: int
):
    await conn.execute(
        "insert into pending_sumup_order "
        "(uuid, node_id, till_id, cashier_id, order_type, order_content_version, order_content, terminal_id, sumup_environment) "
        "values ($1, $2, $3, $4, 'ticket', 1, $5, $6, ("
        "  select e.sumup_environment from node n "
        "  join node en on en.id = n.event_node_id "
        "  join event e on e.id = en.event_id "
        "  where n.id = $2"
        "))",
        ticket_sale.uuid,
        node_id,
        till_id,
        cashier_id,
        ticket_sale.model_dump_json(),
        terminal_id,
    )


def load_pending_ticket_sale(pending_order: PendingOrder) -> CompletedTicketSale:
    if pending_order.order_type != PendingOrderType.ticket:
        raise InvalidArgument("Invalid order type found for this uuid")
    # TODO: version check
    ticket_sale = CompletedTicketSale.model_validate_json(pending_order.order_content)
    return ticket_sale


async def save_pending_sale(
    conn: Connection, till_id: int, node_id: int, cashier_id: int, sale: PendingSale, terminal_id: int
):
    await conn.execute(
        "insert into pending_sumup_order "
        "(uuid, node_id, till_id, cashier_id, order_type, order_content_version, order_content, terminal_id, sumup_environment) "
        "values ($1, $2, $3, $4, 'sale', 1, $5, $6, ("
        "  select e.sumup_environment from node n "
        "  join node en on en.id = n.event_node_id "
        "  join event e on e.id = en.event_id "
        "  where n.id = $2"
        "))",
        sale.uuid,
        node_id,
        till_id,
        cashier_id,
        sale.model_dump_json(),
        terminal_id,
    )


def load_pending_sale(pending_order: PendingOrder) -> PendingSale:
    if pending_order.order_type != PendingOrderType.sale:
        raise InvalidArgument("Invalid order type found for this uuid")
    # TODO: version check
    sale = PendingSale.model_validate_json(pending_order.order_content)
    return sale


async def make_sale_bookings(
    *,
    conn: Connection,
    current_till: Till,
    node: Node,
    current_user_id: int,
    sale: PendingSaleBase,
    booked_at: datetime | None = None,
    cash_register_id: int | None = None,
    buttons: list[Button] | None = None,
    z_nr: int | None = None,
) -> CompletedSale:
    line_items = [
        NewLineItem(
            quantity=line_item.quantity,
            product_id=line_item.product.id,
            product_price=line_item.product_price,
            tax_rate_id=line_item.tax_rate_id,
            tax_name=line_item.tax_name,
            tax_rate=line_item.tax_rate,
        )
        for line_item in sale.line_items
    ]

    cash_entry_acc = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.cash_entry)
    cash_topup_acc = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.cash_topup_source)
    sumup_entry_acc = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.sumup_entry)
    sale_exit_acc = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.sale_exit)

    bookings: dict[BookingIdentifier, float] = defaultdict(lambda: 0.0)
    if sale.payment_method == PaymentMethod.cash:
        if current_till.active_cash_register_id is None:
            raise InvalidArgument("Cash payments require a cash register")
        active_cash_register_account_id = await get_cash_register_account_id(
            conn=conn, node=node, cash_register_id=current_till.active_cash_register_id
        )
        bookings[BookingIdentifier(cash_entry_acc.id, active_cash_register_account_id)] = sale.total_price

    for line_item in sale.line_items:
        product = line_item.product

        source_acc_id = None
        target_acc_id = None
        if sale.payment_method == PaymentMethod.tag:
            assert sale.customer_account_id is not None
            source_acc_id = get_source_account(OrderType.sale, sale.customer_account_id)
            target_acc_id = get_target_account(OrderType.sale, product, sale_exit_acc.id)
        elif sale.payment_method == PaymentMethod.cash:
            source_acc_id = get_source_account(OrderType.sale, cash_topup_acc.id)
            target_acc_id = get_target_account(OrderType.sale, product, sale_exit_acc.id)
        elif sale.payment_method == PaymentMethod.sumup:
            source_acc_id = get_source_account(OrderType.sale, sumup_entry_acc.id)
            target_acc_id = get_target_account(OrderType.sale, product, sale_exit_acc.id)
        else:
            raise InvalidArgument("Invalid payment method")

        assert source_acc_id is not None
        assert target_acc_id is not None

        bookings[BookingIdentifier(source_account_id=source_acc_id, target_account_id=target_acc_id)] += float(
            line_item.total_price
        )

    order_info = await book_order(
        conn=conn,
        booked_at=booked_at,
        z_nr=z_nr,
        order_type=OrderType.sale,
        uuid=sale.uuid,
        payment_method=sale.payment_method,
        customer_account_id=sale.customer_account_id,
        cashier_id=current_user_id,
        cash_register_id=cash_register_id,
        line_items=line_items,
        bookings=bookings,
        till_id=current_till.id,
    )

    if sale.used_vouchers > 0:
        assert sale.customer_account_id is not None
        await book_transaction(
            conn=conn,
            order_id=order_info.id,
            source_account_id=sale.customer_account_id,
            target_account_id=sale_exit_acc.id,
            voucher_amount=sale.used_vouchers,
        )

    return CompletedSale(
        buttons=buttons if buttons is not None else getattr(sale, "buttons", []),
        id=order_info.id,
        uuid=order_info.uuid,
        old_balance=sale.old_balance,
        new_balance=sale.new_balance,
        old_voucher_balance=sale.old_voucher_balance,
        new_voucher_balance=sale.new_voucher_balance,
        customer_account_id=sale.customer_account_id,
        payment_method=sale.payment_method,
        line_items=sale.line_items,
        booked_at=order_info.booked_at,
        till_id=current_till.id,
        cashier_id=current_user_id,
        bon_url="",
    )


async def make_ticket_sale_bookings(
    *,
    conn: Connection,
    current_till: Till,
    node: Node,
    current_user_id: int | None,
    ticket_sale: PendingTicketSale | CompletedTicketSale,
    booked_at: datetime,
) -> int:
    # reuse or create a new customer account for the given tag
    # store the initial topup amount as well as restriction for each newly created customer
    customers: list[CustomerRegistration] = []

    for scanned_ticket in ticket_sale.scanned_tickets:
        restriction = await conn.fetchval(
            "select restriction from user_tag where pin = $1 and node_id = any($2) and (uid = $3 or uid is null) "
            "order by case when uid = $3 then 0 else 1 end limit 1",
            scanned_ticket.customer_tag_pin,
            node.ids_to_root,
            scanned_ticket.customer_tag_uid,
        )
        # register tag uid (match exact chip first, else the single unassigned stock row for this PIN)
        user_tag_id = await conn.fetchval(
            "update user_tag ut set uid = $1 from ( "
            "  select id from user_tag where pin = $2 and node_id = any($3) and (uid = $4 or uid is null) "
            "  order by case when uid = $4 then 0 else 1 end limit 1 "
            ") x where ut.id = x.id returning ut.id",
            scanned_ticket.customer_tag_uid,
            scanned_ticket.customer_tag_pin,
            node.ids_to_root,
            scanned_ticket.customer_tag_uid,
        )
        if user_tag_id is None:
            raise InvalidArgument(
                f"No user tag matches PIN {scanned_ticket.customer_tag_pin!r} and UID {scanned_ticket.customer_tag_uid}"
            )

        customer_account_id: int
        await ensure_private_account_creation_allowed(conn=conn, user_tag_id=user_tag_id)
        if scanned_ticket.account is None:
            customer_account_id = await conn.fetchval(
                "insert into account (node_id, user_tag_id, type) values ($1, $2, 'private') returning id",
                node.event_node_id,
                user_tag_id,
            )

        else:
            voucher = scanned_ticket.ticket_voucher
            if voucher is None:
                raise InvalidArgument("Missing ticket voucher")
            customer_account_id = scanned_ticket.account.id
            claimed = await conn.fetchval(
                "update ticket_voucher set redeemed_at = now() where id=$1 and customer_account_id=$2 "
                "and node_id=$3 and redeemed_at is null returning id",
                voucher.id,
                customer_account_id,
                node.event_node_id,
            )
            if claimed is None or not await conn.fetchval(
                "update account set user_tag_id=$1 where id=$2 and user_tag_id is null returning id",
                user_tag_id,
                customer_account_id,
            ):
                raise InvalidArgument("Ticket voucher already redeemed")

        customers.append(
            CustomerRegistration(
                account_id=customer_account_id,
                restriction=restriction,
                ticket_included_top_up=scanned_ticket.ticket.initial_top_up_amount,
                top_up_amount=scanned_ticket.top_up_amount,
            )
        )

    oldest_customer_account_id = find_oldest_customer(customers)

    # TODO: allow to book PendingLineItem, then remove this conversion
    line_items = []
    for line_item in ticket_sale.line_items:
        line_items.append(
            NewLineItem(
                quantity=line_item.quantity,
                product_id=line_item.product.id,
                product_price=line_item.product_price,
                tax_rate_id=line_item.tax_rate_id,
            )
        )

    total_ticket_price = 0.0
    for line_item in ticket_sale.line_items:
        if line_item.product.type != ProductType.topup:
            total_ticket_price += line_item.total_price

    cash_entry_acc = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.cash_entry)
    cash_topup_acc = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.cash_topup_source)
    sumup_entry_acc = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.sumup_entry)
    sale_exit_acc = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.sale_exit)

    prepared_bookings: dict[BookingIdentifier, float] = {}

    if ticket_sale.payment_method == PaymentMethod.cash:
        if current_till.active_cash_register_id is None:
            raise InvalidArgument("Cash payments require a cash register")
        cash_register_account_id = await get_cash_register_account_id(
            conn=conn, node=node, cash_register_id=current_till.active_cash_register_id
        )
        prepared_bookings[
            BookingIdentifier(source_account_id=cash_entry_acc.id, target_account_id=cash_register_account_id)
        ] = ticket_sale.total_price
        prepared_bookings[
            BookingIdentifier(source_account_id=cash_topup_acc.id, target_account_id=sale_exit_acc.id)
        ] = total_ticket_price

        for customer in customers:
            topup_amount = customer.top_up_amount + customer.ticket_included_top_up
            if topup_amount > 0:
                prepared_bookings[
                    BookingIdentifier(source_account_id=cash_topup_acc.id, target_account_id=customer.account_id)
                ] = topup_amount

    elif ticket_sale.payment_method == PaymentMethod.sumup:
        prepared_bookings[
            BookingIdentifier(source_account_id=sumup_entry_acc.id, target_account_id=sale_exit_acc.id)
        ] = total_ticket_price

        for customer in customers:
            topup_amount = customer.top_up_amount + customer.ticket_included_top_up
            if topup_amount > 0:
                prepared_bookings[
                    BookingIdentifier(source_account_id=sumup_entry_acc.id, target_account_id=customer.account_id)
                ] = topup_amount

    else:
        raise InvalidArgument("Invalid payment method")

    await book_order(
        conn=conn,
        booked_at=booked_at,
        order_type=OrderType.ticket,
        customer_account_id=oldest_customer_account_id,
        cashier_id=current_user_id,
        till_id=current_till.id,
        uuid=ticket_sale.uuid,
        cash_register_id=current_till.active_cash_register_id,
        payment_method=ticket_sale.payment_method,
        bookings=prepared_bookings,
        line_items=line_items,
    )
    return oldest_customer_account_id


async def save_pending_topup(
    conn: Connection,
    till_id: int,
    node_id: int,
    cashier_id: int | None,
    topup: CompletedTopUp,
    terminal_id: int | None = None,
):
    await conn.execute(
        "insert into pending_sumup_order "
        "(uuid, node_id, till_id, cashier_id, order_type, order_content_version, order_content, terminal_id, sumup_environment) "
        "values ($1, $2, $3, $4, 'topup', 1, $5, $6, ("
        "  select e.sumup_environment from node n "
        "  join node en on en.id = n.event_node_id "
        "  join event e on e.id = en.event_id "
        "  where n.id = $2"
        "))",
        topup.uuid,
        node_id,
        till_id,
        cashier_id,
        topup.model_dump_json(),
        terminal_id,
    )


def load_pending_topup(pending_order: PendingOrder) -> CompletedTopUp:
    if pending_order.order_type != PendingOrderType.topup:
        raise InvalidArgument("Invalid order type found for this uuid")
    # TODO: version check
    topup = CompletedTopUp.model_validate_json(pending_order.order_content)
    return topup


async def make_topup_bookings(
    *,
    conn: Connection,
    current_till: Till,
    node: Node,
    current_user_id: int | None,
    top_up: PendingTopUp | CompletedTopUp,
    booked_at: datetime,
) -> OrderInfo:
    top_up_product = await fetch_top_up_product(conn=conn, node=node)

    line_items = [
        NewLineItem(
            quantity=1,
            product_id=top_up_product.id,
            product_price=top_up.amount,
            tax_rate_id=top_up_product.tax_rate_id,
        )
    ]

    cash_entry_acc = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.cash_entry)
    cash_topup_acc = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.cash_topup_source)

    if top_up.payment_method == PaymentMethod.cash:
        if current_till.active_cash_register_id is None:
            raise InvalidArgument("Cash payments require a cash register")
        cash_register_account_id = await get_cash_register_account_id(
            conn=conn, node=node, cash_register_id=current_till.active_cash_register_id
        )
        bookings = {
            BookingIdentifier(
                source_account_id=cash_topup_acc.id,
                target_account_id=top_up.customer_account_id,
            ): top_up.amount,
            BookingIdentifier(
                source_account_id=cash_entry_acc.id,
                target_account_id=cash_register_account_id,
            ): top_up.amount,
        }
    elif top_up.payment_method == PaymentMethod.sumup or top_up.payment_method == PaymentMethod.sumup_online:
        if top_up.payment_method == PaymentMethod.sumup:
            sumup_entry_acc = await get_system_account_for_node(
                conn=conn, node=node, account_type=AccountType.sumup_entry
            )
        else:
            sumup_entry_acc = await get_system_account_for_node(
                conn=conn, node=node, account_type=AccountType.sumup_online_entry
            )
        bookings = {
            BookingIdentifier(
                source_account_id=sumup_entry_acc.id,
                target_account_id=top_up.customer_account_id,
            ): top_up.amount
        }
    else:
        raise InvalidArgument("topups cannot be payed with a tag")

    order_info = await book_order(
        conn=conn,
        booked_at=booked_at,
        uuid=top_up.uuid,
        order_type=OrderType.top_up,
        payment_method=top_up.payment_method,
        cashier_id=current_user_id,
        till_id=current_till.id,
        customer_account_id=top_up.customer_account_id,
        cash_register_id=current_till.active_cash_register_id,
        line_items=line_items,
        bookings=bookings,
    )
    return order_info
