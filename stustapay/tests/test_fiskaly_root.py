"""Management credentials must never be readable by the browser or a customer administrator."""

# pylint: disable=redefined-outer-name,unexpected-keyword-arg,missing-kwoa
from uuid import uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr
from sftkit.error import AccessDenied, InvalidArgument

from stustapay.administration.routers.fiskaly import router
from stustapay.core.http.context import get_fiskaly_service
from stustapay.core.schema.fiskaly import FiskalyEnvironment, FiskalyManagementInput, NewFiskalyProvisioningJob
from stustapay.tests import test_fiskaly_onboarding as onboarding
from stustapay.tse.fiskaly.client import FiskalyError
from stustapay.tse.fiskaly.credentials import resolve_management
from stustapay.tse.fiskaly.management import FiskalyManagementClient
from stustapay.tse.fiskaly.onboarding import FiskalyOnboardingRunner

setup = onboarding.setup
sign_bridge = onboarding.sign_bridge
provider = onboarding.provider


@pytest.fixture
async def checks(monkeypatch, db_connection):
    calls = []

    async def check(client):
        calls.append(client.config)
        if client.config.api_secret.get_secret_value() == "rejected-secret":
            raise FiskalyError("sensitive provider response")

    monkeypatch.setattr(FiskalyManagementClient, "check_connection", check)
    yield calls
    await db_connection.execute("delete from fiskaly_management_credential")


async def test_root_only_check_and_save(setup, checks, db_connection, global_admin_token, event_admin_token):
    service, config, remote, _, _ = setup
    settings = config.fiskaly.management
    data = FiskalyManagementInput(
        group_id=settings.environments["TEST"].group_id,
        api_key=SecretStr("new-api-key"),
        api_secret=SecretStr("new-secret"),
    )
    with pytest.raises(AccessDenied):
        await service.management_status(token=event_admin_token)
    for save in [False, True]:
        with pytest.raises(AccessDenied):
            await service.check_management(token=event_admin_token, environment="TEST", credentials=data, save=save)
    assert not checks
    initial = await service.management_status(token=global_admin_token)
    assert [s.source for s in initial] == ["server", "none"]
    await service.check_management(token=global_admin_token, environment="TEST", credentials=data)
    assert not await db_connection.fetchval("select count(*) from fiskaly_management_credential")
    saved = await service.check_management(token=global_admin_token, environment="TEST", credentials=data, save=True)
    assert saved.source == "database" and saved.group_id == data.group_id
    ciphertext = await db_connection.fetchval("select credential_ciphertext from fiskaly_management_credential")
    assert "new-api-key" not in ciphertext and "new-secret" not in ciphertext
    assert "api_key" not in saved.model_dump_json() and "api_secret" not in saved.model_dump_json()
    await service.check_management(token=global_admin_token, environment="TEST", credentials=None)
    assert checks[-1].api_key == data.api_key
    for changed in [
        data.model_copy(update={"api_secret": SecretStr("rejected-secret")}),
        data.model_copy(update={"group_id": uuid4()}),
    ]:
        with pytest.raises(InvalidArgument) as error:
            await service.check_management(token=global_admin_token, environment="TEST", credentials=changed, save=True)
        assert "sensitive" not in str(error.value)
        assert (
            await db_connection.fetchval("select credential_ciphertext from fiskaly_management_credential")
            == ciphertext
        )
    assert not remote.creations
    await db_connection.execute("update fiskaly_management_credential set credential_ciphertext='broken'")
    with pytest.raises(FiskalyError):
        await resolve_management(db_connection, settings, "TEST")


@pytest.mark.usefixtures("sign_bridge")
async def test_root_credentials_feed_controller_without_yaml_group(
    setup, checks, db_connection, global_admin_token, till
):
    service, cfg, remote, site, job = setup
    settings = cfg.fiskaly.management
    await db_connection.execute("delete from fiskaly_provisioning_job where id=$1", job.id)
    settings.environments.clear()
    runner = FiskalyOnboardingRunner(cfg)
    environments: list[FiskalyEnvironment] = ["TEST", "LIVE"]
    for env in environments:
        data = FiskalyManagementInput(
            group_id=onboarding.PROVIDER_GROUP_ID,
            api_key=SecretStr(f"{env}-key"),
            api_secret=SecretStr(f"{env}-secret"),
        )
        await service.check_management(token=global_admin_token, environment=env, credentials=data, save=True)
        assert checks[-1].environment == env
    assert not remote.creations
    for env in environments:
        credentials = await resolve_management(db_connection, settings, env)
        assert credentials and credentials.api_key.get_secret_value() == f"{env}-key"
    job = await service.start_provisioning(
        token=global_admin_token,
        node_id=job.event_node_id,
        request=NewFiskalyProvisioningJob(site_id=site.id, event_node_id=job.event_node_id),
    )
    await runner.process(db_connection, job.id)
    result = (await service.site_status(token=global_admin_token, node_id=job.event_node_id, site_id=site.id))[0]
    assert result.status == "ready", result.last_error
    assert any(r.till_id == till.id and r.registered for r in result.registers)
    assert remote.organizations[0]["managed_by_organization_id"] == str(checks[0].group_id)
    assert remote.creations == 1


async def test_management_http_contract_and_redaction(setup, checks, global_admin_token):
    service, config, _, _, _ = setup
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_fiskaly_service] = lambda: service
    path = "/fiskaly/management"
    payload = {
        "group_id": str(config.fiskaly.management.environments["TEST"].group_id),
        "api_key": "hidden-browser-key",
        "api_secret": "hidden-browser-secret",
    }
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        assert (await client.get(path)).status_code == 401
        client.headers["authorization"] = f"Bearer {global_admin_token}"
        for bad in [{**payload, "group_id": "oops"}, {**payload, "api_key": ""}, {**payload, "unexpected": "secret"}]:
            response = await client.put(path + "/TEST", json=bad)
            assert response.status_code == 422 and "hidden-browser" not in response.text
        assert not checks
        for response in [
            await client.put(path + "/TEST", json=payload),
            await client.post(path + "/TEST/test"),
            await client.get(path),
        ]:
            assert response.status_code == 200 and "hidden-browser" not in response.text
        assert len(checks) == 2


async def test_disabled_management_is_not_editable(setup, checks, global_admin_token):
    service, config, _, _, _ = setup
    config.fiskaly.management.enabled = False
    assert not any(s.editable for s in await service.management_status(token=global_admin_token))
    with pytest.raises(InvalidArgument, match="not enabled"):
        await service.check_management(token=global_admin_token, environment="TEST", credentials=None)
    assert not checks
