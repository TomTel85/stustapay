import { NodeSeenByUser } from "@/api";

const findNode = (nodeId: number, startNode: NodeSeenByUser): NodeSeenByUser | undefined => {
  if (startNode.id === nodeId) {
    return startNode;
  }

  for (const child of startNode.children) {
    const found = findNode(nodeId, child);
    if (found) {
      return found;
    }
  }

  return undefined;
};

export const getCurrentNodePath = (root: NodeSeenByUser, nodeId: number | null, compact = false): string[] | null => {
  if (nodeId == null) {
    return null;
  }

  const currentNode = findNode(nodeId, root);
  if (!currentNode) {
    return null;
  }

  // The event can be several levels above the stand.
  const { event_node_id: eventId, parent_ids: ancestors } = currentNode;
  const contextId = eventId ?? ancestors[ancestors.length - 1];
  const parents = compact ? [contextId].filter((id) => id != null && id !== currentNode.id) : ancestors;

  return [...parents, currentNode.id]
    .filter((id) => id !== 0)
    .map((id) => findNode(id, root)?.name)
    .filter((name): name is string => name != null);
};
