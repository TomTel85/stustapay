import { NodeSeenByUser, selectTillAll, useListTerminalsQuery, useListTillsQuery, useOfflineReportQuery } from "@/api";
import { TerminalRoutes, TillRoutes } from "@/app/routes";
import { useCurrentUserHasPrivilegeAtNode } from "@/hooks";
import { CheckCircleOutline, ErrorOutline, ExpandMore, WarningAmber, InfoOutlined } from "@mui/icons-material";
import { Box, Button, Menu, MenuItem, Skeleton, Stack, Typography } from "@mui/material";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useTerminalStatus } from "../../terminals/useTerminalStatus";
import { statsQueryOptions } from "../stats/queryOptions";

type Target = { name: string; to: string; detail: string; lastContact?: string };
type Status = {
  label: string;
  note?: string;
  value: string;
  level: "success" | "warning" | "error" | "neutral";
  targets: Target[];
};

const StatusItem: React.FC<{ status: Status }> = ({ status: { label, note, value, level, targets } }) => {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const menuId = React.useId();
  const Icon =
    level === "success"
      ? CheckCircleOutline
      : level === "warning"
        ? WarningAmber
        : level === "neutral"
          ? InfoOutlined
          : ErrorOutline;
  const content = (
    <>
      <Icon fontSize="small" color={level === "neutral" ? "disabled" : level} />
      <Typography variant="body2" component="span" sx={{ flex: 1, textAlign: "left" }}>
        {label}
        {note && (
          <Typography component="span" variant="caption" display="block" color="text.secondary">
            {note}
          </Typography>
        )}
      </Typography>
      <Typography component="span" sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
        {value}
      </Typography>
    </>
  );
  const sx = {
    display: "flex",
    gap: 1,
    alignItems: "center",
    minHeight: 48,
    px: 1.5,
    color: "text.primary",
    whiteSpace: "normal",
  };
  if (!targets.length) return <Box sx={sx}>{content}</Box>;
  return (
    <>
      <Button
        sx={sx}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        aria-controls={anchor ? menuId : undefined}
        onClick={(e) => setAnchor(e.currentTarget)}
      >
        {content}
        <ExpandMore fontSize="small" color="action" />
      </Button>
      <Menu
        id={menuId}
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        slotProps={{ list: { "aria-label": label }, paper: { sx: { maxHeight: 360, minWidth: 240 } } }}
      >
        {targets.map((target) => (
          <MenuItem
            key={target.to}
            component={Link}
            to={target.to}
            onClick={() => setAnchor(null)}
            sx={{ whiteSpace: "normal", overflowWrap: "anywhere" }}
          >
            <Stack>
              <Typography sx={{ fontWeight: 500 }}>{target.name}</Typography>
              <Typography variant="body2" color="text.secondary">
                {target.detail}
                {target.lastContact && (
                  <Typography component="span" variant="caption" display="block">
                    {target.lastContact}
                  </Typography>
                )}
              </Typography>
            </Stack>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};

export const StandOperations: React.FC<{ node: NodeSeenByUser }> = ({ node }) => {
  const { t } = useTranslation();
  const { statusLabel, lastContact } = useTerminalStatus();
  const canAdmin = useCurrentUserHasPrivilegeAtNode("node_administration");
  const showTerminals = !node.computed_forbidden_objects_at_node.includes("terminal");
  const showTills = !node.computed_forbidden_objects_at_node.includes("till");
  const eventId = node.event_node_id;
  // Offline imports belong to the event, so never request a parent report on stand-only access.
  const showReport = showTills && eventId != null && canAdmin(eventId);
  const options = statsQueryOptions(30000);
  const terminals = useListTerminalsQuery({ nodeId: node.id }, { ...options, skip: !showTerminals });
  const tills = useListTillsQuery(
    { nodeId: node.id },
    { ...options, skip: !showTills || !(showTerminals || showReport) }
  );
  const localTills = tills.currentData
    ? selectTillAll(tills.currentData).filter((till) => till.node_id === node.id)
    : [];
  const report = useOfflineReportQuery(
    { nodeId: eventId ?? node.id },
    { ...options, skip: !showReport || !localTills.length }
  );
  if (!showTerminals && !showReport) return null;

  const items: Status[] = [];
  let missingDevice = false;
  if (terminals.currentData && !terminals.isError) {
    const local = Object.values(terminals.currentData.entities).filter((terminal) => terminal.node_id === node.id);
    // Only the server compares its own clock to the authenticated session's heartbeat.
    const online = local.filter((terminal) => terminal.is_online === true);
    const offline = local.filter((terminal) => terminal.is_online === false);
    const unknown = local.filter((terminal) => terminal.is_online == null);
    items.push({
      label: t("nodes.terminalsOnline"),
      value: t("nodes.outOf", { online: online.length, total: local.length }),
      note: [
        offline.length && t("nodes.offlineCount", { count: offline.length }),
        unknown.length && t("nodes.unknownCount", { count: unknown.length }),
      ]
        .filter(Boolean)
        .join(" · "),
      level: offline.length ? "error" : !local.length || unknown.length ? "neutral" : "success",
      targets: [...offline, ...unknown, ...online].map((terminal) => ({
        name: terminal.name,
        to: TerminalRoutes.detail(terminal.id, node.id),
        detail: statusLabel(terminal),
        lastContact: lastContact(terminal),
      })),
    });
    if (tills.currentData && !tills.isError) {
      const byId = terminals.currentData.entities;
      missingDevice = localTills.some((till) => till.terminal_id != null && !byId[till.terminal_id]);
      const unattended = localTills.filter((till) => {
        if (till.terminal_id == null) return true;
        const device = byId[till.terminal_id];
        return device && device.login_mode !== "device" && !device.self_service && device.active_user_id == null;
      });
      items.push({
        label: t("nodes.unattended"),
        value: missingDevice ? t("nodes.incomplete") : String(unattended.length),
        level: missingDevice || !localTills.length ? "neutral" : unattended.length ? "warning" : "success",
        targets: unattended.map((till) => ({
          name: till.name,
          to: TillRoutes.detail(till.id, node.id),
          detail: t(till.terminal_id == null ? "nodes.noTerminal" : "nodes.noLogin"),
        })),
      });
    }
  }

  if (showReport && !tills.isError && localTills.length && report.currentData && !report.isError) {
    const pending = new Map<number, { retry: number; review: number }>();
    for (const entry of report.currentData) {
      if (entry.status !== "retry_required" && entry.status !== "clarification_required") continue;
      const issues = pending.get(entry.till_id) ?? { retry: 0, review: 0 };
      if (entry.status === "retry_required") issues.retry++;
      else issues.review++;
      pending.set(entry.till_id, issues);
    }
    let total = 0;
    let needsReview = false;
    const targets = localTills.flatMap((till) => {
      const issues = pending.get(till.id);
      if (!issues) return [];
      total += issues.retry + issues.review;
      needsReview ||= issues.review > 0;
      const detail = [
        issues.retry && t("nodes.retries", { count: issues.retry }),
        issues.review && t("nodes.clarifications", { count: issues.review }),
      ]
        .filter(Boolean)
        .join(" · ");
      return [{ name: till.name, to: TillRoutes.detail(till.id, node.id), detail }];
    });
    // The event report is capped at 1000 entries and sorts unresolved bookings first.
    const capped =
      report.currentData.length === 1000 &&
      pending.size > 0 &&
      report.currentData.every((row) => row.status === "retry_required" || row.status === "clarification_required");
    items.push({
      label: t("nodes.pendingImports"),
      value: capped ? t("nodes.incomplete") : String(total),
      level: needsReview ? "error" : total || capped ? "warning" : "success",
      targets,
    });
  }
  const queries = [terminals, tills, report].filter((q) => !q.isUninitialized);
  const failed = queries.filter((q) => q.isError);
  const loading = queries.some((q) => !q.currentData && q.isFetching);
  if (!items.length && !failed.length && !loading) return null;
  return (
    <Box component="section">
      <Stack
        direction="row"
        alignItems="baseline"
        flexWrap="wrap"
        sx={{ mb: 1, gap: 1, justifyContent: "space-between" }}
      >
        <Typography component="h2" variant="h6">
          {t("nodes.operations")}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {t("nodes.statusPeriod", { seconds: options.pollingInterval / 1000 })}
        </Typography>
      </Stack>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", lg: `repeat(${Math.max(1, items.length)}, minmax(0,1fr))` },
          gap: { xs: 0, lg: 1 },
          bgcolor: "background.paper",
          border: 1,
          borderColor: "divider",
          borderRadius: 1,
        }}
      >
        {items.map((item) => (
          <StatusItem key={item.label} status={item} />
        ))}
        {loading && <Skeleton height={48} variant="rounded" />}
      </Box>
      {failed.length > 0 && (
        <Stack direction="row" alignItems="center" role="alert" flexWrap="wrap">
          <Typography variant="body2">{t("nodes.statusFailed")}</Typography>
          <Button onClick={() => failed.forEach((q) => q.refetch())}>{t("nodes.retry")}</Button>
        </Stack>
      )}
    </Box>
  );
};
