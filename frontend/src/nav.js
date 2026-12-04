import {
  LayoutDashboard, Database, ShoppingBag, TrendingUp, Users, Store, CreditCard,
  Truck, PackageCheck, LineChart, AlertTriangle, FlaskConical, FileText, Sparkles, Settings,
} from "lucide-react";

/** Everything the shell needs to know about each page. `range` = the date-range control applies there. */
export const PAGE_META = {
  overview: { title: "Overview", description: "Your business at a glance", range: true },
  data: { title: "Your data", description: "Upload a file, check its quality, and choose what the dashboard shows" },
  orders: { title: "Orders", description: "Search, sort and open any individual order" },
  sales: { title: "Sales", description: "Where your revenue comes from, and how it's trending", range: true },
  customers: { title: "Customers", description: "Who buys, who comes back, and who may be drifting away" },
  sellers: { title: "Sellers", description: "How your sellers compare" },
  payments: { title: "Payments", description: "How customers pay" },
  shipping: { title: "Shipping", description: "What delivery costs, state by state" },
  delivery: { title: "Delivery", description: "Delivery speed, lateness and what customers think" },
  forecasting: { title: "Forecasting", description: "What the next weeks are likely to look like" },
  anomalies: { title: "Anomaly Detection", description: "Unusual days, and what moved most", range: true },
  whatif: { title: "What-if simulator", description: "Test a decision before you make it" },
  reports: { title: "Weekly report", description: "A plain-language summary you can download or email" },
  ai: { title: "AI Assistant", description: "Ask any business question, with your data behind the answer" },
  settings: { title: "Settings", description: "Dashboard layout and display preferences" },
};

export const NAV = [
  { type: "item", key: "overview", label: "Overview", icon: LayoutDashboard },
  { type: "item", key: "data", label: "Your data", icon: Database },
  {
    type: "group", key: "commerce", label: "Commerce", children: [
      { key: "orders", label: "Orders", icon: ShoppingBag },
      { key: "sales", label: "Sales", icon: TrendingUp },
      { key: "customers", label: "Customers", icon: Users },
      { key: "sellers", label: "Sellers", icon: Store },
      { key: "payments", label: "Payments", icon: CreditCard },
    ],
  },
  {
    type: "group", key: "fulfillment", label: "Fulfillment", children: [
      { key: "shipping", label: "Shipping", icon: Truck },
      { key: "delivery", label: "Delivery", icon: PackageCheck },
    ],
  },
  {
    type: "group", key: "intelligence", label: "Intelligence", children: [
      { key: "forecasting", label: "Forecasting", icon: LineChart },
      { key: "anomalies", label: "Anomaly Detection", icon: AlertTriangle },
      { key: "whatif", label: "What-if", icon: FlaskConical },
      { key: "reports", label: "Reports", icon: FileText },
    ],
  },
  { type: "item", key: "ai", label: "AI Assistant", icon: Sparkles, accent: true },
];

export const SETTINGS_ITEM = { key: "settings", label: "Settings", icon: Settings };
