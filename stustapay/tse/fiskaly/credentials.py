"""Resolve group credentials for the administration API and the separate TSE controller."""

from uuid import UUID

from sftkit.database import Connection

from stustapay.core.schema.fiskaly import FiskalyEnvironment, FiskalyManagementStatus

from .client import FiskalyError
from .config import FiskalyManagementCredentials, FiskalyManagementSettings
from .secrets import CredentialVault


def credential_scope(environment: FiskalyEnvironment, group_id: UUID) -> str:
    return f"fiskaly:management:{environment}:{group_id}"


async def management_status(
    conn: Connection, settings: FiskalyManagementSettings, environment: FiskalyEnvironment
) -> FiskalyManagementStatus:
    group_id = await conn.fetchval(
        "select group_id from fiskaly_management_credential where environment=$1", environment
    )
    server = settings.environments.get(environment)
    return FiskalyManagementStatus(
        environment=environment,
        group_id=group_id or (server.group_id if server else None),
        source="database" if group_id else "server" if server else "none",
        editable=settings.enabled and settings.secret_key is not None,
    )


async def resolve_management(
    conn: Connection, settings: FiskalyManagementSettings, environment: FiskalyEnvironment
) -> FiskalyManagementCredentials | None:
    if not settings.enabled or settings.secret_key is None:
        return None
    row = await conn.fetchrow(
        "select group_id,credential_ciphertext from fiskaly_management_credential where environment=$1", environment
    )
    if row is None:
        return settings.environments.get(environment)
    # A broken DB entry must never silently revert to an old server key.
    values = CredentialVault(settings.secret_key).decrypt(
        credential_scope(environment, row["group_id"]), row["credential_ciphertext"]
    )
    try:
        return FiskalyManagementCredentials(
            environment=environment,
            group_id=row["group_id"],
            api_key=values["api_key"],
            api_secret=values["api_secret"],
        )
    except (KeyError, ValueError):
        raise FiskalyError("Invalid stored Fiskaly management credentials") from None
