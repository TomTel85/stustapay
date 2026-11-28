import { NodeSeenByUser, selectTerminalById, selectTillAll, useListTerminalsQuery, useListTillsQuery } from "@/api";
import { TillRoutes } from "@/app/routes";
import { PointOfSale as PointOfSaleIcon } from "@mui/icons-material";
import { Alert, Box, Button, Skeleton, Stack, Typography } from "@mui/material";
import { darken } from "@mui/material/styles";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { OverviewLinkList } from "./OverviewLinkList";

export const NodeTillsOverview: React.FC<{ node: NodeSeenByUser }> = ({ node }) => {
  const { t } = useTranslation();
  const titleId = React.useId();
  const tillsQuery = useListTillsQuery({ nodeId: node.id });
  const tillsData = tillsQuery.currentData;
  const tills = tillsData ? selectTillAll(tillsData).filter((till) => till.node_id === node.id) : [];
  const canLoadAssignments = !node.computed_forbidden_objects_at_node.includes("terminal");
  const loadAssignments = canLoadAssignments && tills.some((till) => till.terminal_id != null);
  const terminalsQuery = useListTerminalsQuery({ nodeId: node.id }, { skip: !loadAssignments });
  const terminals = loadAssignments ? terminalsQuery.currentData : undefined;

  return (
    <Stack component="section" spacing={1.25} aria-labelledby={titleId}>
      <Typography component="h2" variant="h6" id={titleId}>
        {t("nodes.tillsInWorkspace", { workspace: t(node.name) })}
      </Typography>
      {tillsQuery.isError && !tillsData ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={() => tillsQuery.refetch()}>
              {t("nodes.retry")}
            </Button>
          }
        >
          {t("nodes.tillsLoadFailed")}
        </Alert>
      ) : !tillsData ? (
        <Skeleton variant="rounded" height={58} aria-label={t("nodes.loadingTills")} role="status" />
      ) : tills.length === 0 ? (
        <Stack spacing={1} alignItems="flex-start">
          <Typography color="text.secondary">{t("nodes.noLocalTills")}</Typography>
          {!node.read_only && (
            <Button component={Link} to={TillRoutes.add(node.id)} variant="outlined">
              {t("till.create")}
            </Button>
          )}
        </Stack>
      ) : (
        <>
          <OverviewLinkList
            labelledBy={titleId}
            icon={PointOfSaleIcon}
            links={tills.map((till) => {
              const terminal =
                till.terminal_id != null && terminals ? selectTerminalById(terminals, till.terminal_id) : undefined;
              return {
                to: TillRoutes.detail(till.id, node.id),
                label: till.name,
                description:
                  till.terminal_id == null ? (
                    <Box
                      component="span"
                      sx={(theme) => ({
                        color:
                          theme.palette.mode === "dark"
                            ? theme.palette.warning.light
                            : darken(theme.palette.warning.dark, 0.24),
                      })}
                    >
                      {t("nodes.noTerminalAssigned")}
                    </Box>
                  ) : (
                    (terminal?.name ?? t("nodes.terminalAssigned"))
                  ),
              };
            })}
          />
          {loadAssignments && terminalsQuery.isError && !terminals && (
            <Alert
              severity="warning"
              action={
                <Button color="inherit" onClick={() => terminalsQuery.refetch()}>
                  {t("nodes.retry")}
                </Button>
              }
            >
              {t("nodes.terminalsLoadFailed")}
            </Alert>
          )}
        </>
      )}
    </Stack>
  );
};
