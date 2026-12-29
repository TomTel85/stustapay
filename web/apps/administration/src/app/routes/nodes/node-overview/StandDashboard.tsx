import {
  NodeSeenByUser,
  ProductStats,
  StatInterval,
  useGetDashboardOverviewQuery,
  useGetProductStatsQuery,
} from "@/api";
import { useCurrencyFormatter, useCurrentEventSettings } from "@/hooks";
import { selectStatsPollingInterval, useAppSelector } from "@/store";
import { ProductRoutes, TerminalRoutes, TillRoutes } from "@/app/routes";
import { StandOperations } from "./StandOperations";
import {
  ChevronRight,
  Refresh,
  PointOfSaleOutlined,
  PhoneAndroidOutlined,
  ReceiptLongOutlined,
  LocalOfferOutlined,
  BarChartOutlined,
} from "@mui/icons-material";
import { Box, Button, IconButton, Skeleton, Stack, Typography, useTheme } from "@mui/material";
import { ResponsiveBar } from "@nivo/bar";
import { DateTime } from "luxon";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { StatsQueryState } from "../stats/StatsQueryState";
import { statsQueryOptions } from "../stats/queryOptions";
import { eventTimeZone, useBusinessDay } from "../stats/useBusinessDay";

const QuickActions: React.FC<{ node: NodeSeenByUser }> = ({ node }) => {
  const { t } = useTranslation();
  const actions = [
    { label: "tills", to: TillRoutes.list(node.id), icon: PointOfSaleOutlined, object: TillRoutes.objectType },
    {
      label: "terminal.terminals",
      to: TerminalRoutes.list(node.id),
      icon: PhoneAndroidOutlined,
      object: TerminalRoutes.objectType,
    },
    { label: "orders", to: `/node/${node.id}/stats#orders`, icon: ReceiptLongOutlined },
    { label: "products", to: ProductRoutes.list(node.id), icon: LocalOfferOutlined, object: ProductRoutes.objectType },
    { label: "nodes.statistics", to: `/node/${node.id}/stats`, icon: BarChartOutlined },
  ];
  return (
    <Stack component="nav" aria-label={t("nodes.shortcuts")} direction="row" useFlexGap flexWrap="wrap" spacing={1}>
      {actions
        .filter(({ object }) => !object || !node.computed_forbidden_objects_at_node.includes(object))
        .map(({ to, label, icon: Icon }) => (
          <Button
            key={to}
            component={Link}
            to={to}
            variant="outlined"
            startIcon={<Icon />}
            sx={{
              color: "text.primary",
              minHeight: 44,
              px: { xs: 0.5, sm: 1.5 },
              py: { xs: 0.625, sm: 1 },
              flex: { xs: "1 1 28%", sm: "0 1 auto" },
              flexDirection: { xs: "column", sm: "row" },
              whiteSpace: "normal",
              overflowWrap: "anywhere",
              "& .MuiButton-startIcon": { color: "primary.main", m: { xs: 0, sm: "0 8px 0 0" } },
            }}
          >
            {t(label)}
          </Button>
        ))}
    </Stack>
  );
};

const Metrics: React.FC<{ nodeId: number; items: [string, string, string][] }> = ({ nodeId, items }) => (
  <Box
    sx={{
      display: "grid",
      gridTemplateColumns: { xs: "1fr 1fr", sm: `repeat(${items.length}, minmax(0,1fr))` },
      borderBlock: "1px solid",
      borderColor: "divider",
    }}
  >
    {items.map(([label, value, section], index) => (
      <Box
        key={label}
        component={Link}
        to={`/node/${nodeId}/stats#${section}`}
        sx={{
          gridColumn: index === 0 && items.length === 3 ? { xs: "1 / -1", sm: "auto" } : "auto",
          overflowWrap: "anywhere",
          textDecoration: "none",
          color: "text.primary",
          py: 1.5,
          px: { xs: 0.5, sm: 1.5 },
          "&:hover, &:focus-visible": { bgcolor: "action.hover", "& .MuiTypography-h5": { color: "primary.main" } },
        }}
      >
        <Typography variant="body2" color="text.secondary" sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          {label}
          <ChevronRight color="primary" fontSize="small" />
        </Typography>
        <Typography variant="h5" component="p" sx={{ mt: 0.5, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
          {value}
        </Typography>
      </Box>
    ))}
  </Box>
);

const HourlyRevenue: React.FC<{ intervals: StatInterval[] }> = ({ intervals }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const formatCurrency = useCurrencyFormatter();
  const data = React.useMemo(() => {
    // The API omits hours without bookings. Preserve gaps, including through clock changes.
    const amounts = new Map(intervals.map((interval) => [Date.parse(interval.from_time), interval.revenue]));
    const start = Math.min(...amounts.keys());
    const end = Math.max(...amounts.keys());
    return Array.from({ length: 1 + (end - start) / 3600000 }, (_, index) => {
      const hour = start + index * 3600000;
      return { hour: String(hour), revenue: amounts.get(hour) ?? 0 };
    });
  }, [intervals]);
  const time = (hour: string | number) => DateTime.fromMillis(Number(hour), { zone: eventTimeZone }).toFormat("HH:mm");
  const title = t("nodes.hourlyRevenue");
  return (
    <Box component="section" sx={{ minWidth: 0 }}>
      <Typography component="h2" variant="h6">
        {title}
      </Typography>
      <Box sx={{ height: 244 }}>
        <ResponsiveBar
          data={data}
          indexBy="hour"
          keys={["revenue"]}
          colors={[theme.palette.primary.main]}
          margin={{ top: 18, right: 16, bottom: 30, left: 80 }}
          padding={Math.max(0.24, 1 - data.length / 9)}
          borderRadius={3}
          animate={false}
          enableLabel={false}
          gridYValues={4}
          axisLeft={{ tickSize: 0, tickPadding: 8, tickValues: 4, format: (value) => formatCurrency(Number(value)) }}
          axisBottom={{
            tickSize: 0,
            tickPadding: 8,
            format: time,
            tickValues: data.filter((_, i) => i % Math.ceil(data.length / 5) === 0).map((row) => row.hour),
          }}
          theme={{
            axis: { ticks: { text: { fill: theme.palette.text.secondary, fontSize: 12 } } },
            grid: { line: { stroke: theme.palette.divider } },
          }}
          isFocusable
          ariaLabel={title}
          barAriaLabel={({ indexValue, value }) => `${time(indexValue)} · ${formatCurrency(value)}`}
          tooltip={({ indexValue, value }) => (
            <Box sx={{ p: 1, bgcolor: "background.paper", border: 1, borderColor: "divider", borderRadius: 1 }}>
              {time(indexValue)} · {formatCurrency(value)}
            </Box>
          )}
        />
      </Box>
    </Box>
  );
};

const Sales: React.FC<{ data: ProductStats; node: NodeSeenByUser }> = ({ data, node }) => {
  const { t, i18n } = useTranslation();
  const formatCurrency = useCurrencyFormatter();
  const linkProducts = !node.computed_forbidden_objects_at_node.includes("product");
  const products = data.product_overall_stats;
  const deposits = data.deposit_overall_stats.reduce((sum, item) => sum + item.revenue, 0);
  const revenue = products.reduce((sum, item) => sum + item.revenue, deposits);
  const quantity = products.reduce((sum, item) => sum + item.count, 0);
  const bestsellers = products
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  return (
    <Stack spacing={3}>
      <Metrics
        nodeId={node.id}
        items={[
          [t("overview.totalRevenue"), formatCurrency(revenue), "revenue"],
          [t("nodes.soldItems"), quantity.toLocaleString(i18n.language), "products"],
          [t("nodes.depositRevenue"), formatCurrency(deposits), "deposits"],
        ]}
      />
      {!data.hourly_intervals.length ? (
        <Typography color="text.secondary">{t("nodes.noSales")}</Typography>
      ) : (
        <Box
          sx={{
            display: "grid",
            gap: 3,
            gridTemplateColumns: bestsellers.length ? { lg: "minmax(0, 3fr) minmax(0, 2fr)" } : undefined,
          }}
        >
          <HourlyRevenue intervals={data.hourly_intervals} />
          {bestsellers.length > 0 && (
            <Box component="section">
              <Typography component="h2" variant="h6">
                {t("overview.mostSoldProducts")}
              </Typography>
              <Stack component="ol" spacing={1.5} sx={{ p: 0, mb: 0, listStyle: "none" }}>
                {bestsellers.map((item) => (
                  <Box component="li" key={item.product_id}>
                    <Box
                      {...(linkProducts ? { component: Link, to: ProductRoutes.detail(item.product_id, node.id) } : {})}
                      sx={{
                        display: "block",
                        textDecoration: "none",
                        color: "text.primary",
                        "&[href]:hover, &[href]:focus-visible": { color: "primary.main", bgcolor: "action.hover" },
                      }}
                    >
                      <Stack direction="row" spacing={2} justifyContent="space-between">
                        <Typography sx={{ overflowWrap: "anywhere", display: "flex", gap: 0.5, alignItems: "center" }}>
                          {item.product_name}
                          {linkProducts && <ChevronRight fontSize="small" color="primary" />}
                        </Typography>
                        <Typography sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
                          {item.count.toLocaleString(i18n.language)}
                        </Typography>
                      </Stack>
                      <Box sx={{ mt: 0.5, height: 5, bgcolor: "action.hover", borderRadius: 1 }}>
                        <Box
                          sx={{
                            height: "100%",
                            width: `${(item.count / bestsellers[0].count) * 100}%`,
                            bgcolor: "primary.main",
                            borderRadius: "inherit",
                          }}
                        />
                      </Box>
                    </Box>
                  </Box>
                ))}
              </Stack>
            </Box>
          )}
        </Box>
      )}
    </Stack>
  );
};

export const StandDashboard: React.FC<{ node: NodeSeenByUser }> = ({ node }) => {
  const nodeId = node.id;
  const { t, i18n } = useTranslation();
  const formatCurrency = useCurrencyFormatter();
  const { eventSettings } = useCurrentEventSettings();
  const { currentBusinessDayStart: start, businessDayStartForDate } = useBusinessDay(eventSettings.daily_end_time);
  const args = {
    nodeId,
    fromTimestamp: start.toISO(),
    toTimestamp: businessDayStartForDate(start.plus({ days: 1 }))
      .minus({ milliseconds: 1 })
      .toISO(),
  };
  const options = { ...statsQueryOptions(useAppSelector(selectStatsPollingInterval)), refetchOnMountOrArgChange: true };
  // Product breakdowns require a fully configured event calendar.
  const hasCalendar =
    eventSettings.start_date != null && eventSettings.end_date != null && eventSettings.daily_end_time != null;
  const products = useGetProductStatsQuery(args, { ...options, skip: !hasCalendar });
  const overview = useGetDashboardOverviewQuery(args, { ...options, skip: hasCalendar });
  const query = hasCalendar ? products : overview;
  const data = query.currentData;
  return (
    <Stack spacing={2}>
      <QuickActions node={node} />
      <StandOperations node={node} />
      <Stack direction="row" sx={{ flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
        <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 600 }}>
          {t("nodes.salesSince", { start: start.setLocale(i18n.language).toLocaleString(DateTime.DATETIME_SHORT) })}
        </Typography>
        <IconButton
          onClick={() => query.refetch()}
          disabled={query.isFetching}
          aria-label={t("refresh")}
          title={t("refresh")}
        >
          <Refresh />
        </IconButton>
      </Stack>
      <StatsQueryState query={query}>
        {!data ? (
          <Skeleton variant="rounded" height={120} />
        ) : "product_overall_stats" in data ? (
          <Sales data={data} node={node} />
        ) : (
          <Metrics
            nodeId={nodeId}
            items={[
              [t("overview.totalRevenue"), formatCurrency(data.total_revenue), "revenue"],
              [t("nodes.guests"), data.guests_with_orders.toLocaleString(i18n.language), "revenue"],
            ]}
          />
        )}
      </StatsQueryState>
    </Stack>
  );
};
