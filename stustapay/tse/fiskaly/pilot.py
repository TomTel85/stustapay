"""Approval for one managed NFC deployment, checked before remote writes."""

from sftkit.database import Connection

from stustapay.core.config import Config

from .client import FiskalyError
from .config import LIVE_UNAVAILABLE


async def approved_tills(
    conn: Connection, config: Config, site_id: int, event_node_id: int, scope_node_id: int
) -> list[int]:
    pilot = config.fiskaly.management.live_pilot
    if config.core.test_mode or pilot is None or not pilot.matches(site_id, event_node_id, scope_node_id):
        raise FiskalyError(LIVE_UNAVAILABLE)
    ids = sorted(pilot.till_ids)
    count = await conn.fetchval(
        "select count(*) from fiskaly_nfc_till t join node n on n.id=t.node_id "
        "join node en on en.id=n.event_node_id join event e on e.id=en.event_id "
        "join terminal d on d.id=t.terminal_id "
        "where t.id=any($1::bigint[]) and n.event_node_id=$2 and $3=any(n.parents_until_event_node || n.id) "
        "and e.end_date>now() and d.session_uuid is not null and (t.tse_id is null or exists ("
        "select 1 from fiskaly_provisioning_job j where j.scope_node_id=$3 and j.tse_id=t.tse_id "
        "and j.environment='LIVE' and j.site_id=$4))",
        ids,
        event_node_id,
        scope_node_id,
        site_id,
    )
    if count != len(ids):
        raise FiskalyError(
            "LIVE requires a future event end and registered, online-only NFC tills in the approved scope"
        )
    if await conn.fetchval(
        "select exists(select 1 from ordr o join tse_signature s on s.id=o.id "
        "where o.till_id=any($1::bigint[]) and s.fiskaly_site_id is distinct from $2)",
        ids,
        site_id,
    ):
        raise FiskalyError("Use fresh tills to avoid mixing fiscal owners in the DSFinV-K export")
    return ids
