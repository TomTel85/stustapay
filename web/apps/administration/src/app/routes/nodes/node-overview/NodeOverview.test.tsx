import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { TextDecoder, TextEncoder } from "util";

(globalThis as typeof globalThis & { TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }).TextEncoder =
  TextEncoder;
(globalThis as typeof globalThis & { TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }).TextDecoder =
  TextDecoder;

const mockUseCurrentNode = jest.fn();
const mockUseCurrentUserHasPrivilege = jest.fn();
const mockProducts = jest.fn();
const mockOverview = jest.fn();
const mockSettings = jest.fn();
const mockTerminals = jest.fn();
const mockTills = jest.fn();
const mockReport = jest.fn();
const mockAdminAt = jest.fn();

jest.mock("@/store", () => ({ useAppSelector: () => 0 }));
jest.mock("@nivo/bar", () => ({
  ResponsiveBar: ({ data }: { data: { revenue: number }[] }) => <div>{data.map((row) => row.revenue).join(",")}</div>,
}));

jest.mock("@/hooks", () => ({
  useCurrentUserHasPrivilegeAtNode: () => mockAdminAt,
  useCurrentEventSettings: () => mockSettings(),
  useCurrencyFormatter: () => (value: number) => value + " EUR",
  useCurrentNode: () => mockUseCurrentNode(),
  useCurrentUserHasPrivilege: (...args: unknown[]) => mockUseCurrentUserHasPrivilege(...args),
}));

jest.mock("@/api", () => ({
  useListTerminalsQuery: (...args: unknown[]) => mockTerminals(...args),
  useListTillsQuery: (...args: unknown[]) => mockTills(...args),
  useOfflineReportQuery: (...args: unknown[]) => mockReport(...args),
  selectTillAll: (data: { entities: object }) => Object.values(data.entities),
  useGetProductStatsQuery: (...args: unknown[]) => mockProducts(...args),
  useGetDashboardOverviewQuery: (...args: unknown[]) => mockOverview(...args),
}));

jest.mock("../event-overview", () => ({
  EventOverview: ({ children }: React.PropsWithChildren) => <div>event-overview{children}</div>,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => {
      if (key === "nodes.outOf") return values?.online + "/" + values?.total;
      if (key === "nodes.lastHeartbeat") return String(values?.time);
      return key;
    },
    i18n: { language: "de" },
  }),
}));

const { MemoryRouter, Route, Routes } = require("react-router-dom");
const { NodeOverview } = require("./NodeOverview");

describe("NodeOverview", () => {
  beforeEach(() => {
    mockUseCurrentNode.mockReset();
    mockUseCurrentUserHasPrivilege.mockReset();
    mockSettings.mockReturnValue({
      eventSettings: { start_date: "2026-04-04", end_date: "2026-04-08", daily_end_time: "05:00:00" },
    });
    mockAdminAt.mockReset().mockReturnValue(false);
    for (const query of [mockTerminals, mockTills, mockReport])
      query.mockReset().mockReturnValue({ isUninitialized: true });
    mockProducts.mockReset().mockReturnValue({});
    mockOverview.mockReset().mockReturnValue({});
  });

  const setNodeAccess = (canAdmin = true) => {
    mockUseCurrentUserHasPrivilege.mockImplementation((privilege: string) =>
      privilege === "node_administration" ? canAdmin : false
    );
    return {
      id: 12,
      name: "Bar",
      description: "Bar workspace description",
      event: null,
      event_node_id: 5,
      privileges_at_node: canAdmin ? ["node_administration"] : [],
      computed_forbidden_objects_at_node: ["till", "terminal"],
      children: [],
    };
  };

  test("redirects stats viewers without node administration to node stats in event context", () => {
    mockUseCurrentNode.mockReturnValue({
      currentNode: {
        id: 5,
        name: "Event",
        event: {},
        event_node_id: 5,
        privileges_at_node: ["view_node_stats"],
        children: [],
      },
    });
    mockUseCurrentUserHasPrivilege.mockImplementation((privilege: string) => privilege === "view_node_stats");

    render(
      <MemoryRouter initialEntries={["/node/5"]}>
        <Routes>
          <Route path="/node/:nodeId" element={<NodeOverview />} />
          <Route path="/node/:nodeId/stats" element={<div>node-stats</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("node-stats")).toBeTruthy();
  });

  test("shows sub-workspaces alongside the existing event overview for node administrators", () => {
    mockUseCurrentNode.mockReturnValue({
      currentNode: {
        id: 5,
        name: "Event",
        event: {},
        event_node_id: 5,
        privileges_at_node: ["node_administration"],
        children: [{ id: 9, name: "Gastronomy", privileges_at_node: [], children: [] }],
      },
    });
    mockUseCurrentUserHasPrivilege.mockImplementation((privilege: string) => privilege === "node_administration");

    render(
      <MemoryRouter initialEntries={["/node/5"]}>
        <NodeOverview />
      </MemoryRouter>
    );

    expect(screen.getByText("event-overview")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Gastronomy" }).getAttribute("href")).toBe("/node/9");
    expect(mockProducts).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "overview.generateRevenueReport" })).toBeNull();
  });

  test("hides the revenue report button for an administrator outside event context", () => {
    mockUseCurrentNode.mockReturnValue({
      currentNode: {
        id: 9,
        name: "Root",
        event: null,
        event_node_id: null,
        privileges_at_node: ["node_administration"],
        children: [],
      },
    });
    mockUseCurrentUserHasPrivilege.mockImplementation((privilege: string) => privilege === "node_administration");

    render(
      <MemoryRouter initialEntries={["/node/9"]}>
        <NodeOverview />
      </MemoryRouter>
    );

    expect(screen.queryByRole("button", { name: "overview.generateRevenueReport" })).toBeNull();
  });

  test("redirects scoped event-root users to the only actionable descendant", () => {
    mockUseCurrentNode.mockReturnValue({
      currentNode: {
        id: 5,
        name: "Event",
        event: {},
        event_node_id: 5,
        privileges_at_node: [],
        children: [
          {
            id: 9,
            name: "Bar",
            privileges_at_node: ["view_node_stats"],
            children: [],
          },
        ],
      },
    });
    mockUseCurrentUserHasPrivilege.mockReturnValue(false);

    render(
      <MemoryRouter initialEntries={["/node/5"]}>
        <Routes>
          <Route path="/node/:nodeId" element={<NodeOverview />} />
          <Route path="/node/9/stats" element={<div>child-node-stats</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("child-node-stats")).toBeTruthy();
    expect(screen.queryByText("event-overview")).toBeNull();
  });

  test("keeps scoped event-root users on the root page when multiple actionable descendants exist", () => {
    mockUseCurrentNode.mockReturnValue({
      currentNode: {
        id: 5,
        name: "Event",
        event: {},
        event_node_id: 5,
        privileges_at_node: [],
        children: [
          {
            id: 9,
            name: "Bar",
            privileges_at_node: ["view_node_stats"],
            children: [],
          },
          {
            id: 11,
            name: "Kitchen",
            privileges_at_node: ["node_administration"],
            children: [],
          },
        ],
      },
    });
    mockUseCurrentUserHasPrivilege.mockReturnValue(false);

    render(
      <MemoryRouter initialEntries={["/node/5"]}>
        <NodeOverview />
      </MemoryRouter>
    );

    expect(screen.getByText("overview.scopedOverviewUnavailable")).toBeTruthy();
    expect(screen.getByText("overview.openAccessibleSubnode")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Bar" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kitchen" })).toBeTruthy();
    expect(screen.queryByText("event-overview")).toBeNull();
  });

  test("shows child workspaces inside an event with direct links and descriptions without loading sales", () => {
    mockUseCurrentNode.mockReturnValue({
      currentNode: {
        ...setNodeAccess(),
        children: [
          { id: 13, name: "Kitchen", description: "Kitchen workspace", privileges_at_node: [], children: [] },
          { id: 14, name: "Garden", description: "Garden workspace", privileges_at_node: [], children: [] },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={["/node/12"]}>
        <NodeOverview />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "nodes.childWorkspaces" })).toBeTruthy();
    expect(screen.getByText("Bar workspace description")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Kitchen/ }).getAttribute("href")).toBe("/node/13");
    expect(screen.getByText("Kitchen workspace")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Garden/ }).getAttribute("href")).toBe("/node/14");
    expect(mockProducts).not.toHaveBeenCalled();
  });

  const view = (
    <MemoryRouter>
      <NodeOverview />
    </MemoryRouter>
  );
  const sales = {
    product_overall_stats: [
      { product_name: "Water", product_id: 1, revenue: 8, count: 4 },
      { product_name: "Cola", product_id: 2, revenue: 15, count: 5 },
    ],
    deposit_overall_stats: [{ product_name: "Deposit", product_id: 3, revenue: -2, count: -1 }],
    hourly_intervals: [
      { from_time: "2026-04-04T10:00:00Z", revenue: 10 },
      { from_time: "2026-04-04T12:00:00Z", revenue: 11 },
    ],
  };

  test("shows today's sales without till access, separates deposits and preserves empty hours", () => {
    mockUseCurrentNode.mockReturnValue({ currentNode: setNodeAccess() });
    const refetch = jest.fn();
    mockProducts.mockReturnValue({ currentData: sales, refetch });
    render(view);
    expect(mockProducts).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: 12,
        fromTimestamp: expect.stringContaining("T05:00:00."),
        toTimestamp: expect.stringContaining("T04:59:59.999"),
      }),
      expect.objectContaining({ skip: false })
    );
    expect(mockOverview).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ skip: true }));
    expect(mockTerminals).toHaveBeenCalledWith({ nodeId: 12 }, expect.objectContaining({ skip: true }));
    expect(mockTills).toHaveBeenCalledWith({ nodeId: 12 }, expect.objectContaining({ skip: true }));
    expect(screen.getByRole("link", { name: /^Cola/ }).getAttribute("href")).toBe("/node/12/products/2");
    expect(screen.getByRole("link", { name: /overview.totalRevenue/ }).getAttribute("href")).toBe(
      "/node/12/stats#revenue"
    );
    expect(screen.getByRole("link", { name: /nodes.soldItems/ }).getAttribute("href")).toBe("/node/12/stats#products");
    expect(screen.getByRole("link", { name: /nodes.depositRevenue/ }).getAttribute("href")).toBe(
      "/node/12/stats#deposits"
    );
    expect(screen.getByText("21 EUR")).toBeTruthy();
    expect(screen.getByText("-2 EUR")).toBeTruthy();
    expect(screen.getByText("9")).toBeTruthy();
    expect(screen.getByText("10,0,11")).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Cola5", "Water4"]);
    expect(screen.getByRole("link", { name: "nodes.statistics" }).getAttribute("href")).toBe("/node/12/stats");
    fireEvent.click(screen.getByRole("button", { name: "refresh" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  test("links all five actions and only the active stand's unattended tills and pending imports", () => {
    mockUseCurrentNode.mockReturnValue({ currentNode: { ...setNodeAccess(), computed_forbidden_objects_at_node: [] } });
    mockAdminAt.mockImplementation((id: number) => id === 5);
    mockTerminals.mockReturnValue({
      currentData: {
        entities: {
          11: { id: 11, name: "Local", node_id: 12, session_uuid: "registered" },
          12: { id: 12, name: "Staffed", node_id: 12, active_user_id: 5 },
          13: { id: 13, name: "Device", node_id: 5, login_mode: "device" },
          14: { id: 14, name: "Self service", node_id: 12, self_service: true },
        },
      },
    });
    mockTills.mockReturnValue({
      currentData: {
        entities: {
          1: { id: 1, node_id: 12, name: "First", terminal_id: 11 },
          2: { id: 2, node_id: 12, name: "Second", terminal_id: 12 },
          3: { id: 3, node_id: 12, name: "Third", terminal_id: 13 },
          4: { id: 4, node_id: 12, name: "Fourth", terminal_id: 14 },
          5: { id: 5, node_id: 13, name: "Other" },
        },
      },
    });
    mockReport.mockReturnValue({
      currentData: [
        { till_id: 1, status: "booked" },
        { till_id: 2, status: "retry_required" },
        { till_id: 2, status: "clarification_required" },
        { till_id: 5, status: "retry_required" },
        { till_id: 4, status: "dismissed" },
      ],
    });
    render(view);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/node/12/tills",
      "/node/12/terminals",
      "/node/12/stats#orders",
      "/node/12/products",
      "/node/12/stats",
    ]);
    expect(mockReport).toHaveBeenCalledWith({ nodeId: 5 }, expect.objectContaining({ skip: false }));
    expect(screen.getByRole("button", { name: /nodes.unattended 1/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /nodes.pendingImports 2/ }));
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
    expect(screen.getByRole("menuitem", { name: /Second/ }).getAttribute("href")).toBe("/node/12/tills/2");
  });

  test("does not fetch an event report with stand-only access and keeps restricted product names unlinked", () => {
    mockUseCurrentNode.mockReturnValue({
      currentNode: { ...setNodeAccess(), computed_forbidden_objects_at_node: ["product"] },
    });
    mockTills.mockReturnValue({ currentData: { entities: { 1: { node_id: 12, id: 1, name: "Bar" } } } });
    mockProducts.mockReturnValue({ currentData: sales });
    render(view);
    expect(mockReport).toHaveBeenCalledWith({ nodeId: 5 }, expect.objectContaining({ skip: true }));
    expect(screen.queryByRole("link", { name: /Cola|^products$/ })).toBeNull();
    expect(screen.getByText("Cola")).toBeTruthy();
  });

  test("counts only confirmed heartbeats, lists offline and unknown sessions first and scopes to the stand", () => {
    mockUseCurrentNode.mockReturnValue({
      currentNode: { ...setNodeAccess(), computed_forbidden_objects_at_node: ["till"] },
    });
    mockTerminals.mockReturnValue({
      currentData: {
        entities: {
          11: {
            id: 11,
            name: "Live",
            node_id: 12,
            session_uuid: "a",
            is_online: true,
            last_heartbeat_at: "2026-05-04T15:00:00Z",
          },
          12: { id: 12, name: "Legacy", node_id: 12, session_uuid: "b", is_online: null },
          13: {
            id: 13,
            name: "Lost",
            node_id: 12,
            session_uuid: "c",
            is_online: false,
            last_heartbeat_at: "2026-05-04T14:00:00Z",
          },
          14: { id: 14, name: "Unpaired", node_id: 12, session_uuid: null },
          15: { id: 15, name: "Elsewhere", node_id: 5, session_uuid: "d", is_online: true },
        },
      },
    });
    render(view);
    expect(mockTerminals).toHaveBeenCalledWith(
      { nodeId: 12 },
      expect.objectContaining({ pollingInterval: 30000, refetchOnFocus: true })
    );
    expect(screen.getByText("1/4")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /nodes.terminalsOnline/ }));
    const rows = screen.getAllByRole("menuitem");
    expect(rows).toHaveLength(4);
    expect(rows[0].getAttribute("href")).toBe("/node/12/terminals/13");
    expect(rows[0].textContent).toContain("nodes.offline");
    expect(rows[0].textContent).toContain(
      new Intl.DateTimeFormat("de", { dateStyle: "short", timeStyle: "medium" }).format(
        new Date("2026-05-04T14:00:00Z")
      )
    );
    expect(rows[1].textContent).toContain("nodes.noHeartbeat");
    expect(rows[2].textContent).toContain("nodes.unpaired");
    expect(rows[3].textContent).toContain("nodes.online");
  });

  test("does not show stale terminal status if a refresh fails", () => {
    mockUseCurrentNode.mockReturnValue({ currentNode: { ...setNodeAccess(), computed_forbidden_objects_at_node: [] } });
    const refetch = jest.fn();
    mockTerminals.mockReturnValue({ isError: true, currentData: { entities: {} }, refetch });
    render(view);
    expect(screen.queryByText("nodes.terminalsOnline")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "nodes.retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  test("never shows figures from the previous stand during a workspace switch", () => {
    mockUseCurrentNode.mockReturnValue({ currentNode: { ...setNodeAccess(), id: 13 } });
    mockProducts.mockReturnValue({ data: sales, isFetching: true });
    render(view);
    expect(mockProducts).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 13 }), expect.anything());
    expect(screen.queryByText("Cola")).toBeNull();
    expect(screen.getByText("overview.statsUpdating")).toBeTruthy();
  });

  test("shows an empty business day without a chart", () => {
    mockUseCurrentNode.mockReturnValue({ currentNode: setNodeAccess() });
    mockProducts.mockReturnValue({
      currentData: { product_overall_stats: [], deposit_overall_stats: [], hourly_intervals: [] },
    });
    render(view);
    expect(screen.getByText("nodes.noSales")).toBeTruthy();
    expect(screen.queryByText("nodes.hourlyRevenue")).toBeNull();
  });

  test("offers a retry instead of showing zero sales on errors", () => {
    mockUseCurrentNode.mockReturnValue({ currentNode: setNodeAccess() });
    const refetch = jest.fn();
    mockProducts.mockReturnValue({ isError: true, refetch });
    render(view);
    fireEvent.click(screen.getByRole("button", { name: "overview.retryStats" }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("nodes.noSales")).toBeNull();
  });

  test("uses basic revenue and guest statistics before the event calendar is set up", () => {
    mockUseCurrentNode.mockReturnValue({ currentNode: setNodeAccess() });
    mockSettings.mockReturnValue({ eventSettings: {} });
    mockOverview.mockReturnValue({ currentData: { total_revenue: 45, guests_with_orders: 11 } });
    render(view);
    expect(mockProducts).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ skip: true }));
    expect(mockOverview).toHaveBeenCalledWith(
      expect.objectContaining({ nodeId: 12 }),
      expect.objectContaining({ skip: false })
    );
    expect(screen.getByText("45 EUR")).toBeTruthy();
    expect(screen.getByText("11")).toBeTruthy();
  });

  test("does not query sales without access", () => {
    mockUseCurrentNode.mockReturnValue({ currentNode: setNodeAccess(false) });
    render(view);
    expect(mockProducts).not.toHaveBeenCalled();
    expect(mockOverview).not.toHaveBeenCalled();
  });
});
