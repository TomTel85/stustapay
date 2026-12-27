from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

ReportReason = Literal["wrong_amount", "duplicate", "missing_item", "missing_deposit", "other"]
ReportStatus = Literal["open", "in_review", "resolved"]


class NewBookingReport(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    reason: ReportReason
    note: str | None = Field(default=None, min_length=1, max_length=500, pattern=r"^[^\x00]*$")

    @model_validator(mode="after")
    def require_details(self) -> Self:
        if self.reason == "other" and not self.note:
            raise ValueError("A description is required for other issues")
        return self


class BookingReportUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: ReportStatus


class BookingReportSummary(BaseModel):
    reason: ReportReason
    status: ReportStatus


class BookingReport(BookingReportSummary):
    order_id: int
    customer_account_id: int
    order_type: Literal["sale", "top_up"]
    booked_at: datetime
    till_id: int
    till_name: str
    total_price: float
    articles: list[str]
    created_at: datetime
    note: str | None
