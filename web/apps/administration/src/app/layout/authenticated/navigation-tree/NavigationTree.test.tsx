import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TextDecoder, TextEncoder } from "util";
Object.assign(globalThis, { TextEncoder, TextDecoder });

const mockAdmin = {
  computed_forbidden_objects_at_node: [],
  privileges_at_node: ["node_administration", "entry_management"],
};
const mockTree = {
  ...mockAdmin,
  id: 1,
  name: "Festival",
  parent_ids: [],
  event: {},
  event_node_id: 1,
  children: [
    { ...mockAdmin, id: 10, parent: 1, name: "Bar", parent_ids: [1], event_node_id: 1, children: [] },
    { ...mockAdmin, id: 12, parent: 1, name: "Stage", parent_ids: [1], event_node_id: 1, children: [] },
    { ...mockAdmin, id: 11, name: "Office", parent_ids: [1], privileges_at_node: [], children: [] },
  ],
};
const mockDispatch = jest.fn();
jest.mock("@/api/nodes", () => ({
  useTreeForCurrentUser: () => mockTree,
  findNode: (id: number, node: typeof mockTree) =>
    id === node.id ? node : node.children.find((child) => child.id === id),
}));
jest.mock("@/store", () => ({
  selectExpandedNodes: "expanded",
  selectSelectedNodes: "selected",
  useAppSelector: (key: string) => (key === "expanded" ? ["/node/1"] : null),
  useAppDispatch: () => mockDispatch,
  setSelectedNodes: (value: unknown) => ({ type: "selected", value }),
  setExpandedNodes: (value: unknown) => ({ type: "expanded", value }),
  extendExpandedNodes: (value: unknown) => ({ type: "extend", value }),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@/api", () => ({
  useNode: ({ nodeId }: { nodeId: number }) => ({
    node: nodeId === mockTree.id ? mockTree : mockTree.children.find((child) => child.id === nodeId),
  }),
}));
const { NodePageLayout } = require("@/app/routes/nodes/NodePageLayout");
const { WorkspaceHeader } = require("./WorkspaceHeader");
const { MemoryRouter, Routes, Route, useParams } = require("react-router-dom");
const { NavigationTree } = require("./NavigationTree");
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <NavigationTree />
      <Routes>
        <Route path="/node/:nodeId/*" element={<NodePageLayout />} />
      </Routes>
    </MemoryRouter>
  );

test("chooses workspaces on demand and keeps the permitted task without carrying detail ids", async () => {
  renderAt("/node/1/tills/42/edit");
  expect(screen.queryByRole("tree")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "navigation.switchWorkspace" }));
  expect(screen.getByRole("treeitem", { name: /Festival/ }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("link", { name: "Office" }).getAttribute("href")).toBe("/node/11");
  const bar = screen.getByRole("link", { name: "Bar" });
  expect(bar.getAttribute("href")).toBe("/node/10/tills");
  fireEvent.click(bar);
  await waitFor(() => expect(screen.queryByRole("tree")).toBeNull());
  expect(screen.queryByRole("status")).toBeNull();
  const current = screen.getByRole("link", { name: "tills" });
  expect(current.getAttribute("href")).toBe("/node/10/tills");
  expect(current.getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: "help.open" }).getAttribute("href")).toBe("/help?nodeId=10");
});

test("groups tasks, opens the active group and hides inaccessible destinations", () => {
  renderAt("/node/1/user-to-roles/2/edit");
  expect(screen.getByRole("link", { name: "navigation.users" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("button", { name: "navigation.people" }).getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "navigation.operations" }));
  fireEvent.click(screen.getByRole("link", { name: "cashiers" }));
  expect(screen.getByRole("link", { name: "cashiers" }).getAttribute("aria-current")).toBe("page");
  fireEvent.click(screen.getByRole("button", { name: "navigation.sales" }));
  expect(screen.getByRole("link", { name: "taxRates" }).getAttribute("href")).toBe("/node/1/tax-rates");
  fireEvent.click(screen.getByRole("button", { name: "navigation.settings" }));
  expect(screen.getByRole("link", { name: "tse.tses" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "mdm.headwindDevices" })).toBeNull();
});

test("keeps the picker but clears tasks for unknown nodes", () => {
  renderAt("/node/999");
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.getByRole("button", { name: "navigation.switchWorkspace" })).toBeTruthy();
});

test("explains an event-only fallback and returns to the list without stale form state", async () => {
  renderAt("/node/1/tax-rates/42/edit?filter=old");
  fireEvent.click(screen.getByRole("button", { name: "navigation.switchWorkspace" }));
  fireEvent.click(screen.getByRole("link", { name: "Bar" }));
  const back = await screen.findByRole("link", { name: "navigation.backToTask" });
  expect(screen.getByRole("status").textContent).toContain("navigation.eventOnly");
  expect(back.getAttribute("href")).toBe("/node/1/tax-rates");
  fireEvent.click(back);
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByRole("link", { name: "taxRates" }).getAttribute("aria-current")).toBe("page");
});

test("announces unavailable tasks on keyboard switches and allows dismissal", async () => {
  renderAt("/node/1/tills");
  fireEvent.click(screen.getByRole("button", { name: "navigation.switchWorkspace" }));
  fireEvent.keyDown(screen.getByRole("treeitem", { name: "Office" }), { key: "Enter" });
  expect((await screen.findByRole("status")).textContent).toContain("navigation.taskUnavailable");
  fireEvent.click(screen.getByRole("button", { name: "navigation.dismissNotice" }));
  expect(screen.queryByRole("status")).toBeNull();
});

const TestHeader = () => {
  const id = Number(useParams().nodeId);
  return <WorkspaceHeader nodeId={id} path={["Festival", "Stand"]} mobile />;
};

const renderHeader = () =>
  render(
    <MemoryRouter initialEntries={["/node/10/tills/layouts/23/edit?filter=old"]}>
      <Routes>
        <Route path="/node/:nodeId/*" element={<TestHeader />} />
      </Routes>
    </MemoryRouter>
  );

test("switches between two stands in one step and keeps only the active list", () => {
  renderHeader();
  const jump = screen.getByRole("link", { name: "navigation.jumpToWorkspace" });
  expect(jump.getAttribute("href")).toBe("/node/12/tills/layouts");
  fireEvent.click(jump);
  expect(screen.getByText("Stage").closest("[aria-current]")).toBeTruthy();
  expect(screen.getByRole("link", { name: "navigation.jumpToWorkspace" }).getAttribute("href")).toBe(
    "/node/10/tills/layouts"
  );
  expect(screen.queryByRole("tree")).toBeNull();
});

test("offers the previously visited sibling after switching from a larger set in the header", async () => {
  mockTree.children.push({
    ...mockAdmin,
    id: 13,
    parent: 1,
    name: "Tent",
    parent_ids: [1],
    event_node_id: 1,
    children: [],
  });
  try {
    renderHeader();
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "navigation.switchWorkspace" }));
    fireEvent.click(screen.getByRole("link", { name: "Tent" }));
    const jump = await screen.findByRole("link", { name: "navigation.jumpToWorkspace" });
    expect(jump.getAttribute("href")).toBe("/node/10/tills/layouts");
    fireEvent.click(jump);
    expect(screen.getByRole("link", { name: "navigation.jumpToWorkspace" }).getAttribute("href")).toBe(
      "/node/13/tills/layouts"
    );
  } finally {
    mockTree.children.pop();
  }
});

test("skips shortcuts for an unavailable task or a different event", () => {
  const stage = mockTree.children[1];
  const original = { ...stage };
  try {
    stage.privileges_at_node = [];
    const view = renderHeader();
    expect(screen.queryByRole("link")).toBeNull();
    view.unmount();
    stage.privileges_at_node = original.privileges_at_node;
    stage.event_node_id = 2;
    renderHeader();
    expect(screen.queryByRole("link")).toBeNull();
  } finally {
    Object.assign(stage, original);
  }
});
