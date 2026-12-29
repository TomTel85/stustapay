import { TaskTabs } from "@/components/layouts/TaskTabs";
import { useNode } from "@/api/nodes";
import {
  TillButtonsRoutes,
  TillLayoutRoutes,
  TillProfileRoutes,
  CashRegistersRoutes,
  TillRoutes,
  TillStockingsRoutes,
} from "@/app/routes";
import { Folder as FolderIcon, Gamepad as GamepadIcon, PointOfSale as PointOfSaleIcon } from "@mui/icons-material";
import { Box, FormControl, InputLabel, MenuItem, Select, Tab, useMediaQuery, useTheme } from "@mui/material";
import { Loading } from "@stustapay/components";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Outlet, Link as RouterLink, useLocation, useNavigate, useParams } from "react-router-dom";

export const TillPageLayout: React.FC = () => {
  const { t } = useTranslation();
  const { nodeId } = useParams();
  const { node } = useNode({ nodeId: Number(nodeId) });
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isMobile = useMediaQuery(useTheme().breakpoints.down("md"));
  const labelId = React.useId();

  if (!nodeId) {
    // TODO: return error page / redirect
    return null;
  }

  if (!node) {
    return <Loading />;
  }

  const sections = [
    { label: t("till.tills"), to: TillRoutes.list(node.id), icon: <PointOfSaleIcon /> },
    { label: t("profile.profiles"), to: TillProfileRoutes.list(node.id), icon: <FolderIcon /> },
    { label: t("layout.layouts"), to: TillLayoutRoutes.list(node.id), icon: <FolderIcon /> },
    { label: t("button.buttons"), to: TillButtonsRoutes.list(node.id), icon: <GamepadIcon /> },
    { label: t("register.registers"), to: CashRegistersRoutes.list(node.id) },
    { label: t("register.stockings"), to: TillStockingsRoutes.list(node.id) },
  ];
  const active = sections.slice(1).find(({ to }) => pathname === to || pathname.startsWith(to + "/")) ?? sections[0];

  return (
    <Box sx={{ minWidth: 0 }}>
      {isMobile ? (
        <FormControl fullWidth>
          <InputLabel id={labelId}>{t("navigation.tillSection")}</InputLabel>
          <Select
            labelId={labelId}
            label={t("navigation.tillSection")}
            value={active.to}
            onChange={(event) => navigate(event.target.value)}
          >
            {sections.map(({ label, to }) => (
              <MenuItem key={to} value={to} sx={{ minHeight: 48, whiteSpace: "normal" }}>
                {label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      ) : (
        <TaskTabs label={t("tills")} value={active.to}>
          {sections.map(({ label, to, icon }) => (
            <Tab key={to} label={label} component={RouterLink} icon={icon} iconPosition="start" value={to} to={to} />
          ))}
        </TaskTabs>
      )}
      <Box sx={{ mt: 2 }}>
        <Outlet />
      </Box>
    </Box>
  );
};
