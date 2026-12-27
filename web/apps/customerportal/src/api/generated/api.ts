import { emptySplitApi as api } from "./emptyApi";
export const addTagTypes = ["auth", "mobile", "notifications", "base", "shared-topup", "sumup"] as const;
const injectedRtkApi = api
  .enhanceEndpoints({
    addTagTypes,
  })
  .injectEndpoints({
    endpoints: (build) => ({
      login: build.mutation<LoginApiResponse, LoginApiArg>({
        query: (queryArg) => ({ url: `/auth/login`, method: "POST", body: queryArg.loginPayload }),
        invalidatesTags: ["auth"],
      }),
      logout: build.mutation<LogoutApiResponse, LogoutApiArg>({
        query: () => ({ url: `/auth/logout`, method: "POST" }),
        invalidatesTags: ["auth"],
      }),
      createMobileCheckout: build.mutation<CreateMobileCheckoutApiResponse, CreateMobileCheckoutApiArg>({
        query: (queryArg) => ({ url: `/mobile/checkout`, method: "POST", body: queryArg.mobileCheckoutPayload }),
        invalidatesTags: ["mobile"],
      }),
      resumeMobileCheckout: build.mutation<ResumeMobileCheckoutApiResponse, ResumeMobileCheckoutApiArg>({
        query: (queryArg) => ({ url: `/mobile/checkout/${queryArg.orderUuid}/resume`, method: "POST" }),
        invalidatesTags: ["mobile"],
      }),
      registerDevice: build.mutation<RegisterDeviceApiResponse, RegisterDeviceApiArg>({
        query: (queryArg) => ({ url: `/notifications/device`, method: "PUT", body: queryArg.deviceRegistration }),
        invalidatesTags: ["notifications"],
      }),
      deleteDevice: build.mutation<DeleteDeviceApiResponse, DeleteDeviceApiArg>({
        query: () => ({ url: `/notifications/device`, method: "DELETE" }),
        invalidatesTags: ["notifications"],
      }),
      resolveNotification: build.query<ResolveNotificationApiResponse, ResolveNotificationApiArg>({
        query: (queryArg) => ({ url: `/notifications/${queryArg.notificationId}` }),
        providesTags: ["notifications"],
      }),
      getCustomer: build.query<GetCustomerApiResponse, GetCustomerApiArg>({
        query: () => ({ url: `/customer` }),
        providesTags: ["base"],
      }),
      getOrders: build.query<GetOrdersApiResponse, GetOrdersApiArg>({
        query: () => ({ url: `/orders_with_bon` }),
        providesTags: ["base"],
      }),
      reportBooking: build.mutation<ReportBookingApiResponse, ReportBookingApiArg>({
        query: (queryArg) => ({
          url: `/orders/${queryArg.orderUuid}/report`,
          method: "POST",
          body: queryArg.newBookingReport,
        }),
        invalidatesTags: ["base"],
      }),
      updateCustomerInfo: build.mutation<UpdateCustomerInfoApiResponse, UpdateCustomerInfoApiArg>({
        query: (queryArg) => ({ url: `/customer_info`, method: "POST", body: queryArg.customerBank }),
        invalidatesTags: ["base"],
      }),
      updateCustomerInfoDonateAll: build.mutation<
        UpdateCustomerInfoDonateAllApiResponse,
        UpdateCustomerInfoDonateAllApiArg
      >({
        query: () => ({ url: `/customer_all_donation`, method: "POST" }),
        invalidatesTags: ["base"],
      }),
      payoutInfo: build.query<PayoutInfoApiResponse, PayoutInfoApiArg>({
        query: () => ({ url: `/payout_info` }),
        providesTags: ["base"],
      }),
      getPayoutTransactions: build.query<GetPayoutTransactionsApiResponse, GetPayoutTransactionsApiArg>({
        query: () => ({ url: `/get_payout_transactions` }),
        providesTags: ["base"],
      }),
      getCustomerConfig: build.query<GetCustomerConfigApiResponse, GetCustomerConfigApiArg>({
        query: (queryArg) => ({
          url: `/config`,
          params: {
            base_url: queryArg.baseUrl,
          },
        }),
        providesTags: ["base"],
      }),
      getBon: build.query<GetBonApiResponse, GetBonApiArg>({
        query: (queryArg) => ({ url: `/bon/${queryArg.orderUuid}` }),
        providesTags: ["base"],
      }),
      getBanner: build.query<GetBannerApiResponse, GetBannerApiArg>({
        query: (queryArg) => ({ url: `/banner/${queryArg.nodeId}` }),
        providesTags: ["base"],
      }),
      listSharedTopupLinks: build.query<ListSharedTopupLinksApiResponse, ListSharedTopupLinksApiArg>({
        query: () => ({ url: `/shared-topup/links` }),
        providesTags: ["shared-topup"],
      }),
      createSharedTopupLink: build.mutation<CreateSharedTopupLinkApiResponse, CreateSharedTopupLinkApiArg>({
        query: (queryArg) => ({
          url: `/shared-topup/links`,
          method: "POST",
          body: queryArg.createSharedTopupLinkPayload,
        }),
        invalidatesTags: ["shared-topup"],
      }),
      revokeSharedTopupLink: build.mutation<RevokeSharedTopupLinkApiResponse, RevokeSharedTopupLinkApiArg>({
        query: (queryArg) => ({ url: `/shared-topup/links/${queryArg.linkId}`, method: "DELETE" }),
        invalidatesTags: ["shared-topup"],
      }),
      listSharedTopupContributions: build.query<
        ListSharedTopupContributionsApiResponse,
        ListSharedTopupContributionsApiArg
      >({
        query: () => ({ url: `/shared-topup/contributions` }),
        providesTags: ["shared-topup"],
      }),
      getSharedTopupPublicInfo: build.query<GetSharedTopupPublicInfoApiResponse, GetSharedTopupPublicInfoApiArg>({
        query: (queryArg) => ({ url: `/shared-topup/${queryArg.sharedTopupToken}` }),
        providesTags: ["shared-topup"],
      }),
      createSharedTopupCheckout: build.mutation<CreateSharedTopupCheckoutApiResponse, CreateSharedTopupCheckoutApiArg>({
        query: (queryArg) => ({
          url: `/shared-topup/${queryArg.sharedTopupToken}/create-checkout`,
          method: "POST",
          body: queryArg.createSharedTopupCheckoutPayload,
        }),
        invalidatesTags: ["shared-topup"],
      }),
      checkSharedTopupCheckout: build.mutation<CheckSharedTopupCheckoutApiResponse, CheckSharedTopupCheckoutApiArg>({
        query: (queryArg) => ({
          url: `/shared-topup/${queryArg.sharedTopupToken}/check-checkout`,
          method: "POST",
          body: queryArg.checkSharedTopupCheckoutPayload,
        }),
        invalidatesTags: ["shared-topup"],
      }),
      createCheckout: build.mutation<CreateCheckoutApiResponse, CreateCheckoutApiArg>({
        query: (queryArg) => ({ url: `/sumup/create-checkout`, method: "POST", body: queryArg.createCheckoutPayload }),
        invalidatesTags: ["sumup"],
      }),
      checkCheckout: build.mutation<CheckCheckoutApiResponse, CheckCheckoutApiArg>({
        query: (queryArg) => ({ url: `/sumup/check-checkout`, method: "POST", body: queryArg.checkCheckoutPayload }),
        invalidatesTags: ["sumup"],
      }),
    }),
    overrideExisting: false,
  });
export { injectedRtkApi as api };
export type LoginApiResponse = /** status 200 Successful Response */ LoginResponseRead;
export type LoginApiArg = {
  loginPayload: LoginPayload;
};
export type LogoutApiResponse = unknown;
export type LogoutApiArg = void;
export type CreateMobileCheckoutApiResponse = /** status 200 Successful Response */ MobileCheckoutResponse;
export type CreateMobileCheckoutApiArg = {
  mobileCheckoutPayload: MobileCheckoutPayload;
};
export type ResumeMobileCheckoutApiResponse = /** status 200 Successful Response */ MobileCheckoutResponse;
export type ResumeMobileCheckoutApiArg = {
  orderUuid: string;
};
export type RegisterDeviceApiResponse = unknown;
export type RegisterDeviceApiArg = {
  deviceRegistration: DeviceRegistration;
};
export type DeleteDeviceApiResponse = unknown;
export type DeleteDeviceApiArg = void;
export type ResolveNotificationApiResponse = /** status 200 Successful Response */ NotificationOrder;
export type ResolveNotificationApiArg = {
  notificationId: string;
};
export type GetCustomerApiResponse = /** status 200 Successful Response */ CustomerRead;
export type GetCustomerApiArg = void;
export type GetOrdersApiResponse = /** status 200 Successful Response */ OrderWithBonRead[];
export type GetOrdersApiArg = void;
export type ReportBookingApiResponse = /** status 200 Successful Response */ BookingReportSummary;
export type ReportBookingApiArg = {
  orderUuid: string;
  newBookingReport: NewBookingReport;
};
export type UpdateCustomerInfoApiResponse = unknown;
export type UpdateCustomerInfoApiArg = {
  customerBank: CustomerBank;
};
export type UpdateCustomerInfoDonateAllApiResponse = unknown;
export type UpdateCustomerInfoDonateAllApiArg = void;
export type PayoutInfoApiResponse = /** status 200 Successful Response */ PayoutInfo;
export type PayoutInfoApiArg = void;
export type GetPayoutTransactionsApiResponse = /** status 200 Successful Response */ PayoutTransaction[];
export type GetPayoutTransactionsApiArg = void;
export type GetCustomerConfigApiResponse = /** status 200 Successful Response */ CustomerPortalApiConfig;
export type GetCustomerConfigApiArg = {
  baseUrl: string;
};
export type GetBonApiResponse = /** status 200 Successful Response */ BonJsonRead;
export type GetBonApiArg = {
  orderUuid: string;
};
export type GetBannerApiResponse = /** status 200 Successful Response */ any;
export type GetBannerApiArg = {
  nodeId: number;
};
export type ListSharedTopupLinksApiResponse = /** status 200 Successful Response */ SharedTopupLink[];
export type ListSharedTopupLinksApiArg = void;
export type CreateSharedTopupLinkApiResponse = /** status 200 Successful Response */ SharedTopupLink;
export type CreateSharedTopupLinkApiArg = {
  createSharedTopupLinkPayload: CreateSharedTopupLinkPayload;
};
export type RevokeSharedTopupLinkApiResponse = unknown;
export type RevokeSharedTopupLinkApiArg = {
  linkId: number;
};
export type ListSharedTopupContributionsApiResponse = /** status 200 Successful Response */ SharedTopupContribution[];
export type ListSharedTopupContributionsApiArg = void;
export type GetSharedTopupPublicInfoApiResponse = /** status 200 Successful Response */ SharedTopupPublicInfo;
export type GetSharedTopupPublicInfoApiArg = {
  sharedTopupToken: string;
};
export type CreateSharedTopupCheckoutApiResponse =
  /** status 200 Successful Response */ CreateSharedTopupCheckoutResponse;
export type CreateSharedTopupCheckoutApiArg = {
  sharedTopupToken: string;
  createSharedTopupCheckoutPayload: CreateSharedTopupCheckoutPayload;
};
export type CheckSharedTopupCheckoutApiResponse =
  /** status 200 Successful Response */ CheckSharedTopupCheckoutResponse;
export type CheckSharedTopupCheckoutApiArg = {
  sharedTopupToken: string;
  checkSharedTopupCheckoutPayload: CheckSharedTopupCheckoutPayload;
};
export type CreateCheckoutApiResponse = /** status 200 Successful Response */ CreateCheckoutResponse;
export type CreateCheckoutApiArg = {
  createCheckoutPayload: CreateCheckoutPayload;
};
export type CheckCheckoutApiResponse = /** status 200 Successful Response */ CheckCheckoutResponse;
export type CheckCheckoutApiArg = {
  checkCheckoutPayload: CheckCheckoutPayload;
};
export type AccountType =
  | "private"
  | "sale_exit"
  | "cash_entry"
  | "cash_exit"
  | "cash_topup_source"
  | "cash_imbalance"
  | "cash_vault"
  | "sumup_entry"
  | "sumup_online_entry"
  | "transport"
  | "cashier"
  | "voucher_create"
  | "donation_exit"
  | "sepa_exit"
  | "cash_register";
export type ProductRestriction = "under_16" | "under_18";
export type UserTagHistoryEntry = {
  user_tag_id: number;
  user_tag_pin: string;
  user_tag_uid: number | null;
  account_id: number;
  comment?: string | null;
  mapping_was_valid_until: string;
};
export type UserTagHistoryEntryRead = {
  user_tag_id: number;
  user_tag_pin: string;
  user_tag_uid: number | null;
  account_id: number;
  comment?: string | null;
  mapping_was_valid_until: string;
  user_tag_uid_hex: string | null;
};
export type Payout = {
  id: number;
  customer_account_id: number;
  iban: string | null;
  account_name: string | null;
  email: string | null;
  user_tag_id: number;
  user_tag_uid: number;
  amount: number;
  donation: number;
  payout_run_id: number;
};
export type PayoutRead = {
  id: number;
  customer_account_id: number;
  iban: string | null;
  account_name: string | null;
  email: string | null;
  user_tag_id: number;
  user_tag_uid: number;
  amount: number;
  donation: number;
  payout_run_id: number;
  user_tag_uid_hex: string | null;
};
export type Customer = {
  node_id: number;
  id: number;
  type: AccountType;
  name: string | null;
  comment: string | null;
  balance: number;
  vouchers: number;
  user_tag_id: number | null;
  user_tag_uid: number | null;
  user_tag_comment?: string | null;
  restriction: ProductRestriction | null;
  is_vip?: boolean;
  vip_max_balance?: number | null;
  tag_history: UserTagHistoryEntry[];
  iban: string | null;
  account_name: string | null;
  email: string | null;
  donation: number | null;
  payout_export: boolean | null;
  user_tag_pin: string | null;
  donate_all: boolean;
  has_entered_info: boolean;
  payout: Payout | null;
};
export type CustomerRead = {
  node_id: number;
  id: number;
  type: AccountType;
  name: string | null;
  comment: string | null;
  balance: number;
  vouchers: number;
  user_tag_id: number | null;
  user_tag_uid: number | null;
  user_tag_comment?: string | null;
  restriction: ProductRestriction | null;
  is_vip?: boolean;
  vip_max_balance?: number | null;
  tag_history: UserTagHistoryEntryRead[];
  iban: string | null;
  account_name: string | null;
  email: string | null;
  donation: number | null;
  payout_export: boolean | null;
  user_tag_pin: string | null;
  donate_all: boolean;
  has_entered_info: boolean;
  payout: PayoutRead | null;
  user_tag_uid_hex: string | null;
};
export type LoginResponse = {
  customer: Customer;
  access_token: string;
  grant_type?: string;
};
export type LoginResponseRead = {
  customer: CustomerRead;
  access_token: string;
  grant_type?: string;
};
export type ValidationError = {
  loc: (string | number)[];
  msg: string;
  type: string;
  input?: any;
  ctx?: object;
};
export type HttpValidationError = {
  detail?: ValidationError[];
};
export type LoginPayload = {
  username: string;
  pin: string;
  node_id: number;
};
export type SumUpCheckoutStatus = "PENDING" | "FAILED" | "PAID";
export type MobileCheckoutResponse = {
  url: string;
  order_uuid: string;
  amount: number;
  status: SumUpCheckoutStatus;
};
export type MobileCheckoutPayload = {
  amount: number;
};
export type DeviceRegistration = {
  push_token: string;
  enabled: boolean;
  low_balance_cents?: number | null;
};
export type NotificationOrder = {
  order_uuid: string;
};
export type PaymentMethod = "cash" | "sumup" | "tag" | "sumup_online";
export type OrderType =
  | "sale"
  | "cancel_sale"
  | "top_up"
  | "pay_out"
  | "ticket"
  | "money_transfer"
  | "money_transfer_imbalance"
  | "cashier_shift_start"
  | "cashier_shift_end";
export type ProductType = "discount" | "topup" | "payout" | "money_transfer" | "imbalance" | "user_defined" | "ticket";
export type Product = {
  name: string;
  price: number | null;
  fixed_price: boolean;
  price_in_vouchers?: number | null;
  tax_rate_id: number;
  restrictions: ProductRestriction[];
  is_locked: boolean;
  is_returnable: boolean;
  is_donation?: boolean;
  target_account_id?: number | null;
  node_id: number;
  id: number;
  tax_name: string;
  tax_rate: number;
  has_bookings?: boolean;
  type: ProductType;
  price_per_voucher?: number | null;
};
export type LineItem = {
  quantity: number;
  product: Product;
  product_price: number;
  tax_rate_id: number;
  tax_name: string;
  tax_rate: number;
  item_id: number;
  total_tax: number;
};
export type LineItemRead = {
  quantity: number;
  product: Product;
  product_price: number;
  tax_rate_id: number;
  tax_name: string;
  tax_rate: number;
  item_id: number;
  total_tax: number;
  total_price: number;
};
export type BookingReportSummary = {
  reason: "wrong_amount" | "duplicate" | "missing_item" | "missing_deposit" | "other";
  status: "open" | "in_review" | "resolved";
};
export type OrderWithBon = {
  id: number;
  uuid: string;
  total_price: number;
  total_tax: number;
  total_no_tax: number;
  cancels_order: number | null;
  booked_at: string;
  payment_method: PaymentMethod;
  order_type: OrderType;
  cashier_id: number | null;
  till_id: number | null;
  cash_register_id: number | null;
  customer_account_id: number | null;
  customer_tag_uid: number | null;
  customer_tag_id: number | null;
  shared_topup_contributor_name?: string | null;
  line_items: LineItem[];
  bon_generated: boolean | null;
  booking_report?: BookingReportSummary | null;
};
export type OrderWithBonRead = {
  id: number;
  uuid: string;
  total_price: number;
  total_tax: number;
  total_no_tax: number;
  cancels_order: number | null;
  booked_at: string;
  payment_method: PaymentMethod;
  order_type: OrderType;
  cashier_id: number | null;
  till_id: number | null;
  cash_register_id: number | null;
  customer_account_id: number | null;
  customer_tag_uid: number | null;
  customer_tag_id: number | null;
  shared_topup_contributor_name?: string | null;
  line_items: LineItemRead[];
  bon_generated: boolean | null;
  booking_report?: BookingReportSummary | null;
  customer_tag_uid_hex: string | null;
};
export type NewBookingReport = {
  reason: "wrong_amount" | "duplicate" | "missing_item" | "missing_deposit" | "other";
  note?: string | null;
};
export type CustomerBank = {
  iban: string;
  account_name: string;
  email: string;
  donation?: number;
};
export type PayoutInfo = {
  in_payout_run: boolean;
  payout_date: string | null;
};
export type PayoutTransaction = {
  amount: number;
  booked_at: string;
  target_account_name: string;
  target_account_type: string;
  transaction_id: number;
};
export type CustomerPortalApiConfig = {
  test_mode: boolean;
  test_mode_message: string;
  data_privacy_url: string;
  contact_email: string;
  about_page_url: string;
  payout_enabled: boolean;
  donation_enabled: boolean;
  currency_identifier: string;
  sumup_topup_enabled: boolean;
  group_topup_enabled: boolean;
  low_balance_alerts_supported?: boolean;
  booking_reports_supported?: boolean;
  sumup_topup_payment_methods?: string[];
  google_pay_merchant_id?: string | null;
  google_pay_merchant_name?: string | null;
  allowed_country_codes: string[] | null;
  translation_texts: {
    [key: string]: {
      [key: string]: string;
    };
  };
  event_name: string;
  node_id: number;
  banner_image_url?: string | null;
  primary_color?: string | null;
  secondary_color?: string | null;
  background_color?: string | null;
  font_color?: string | null;
};
export type OrderWithTse = {
  id: number;
  uuid: string;
  total_price: number;
  total_tax: number;
  total_no_tax: number;
  cancels_order: number | null;
  booked_at: string;
  payment_method: PaymentMethod;
  order_type: OrderType;
  cashier_id: number | null;
  till_id: number | null;
  cash_register_id: number | null;
  customer_account_id: number | null;
  customer_tag_uid: number | null;
  customer_tag_id: number | null;
  shared_topup_contributor_name?: string | null;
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
};
export type OrderWithTseRead = {
  id: number;
  uuid: string;
  total_price: number;
  total_tax: number;
  total_no_tax: number;
  cancels_order: number | null;
  booked_at: string;
  payment_method: PaymentMethod;
  order_type: OrderType;
  cashier_id: number | null;
  till_id: number | null;
  cash_register_id: number | null;
  customer_account_id: number | null;
  customer_tag_uid: number | null;
  customer_tag_id: number | null;
  shared_topup_contributor_name?: string | null;
  line_items: LineItemRead[];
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
  customer_tag_uid_hex: string | null;
  tse_qr_code_text: string | null;
};
export type TaxRateAggregation = {
  tax_name: string;
  tax_rate: number;
  total_price: number;
  total_tax: number;
  total_no_tax: number;
};
export type BonConfig = {
  title: string;
  issuer: string;
  address: string;
  ust_id: string;
};
export type BonJson = {
  order: OrderWithTse;
  tax_rate_aggregations: TaxRateAggregation[];
  config: BonConfig;
  currency_identifier: string;
};
export type BonJsonRead = {
  order: OrderWithTseRead;
  tax_rate_aggregations: TaxRateAggregation[];
  config: BonConfig;
  currency_identifier: string;
};
export type SharedTopupLink = {
  id: number;
  token?: string | null;
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  label: string | null;
};
export type CreateSharedTopupLinkPayload = {
  label?: string | null;
};
export type SharedTopupContribution = {
  order_uuid: string;
  contributor_name: string;
  amount: number;
  status: string;
  created_at: string;
  booked_at: string | null;
};
export type SharedTopupPublicInfo = {
  event_name: string;
  currency_identifier: string;
  payment_methods: string[];
  google_pay_merchant_id?: string | null;
  google_pay_merchant_name?: string | null;
};
export type CreateSharedTopupCheckoutResponse = {
  checkout_id: string;
  order_uuid: string;
};
export type CreateSharedTopupCheckoutPayload = {
  amount: number;
  contributor_name: string;
};
export type CheckSharedTopupCheckoutResponse = {
  status: SumUpCheckoutStatus;
};
export type CheckSharedTopupCheckoutPayload = {
  order_uuid: string;
};
export type CreateCheckoutResponse = {
  checkout_id: string;
  order_uuid: string;
  amount: number;
  currency: string;
  status: SumUpCheckoutStatus;
};
export type CreateCheckoutPayload = {
  amount: number;
  replace_order_uuid?: string | null;
};
export type CheckCheckoutResponse = {
  status: SumUpCheckoutStatus;
};
export type CheckCheckoutPayload = {
  order_uuid: string;
};
export const {
  useLoginMutation,
  useLogoutMutation,
  useCreateMobileCheckoutMutation,
  useResumeMobileCheckoutMutation,
  useRegisterDeviceMutation,
  useDeleteDeviceMutation,
  useResolveNotificationQuery,
  useLazyResolveNotificationQuery,
  useGetCustomerQuery,
  useLazyGetCustomerQuery,
  useGetOrdersQuery,
  useLazyGetOrdersQuery,
  useReportBookingMutation,
  useUpdateCustomerInfoMutation,
  useUpdateCustomerInfoDonateAllMutation,
  usePayoutInfoQuery,
  useLazyPayoutInfoQuery,
  useGetPayoutTransactionsQuery,
  useLazyGetPayoutTransactionsQuery,
  useGetCustomerConfigQuery,
  useLazyGetCustomerConfigQuery,
  useGetBonQuery,
  useLazyGetBonQuery,
  useGetBannerQuery,
  useLazyGetBannerQuery,
  useListSharedTopupLinksQuery,
  useLazyListSharedTopupLinksQuery,
  useCreateSharedTopupLinkMutation,
  useRevokeSharedTopupLinkMutation,
  useListSharedTopupContributionsQuery,
  useLazyListSharedTopupContributionsQuery,
  useGetSharedTopupPublicInfoQuery,
  useLazyGetSharedTopupPublicInfoQuery,
  useCreateSharedTopupCheckoutMutation,
  useCheckSharedTopupCheckoutMutation,
  useCreateCheckoutMutation,
  useCheckCheckoutMutation,
} = injectedRtkApi;
