import type { NodeSeenByUser } from "@/api";
import { getNodeIdFromPath } from "@/app/routes";
import { extendExpandedNodes, selectExpandedNodes, setExpandedNodes, useAppDispatch, useAppSelector } from "@/store";
import { EditOff, Event, Folder } from "@mui/icons-material";
import { ButtonBase, ButtonBaseProps, Popover, Typography } from "@mui/material";
import { SimpleTreeView } from "@mui/x-tree-view";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { NavigationTreeItem } from "./NavigationTreeItem";
import { getActiveTask, workspaceDestination } from "./menu";

type WorkspacePickerProps = Pick<ButtonBaseProps, "children" | "sx" | "title"> & {
  tree: NodeSeenByUser;
  currentNode?: NodeSeenByUser;
};

export const WorkspacePicker: React.FC<WorkspacePickerProps> = ({ tree, currentNode, children, sx, title }) => {
  const { t } = useTranslation();
  const { pathname, search, key } = useLocation();
  const expanded = useAppSelector(selectExpandedNodes);
  const dispatch = useAppDispatch();
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const pickerId = React.useId();
  const routeNodeId = getNodeIdFromPath(pathname);
  const workspaceId = currentNode ? `/node/${currentNode.id}` : null;
  const task = currentNode && getActiveTask(currentNode, pathname);

  React.useEffect(() => {
    setAnchor(null);
  }, [key]);

  const openPicker = (event: React.MouseEvent<HTMLElement>) => {
    if (currentNode) {
      dispatch(extendExpandedNodes([...currentNode.parent_ids, currentNode.id].map((id) => `/node/${id}`)));
    }
    setAnchor(event.currentTarget);
  };

  const renderTree = (node: NodeSeenByUser) => {
    const sameWorkspace = node.id === routeNodeId;
    const to = sameWorkspace ? pathname + search : workspaceDestination(node, task);
    const fallback = !sameWorkspace && task && to !== task.list(node.id);
    return (
      <NavigationTreeItem
        key={node.id}
        itemId={`/node/${node.id}`}
        to={to}
        state={fallback && currentNode ? { workspaceFrom: task.list(currentNode.id) } : undefined}
        labelText={t(node.name)}
        labelIcon={node.event ? Event : Folder}
        suffixIcon={node.read_only ? EditOff : undefined}
      >
        {node.children.map(renderTree)}
      </NavigationTreeItem>
    );
  };

  return (
    <>
      <ButtonBase
        title={title}
        aria-label={t("navigation.switchWorkspace", {
          workspace: title ?? (currentNode ? t(currentNode.name) : t("portal.workspaces")),
        })}
        aria-expanded={!!anchor}
        aria-haspopup="dialog"
        aria-controls={anchor ? pickerId : undefined}
        onClick={openPicker}
        sx={sx}
      >
        {children}
      </ButtonBase>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        slotProps={{
          paper: {
            id: pickerId,
            role: "dialog",
            "aria-label": t("portal.workspaces"),
            sx: { width: Math.max(320, anchor?.offsetWidth ?? 0), maxHeight: "70dvh", p: 1 },
          },
        }}
      >
        <Typography component="h2" variant="subtitle2" sx={{ px: 1, py: 1 }}>
          {t("portal.workspaces")}
        </Typography>
        <SimpleTreeView
          aria-label={t("portal.workspaces")}
          expansionTrigger="iconContainer"
          expandedItems={expanded}
          selectedItems={workspaceId}
          onExpandedItemsChange={(_, ids) => dispatch(setExpandedNodes(ids))}
          sx={{
            "& .MuiTreeItem-content": { borderRadius: 1, minHeight: 44, my: 0.25 },
            "& .MuiTreeItem-content.Mui-selected": { color: "primary.main", fontWeight: 700 },
            "& .MuiTreeItem-groupTransition": { ml: 1.5, pl: 1, borderLeft: 1, borderColor: "divider" },
            "& .MuiTreeItem-label": { overflowWrap: "anywhere" },
          }}
        >
          {anchor && renderTree(tree)}
        </SimpleTreeView>
      </Popover>
    </>
  );
};
