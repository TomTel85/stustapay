import { NodeSeenByUser, useNode } from "@/api";
import { findNode, useTreeForCurrentUser } from "@/api/nodes";
import { getActiveTask, workspaceDestination } from "@/app/layout/authenticated/navigation-tree/menu";
import { getNodeIdFromPath, UserRoleRoutes } from "@/app/routes";
import { Alert, AlertTitle, Link } from "@mui/material";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Outlet, Link as RouterLink, useLocation, useParams } from "react-router-dom";

const WorkspaceNotice: React.FC<{ node: NodeSeenByUser; tree: NodeSeenByUser }> = ({ node, tree }) => {
  const { t } = useTranslation();
  const { state } = useLocation();
  const [dismissed, setDismissed] = React.useState(false);
  const from = state?.workspaceFrom;
  const id = typeof from === "string" ? getNodeIdFromPath(from) : null;
  if (dismissed || id == null) return null;

  // Resolve the original list against current permissions, even after reload or history navigation.
  const source = findNode(id, tree);
  const task = source && getActiveTask(source, from);
  if (!source || !task || workspaceDestination(source, task) !== from) return null;

  const label = t(task.list === UserRoleRoutes.list ? "user.roles" : task.entry.label);
  return (
    <Alert
      severity="info"
      role="status"
      closeText={t("navigation.dismissNotice")}
      onClose={() => setDismissed(true)}
      sx={{
        mb: 2,
        overflowWrap: "anywhere",
        "& .MuiAlert-message": { minWidth: 0, pb: 0 },
        "& .MuiAlert-action button": { width: 44, height: 44 },
      }}
    >
      {task.entry.eventOnly && !node.event
        ? t("navigation.eventOnly", { task: label })
        : t("navigation.taskUnavailable", { task: label, workspace: t(node.name) })}
      <Link
        component={RouterLink}
        to={from}
        replace
        color="inherit"
        fontWeight={600}
        sx={{ display: "flex", alignItems: "center", minHeight: 44, py: 0.5 }}
      >
        {t("navigation.backToTask", { task: label, workspace: t(source.name) })}
      </Link>
    </Alert>
  );
};

export const NodePageLayout: React.FC = () => {
  const { t } = useTranslation();
  const { nodeId } = useParams();
  const { key } = useLocation();
  const { node } = useNode({ nodeId: Number(nodeId) });
  const tree = useTreeForCurrentUser();

  if (!nodeId || !node) {
    return (
      <Alert severity="warning">
        <AlertTitle>{t("nodes.unavailableTitle")}</AlertTitle>
        {t("nodes.unavailableDescription")}{" "}
        <Link component={RouterLink} to={`/node/${tree.id}`}>
          {t("nodes.returnToWorkspace")}
        </Link>
      </Alert>
    );
  }

  return (
    <>
      <WorkspaceNotice key={key} node={node} tree={tree} />
      <Outlet />
    </>
  );
};
