import { TreeItem, TreeItemProps } from "@mui/x-tree-view";
import * as React from "react";
import { Box, SvgIconProps, Typography, useTheme } from "@mui/material";
import { Link as RouterLink, useNavigate } from "react-router-dom";

declare module "react" {
  interface CSSProperties {
    "--tree-view-color"?: string;
    "--tree-view-bg-color"?: string;
  }
}

export interface NavigationTreeItemProps extends TreeItemProps {
  to?: string;
  state?: { workspaceFrom: string };
  bgColor?: string;
  bgColorForDarkMode?: string;
  color?: string;
  colorForDarkMode?: string;
  labelIcon: React.ElementType<SvgIconProps>;
  labelInfo?: string;
  labelText: string;
  suffixIcon?: React.ElementType<SvgIconProps>;
}

export const NavigationTreeItem: React.FC<NavigationTreeItemProps> = React.memo((props) => {
  const theme = useTheme();
  const navigate = useNavigate();
  const {
    to,
    state,
    bgColor,
    color,
    labelIcon: LabelIcon,
    labelInfo,
    labelText,
    colorForDarkMode,
    bgColorForDarkMode,
    suffixIcon: SuffixIcon,
    ...other
  } = props;

  const styleProps = {
    "--tree-view-color": theme.palette.mode !== "dark" ? color : colorForDarkMode,
    "--tree-view-bg-color": theme.palette.mode !== "dark" ? bgColor : bgColorForDarkMode,
  };

  return (
    <TreeItem
      label={
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            p: 0.5,
            pr: 0,
            minHeight: 30,
            textDecoration: "none",
            color: "inherit",
          }}
          component={to ? (RouterLink as any) : undefined}
          to={to}
          state={state}
        >
          <Box component={LabelIcon} color="inherit" sx={{ mr: 1, fontSize: 20, flexShrink: 0 }} />
          <Typography variant="body2" sx={{ fontWeight: "inherit", flexGrow: 1 }}>
            {labelText}
          </Typography>
          <Typography variant="caption" color="inherit">
            {labelInfo}
          </Typography>
          {SuffixIcon && <Box component={SuffixIcon} color="inherit" sx={{ mr: 1 }} />}
        </Box>
      }
      style={styleProps}
      {...other}
      onKeyDown={(event) => {
        other.onKeyDown?.(event);
        if (
          !event.defaultPrevented &&
          event.target instanceof Element &&
          event.target.closest('[role="treeitem"]') === event.currentTarget &&
          event.key === "Enter" &&
          to &&
          !other.disabled
        ) {
          event.preventDefault();
          (event as React.KeyboardEvent & { defaultMuiPrevented: boolean }).defaultMuiPrevented = true;
          navigate(to, { state });
        }
      }}
    />
  );
});
