import { TaskTabs } from "@/components/layouts/TaskTabs";
import { useNode } from "@/api/nodes";
import { UserRoleRoutes, UserRoutes, UserToRoleRoutes } from "@/app/routes";
import { Box, Tab } from "@mui/material";
import { Loading } from "@stustapay/components";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Outlet, Link as RouterLink, useLocation, useParams } from "react-router-dom";

const getActiveTab = (location: string, nodeId: number) => {
  if (location.startsWith(UserToRoleRoutes.list(nodeId))) {
    return UserToRoleRoutes.list(nodeId);
  }
  if (location.startsWith(UserRoleRoutes.list(nodeId))) {
    return UserRoleRoutes.list(nodeId);
  }
  return UserRoutes.list(nodeId);
};

export const UserPageLayout: React.FC = () => {
  const { t } = useTranslation();
  const { nodeId } = useParams();
  const { node } = useNode({ nodeId: Number(nodeId) });
  const location = useLocation();

  if (!nodeId) {
    // TODO: return error page / redirect
    return null;
  }

  if (!node) {
    return <Loading />;
  }

  return (
    <Box sx={{ minWidth: 0 }}>
      <TaskTabs label={t("users")} value={getActiveTab(location.pathname, node.id)}>
        <Tab
          label={t("user.users")}
          component={RouterLink}
          value={UserRoutes.list(node.id)}
          to={UserRoutes.list(node.id)}
        />
        {!node.computed_forbidden_objects_at_node.includes("user_role") && (
          <Tab
            label={t("user.roles")}
            component={RouterLink}
            value={UserRoleRoutes.list(node.id)}
            to={UserRoleRoutes.list(node.id)}
          />
        )}
        <Tab
          label={t("userToRoles")}
          component={RouterLink}
          value={UserToRoleRoutes.list(node.id)}
          to={UserToRoleRoutes.list(node.id)}
        />
      </TaskTabs>
      <Box sx={{ mt: 2 }}>
        <Outlet />
      </Box>
    </Box>
  );
};
