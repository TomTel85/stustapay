import type { NodeSeenByUser, ObjectType } from "@/api";
import {
  CashierRoutes,
  CashRegistersRoutes,
  CustomerRoutes,
  EntryAreaRoutes,
  EntryGroupRoutes,
  EntryLogRoutes,
  MdmRoutes,
  PayoutRunRoutes,
  ProductRoutes,
  SumUpTransactionRoutes,
  TaxRateRoutes,
  TerminalRoutes,
  TicketRoutes,
  TillButtonsRoutes,
  TillLayoutRoutes,
  TillProfileRoutes,
  TillRoutes,
  TillStockingsRoutes,
  TseRoutes,
  UserRoleRoutes,
  UserRoutes,
  UserTagRoutes,
  UserToRoleRoutes,
} from "@/app/routes";
import { hasAnyPrivilege, type PrivilegeRequirement } from "@/core/privileges";

type ListRoute = (nodeId: number) => string;

export type MenuEntry = {
  group: "operations" | "sales" | "people" | "finance" | "analytics" | "settings";
  label: string;
  list: ListRoute;
  sublists?: ListRoute[];
  privileges?: PrivilegeRequirement;
  eventOnly?: boolean;
  objects?: ObjectType[];
  available?: (node: NodeSeenByUser) => boolean;
};

const inEvent = (node: NodeSeenByUser) => node.event != null || node.event_node_id != null;

export const menuEntries: MenuEntry[] = [
  {
    group: "operations",
    label: "tills",
    list: TillRoutes.list,
    objects: ["till"],
    sublists: [
      TillProfileRoutes.list,
      TillLayoutRoutes.list,
      TillButtonsRoutes.list,
      CashRegistersRoutes.list,
      TillStockingsRoutes.list,
    ],
  },
  { group: "operations", label: "terminal.terminals", list: TerminalRoutes.list, objects: ["terminal"] },
  { group: "operations", label: "cashiers", list: CashierRoutes.list, eventOnly: true, objects: ["user", "user_role"] },
  {
    group: "operations",
    label: "entry.entry",
    list: EntryAreaRoutes.list,
    sublists: [EntryGroupRoutes.list, EntryLogRoutes.list],
    eventOnly: true,
    privileges: "entry_management",
    objects: ["entry_area", "entry_group"],
  },
  { group: "sales", label: "products", list: ProductRoutes.list, objects: ["product"] },
  { group: "sales", label: "tickets", list: TicketRoutes.list, objects: ["ticket"] },
  { group: "sales", label: "taxRates", list: TaxRateRoutes.list, eventOnly: true, objects: ["tax_rate"] },
  {
    group: "people",
    label: "customer.customers",
    list: CustomerRoutes.list,
    eventOnly: true,
    privileges: CustomerRoutes.privilege,
  },
  {
    group: "people",
    label: "navigation.users",
    list: UserRoutes.list,
    sublists: [UserRoleRoutes.list, UserToRoleRoutes.list],
    privileges: ["user_management", "node_administration"],
  },
  { group: "people", label: "userTag.userTags", list: UserTagRoutes.list, eventOnly: true, objects: ["user_tag"] },
  {
    group: "finance",
    label: "payoutRun.payoutRuns",
    list: PayoutRunRoutes.list,
    eventOnly: true,
    objects: ["account"],
    privileges: PayoutRunRoutes.privilege,
  },
  {
    group: "finance",
    label: "navigation.sumup",
    list: SumUpTransactionRoutes.list,
    available: (node) => !!(node.event?.sumup_payment_enabled || node.event?.sumup_topup_enabled),
  },
  {
    group: "finance",
    label: "systemAccounts",
    list: (id) => `/node/${id}/system-accounts`,
    eventOnly: true,
    objects: ["account"],
  },
  {
    group: "analytics",
    label: "nodes.statistics",
    list: (id) => `/node/${id}/stats`,
    privileges: ["view_node_stats", "node_administration"],
    available: inEvent,
  },
  {
    group: "analytics",
    label: "navigation.reports",
    list: (id) => `/node/${id}/reports`,
    privileges: ["view_node_stats", "node_administration"],
    available: inEvent,
  },
  { group: "settings", label: "navigation.workspaceSettings", list: (id) => `/node/${id}/settings` },
  { group: "settings", label: "tse.tses", list: TseRoutes.list, eventOnly: true },
  { group: "settings", label: "mdm.headwindDevices", list: MdmRoutes.list, available: (node) => node.id === 0 },
];

export const isMenuEntryValidAtNode = (entry: MenuEntry, node: NodeSeenByUser) =>
  hasAnyPrivilege(node.privileges_at_node, entry.privileges ?? "node_administration") &&
  (!entry.eventOnly || node.event != null) &&
  (!entry.objects || entry.objects.some((type) => !node.computed_forbidden_objects_at_node.includes(type))) &&
  (!entry.available || entry.available(node));

export const getActiveTask = (node: NodeSeenByUser, pathname: string) => {
  for (const entry of menuEntries) {
    if (!isMenuEntryValidAtNode(entry, node)) continue;
    for (const list of [...(entry.sublists ?? []), entry.list]) {
      const path = list(node.id);
      if (pathname === path || pathname.startsWith(path + "/")) return { entry, list };
    }
  }
  return undefined;
};

// Never carry an entity id, form or search parameters into a different workspace.
export const workspaceDestination = (node: NodeSeenByUser, task: ReturnType<typeof getActiveTask>) => {
  if (!task || !isMenuEntryValidAtNode(task.entry, node)) return `/node/${node.id}`;
  if (task.list === UserRoleRoutes.list && node.computed_forbidden_objects_at_node.includes("user_role")) {
    return UserRoutes.list(node.id);
  }
  return task.list(node.id);
};
