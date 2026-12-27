import { Paper } from "@mui/material";
import * as React from "react";
import { createCurrencyFormatter } from "@stustapay/framework";
import { useTranslation } from "react-i18next";
import QRCode from "react-qr-code";
import styles from "./BonDisplay.module.css";

type BonConfig = {
  title: string;
  issuer: string;
  address: string;
  ust_id: string;
};

type TaxRateAggregation = {
  tax_name: string;
  tax_rate: number;
  total_price: number;
  total_tax: number;
  total_no_tax: number;
};

type LineItem = {
  item_id: number;
  total_tax: number;
  quantity: number;
  product: { name: string }; // product
  product_price: number;
  tax_name: string;
  tax_rate: number;
  total_price: number;
};

type OrderWithTse = {
  id: number;
  uuid: string;

  total_price: number;
  total_tax: number;
  total_no_tax: number;
  cancels_order?: number | null;

  booked_at: string;
  payment_method: string;
  order_type: string;

  cashier_id?: number | null;
  till_id?: number | null;

  line_items: LineItem[];

  signature_status: string;
  result_message?: string | null;
  transaction_process_type?: string | null;
  transaction_process_data?: string | null;
  tse_transaction?: string | null;
  tse_signaturenr?: string | null;
  tse_start?: string | null;
  tse_end?: string | null;
  tse_hashalgo?: string | null;
  tse_time_format?: string | null;
  tse_signature?: string | null;
  tse_public_key?: string | null;
  tse_serial?: string | null;
  fiscal_client_serial?: string | null;
  node_id: number;
  tse_qr_code_text: string | null;
};

export interface IBon {
  order: OrderWithTse;

  tax_rate_aggregations: TaxRateAggregation[];

  config: BonConfig;
  currency_identifier: string;
}

export interface BonProps {
  bon: IBon;
  bannerImageUrl?: string | null;
}

const SignatureDetails: React.FC<{ order: OrderWithTse }> = ({ order }) => {
  const { t } = useTranslation("common");
  const signed = order.signature_status === "done";
  const pending = order.signature_status === "new" || order.signature_status === "pending";
  const unavailable = order.signature_status === "failure" && order.result_message?.startsWith("TSE unavailable:");
  const fields = [
    [t("cashier"), order.cashier_id],
    [t("tillSerialNumber"), order.fiscal_client_serial ?? order.till_id],
    ...(signed
      ? [
          [t("tseSerialNumber"), order.tse_serial],
          [t("transactionId"), order.tse_transaction],
          [t("tseSignatureCounter"), order.tse_signaturenr],
          [t("tseSignature"), order.tse_signature],
          [t("tseStartTime"), order.tse_start],
          [t("tseEndTime"), order.tse_end],
          [t("tsePublicKey"), order.tse_public_key],
          [t("tseHashAlgo"), order.tse_hashalgo],
          [t("tseTimeFormat"), order.tse_time_format],
        ]
      : []),
  ].filter(([, value]) => value != null && value !== "");

  return (
    <>
      {!signed && (
        <div className={styles.row} role="status">
          <span>{t("tse")}</span>
          <span>
            {pending ? t("tsePending") : t("tseFailed")}
            {unavailable && <strong> · {t("tseUnavailable")}</strong>}
          </span>
        </div>
      )}
      {signed && order.tse_qr_code_text && (
        <div className={styles.qr}>
          <QRCode title={t("tseQrCode")} size={224} value={order.tse_qr_code_text} />
        </div>
      )}
      {fields.length > 0 && (
        <details className={styles.details}>
          <summary>{t("tseDetails")}</summary>
          <dl>
            {fields.map(([label, value]) => (
              <React.Fragment key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </React.Fragment>
            ))}
          </dl>
        </details>
      )}
    </>
  );
};

const TaxRateTable: React.FC<{ bon: IBon }> = ({ bon }) => {
  const { t } = useTranslation("common");
  const formatCurrency = createCurrencyFormatter(bon.currency_identifier);

  return (
    <table className={styles.taxes}>
      <thead>
        <tr>
          <th>{t("taxRatePercent")}</th>
          <th>{t("withTax")}</th>
          <th>{t("withoutTax")}</th>
          <th>{t("totalTax")}</th>
        </tr>
      </thead>
      <tbody>
        {bon.tax_rate_aggregations.map((rate) => (
          <tr key={rate.tax_name}>
            <td>
              {rate.tax_name} {(rate.tax_rate * 100).toFixed(0)}%
            </td>
            <td>{formatCurrency(rate.total_price)}</td>
            <td>{formatCurrency(rate.total_no_tax)}</td>
            <td>{formatCurrency(rate.total_tax)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{t("total")}</th>
          <td>{formatCurrency(bon.order.total_price)}</td>
          <td>{formatCurrency(bon.order.total_no_tax)}</td>
          <td>{formatCurrency(bon.order.total_tax)}</td>
        </tr>
      </tfoot>
    </table>
  );
};

export const BonDisplay: React.FC<BonProps> = ({ bon, bannerImageUrl }) => {
  const { t } = useTranslation("common");
  const { order, config } = bon;
  const formatCurrency = createCurrencyFormatter(bon.currency_identifier);
  const banner = bannerImageUrl?.trim();
  const paymentMethods: Record<string, string> = {
    cash: t("paymentCash"),
    tag: t("paymentTag"),
    sumup: "SumUp",
    sumup_online: "SumUp Online",
  };

  return (
    <Paper
      component="article"
      variant="outlined"
      className={styles.receipt}
      sx={(theme) => ({ "--line": theme.palette.divider, "--muted": theme.palette.text.secondary })}
    >
      {banner && <img className={styles.banner} src={banner} alt="" referrerPolicy="no-referrer" />}
      <header className={styles.header}>
        {!banner && <img src="/favicon.png" alt="TeamFestlichPay" width={40} height={40} />}
        <div>
          <strong>{config.issuer}</strong>
          <div className={styles.address}>{config.address}</div>
          {config.ust_id && <div>{t("taxId", { id: config.ust_id })}</div>}
        </div>
      </header>
      <div className={styles.invoice}>
        <h2>{t("bonHeader", { orderId: order.id.toString().padStart(10, "0") })}</h2>
        <time dateTime={order.booked_at}>{new Date(order.booked_at).toLocaleDateString()}</time>
      </div>
      <ul className={styles.items}>
        {order.line_items.map((item) => (
          <li key={item.item_id} className={styles.row}>
            <div>
              <strong>{item.product.name}</strong>
              <div className={styles.unit}>
                {item.quantity} × {formatCurrency(item.product_price)} · {item.tax_name}
              </div>
            </div>
            <strong>{formatCurrency(item.total_price)}</strong>
          </li>
        ))}
      </ul>
      <div className={styles.total}>
        <span>{t("bonTotal")}</span>
        <span>{formatCurrency(order.total_price)}</span>
      </div>
      <div className={styles.row}>
        <span>{t("paymentMethod")}</span>
        <span>{paymentMethods[order.payment_method] ?? order.payment_method}</span>
      </div>
      <TaxRateTable bon={bon} />
      <SignatureDetails key={order.uuid} order={order} />
    </Paper>
  );
};
