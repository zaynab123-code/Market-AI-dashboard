import { useState } from "react";
import { Menu, Search, RefreshCw } from "lucide-react";
import DateRangeSelect from "./ui/DateRangeSelect";
import NotificationBell from "./NotificationBell";
import ProfileMenu from "./ProfileMenu";

export default function Topbar({ title, description, backendOk, dataset, showRange, range, onRangeChange,
                                  onMenuClick, onRefresh, onSearch, navigate }) {
  const [term, setTerm] = useState("");
  const submit = (e) => {
    e.preventDefault();
    const q = term.trim();
    if (q) { onSearch(q); setTerm(""); }
  };

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button className="icon-btn menu-btn" onClick={onMenuClick} aria-label="Open menu"><Menu size={20} /></button>
        <div className="topbar-title">
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </div>

      <form className="topbar-search" role="search" onSubmit={submit}>
        <Search size={17} aria-hidden="true" />
        <input type="search" value={term} onChange={(e) => setTerm(e.target.value)}
               placeholder="Search orders by order or customer ID…" aria-label="Search orders" />
      </form>

      <div className="topbar-right">
        {showRange && <DateRangeSelect value={range} onChange={onRangeChange} />}
        <span className={`status-pill ${backendOk ? "status-good" : "status-bad"}`}
              title={backendOk ? "The backend is reachable" : "Can't reach the backend"}>
          <span className="dot" /> {backendOk ? "Live data" : "Backend offline"}
        </span>
        {backendOk && dataset && (
          <span className="dataset-pill" title="Which data every page is currently showing">
            {dataset === "custom" ? "Your uploaded data" : "Demo data (Olist)"}
          </span>
        )}
        <button className="icon-btn" onClick={onRefresh} title="Refresh" aria-label="Refresh"><RefreshCw size={18} /></button>
        <NotificationBell navigate={navigate} />
        <ProfileMenu dataset={dataset} navigate={navigate} />
      </div>
    </header>
  );
}
