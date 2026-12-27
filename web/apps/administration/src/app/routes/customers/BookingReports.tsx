import { type BookingReport as Report, useListBookingReportsQuery, useUpdateBookingReportMutation } from "@/api";
import { withPrivilegeGuard } from "@/app/layout";
import { CustomerRoutes, OrderRoutes } from "@/app/routes";
import { useCurrencyFormatter, useCurrentNode, useCurrentUserHasPrivilege } from "@/hooks";
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  Link,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  Typography,
} from "@mui/material";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

type Status = Report["status"];

const ReportCard: React.FC<{ report: Report; nodeId: number; canViewOrders: boolean }> = ({
  report,
  nodeId,
  canViewOrders,
}) => {
  const { t, i18n } = useTranslation();
  const formatCurrency = useCurrencyFormatter();
  const [updateReport, { isLoading }] = useUpdateBookingReportMutation();
  const [updateError, setUpdateError] = React.useState(false);
  const date = (value: string) => new Date(value).toLocaleString(i18n.resolvedLanguage);
  const updateStatus = async (status: Status) => {
    setUpdateError(false);
    try {
      await updateReport({ nodeId, orderId: report.order_id, bookingReportUpdate: { status } }).unwrap();
    } catch {
      setUpdateError(true);
    }
  };

  return (
    <Paper sx={{ p: 2.5, minWidth: 0 }}>
      <Stack spacing={1.5}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} justifyContent="space-between">
          <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
            <Typography variant="h6">
              {t(`customer.bookingReports.reasons.${report.reason}`)} ·{" "}
              {t(`customer.bookingReports.types.${report.order_type}`)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("customer.bookingReports.reportedAt", { date: date(report.created_at) })}
            </Typography>
          </Box>
          <FormControl size="small" sx={{ minWidth: 180 }} disabled={isLoading}>
            <InputLabel id={`report-status-${report.order_id}`}>{t("customer.bookingReports.status")}</InputLabel>
            <Select
              labelId={`report-status-${report.order_id}`}
              label={t("customer.bookingReports.status")}
              value={report.status}
              onChange={(event) => void updateStatus(event.target.value as Status)}
            >
              {(["open", "in_review", "resolved"] as const).map((status) => (
                <MenuItem key={status} value={status}>
                  {t(`customer.bookingReports.statuses.${status}`)}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
        {updateError && <Alert severity="error">{t("customer.bookingReports.updateError")}</Alert>}
        <Typography sx={{ overflowWrap: "anywhere" }}>
          {t("customer.bookingReports.booking", {
            date: date(report.booked_at),
            till: report.till_name,
            amount: formatCurrency(report.total_price),
          })}
        </Typography>
        <Typography sx={{ overflowWrap: "anywhere" }}>
          {t("customer.bookingReports.articles")}: {report.articles.join(", ") || "–"}
        </Typography>
        {report.note && (
          <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {t("customer.bookingReports.note")}: {report.note}
          </Typography>
        )}
        <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">
          <Link component={RouterLink} to={CustomerRoutes.detail(report.customer_account_id, nodeId)}>
            {t("customer.bookingReports.customer", { id: report.customer_account_id })}
          </Link>
          {canViewOrders && (
            <Link component={RouterLink} to={OrderRoutes.detail(report.order_id, nodeId)}>
              {t("customer.bookingReports.order", { id: report.order_id })}
            </Link>
          )}
        </Stack>
      </Stack>
    </Paper>
  );
};

export const BookingReports = withPrivilegeGuard(CustomerRoutes.privilege, () => {
  const { t } = useTranslation();
  const { currentNode } = useCurrentNode();
  const canViewOrders = useCurrentUserHasPrivilege(OrderRoutes.privilege);
  const {
    currentData: data,
    isFetching,
    isError,
    refetch,
  } = useListBookingReportsQuery({ nodeId: currentNode.id }, { refetchOnMountOrArgChange: true });
  const order: Record<Status, number> = { open: 0, in_review: 1, resolved: 2 };
  const reports = [...(data ?? [])].sort((a, b) => order[a.status] - order[b.status]);

  return (
    <Stack spacing={2}>
      <Stack direction="row" flexWrap="wrap" alignItems="center" justifyContent="space-between" gap={1}>
        <Typography variant="h5">{t("customer.bookingReports.title")}</Typography>
        <Button onClick={() => refetch()} disabled={isFetching}>
          {t("refresh")}
        </Button>
      </Stack>
      {isFetching && !data ? (
        <Skeleton variant="rounded" height={160} />
      ) : isError ? (
        <Alert severity="error">{t("customer.bookingReports.loadError")}</Alert>
      ) : reports.length === 0 ? (
        <Alert severity="info">{t("customer.bookingReports.empty")}</Alert>
      ) : (
        reports.map((report) => (
          <ReportCard key={report.order_id} report={report} nodeId={currentNode.id} canViewOrders={canViewOrders} />
        ))
      )}
    </Stack>
  );
});
