import { NodeSeenByUser } from "@/api";
import { getCurrentNodePath } from "./currentNodePath";

const tree: NodeSeenByUser = {
  id: 1,
  name: "Festival",
  parent_ids: [],
  children: [
    {
      id: 2,
      name: "Bar 1",
      parent_ids: [1],
      children: [
        {
          id: 3,
          name: "Ausschank Nord",
          event_node_id: 1,
          parent_ids: [1, 2],
          children: [],
        },
      ],
    },
  ],
} as NodeSeenByUser;

describe("getCurrentNodePath", () => {
  const treeWithNodeZero = {
    id: 0,
    name: "root",
    parent_ids: [],
    children: [{ ...tree, parent_ids: [0] }],
  } as NodeSeenByUser;

  test("omits node 0 from the displayed parent path", () => {
    expect(getCurrentNodePath(treeWithNodeZero, 1)).toEqual(["Festival"]);
  });

  test("returns an empty path when node 0 is selected", () => {
    expect(getCurrentNodePath(treeWithNodeZero, 0)).toEqual([]);
  });

  test("returns the root name for a root node route", () => {
    expect(getCurrentNodePath(tree, 1)).toEqual(["Festival"]);
  });

  test("returns the full parent path for a subnode route", () => {
    expect(getCurrentNodePath(tree, 3)).toEqual(["Festival", "Bar 1", "Ausschank Nord"]);
  });

  test("shows the event and stand even with intermediate areas on mobile", () => {
    expect(getCurrentNodePath(tree, 3, true)).toEqual(["Festival", "Ausschank Nord"]);
    expect(getCurrentNodePath({ ...tree, event_node_id: 1 }, 1, true)).toEqual(["Festival"]);
  });

  test("returns null when no node is selected", () => {
    expect(getCurrentNodePath(tree, null)).toBeNull();
  });

  test("returns null for an unknown node id", () => {
    expect(getCurrentNodePath(tree, 999)).toBeNull();
  });
});
