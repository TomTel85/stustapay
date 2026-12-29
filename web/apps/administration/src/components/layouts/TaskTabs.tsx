import { Tabs } from "@mui/material";
import * as React from "react";

export const TaskTabs: React.FC<React.PropsWithChildren<{ label: string; value: string }>> = ({
  label,
  value,
  children,
}) => (
  <Tabs
    value={value}
    aria-label={label}
    variant="scrollable"
    scrollButtons="auto"
    allowScrollButtonsMobile
    sx={{
      borderBottom: 1,
      borderColor: "divider",
      "& .MuiTabs-scrollButtons": { width: 44 },
      "& .MuiTab-root": { minWidth: { xs: "auto", sm: 90 }, px: { xs: 1.5, sm: 2 } },
    }}
  >
    {children}
  </Tabs>
);
