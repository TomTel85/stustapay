import { ChevronRight as ChevronRightIcon } from "@mui/icons-material";
import { List, ListItem, ListItemButton, ListItemIcon, ListItemText, SvgIconProps } from "@mui/material";
import * as React from "react";
import { Link } from "react-router-dom";

interface OverviewLink {
  to: string;
  label: string;
  description?: React.ReactNode;
}

export const OverviewLinkList: React.FC<{
  labelledBy: string;
  icon: React.ElementType<SvgIconProps>;
  links: OverviewLink[];
}> = ({ labelledBy, icon: Icon, links }) => (
  <List
    disablePadding
    aria-labelledby={labelledBy}
    sx={{
      bgcolor: "background.paper",
      border: 1,
      borderColor: "divider",
      borderRadius: 1,
      overflow: "hidden",
      "& li + li": { borderTop: 1, borderColor: "divider" },
    }}
  >
    {links.map(({ to, label, description }) => (
      <ListItem key={to} disablePadding>
        <ListItemButton
          component={Link}
          to={to}
          sx={{
            minHeight: 56,
            px: 2,
            py: 1.25,
            "&.Mui-focusVisible": { outline: "2px solid", outlineOffset: -2, outlineColor: "primary.main" },
          }}
        >
          <ListItemIcon sx={{ minWidth: 36 }}>
            <Icon fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary={label}
            secondary={description}
            sx={{ m: 0, overflowWrap: "anywhere" }}
            slotProps={{ primary: { fontWeight: 600 }, secondary: { component: "span" } }}
          />
          <ChevronRightIcon fontSize="small" sx={{ ml: 1, color: "text.secondary", flexShrink: 0 }} />
        </ListItemButton>
      </ListItem>
    ))}
  </List>
);
