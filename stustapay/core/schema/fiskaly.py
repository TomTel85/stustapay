from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator

FiskalyEnvironment = Literal["TEST", "LIVE"]


class FiskalyManagementInput(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)
    group_id: UUID
    api_key: SecretStr = Field(min_length=1, max_length=4096)
    api_secret: SecretStr = Field(min_length=1, max_length=4096)

    @field_validator("api_key", "api_secret")
    @classmethod
    def reject_blank(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().strip():
            raise ValueError("Both credentials are required")
        return value


class FiskalyManagementStatus(BaseModel):
    environment: FiskalyEnvironment
    group_id: UUID | None
    source: Literal["server", "database", "none"]
    editable: bool


class FiskalyRegisterStatus(BaseModel):
    till_id: int
    name: str
    registered: bool
    pending: int
    failed: int
    signed: int


class NewFiskalySite(BaseModel):
    customer_node_id: int = Field(ge=0)
    name: str = Field(min_length=1, max_length=100)
    operator_name: str = Field(min_length=3, max_length=100)
    address_line1: str = Field(min_length=1, max_length=200)
    zip: str = Field(min_length=1, max_length=20)
    town: str = Field(min_length=1, max_length=100)
    country_code: Literal["DEU"] = "DEU"
    vat_id: str | None = Field(default=None, max_length=50)

    @field_validator("name", "operator_name", "address_line1", "zip", "town", mode="before")
    @classmethod
    def non_blank(cls, value: str) -> str:
        if not isinstance(value, str):
            raise ValueError("Fiskaly site data must be text")
        value = value.strip()
        if not value:
            raise ValueError("Fiskaly site data must not be blank")
        return value


class FiskalySite(NewFiskalySite):
    id: int
    organization_id: UUID | None = None


class NewFiskalyProvisioningJob(BaseModel):
    site_id: int
    event_node_id: int
    scope_node_id: int | None = None
    environment: FiskalyEnvironment = "TEST"


class FiskalyProvisioningJob(NewFiskalyProvisioningJob):
    id: int
    status: Literal["queued", "running", "ready", "retry_wait", "action_required", "failed"]
    step: str
    last_error: str | None = None
    tse_id: int | None = None
    attempts: int
    paused: bool = False
    month_end_registered_clients: int = 0
    registers: list[FiskalyRegisterStatus] = Field(default_factory=list)
