import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TextDecoder, TextEncoder } from "util";

Object.assign(globalThis, { TextDecoder, TextEncoder });
const mockList = jest.fn();
const mockUpdate = jest.fn();
const mockCanViewOrders = jest.fn();
jest.mock("@/api", () => ({
  useListBookingReportsQuery: (...args: unknown[]) => mockList(...args),
  useUpdateBookingReportMutation: () => [mockUpdate, { isLoading: false }],
}));
jest.mock("@/app/layout", () => ({ withPrivilegeGuard: (_: unknown, component: React.ComponentType) => component }));
jest.mock("@/hooks", () => ({
  useCurrentNode: () => ({ currentNode: { id: 5 } }),
  useCurrencyFormatter: () => String,
  useCurrentUserHasPrivilege: () => mockCanViewOrders(),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "de" } }),
}));
const { MemoryRouter } = require("react-router-dom");
const { BookingReports } = require("./BookingReports");

const entry = {
  order_id: 12,
  customer_account_id: 6,
  status: "open",
  reason: "duplicate",
  note: "Bitte prüfen",
  order_type: "sale",
  till_name: "Bar",
  total_price: 7,
  articles: ["1 × Wasser"],
  booked_at: "2026-07-12T10:00:00Z",
  created_at: "2026-07-12T10:01:00Z",
};
const show = () =>
  render(
    <MemoryRouter>
      <BookingReports />
    </MemoryRouter>
  );
describe("BookingReports", () => {
  beforeEach(() => {
    mockList.mockReset();
    mockUpdate.mockReset();
    mockCanViewOrders.mockReset();
  });
  it("uses only the current event, orders open reports first and hides inaccessible order links", () => {
    mockList.mockReturnValue({
      currentData: [{ ...entry, order_id: 15, status: "resolved" }, entry],
      data: [{ ...entry, note: "Different event" }],
    });
    show();
    expect(mockList).toHaveBeenCalledWith({ nodeId: 5 }, expect.anything());
    expect(screen.queryByText(/Different event/)).toBeNull();
    expect(screen.getAllByRole("combobox").map((el) => el.textContent)).toEqual([
      "customer.bookingReports.statuses.open",
      "customer.bookingReports.statuses.resolved",
    ]);
    expect(screen.queryByText("customer.bookingReports.order")).toBeNull();
  });
  it("updates the selected order and shows a rejected status change", async () => {
    mockCanViewOrders.mockReturnValue(true);
    mockList.mockReturnValue({ currentData: [entry] });
    mockUpdate.mockReturnValue({
      unwrap: async () => {
        throw new Error("failed");
      },
    });
    show();
    expect(screen.getByText("customer.bookingReports.order").getAttribute("href")).toBe("/node/5/orders/12");
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: "customer.bookingReports.statuses.in_review" }));
    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith({ nodeId: 5, orderId: 12, bookingReportUpdate: { status: "in_review" } })
    );
    expect(await screen.findByText("customer.bookingReports.updateError")).toBeTruthy();
  });
});
