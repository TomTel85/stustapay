import { fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { BonDisplay, IBon } from "./BonDisplay";

jest.mock("@stustapay/framework", () => ({
  createCurrencyFormatter: () => String,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const bon: IBon = {
  order: {
    id: 1,
    uuid: "order-1",
    total_price: 10,
    total_tax: 1,
    total_no_tax: 9,
    booked_at: "2024-01-01T12:00:00Z",
    payment_method: "cash",
    order_type: "sale",
    till_id: 7,
    line_items: [],
    signature_status: "done",
    tse_signature: "example-signature",
    tse_qr_code_text: "example-qr-code",
    node_id: 1,
  },
  tax_rate_aggregations: [],
  config: { title: "Receipt", issuer: "Issuer", address: "Address", ust_id: "123" },
  currency_identifier: "EUR",
};

describe("BonDisplay TSE information", () => {
  test("keeps the QR code visible while the signature details are toggled", () => {
    const { container } = render(<BonDisplay bon={bon} />);
    const signature = screen.getByText("example-signature");
    const details = signature.closest("details");
    const summary = screen.getByText("tseDetails");
    const qr = container.querySelector("svg");

    expect(details).not.toBeNull();
    expect(summary.closest("details")).toBe(details);
    expect(details?.open).toBe(false);
    expect(qr).not.toBeNull();
    expect(qr?.closest("details")).toBeNull();

    fireEvent.click(summary);
    expect(details?.open).toBe(true);
    expect(container.contains(qr)).toBe(true);

    fireEvent.click(summary);
    expect(details?.open).toBe(false);
    expect(container.contains(qr)).toBe(true);
  });

  test.each(["new", "pending"])("shows the %s status outside the details without a QR code", (status) => {
    const { container } = render(<BonDisplay bon={{ ...bon, order: { ...bon.order, signature_status: status } }} />);

    expect(screen.getByText("tsePending").closest("details")).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
  });

  test("shows failure and unavailable status outside the details without a QR code", () => {
    const { container } = render(
      <BonDisplay
        bon={{
          ...bon,
          order: { ...bon.order, signature_status: "failure", result_message: "TSE unavailable: offline" },
        }}
      />
    );

    const status = screen.getByRole("status");
    expect(status.closest("details")).toBeNull();
    expect(status.textContent).toContain("tseFailed");
    expect(status.textContent).toContain("tseUnavailable");
    expect(container.querySelector("svg")).toBeNull();
  });
});
