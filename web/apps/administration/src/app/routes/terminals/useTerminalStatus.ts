import type { TerminalWithStatus } from "@/api";
import { useTranslation } from "react-i18next";

export const useTerminalStatus = () => {
  const { t, i18n } = useTranslation();
  const formatContact = new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "medium" });

  const statusLabel = (terminal: TerminalWithStatus) =>
    terminal.is_online == null
      ? t(terminal.session_uuid ? "nodes.noHeartbeat" : "nodes.unpaired")
      : t(terminal.is_online ? "nodes.online" : "nodes.offline");

  const lastContact = (terminal: TerminalWithStatus) =>
    terminal.last_heartbeat_at
      ? t("nodes.lastHeartbeat", { time: formatContact.format(new Date(terminal.last_heartbeat_at)) })
      : undefined;

  return { statusLabel, lastContact };
};
