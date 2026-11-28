import * as React from "react";
import { render, screen } from "@testing-library/react";
import { TextDecoder, TextEncoder } from "util";

(globalThis as typeof globalThis & { TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }).TextEncoder =
  TextEncoder;
(globalThis as typeof globalThis & { TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }).TextDecoder =
  TextDecoder;

const mockUseCurrentNode = jest.fn();
const mockUseCurrentUserHasPrivilege = jest.fn();
const mockUseListTillsQuery = jest.fn();
const mockUseListTerminalsQuery = jest.fn();
const mockSelectTillAll = jest.fn();
const mockSelectTerminalById = jest.fn();

jest.mock("@/hooks", () => ({
  useCurrentNode: () => mockUseCurrentNode(),
  useCurrentUserHasPrivilege: (...args: unknown[]) => mockUseCurrentUserHasPrivilege(...args),
}));

jest.mock("@/api", () => ({
  Privilege: {
    node_administration: "node_administration",
    view_node_stats: "view_node_stats",
  },
  useListTillsQuery: (...args: unknown[]) => mockUseListTillsQuery(...args),
  useListTerminalsQuery: (...args: unknown[]) => mockUseListTerminalsQuery(...args),
  selectTillAll: (...args: unknown[]) => mockSelectTillAll(...args),
  selectTerminalById: (...args: unknown[]) => mockSelectTerminalById(...args),
}));

jest.mock("../event-overview", () => ({
  EventOverview: ({ children }: React.PropsWithChildren) => <div>event-overview{children}</div>,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

const { MemoryRouter, Route, Routes } = require("react-router-dom");
const { NodeOverview } = require("./NodeOverview");

describe("NodeOverview", () => {
  beforeEach(() => {
    mockUseCurrentNode.mockReset();
    mockUseCurrentUserHasPrivilege.mockReset();
    mockUseListTillsQuery.mockReset();
    mockUseListTerminalsQuery.mockReset();
    mockSelectTillAll.mockReset();
    mockSelectTerminalById.mockReset();
    mockSelectTillAll.mockImplementation((data) => data?.ids?.map((id: number) => data.entities[id]) ?? []);
    mockSelectTerminalById.mockImplementation((data, id) => data?.entities?.[id]);
    mockUseListTillsQuery.mockReturnValue({ currentData: { ids: [], entities: {} } });
    mockUseListTerminalsQuery.mockReturnValue({ currentData: { ids: [], entities: {} } });
  });

  const setNodeAccess = (allowedObjects: string[], canAdmin = true) => {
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
      computed_forbidden_objects_at_node: ["till", "terminal"].filter((object) => !allowedObjects.includes(object)),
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
    expect(mockUseListTillsQuery).not.toHaveBeenCalled();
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

  test("shows child workspaces inside an event with direct links and descriptions without querying tills", () => {
    mockUseCurrentNode.mockReturnValue({
      currentNode: {
        ...setNodeAccess([]),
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
    expect(mockUseListTillsQuery).not.toHaveBeenCalled();
  });

  test("shows only local tills and resolves an assigned ancestor terminal by id", () => {
    const till = { id: 21, name: "Bar Till", node_id: 12, terminal_id: 31 };
    mockUseCurrentNode.mockReturnValue({ currentNode: setNodeAccess(["till", "terminal"]) });
    const tillData = { ids: [21, 22], entities: { 21: till, 22: { id: 22, name: "Other Till", node_id: 99 } } };
    mockUseListTillsQuery.mockReturnValue({ currentData: tillData });
    mockUseListTerminalsQuery.mockReturnValue({
      currentData: { ids: [31], entities: { 31: { id: 31, name: "Ancestor Terminal", node_id: 5 } } },
    });

    render(
      <MemoryRouter initialEntries={["/node/12"]}>
        <NodeOverview />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "nodes.tillsInWorkspace" })).toBeTruthy();
    expect(screen.getByText("Bar Till")).toBeTruthy();
    expect(screen.queryByText("Other Till")).toBeNull();
    expect(screen.getByRole("link", { name: /Bar Till/ }).getAttribute("href")).toBe("/node/12/tills/21");
    expect(screen.getByText("Ancestor Terminal")).toBeTruthy();
    expect(mockUseListTerminalsQuery).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ skip: false }));
  });

  test("shows no terminal assigned when a local till has no terminal", () => {
    const till = { id: 21, name: "Bar Till", node_id: 12, terminal_id: null };
    mockUseCurrentNode.mockReturnValue({ currentNode: setNodeAccess(["till", "terminal"]) });
    const tillData = { ids: [21], entities: { 21: till } };
    mockUseListTillsQuery.mockReturnValue({ currentData: tillData });

    render(
      <MemoryRouter initialEntries={["/node/12"]}>
        <NodeOverview />
      </MemoryRouter>
    );

    expect(screen.getByText("nodes.noTerminalAssigned")).toBeTruthy();
  });

  test("uses the assigned terminal label when terminal listing is forbidden", () => {
    const till = { id: 21, name: "Bar Till", node_id: 12, terminal_id: 31 };
    mockUseCurrentNode.mockReturnValue({ currentNode: setNodeAccess(["till"]) });
    const tillData = { ids: [21], entities: { 21: till } };
    mockUseListTillsQuery.mockReturnValue({ currentData: tillData });

    render(
      <MemoryRouter initialEntries={["/node/12"]}>
        <NodeOverview />
      </MemoryRouter>
    );

    expect(screen.getByText("nodes.terminalAssigned")).toBeTruthy();
    expect(mockUseListTerminalsQuery).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ skip: true }));
  });

  test("shows no terminal assigned when listing terminals is forbidden and the till is unassigned", () => {
    const till = { id: 21, name: "Bar Till", node_id: 12, terminal_id: null };
    mockUseCurrentNode.mockReturnValue({ currentNode: setNodeAccess(["till"]) });
    const tillData = { ids: [21], entities: { 21: till } };
    mockUseListTillsQuery.mockReturnValue({ currentData: tillData });

    render(
      <MemoryRouter initialEntries={["/node/12"]}>
        <NodeOverview />
      </MemoryRouter>
    );

    expect(screen.getByText("nodes.noTerminalAssigned")).toBeTruthy();
  });

  test("does not show till UI or issue till and terminal queries without till access", () => {
    mockUseCurrentNode.mockReturnValue({ currentNode: setNodeAccess([]) });

    render(
      <MemoryRouter initialEntries={["/node/12"]}>
        <NodeOverview />
      </MemoryRouter>
    );

    expect(screen.queryByRole("heading", { name: "nodes.tillsInWorkspace" })).toBeNull();
    expect(mockUseListTillsQuery).not.toHaveBeenCalled();
    expect(mockUseListTerminalsQuery).not.toHaveBeenCalled();
  });

  test.each([false, true])("shows the empty till list while respecting read-only status %s", (readOnly) => {
    mockUseCurrentNode.mockReturnValue({
      currentNode: { ...setNodeAccess(["till", "terminal"]), read_only: readOnly },
    });

    render(
      <MemoryRouter initialEntries={["/node/12"]}>
        <NodeOverview />
      </MemoryRouter>
    );

    expect(screen.getByText("nodes.noLocalTills")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "till.create" })?.getAttribute("href")).toBe(
      readOnly ? undefined : "/node/12/tills/new"
    );
    expect(mockUseListTerminalsQuery).toHaveBeenCalledWith({ nodeId: 12 }, { skip: true });
  });
});
