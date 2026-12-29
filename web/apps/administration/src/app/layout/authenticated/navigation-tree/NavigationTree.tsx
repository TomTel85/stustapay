import { findNode, useTreeForCurrentUser } from "@/api/nodes";
import { getNodeIdFromPath } from "@/app/routes";
import { resolveHelpContextNodeId } from "@/app/routes/help/context";
import { selectSelectedNodes, setSelectedNodes, useAppDispatch, useAppSelector } from "@/store";
import { Event, Folder, UnfoldMore } from "@mui/icons-material";
import { Box, Typography } from "@mui/material";
import * as React from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { NodeMenu } from "./NodeMenu";
import { WorkspacePicker } from "./WorkspacePicker";

export const NavigationTree: React.FC = () => {
  const { t } = useTranslation();
  const tree = useTreeForCurrentUser();
  const { pathname, search } = useLocation();
  const selectedNode = useAppSelector(selectSelectedNodes);
  const dispatch = useAppDispatch();
  const routeNodeId = getNodeIdFromPath(pathname);
  const nodeId =
    pathname === "/help"
      ? resolveHelpContextNodeId({ pathname, selectedNode, queryNodeId: new URLSearchParams(search).get("nodeId") })
      : (routeNodeId ?? getNodeIdFromPath(selectedNode));
  const currentNode = nodeId == null ? tree : findNode(nodeId, tree);
  const workspaceId = currentNode ? `/node/${currentNode.id}` : null;
  const event = currentNode?.event_node_id != null ? findNode(currentNode.event_node_id, tree) : undefined;

  React.useEffect(() => {
    if (workspaceId) dispatch(setSelectedNodes(workspaceId));
  }, [workspaceId, dispatch]);

  return (
    <>
      <WorkspacePicker
        tree={tree}
        currentNode={currentNode}
        sx={{
          m: 1.5,
          mb: 0.5,
          px: 1.5,
          py: 1.25,
          gap: 1.5,
          minHeight: 54,
          flexShrink: 0,
          textAlign: "left",
          border: 1,
          borderColor: "divider",
          borderRadius: 1,
          "&:hover, &.Mui-focusVisible": { bgcolor: "action.hover", borderColor: "primary.main" },
        }}
      >
        {currentNode?.event ? <Event color="primary" fontSize="small" /> : <Folder color="primary" fontSize="small" />}
        <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
          <Typography component="span" display="block" variant="subtitle2" fontWeight={700} noWrap>
            {currentNode ? t(event?.name ?? currentNode.name) : t("portal.workspaces")}
          </Typography>
          {currentNode && (
            <Typography component="span" display="block" variant="body2" color="text.secondary" noWrap>
              {currentNode.event ? t("navigation.wholeEvent") : event ? t(currentNode.name) : t("portal.workspace")}
            </Typography>
          )}
        </Box>
        <UnfoldMore fontSize="small" />
      </WorkspacePicker>
      {currentNode && <NodeMenu node={currentNode} />}
    </>
  );
};
