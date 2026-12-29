import { NodeSeenByUser } from "@/api";
import { HelpRoutes } from "@/app/routes";
import {
  AccountBalanceOutlined,
  BarChartOutlined,
  DashboardOutlined,
  ExpandLess,
  ExpandMore,
  HelpOutline,
  PeopleOutline,
  PointOfSaleOutlined,
  SettingsOutlined,
  ShoppingCartOutlined,
} from "@mui/icons-material";
import { Box, Divider, List, ListItemButton, ListItemIcon, ListItemText } from "@mui/material";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { getActiveTask, isMenuEntryValidAtNode, menuEntries, type MenuEntry } from "./menu";

const groups = [
  { id: "operations", icon: PointOfSaleOutlined },
  { id: "sales", icon: ShoppingCartOutlined },
  { id: "people", icon: PeopleOutline },
  { id: "finance", icon: AccountBalanceOutlined },
  { id: "analytics", icon: BarChartOutlined },
  { id: "settings", icon: SettingsOutlined },
] as const;

export const NodeMenu: React.FC<{ node: NodeSeenByUser }> = ({ node }) => {
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const prefix = React.useId();
  const entries = menuEntries.filter((entry) => isMenuEntryValidAtNode(entry, node));
  const active = getActiveTask(node, pathname)?.entry;
  const initialGroup = active?.group ?? entries[0]?.group;
  const [expanded, setExpanded] = React.useState<MenuEntry["group"] | undefined>(initialGroup);
  React.useEffect(() => setExpanded(initialGroup), [initialGroup, pathname]);
  const overview = `/node/${node.id}`;
  const help = pathname === "/help";

  return (
    <List
      component="nav"
      aria-label={t("portal.tasksInWorkspace", { workspace: t(node.name) })}
      disablePadding
      sx={{
        px: 1.5,
        py: 1,
        flex: 1,
        display: "flex",
        flexDirection: "column",
        gap: { xs: 0.5, md: 0.25 },
        "& .MuiListItemButton-root": { flexGrow: 0, px: 1.5, py: 0.5, minHeight: { xs: 44, md: 42 }, borderRadius: 1 },
        "& .MuiListItemIcon-root": { minWidth: 34, color: "inherit" },
        "& .MuiListItemText-primary": { fontSize: "0.9375rem", fontWeight: 500, overflowWrap: "anywhere" },
        "& .Mui-selected": { color: "primary.main", "& .MuiListItemText-primary": { fontWeight: 700 } },
      }}
    >
      <ListItemButton
        component={Link}
        to={overview}
        selected={pathname === overview}
        aria-current={pathname === overview ? "page" : undefined}
      >
        <ListItemIcon>
          <DashboardOutlined fontSize="small" />
        </ListItemIcon>
        <ListItemText primary={t("nodes.overview")} />
      </ListItemButton>
      {groups.map(({ id, icon: Icon }) => {
        const items = entries.filter((entry) => entry.group === id);
        if (!items.length) return null;
        const open = expanded === id;
        const current = active?.group === id;
        const sectionId = `${prefix}-${id}`;
        return (
          <Box key={id} sx={id === "settings" ? { mt: "auto", pt: 1 } : undefined}>
            {id === "settings" && <Divider sx={{ mb: 1 }} />}
            <ListItemButton
              component="button"
              type="button"
              aria-expanded={open}
              aria-controls={sectionId}
              onClick={() => setExpanded(open ? undefined : id)}
              selected={current && !open}
              sx={{ width: "100%", color: current ? "primary.main" : "text.primary" }}
            >
              <ListItemIcon>
                <Icon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary={t(`navigation.${id}`)} />
              {open ? <ExpandLess fontSize="small" /> : <ExpandMore fontSize="small" />}
            </ListItemButton>
            <Box id={sectionId} hidden={!open} sx={{ ml: 2.75, pl: 1.25, borderLeft: 1, borderColor: "divider" }}>
              {items.map((entry) => (
                <ListItemButton
                  key={entry.label}
                  component={Link}
                  to={entry.list(node.id)}
                  selected={entry === active}
                  aria-current={entry === active ? "page" : undefined}
                  sx={{ color: "text.secondary", "& .MuiListItemText-primary": { fontSize: "0.875rem" } }}
                >
                  <ListItemText primary={t(entry.label)} />
                </ListItemButton>
              ))}
            </Box>
          </Box>
        );
      })}
      <ListItemButton
        component={Link}
        to={HelpRoutes.index(node.id)}
        selected={help}
        aria-current={help ? "page" : undefined}
      >
        <ListItemIcon>
          <HelpOutline fontSize="small" />
        </ListItemIcon>
        <ListItemText primary={t("help.open")} />
      </ListItemButton>
    </List>
  );
};
