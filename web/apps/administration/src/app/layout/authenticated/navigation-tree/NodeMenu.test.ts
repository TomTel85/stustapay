import type { NodeSeenByUser } from "@/api";
import { getActiveTask, isMenuEntryValidAtNode, menuEntries, workspaceDestination } from "./menu";

const createNode = (privileges_at_node: string[]): NodeSeenByUser =>
  ({
    id: 7,
    name: "Test Node",
    children: [],
    parent_ids: [],
    read_only: false,
    event: {},
    event_node_id: 7,
    privileges_at_node,
    computed_forbidden_objects_at_node: [],
  }) as NodeSeenByUser;

const createRootNode = (privileges_at_node: string[]): NodeSeenByUser =>
  ({
    ...createNode(privileges_at_node),
    id: 0,
    event: null,
    event_node_id: null,
    computed_forbidden_objects_at_node: ["terminal"],
  }) as NodeSeenByUser;

const findEntryByRoute = (path: string) => {
  const node = createNode(["node_administration", "user_management", "entry_management"]);
  const entry = menuEntries.find((menuEntry) => menuEntry.list(node.id) === path);

  if (entry == null) {
    throw new Error(`Could not find menu entry for route ${path}`);
  }

  return entry;
};

describe("isMenuEntryValidAtNode", () => {
  test("shows only analytics for statistics viewers", () => {
    const node = createNode(["view_node_stats"]);
    expect(
      menuEntries.filter((entry) => isMenuEntryValidAtNode(entry, node)).map((entry) => entry.list(node.id))
    ).toEqual(["/node/7/stats", "/node/7/reports"]);
  });

  test("hides terminal and till entries without node administration access", () => {
    const node = createNode([]);

    expect(isMenuEntryValidAtNode(findEntryByRoute("/node/7/terminals"), node)).toBe(false);
    expect(isMenuEntryValidAtNode(findEntryByRoute("/node/7/tills"), node)).toBe(false);
  });

  test("shows payouts entry for payout management or node administration", () => {
    const payoutManagerNode = createNode(["payout_management"]);
    const nodeAdminNode = createNode(["node_administration"]);
    const entry = findEntryByRoute("/node/7/payout-runs");

    expect(isMenuEntryValidAtNode(entry, payoutManagerNode)).toBe(true);
    expect(isMenuEntryValidAtNode(entry, nodeAdminNode)).toBe(true);
  });

  test("hides payouts entry without payout privileges", () => {
    const node = createNode(["view_node_stats"]);

    expect(isMenuEntryValidAtNode(findEntryByRoute("/node/7/payout-runs"), node)).toBe(false);
  });

  test("shows users entry when user management is granted", () => {
    const node = createNode(["user_management"]);

    expect(isMenuEntryValidAtNode(findEntryByRoute("/node/7/users"), node)).toBe(true);
  });

  test("keeps one users entry for node administrators even where user objects are forbidden", () => {
    const node = createNode(["node_administration"]);
    node.computed_forbidden_objects_at_node = ["user", "user_role"];

    expect(isMenuEntryValidAtNode(findEntryByRoute("/node/7/users"), node)).toBe(true);
    expect(menuEntries.some((entry) => entry.list(node.id) === "/node/7/user-to-roles")).toBe(false);
    expect(isMenuEntryValidAtNode(findEntryByRoute("/node/7/cashiers"), node)).toBe(false);
  });

  test("shows entry management entry when entry management is granted", () => {
    const node = createNode(["entry_management"]);

    expect(isMenuEntryValidAtNode(findEntryByRoute("/node/7/entry/areas"), node)).toBe(true);
  });

  test("shows Headwind management only at the root node", () => {
    const headwindEntry = menuEntries.find((entry) => entry.label === "mdm.headwindDevices");
    if (headwindEntry == null) {
      throw new Error("Could not find Headwind menu entry");
    }

    expect(isMenuEntryValidAtNode(headwindEntry, createRootNode(["node_administration"]))).toBe(true);
    expect(isMenuEntryValidAtNode(headwindEntry, createRootNode([]))).toBe(false);
    expect(isMenuEntryValidAtNode(headwindEntry, createNode(["node_administration"]))).toBe(false);
  });

  test("shows customers entry when customer management is granted", () => {
    const node = createNode(["customer_management"]);

    expect(isMenuEntryValidAtNode(findEntryByRoute("/node/7/customers"), node)).toBe(true);
  });
});

describe("workspace navigation", () => {
  const admin = createNode(["node_administration", "entry_management"]);
  const target = { ...admin, id: 8 };

  test.each([
    ["users/roles/1/edit", "users", "users/roles"],
    ["user-to-roles/2/edit", "users", "user-to-roles"],
    ["cashiers/5/shifts/12", "cashiers", "cashiers"],
    ["entry/groups/7/edit", "entry/areas", "entry/groups"],
    ["entry/logs", "entry/areas", "entry/logs"],
    ["tills/layouts/23/edit", "tills", "tills/layouts"],
    ["products/new", "products", "products"],
    ["tax-rates/3/edit", "tax-rates", "tax-rates"],
  ])("highlights the parent and switches to the authorized list from %s", (path, parent, destination) => {
    const task = getActiveTask(admin, "/node/7/" + path);
    expect(task?.entry.list(7)).toBe("/node/7/" + parent);
    expect(workspaceDestination(target, task)).toBe("/node/8/" + destination);
  });

  test("keeps the unfinished DSFinV-K export out of the admin menu", () => {
    expect(menuEntries.some((entry) => entry.list(admin.id) === "/node/7/dsfinvk")).toBe(false);
  });

  test("never matches partial paths or another workspace", () => {
    expect(getActiveTask(admin, "/node/70/users")).toBeUndefined();
    expect(getActiveTask(admin, "/node/7/users-other")).toBeUndefined();
  });

  test("falls back to overview for missing privileges, forbidden objects and event-only tasks", () => {
    const task = getActiveTask(admin, "/node/7/tills/23");
    expect(workspaceDestination(createNode([]), task)).toBe("/node/7");
    expect(workspaceDestination({ ...target, computed_forbidden_objects_at_node: ["till"] }, task)).toBe("/node/8");
    for (const path of ["system-accounts", "tax-rates", "cashiers", "entry/areas", "payout-runs"]) {
      const active = getActiveTask(admin, "/node/7/" + path);
      expect(active).toBeDefined();
      expect(workspaceDestination({ ...target, event: null }, active)).toBe("/node/8");
    }
  });

  test("does not offer admin-only destinations to payout managers", () => {
    const node = createNode(["payout_management"]);
    expect(
      menuEntries.filter((entry) => isMenuEntryValidAtNode(entry, node)).map((entry) => entry.list(node.id))
    ).toEqual(["/node/7/payout-runs"]);
  });
});
