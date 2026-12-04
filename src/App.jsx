import { useState, useEffect, useCallback } from "react";
import Sidebar from "./components/Sidebar";
import Topbar from "./components/Topbar";
import { ToastProvider } from "./components/ui/Toast";
import Overview from "./pages/Overview";
import DataUpload from "./pages/DataUpload";
import Orders from "./pages/Orders";
import Sales from "./pages/Sales";
import Customers from "./pages/Customers";
import Sellers from "./pages/Sellers";
import Payments from "./pages/Payments";
import Shipping from "./pages/Shipping";
import Delivery from "./pages/Delivery";
import Forecasting from "./pages/Forecasting";
import Anomalies from "./pages/Anomalies";
import WhatIf from "./pages/WhatIf";
import Reports from "./pages/Reports";
import AIAssistantPage from "./pages/AIAssistantPage";
import Settings from "./pages/Settings";
import { PAGE_META } from "./nav";
import { api, checkHealth } from "./services/api";
import { getSettings, updateSettings } from "./utils/settings";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./styles/tokens.css";
import "./App.css";

const PAGES = {
  overview: Overview, data: DataUpload, orders: Orders, sales: Sales, customers: Customers,
  sellers: Sellers, payments: Payments, shipping: Shipping, delivery: Delivery,
  forecasting: Forecasting, anomalies: Anomalies, whatif: WhatIf, reports: Reports,
  ai: AIAssistantPage, settings: Settings,
};

function Shell() {
  const [active, setActive] = useState("overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [backendOk, setBackendOk] = useState(true);
  const [dataset, setDataset] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [settingsVersion, setSettingsVersion] = useState(0);
  const [range, setRange] = useState(() => getSettings().range);
  const [ordersSearch, setOrdersSearch] = useState("");
  const [searchNonce, setSearchNonce] = useState(0);

  const pingBackend = useCallback(() => {
    checkHealth()
      .then(() => {
        setBackendOk(true);
        return api.datasetActive().then((d) => setDataset(d.active)).catch(() => {});
      })
      .catch(() => setBackendOk(false));
  }, []);

  useEffect(() => {
    pingBackend();
    const id = setInterval(pingBackend, 15000);
    return () => clearInterval(id);
  }, [pingBackend]);

  // New page: start at the top (property assignment, not scrollTo, so it's silent everywhere).
  useEffect(() => { document.documentElement.scrollTop = 0; }, [active]);

  const navigate = useCallback((key, opts = {}) => {
    if (!PAGES[key]) return;
    if (key === "orders" && opts.search !== undefined) {
      setOrdersSearch(opts.search);
      setSearchNonce((n) => n + 1);          // remount Orders so it picks up the new search
    }
    setActive(key);
    setMenuOpen(false);
  }, []);

  // Pages remount (refreshKey) when the active dataset changes so every chart refetches.
  const onDatasetChanged = useCallback(() => {
    pingBackend();
    setRefreshKey((k) => k + 1);
  }, [pingBackend]);

  const onSettingsChanged = useCallback(() => {
    setRange(getSettings().range);
    setSettingsVersion((v) => v + 1);
  }, []);

  const changeRange = (next) => { updateSettings({ range: next }); setRange(next); };

  const meta = PAGE_META[active];
  const Page = PAGES[active];

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <Sidebar active={active} onNavigate={navigate} open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="main-col">
        <Topbar
          key={`${refreshKey}-${settingsVersion}`}
          title={meta.title} description={meta.description}
          backendOk={backendOk} dataset={dataset}
          showRange={!!meta.range} range={range} onRangeChange={changeRange}
          onMenuClick={() => setMenuOpen(true)}
          onRefresh={() => { pingBackend(); setRefreshKey((k) => k + 1); }}
          onSearch={(q) => navigate("orders", { search: q })}
          navigate={navigate}
        />
        <main className="page-content" id="main" tabIndex={-1} key={`${refreshKey}-${settingsVersion}-${searchNonce}`}>
          {!backendOk && (
            <div className="notice notice-warn" role="alert">
              <strong>Backend unavailable.</strong> Analytics can't be loaded right now. Make sure the server is running
              (<code>uvicorn app.main:app --reload --port 8000</code>) and that your data has been built.
            </div>
          )}
          <Page
            navigate={navigate} range={range} initialSearch={ordersSearch}
            onDatasetChanged={onDatasetChanged} onSettingsChanged={onSettingsChanged}
          />
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  );
}
