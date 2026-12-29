import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { TextDecoder, TextEncoder } from "util";

Object.assign(globalThis, { TextEncoder, TextDecoder });

const mockTerminals = jest.fn();
jest.mock("@/api", () => ({
  useListTerminalsQuery: (...args: unknown[]) => mockTerminals(...args),
  selectTerminalAll: (data: { entities: object }) => Object.values(data.entities),
  useListEntryAreasQuery: () => ({}),
  useListTillsQuery: () => ({}),
  useListUsersQuery: () => ({}),
  useDeleteTerminalMutation: () => [jest.fn()],
}));
jest.mock("@/api/mdm", () => ({ useListHeadwindMappingsQuery: () => ({}) }));
jest.mock("@/app/routes", () => ({ TerminalRoutes: { detail: (id: number) => "/terminals/" + id } }));
jest.mock("@/components", () => ({ ListLayout: ({ children }: React.PropsWithChildren) => children }));
jest.mock("@/hooks", () => ({
  useCurrentNode: () => ({ currentNode: { id: 5 } }),
  useCurrentUserHasPrivilege: () => false,
  useCurrentUserHasPrivilegeAtNode: () => () => false,
  useRenderNode: () => ({ dataGridNodeColumn: { field: "node_id" } }),
}));
jest.mock("@stustapay/framework", () => {
  const { DataGrid } = jest.requireActual("@mui/x-data-grid");
  return { DataGrid: (props: object) => <DataGrid {...props} disableVirtualization /> };
});
jest.mock("@stustapay/components", () => ({ Loading: () => <div>loading</div> }));
jest.mock("@stustapay/modal-provider", () => ({ useOpenModal: () => jest.fn() }));
jest.mock("react-router-dom", () => ({ Link: "a", useNavigate: () => jest.fn() }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { time: string }) => values?.time ?? key,
    i18n: { language: "de" },
  }),
}));

const { TerminalList } = require("./TerminalList") as typeof import("./TerminalList");

const currentData = {
  entities: {
    1: { id: 1, node_id: 5, name: "A", session_uuid: "a", is_online: true },
    2: { id: 2, node_id: 5, name: "B", session_uuid: "b", is_online: false, last_heartbeat_at: "2026-03-02T18:00:00Z" },
    3: { id: 3, node_id: 5, name: "C", session_uuid: "c", is_online: null },
    4: { id: 4, node_id: 5, name: "D", session_uuid: null, is_online: null },
    5: { id: 5, node_id: 8, name: "Other stand", is_online: true },
  },
};

test("shows current stand status separately from registration and includes the time of the last heartbeat", () => {
  mockTerminals.mockReturnValue({ currentData });
  render(<TerminalList />);
  expect(mockTerminals).toHaveBeenCalledWith(
    { nodeId: 5 },
    expect.objectContaining({ pollingInterval: 30000, refetchOnFocus: true, refetchOnReconnect: true })
  );
  expect(screen.getByText("terminal.onlineStatus")).toBeTruthy();
  expect(screen.getByText("terminal.loggedIn")).toBeTruthy();
  expect(screen.getByText("nodes.online")).toBeTruthy();
  expect(screen.getByText("nodes.noHeartbeat")).toBeTruthy();
  expect(screen.getByText("nodes.unpaired")).toBeTruthy();
  expect(screen.queryByText("Other stand")).toBeNull();
  const time = new Intl.DateTimeFormat("de", { dateStyle: "short", timeStyle: "medium" });
  expect(screen.getByText("nodes.offline").getAttribute("title")).toBe(
    time.format(new Date(currentData.entities[2].last_heartbeat_at))
  );
  fireEvent.click(screen.getByText("terminal.onlineStatus"));
  expect(screen.getAllByText(/^nodes\./).map((cell) => cell.textContent)).toEqual([
    "nodes.offline",
    "nodes.noHeartbeat",
    "nodes.unpaired",
    "nodes.online",
  ]);
});

test("hides stale status and offers a retry after an unsuccessful refresh", () => {
  const refetch = jest.fn();
  mockTerminals.mockReturnValue({ currentData, isError: true, refetch });
  render(<TerminalList />);
  expect(screen.queryByText("nodes.online")).toBeNull();
  expect(screen.queryByText("nodes.offline")).toBeNull();
  expect(screen.getByText("A")).toBeTruthy();
  fireEvent.click(screen.getByText("nodes.retry"));
  expect(refetch).toHaveBeenCalledTimes(1);
});
