import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { TextDecoder, TextEncoder } from "util";

(globalThis as typeof globalThis & { TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }).TextEncoder =
  TextEncoder;
(globalThis as typeof globalThis & { TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }).TextDecoder =
  TextDecoder;

let mockMobile = false;
jest.mock("@mui/material", () => ({
  ...jest.requireActual("@mui/material"),
  useMediaQuery: () => mockMobile,
}));
jest.mock("@/api/nodes", () => ({ useNode: () => ({ node: { id: 5 } }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@/app/routes", () => ({
  TillRoutes: { list: () => "/node/5/tills" },
  TillProfileRoutes: { list: () => "/node/5/tills/profiles" },
  TillLayoutRoutes: { list: () => "/node/5/tills/layouts" },
  TillButtonsRoutes: { list: () => "/node/5/tills/buttons" },
  CashRegistersRoutes: { list: () => "/node/5/tills/registers" },
  TillStockingsRoutes: { list: () => "/node/5/tills/stockings" },
}));

const { MemoryRouter, Route, Routes } = require("react-router-dom");
const { TillPageLayout } = require("./TillPageLayout");

describe("TillPageLayout", () => {
  test.each([
    ["/node/5/tills", "till.tills"],
    ["/node/5/tills/profiles/12/edit", "profile.profiles"],
    ["/node/5/tills/layouts/12", "layout.layouts"],
    ["/node/5/tills/buttons/12", "button.buttons"],
    ["/node/5/tills/registers/12", "register.registers"],
    ["/node/5/tills/stockings/12", "register.stockings"],
  ])("selects the matching tab at %s", (path, selectedTab) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/node/:nodeId/*" element={<TillPageLayout />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("tablist", { name: "tills" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: selectedTab }).getAttribute("aria-selected")).toBe("true");
  });

  test("opens all six sections on mobile and navigates to the selected list", () => {
    mockMobile = true;
    render(
      <MemoryRouter initialEntries={["/node/5/tills/layouts/12"]}>
        <Routes>
          <Route path="/node/:nodeId/tills" element={<TillPageLayout />}>
            <Route path="layouts/:id" element={<div>Detail</div>} />
            <Route path="stockings" element={<div>Stocking list</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.queryByRole("tablist")).toBeNull();
    const select = screen.getByRole("combobox", { name: /navigation.tillSection/ });
    expect(select.textContent).toContain("layout.layouts");
    fireEvent.mouseDown(select);
    expect(screen.getAllByRole("option")).toHaveLength(6);
    fireEvent.click(screen.getByRole("option", { name: "register.stockings" }));
    expect(screen.getByText("Stocking list")).toBeTruthy();
    expect(select.textContent).toContain("register.stockings");
  });
});
