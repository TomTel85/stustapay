import * as React from "react";
import { render, screen } from "@testing-library/react";
import { TextDecoder, TextEncoder } from "util";

(globalThis as typeof globalThis & { TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }).TextEncoder =
  TextEncoder;
(globalThis as typeof globalThis & { TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }).TextDecoder =
  TextDecoder;

jest.mock("@/api/nodes", () => ({ useNode: () => ({ node: { id: 5 } }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@/app/routes", () => ({
  EntryAreaRoutes: { list: () => "/node/5/entry/areas" },
  EntryGroupRoutes: { list: () => "/node/5/entry/groups" },
  EntryLogRoutes: { list: () => "/node/5/entry/logs" },
}));

const { MemoryRouter, Route, Routes } = require("react-router-dom");
const { EntryPageLayout } = require("./EntryPageLayout");

describe("EntryPageLayout", () => {
  test.each([
    ["/node/5/entry/areas/12", "entry.areas"],
    ["/node/5/entry/groups/12/edit", "entry.groups"],
    ["/node/5/entry/logs", "entry.logs"],
  ])("selects the matching tab at %s", (path, selectedTab) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/node/:nodeId/*" element={<EntryPageLayout />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("tablist", { name: "entry.entry" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: selectedTab }).getAttribute("aria-selected")).toBe("true");
  });
});
