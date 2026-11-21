"""Seed a new, local-only database for the companion app's end-to-end checks.

Run `python3 tools/companion_e2e_seed.py seed`, then use the printed config.
The other commands operate only on the database named in the generated metadata.
"""

import argparse
import asyncio
import json
import re
import secrets
from pathlib import Path

import asyncpg
import yaml
from sftkit.database import DatabaseConfig

from stustapay.bon.bon import generate_bon_json
from stustapay.core.config import Config
from stustapay.core.database import get_database
from stustapay.core.schema.account import AccountType
from stustapay.core.schema.order import OrderType, PaymentMethod
from stustapay.core.schema.user import CurrentUser
from stustapay.core.service.account import AccountService, get_system_account_for_node
from stustapay.core.service.order.booking import BookingIdentifier, NewLineItem, book_order
from stustapay.core.service.order.order import OrderService
from stustapay.core.service.product import fetch_top_up_product
from stustapay.core.service.tree.common import fetch_node
from stustapay.festivalsimulator.database_setup import DatabaseSetup

DIRECTORY = Path("/private/tmp/companion-e2e")
HOST = "127.0.0.1"
PORT = 5434
USER = "stustapay_test"
DATABASE_PATTERN = re.compile(r"stustapay_companion_e2e_[0-9a-f]{16}\Z")
PORTAL = "http://127.0.0.1:9182"
UID = 12345678
PIN = "1234567890abcdef1234567890abcdef"


def db_config(name: str) -> DatabaseConfig:
    if not DATABASE_PATTERN.fullmatch(name):
        raise ValueError("Refusing a database outside the companion E2E namespace")
    return DatabaseConfig(host=HOST, port=PORT, user=USER, password=USER, dbname=name)


def config_for(name: str) -> Config:
    return Config.model_validate(
        {
            "database": db_config(name).model_dump(),
            "core": {"secret_key": secrets.token_hex(32), "test_mode": True, "sumup_enabled": False},
            "administration": {"base_url": "http://127.0.0.1:9181"},
            "terminalserver": {"base_url": "http://127.0.0.1:9183"},
            "customerportal": {"base_url": PORTAL + "/api", "host": HOST, "port": 9182},
            "headwind": {"enabled": False, "base_url": "http://127.0.0.1", "login": "", "password_md5": ""},
        }
    )


async def make_sale(conn, metadata, amount=5):
    source = metadata["account_id"]
    target = metadata["sale_exit_id"]
    return await book_order(
        conn=conn,
        order_type=OrderType.sale,
        payment_method=PaymentMethod.tag,
        cashier_id=metadata["cashier_id"],
        till_id=metadata["till_id"],
        customer_account_id=source,
        line_items=[
            NewLineItem(
                quantity=1, product_id=metadata["product_id"], product_price=amount, tax_rate_id=metadata["tax_rate_id"]
            )
        ],
        bookings={BookingIdentifier(source_account_id=source, target_account_id=target): amount},
    )


async def seed():
    name = "stustapay_companion_e2e_" + secrets.token_hex(8)
    cfg = config_for(name)
    admin = await asyncpg.connect(host=HOST, port=PORT, user=USER, password=USER, database=USER)
    try:
        # The name is generated here and validated before interpolation; CREATE DATABASE fails if it exists.
        db_config(name)
        await admin.execute(f'CREATE DATABASE "{name}"')
    finally:
        await admin.close()

    setup = DatabaseSetup(
        config=cfg,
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
        async with pool.acquire() as conn:
            node_id = setup.event_node_id
            await conn.execute(
                "update event set customer_portal_url=$1, sepa_enabled=true, donation_enabled=true "
                "where id=(select event_id from node where id=$2)",
                PORTAL,
                node_id,
            )
            await conn.execute("update node set name=$1 where id=$2", "Companion Testfest", node_id)
            tag_id = await conn.fetchval("select id from user_tag where node_id=$1 and uid is null limit 1", node_id)
            assert tag_id is not None
            await conn.execute("update user_tag set uid=$1, pin=$2 where id=$3", UID, PIN, tag_id)
            account_id = await conn.fetchval(
                "insert into account (node_id,user_tag_id,balance,type) values ($1,$2,0,'private') returning id",
                node_id,
                tag_id,
            )
            node = await fetch_node(conn=conn, node_id=node_id)
            assert node is not None
            sale_exit = await get_system_account_for_node(conn=conn, node=node, account_type=AccountType.sale_exit)
            source = await get_system_account_for_node(
                conn=conn, node=node, account_type=AccountType.sumup_online_entry
            )
            topup_product = await fetch_top_up_product(conn=conn, node=node)
            product = await conn.fetchrow(
                "select id, tax_rate_id from product where node_id=$1 and name='Helles 0.5l'", node_id
            )
            till_id = await conn.fetchval("select id from till where node_id=$1 order by id limit 1", node_id)
            cashier_id = await conn.fetchval("select id from usr where node_id=$1 and login='admin'", node_id)
            assert product and till_id and cashier_id
            meta = {
                "database": name,
                "node_id": node_id,
                "account_id": account_id,
                "tag_id": tag_id,
                "uid": UID,
                "pin": PIN,
                "till_id": till_id,
                "cashier_id": cashier_id,
                "sale_exit_id": sale_exit.id,
                "product_id": product["id"],
                "tax_rate_id": product["tax_rate_id"],
            }
            async with conn.transaction():
                await book_order(
                    conn=conn,
                    order_type=OrderType.top_up,
                    payment_method=PaymentMethod.sumup_online,
                    cashier_id=None,
                    till_id=till_id,
                    customer_account_id=account_id,
                    line_items=[
                        NewLineItem(
                            quantity=1,
                            product_id=topup_product.id,
                            product_price=50,
                            tax_rate_id=topup_product.tax_rate_id,
                        )
                    ],
                    bookings={BookingIdentifier(source_account_id=source.id, target_account_id=account_id): 50},
                )
                sale = await make_sale(conn, meta)
                user = CurrentUser(node_id=node_id, id=cashier_id, login="admin", display_name="", privileges=[])
                await OrderService._cancel_sale(
                    conn=conn, current_user=user, till_id=till_id, node=node, order_id=sale.id
                )
                sale = await make_sale(conn, meta)
            await conn.execute(
                "update tse_signature set tse_id=(select id from tse limit 1), "
                "signature_status='failure', result_message='Companion E2E fixture' where id=$1",
                sale.id,
            )
            bon = await generate_bon_json(pool, sale.id)
            assert bon is not None
            await conn.execute(
                "insert into bon (id, bon_json, generated_at) values ($1,$2,now()) "
                "on conflict (id) do update set bon_json=excluded.bon_json, generated_at=now()",
                sale.id,
                bon.model_dump_json(),
            )
            assert await conn.fetchval("select balance from account where id=$1", account_id) == 45
            assert await conn.fetchval("select count(*) from ordr where customer_account_id=$1", account_id) >= 4
            meta.update(
                {
                    "receipt_order_id": sale.id,
                    "sale_uuid": str(sale.uuid),
                    "portal": PORTAL,
                    "uid_hex": format(UID, "X"),
                    "initial_balance": 45,
                    "customer_account_id": account_id,
                    "config_path": str(DIRECTORY / "config.yaml"),
                    "database_name": name,
                }
            )
    finally:
        await pool.close()
    DIRECTORY.mkdir(mode=0o700, parents=True, exist_ok=True)
    (DIRECTORY / "config.yaml").write_text(yaml.safe_dump(cfg.model_dump(mode="json")))
    (DIRECTORY / "config.yaml").chmod(0o600)
    (DIRECTORY / "fixture.json").write_text(json.dumps(meta, indent=2) + "\n")
    (DIRECTORY / "fixture.json").chmod(0o600)
    print(f"Created {name}; config and fixture: {DIRECTORY}")


async def mutate(action):
    meta = json.loads((DIRECTORY / "fixture.json").read_text())
    config = db_config(meta["database"])
    db = get_database(config)
    pool = await db.create_pool()
    try:
        async with pool.acquire() as conn:
            if action == "add-sale":
                await make_sale(conn, meta)
            elif action == "revoke-session":
                await conn.execute("delete from customer_session where customer=$1", meta["account_id"])
            else:
                async with conn.transaction():
                    node = await fetch_node(conn=conn, node_id=meta["node_id"])
                    assert node is not None
                    old_pin = await conn.fetchval(
                        "select u.pin from account a join user_tag u on u.id=a.user_tag_id where a.id=$1",
                        meta["account_id"],
                    )
                    replacement = await conn.fetchrow(
                        "select id, pin from user_tag where node_id=$1 and uid is null "
                        "and not exists (select from account_tag_association_history h where h.user_tag_id=user_tag.id) "
                        "and not exists (select from account a where a.user_tag_id=user_tag.id) limit 1",
                        meta["node_id"],
                    )
                    if old_pin is None or replacement is None:
                        raise RuntimeError("No active wristband or unused replacement available")
                    replacement_uid = secrets.randbelow(2**32 - 1) + 1
                    await AccountService._switch_account_tag_uid(
                        conn=conn,
                        node=node,
                        old_user_tag_pin=old_pin,
                        new_user_tag_pin=replacement["pin"],
                        new_user_tag_uid=replacement_uid,
                        comment="Companion E2E replacement",
                    )
                meta["replacement_uid_hex"] = format(replacement_uid, "X")
                meta["replacement_pin"] = replacement["pin"]
                (DIRECTORY / "fixture.json").write_text(json.dumps(meta, indent=2) + "\n")
    finally:
        await pool.close()
    print(f"Completed {action} in {meta['database']}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["seed", "add-sale", "revoke-session", "revoke-wristband"])
    args = parser.parse_args()
    asyncio.run(seed() if args.action == "seed" else mutate(args.action))


if __name__ == "__main__":
    main()
