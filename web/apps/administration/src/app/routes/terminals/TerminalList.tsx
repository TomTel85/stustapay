import {
  TerminalWithStatus,
  selectEntryAreaById,
  selectTerminalAll,
  selectTillById,
  selectUserById,
  useListEntryAreasQuery,
  useDeleteTerminalMutation,
  useListTerminalsQuery,
  useListTillsQuery,
  useListUsersQuery,
} from "@/api";
import { useListHeadwindMappingsQuery } from "@/api/mdm";
import { MdmRoutes, TerminalRoutes, TillRoutes } from "@/app/routes";
import { ListLayout } from "@/components";
import { useCurrentNode, useCurrentUserHasPrivilege, useCurrentUserHasPrivilegeAtNode, useRenderNode } from "@/hooks";
import {
  CheckCircleOutline,
  Delete as DeleteIcon,
  Edit as EditIcon,
  ErrorOutline,
  HelpOutline,
} from "@mui/icons-material";
import { Alert, Box, Button, Link, Tooltip } from "@mui/material";
import { DataGrid, GridActionsCellItem, GridColDef } from "@stustapay/framework";
import { Loading } from "@stustapay/components";
import { getUserName } from "@stustapay/models";
import { useOpenModal } from "@stustapay/modal-provider";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { statsQueryOptions } from "../nodes/stats/queryOptions";
import { useTerminalStatus } from "./useTerminalStatus";

const getHeadwindDeviceLabel = (
  deviceName?: string | null,
  deviceNumber?: string | null,
  serial?: string | null,
  id?: string
) => deviceName ?? deviceNumber ?? serial ?? id ?? "";

export const TerminalList: React.FC = () => {
  const { t } = useTranslation();
  const { currentNode } = useCurrentNode();
  const canManageTerminals = useCurrentUserHasPrivilege(TerminalRoutes.privilege);
  const canManageTerminalsAtNode = useCurrentUserHasPrivilegeAtNode(TerminalRoutes.privilege);
  const navigate = useNavigate();
  const openModal = useOpenModal();
  const { statusLabel, lastContact } = useTerminalStatus();

  const terminals = useListTerminalsQuery({ nodeId: currentNode.id }, statsQueryOptions(30000));
  const { data: tills, isLoading: isTillsLoading } = useListTillsQuery({ nodeId: currentNode.id });
  const { data: users, isLoading: isUsersLoading } = useListUsersQuery({ nodeId: currentNode.id });
  const { data: entryAreas, isLoading: isEntryAreasLoading } = useListEntryAreasQuery({ nodeId: currentNode.id });
  const { data: headwindMappings, isLoading: isHeadwindMappingsLoading } = useListHeadwindMappingsQuery({
    nodeId: currentNode.id,
  });
  const [deleteTerminal] = useDeleteTerminalMutation();
  const { dataGridNodeColumn } = useRenderNode();

  if (
    (!terminals.currentData && terminals.isFetching) ||
    isTillsLoading ||
    isUsersLoading ||
    isEntryAreasLoading ||
    isHeadwindMappingsLoading
  ) {
    return <Loading />;
  }

  const renderTill = (id: number | null) => {
    if (id == null || !tills) {
      return "";
    }
    const till = selectTillById(tills, id);
    if (!till) {
      return "";
    }

    return (
      <Link component={RouterLink} to={TillRoutes.detail(till.id, till.node_id)}>
        {till.name}
      </Link>
    );
  };

  const renderEntryArea = (id: number | null) => {
    if (id == null || !entryAreas) {
      return "";
    }
    const entryArea = selectEntryAreaById(entryAreas, id);
    if (!entryArea) {
      return "";
    }
    return entryArea.name;
  };

  const renderActiveUser = (id: number | null) => {
    if (id == null || !users) {
      return "";
    }

    const user = selectUserById(users, id);
    if (!user) {
      return "";
    }

    return getUserName(user);
  };

  const openConfirmDeleteDialog = (terminalId: number) => {
    openModal({
      type: "confirm",
      title: t("terminal.delete"),
      content: t("terminal.deleteDescription"),
      onConfirm: () => {
        deleteTerminal({ nodeId: currentNode.id, terminalId })
          .unwrap()
          .catch(() => undefined);
        return true;
      },
    });
  };

  const renderHeadwindDevice = (terminalId: number) => {
    const mapping = headwindMappings?.find((entry) => entry.terminal_id === terminalId);
    if (mapping == null) {
      return "";
    }

    return (
      <Link component={RouterLink} to={MdmRoutes.list(currentNode.id)}>
        {getHeadwindDeviceLabel(
          mapping.headwind_device_name,
          mapping.headwind_device_number,
          mapping.headwind_device_serial,
          mapping.headwind_device_id
        )}
      </Link>
    );
  };

  const columns: GridColDef<TerminalWithStatus>[] = [
    {
      field: "name",
      headerName: t("common.name"),
      flex: 1,
      minWidth: 130,
      renderCell: (params) => (
        <Tooltip title={params.row.description}>
          <Link component={RouterLink} to={TerminalRoutes.detail(params.row.id)}>
            {params.row.name}
          </Link>
        </Tooltip>
      ),
    },
    {
      field: "is_online",
      headerName: t("terminal.onlineStatus"),
      width: 174,
      // Match the dashboard's order across languages: offline, unknown, online.
      valueGetter: (_, row) => {
        if (terminals.isError) return null;
        if (row.is_online == null) return 1;
        return row.is_online ? 2 : 0;
      },
      valueFormatter: (_, row) => (terminals.isError ? "—" : statusLabel(row)),
      renderCell: ({ row, formattedValue, tabIndex }) => {
        if (terminals.isError) return "—";
        const Icon = row.is_online == null ? HelpOutline : row.is_online ? CheckCircleOutline : ErrorOutline;
        return (
          <Tooltip describeChild title={lastContact(row) ?? ""}>
            <Box component="span" tabIndex={tabIndex} sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
              <Icon fontSize="small" color={row.is_online == null ? "action" : row.is_online ? "success" : "error"} />
              {formattedValue}
            </Box>
          </Tooltip>
        );
      },
    },
    {
      field: "till_id",
      headerName: t("terminal.till"),
      minWidth: 86,
      flex: 0.5,
      renderCell: (params) => renderTill(params.row.till_id),
    },
    {
      field: "mode",
      headerName: t("terminal.mode.label"),
      minWidth: 78,
      flex: 0.5,
      renderCell: (params) => t(`terminal.mode.${params.row.mode}`),
    },
    {
      field: "self_service",
      headerName: t("terminal.selfService"),
      minWidth: 165,
      type: "boolean",
      flex: 0.4,
    },
    {
      field: "entry_area_id",
      headerName: t("entry.area"),
      minWidth: 80,
      flex: 0.5,
      renderCell: (params) => renderEntryArea(params.row.entry_area_id ?? null),
    },
    {
      field: "headwind_device",
      headerName: t("mdm.device"),
      minWidth: 84,
      flex: 0.8,
      sortable: false,
      renderCell: (params) => renderHeadwindDevice(params.row.id),
    },
    {
      field: "session_uuid",
      headerName: t("terminal.loggedIn"),
      width: 165,
      type: "boolean",
      valueGetter: (session_uuid) => session_uuid != null,
    },
    {
      field: "active_user_id",
      headerName: t("till.activeUser"),
      minWidth: 174,
      flex: 0.8,
      sortable: false,
      renderCell: (params) =>
        params.row.login_mode === "device"
          ? `${t("terminal.loginMode.device")}: ${params.row.name}`
          : renderActiveUser(params.row.active_user_id ?? null),
    },
    dataGridNodeColumn,
  ];

  if (canManageTerminals) {
    columns.push({
      field: "actions",
      type: "actions",
      headerName: t("actions"),
      width: 100,
      getActions: (params) =>
        canManageTerminalsAtNode(params.row.node_id)
          ? [
              <GridActionsCellItem
                icon={<EditIcon />}
                color="primary"
                label={t("edit")}
                onClick={() => navigate(TerminalRoutes.edit(params.row.id))}
              />,
              <GridActionsCellItem
                icon={<DeleteIcon />}
                color="primary"
                label={t("delete")}
                onClick={() => openConfirmDeleteDialog(params.row.id)}
              />,
            ]
          : [],
    });
  }

  return (
    <ListLayout title={t("terminal.terminals")} routes={TerminalRoutes}>
      {terminals.isError && (
        <Alert severity="warning" action={<Button onClick={() => terminals.refetch()}>{t("nodes.retry")}</Button>}>
          {t("terminal.refreshFailed")}
        </Alert>
      )}
      {terminals.currentData && (
        <DataGrid
          autoHeight
          rows={selectTerminalAll(terminals.currentData).filter((terminal) => terminal.node_id === currentNode.id)}
          columns={columns}
          disableRowSelectionOnClick
          sx={{ p: 1, boxShadow: (theme) => theme.shadows[1] }}
        />
      )}
    </ListLayout>
  );
};
