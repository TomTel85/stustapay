import { type FiskalyManagementStatus, type FiskalyManagementInputWrite, useGetFiskalyManagementQuery } from "@/api";
import { config } from "@/api/common";
import { selectAuthToken, useAppSelector } from "@/store";
import { Alert, Button, LinearProgress, Paper, Stack, TextField, Typography } from "@mui/material";
import { Loading } from "@stustapay/components";
import * as React from "react";
import { useTranslation } from "react-i18next";

const EnvironmentForm: React.FC<{ settings: FiskalyManagementStatus; refresh: () => void }> = ({
  settings,
  refresh,
}) => {
  const { t } = useTranslation();
  const token = useAppSelector(selectAuthToken);
  const [groupId, setGroupId] = React.useState(settings.group_id ?? "");
  const keyRef = React.useRef<HTMLInputElement>(null);
  const secretRef = React.useRef<HTMLInputElement>(null);
  const [hasKey, setHasKey] = React.useState(false);
  const [hasSecret, setHasSecret] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<"success" | "saved" | "error" | null>(null);
  React.useEffect(() => setGroupId(settings.group_id ?? ""), [settings.group_id]);
  const complete = groupId.trim() !== "" && hasKey && hasSecret;
  const newCredentials = hasKey || hasSecret || groupId !== (settings.group_id ?? "");

  const submit = async (save: boolean) => {
    if (busy || (save ? !complete : newCredentials && !complete)) return;
    setBusy(true);
    setStatus(null);
    try {
      // Keep write-only fields out of Redux actions and the query cache.
      const credentials: FiskalyManagementInputWrite | null =
        newCredentials || save
          ? {
              group_id: groupId.trim(),
              api_key: keyRef.current?.value ?? "",
              api_secret: secretRef.current?.value ?? "",
            }
          : null;
      const response = await fetch(
        `${config.adminApiBaseUrl}/fiskaly/management/${settings.environment}${save ? "" : "/test"}`,
        {
          method: save ? "PUT" : "POST",
          redirect: "error",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify(credentials),
        }
      );
      if (!response.ok || (await response.json()).environment !== settings.environment) throw new Error();
      setStatus(save ? "saved" : "success");
      if (save) {
        if (keyRef.current) keyRef.current.value = "";
        if (secretRef.current) secretRef.current.value = "";
        setHasKey(false);
        setHasSecret(false);
        refresh();
      }
    } catch {
      setStatus("error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ p: 2, minWidth: 0 }} component="section" aria-label={settings.environment}>
      <Stack spacing={2}>
        <Typography variant="h6">{settings.environment}</Typography>
        <Typography variant="body2" color="text.secondary">
          {t(`settings.fiskaly.source.${settings.source}`)}
        </Typography>
        <TextField
          label={t("settings.fiskaly.groupId")}
          value={groupId}
          disabled={!settings.editable || busy}
          onChange={(event) => {
            setGroupId(event.target.value);
            setStatus(null);
          }}
        />
        <TextField
          label={t("settings.fiskaly.apiKey")}
          type="password"
          autoComplete="new-password"
          inputRef={keyRef}
          disabled={!settings.editable || busy}
          onChange={(event) => {
            setHasKey(!!event.target.value.trim());
            setStatus(null);
          }}
        />
        <TextField
          label={t("settings.fiskaly.apiSecret")}
          type="password"
          autoComplete="new-password"
          inputRef={secretRef}
          disabled={!settings.editable || busy}
          onChange={(event) => {
            setHasSecret(!!event.target.value.trim());
            setStatus(null);
          }}
        />
        {status ? (
          <Alert severity={status === "error" ? "error" : "success"}>{t(`settings.fiskaly.${status}`)}</Alert>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {t("settings.fiskaly.unknown")}
          </Typography>
        )}
        {busy && <LinearProgress />}
        <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1}>
          <Button
            variant="outlined"
            disabled={!settings.editable || busy || (newCredentials ? !complete : settings.source === "none")}
            onClick={() => void submit(false)}
          >
            {t("settings.fiskaly.test")}
          </Button>
          <Button
            variant="contained"
            disabled={!settings.editable || busy || !complete}
            onClick={() => void submit(true)}
          >
            {t("save")}
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
};

export const TabGlobalFiskaly: React.FC = () => {
  const { t } = useTranslation();
  const { data, error, isLoading, refetch } = useGetFiskalyManagementQuery();
  if (isLoading || (!data && !error)) return <Loading />;
  if (!data || error) return <Alert severity="error">{t("settings.fiskaly.loadError")}</Alert>;
  return (
    <Stack spacing={2}>
      <Typography variant="h6">{t("settings.fiskaly.heading")}</Typography>
      <Typography variant="body2">{t("settings.fiskaly.info")}</Typography>
      {data.some((entry) => !entry.editable) && <Alert severity="warning">{t("settings.fiskaly.notReady")}</Alert>}
      <Stack display="grid" sx={{ gridTemplateColumns: { xs: "1fr", md: "repeat(2,minmax(0,1fr))" }, gap: 2 }}>
        {data.map((settings) => (
          <EnvironmentForm
            key={settings.environment}
            settings={settings}
            refresh={() => {
              void refetch();
            }}
          />
        ))}
      </Stack>
    </Stack>
  );
};
