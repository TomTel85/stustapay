import { findNode, useTreeForCurrentUser } from "@/api/nodes";
import { ChevronRight, ExpandMore, SwapHoriz } from "@mui/icons-material";
import { Box, Button, Typography } from "@mui/material";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { getActiveTask, workspaceDestination } from "./menu";
import { WorkspacePicker } from "./WorkspacePicker";

export const WorkspaceHeader: React.FC<{ nodeId: number; path: string[]; mobile: boolean }> = ({
  nodeId,
  path,
  mobile,
}) => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const tree = useTreeForCurrentUser();
  const current = findNode(nodeId, tree);
  const parents = path
    .slice(0, -1)
    .map((name) => t(name))
    .join(" / ");
  const name = current ? t(current.name) : t("portal.workspaces");
  const [recent, setRecent] = React.useState<{ current: number; previous?: number }>({ current: nodeId });
  React.useEffect(() => {
    setRecent((last) => (last.current === nodeId ? last : { current: nodeId, previous: last.current }));
  }, [nodeId]);

  // A direct jump must never silently change events or land on a different task.
  const parent =
    current && current.event_node_id != null && !current.event ? findNode(current.parent, tree) : undefined;
  const siblings =
    parent?.children.filter((item) => item.id !== nodeId && item.event_node_id === current?.event_node_id) ?? [];
  const target = siblings.length === 1 ? siblings[0] : siblings.find((item) => item.id === recent.previous);
  const task = current && getActiveTask(current, pathname);
  const to = target && workspaceDestination(target, task);
  const canJump =
    target &&
    to &&
    target.name !== current?.name &&
    !target.read_only &&
    (task
      ? to === task.list(target.id)
      : pathname === `/node/${nodeId}` && target.privileges_at_node.includes("node_administration"));

  return (
    <Box
      component="nav"
      aria-label={t("portal.workspace")}
      sx={{ display: "flex", gap: { xs: 0.5, sm: 1 }, alignItems: "center" }}
    >
      <WorkspacePicker
        tree={tree}
        currentNode={current}
        title={parents ? `${parents} / ${name}` : name}
        sx={{
          minHeight: 44,
          minWidth: 0,
          borderRadius: 1,
          px: 0.5,
          ml: -0.5,
          gap: 0.5,
          textAlign: "left",
          justifyContent: "flex-start",
          "&:hover, &.Mui-focusVisible": { bgcolor: "action.hover" },
        }}
      >
        <Box
          component="span"
          aria-live="polite"
          aria-atomic="true"
          sx={{
            minWidth: 0,
            display: "flex",
            flexDirection: mobile ? "column" : "row",
            alignItems: mobile ? "stretch" : "center",
            columnGap: 0.5,
          }}
        >
          {parents && (
            <Typography
              component="span"
              variant={mobile ? "caption" : "body2"}
              color="text.secondary"
              noWrap
              sx={{ lineHeight: 1.35 }}
            >
              {parents}
            </Typography>
          )}
          {parents && !mobile && <ChevronRight sx={{ fontSize: 16, color: "text.secondary" }} />}
          <Typography
            component="span"
            variant="subtitle2"
            aria-current="location"
            fontWeight={700}
            noWrap
            sx={{ flexShrink: 0, maxWidth: "100%" }}
          >
            {name}
          </Typography>
        </Box>
        <ExpandMore fontSize="small" sx={{ color: "primary.main" }} />
      </WorkspacePicker>
      {canJump && (
        <Button
          component={Link}
          to={to}
          aria-label={t("navigation.jumpToWorkspace", { workspace: t(target.name) })}
          title={t("navigation.jumpToWorkspace", { workspace: t(target.name) })}
          startIcon={<SwapHoriz />}
          sx={{
            minHeight: 44,
            ml: mobile ? "auto" : 0,
            maxWidth: "50%",
            flexShrink: 0,
            px: { xs: 0.5, sm: 1 },
            "& .MuiButton-startIcon": { mr: 0.5 },
          }}
        >
          <Typography component="span" variant="button" noWrap sx={{ fontSize: { xs: "0.8125rem", sm: "0.875rem" } }}>
            {t(target.name)}
          </Typography>
        </Button>
      )}
    </Box>
  );
};
