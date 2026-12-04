import { useState, useEffect } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { NAV, SETTINGS_ITEM } from "../nav";

function NavButton({ item, active, onNavigate, nested = false }) {
  const Icon = item.icon;
  return (
    <button
      className={`nav-item ${nested ? "nav-nested" : ""} ${item.accent ? "nav-accent" : ""} ${active ? "active" : ""}`}
      onClick={() => onNavigate(item.key)}
      aria-current={active ? "page" : undefined}
    >
      <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
      <span>{item.label}</span>
    </button>
  );
}

function Group({ group, active, open, onToggle, onNavigate }) {
  const panelId = `nav-group-${group.key}`;
  const holdsActive = group.children.some((c) => c.key === active);
  return (
    <div className={`nav-group ${open ? "open" : ""} ${holdsActive ? "has-active" : ""}`}>
      <button className="nav-group-head" onClick={onToggle} aria-expanded={open} aria-controls={panelId}>
        <span>{group.label}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {/* grid-rows 0fr -> 1fr animates the height without measuring it. Collapsed items get
          visibility:hidden in CSS, which also takes them out of the Tab order and screen readers. */}
      <div className="nav-group-panel" id={panelId}>
        <div className="nav-group-inner">
          {group.children.map((c) => (
            <NavButton key={c.key} item={c} nested active={active === c.key} onNavigate={onNavigate} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Sidebar({ active, onNavigate, open, onClose }) {
  const groupOf = (key) => NAV.find((n) => n.type === "group" && n.children.some((c) => c.key === key))?.key;
  const [openGroups, setOpenGroups] = useState(() => new Set(["commerce", groupOf(active)].filter(Boolean)));

  // Going to a page inside a collapsed group (e.g. via search or a link) opens that group.
  useEffect(() => {
    const g = groupOf(active);
    if (g) setOpenGroups((s) => (s.has(g) ? s : new Set([...s, g])));
  }, [active]);

  const toggle = (key) =>
    setOpenGroups((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const go = (key) => { onNavigate(key); onClose(); };

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={onClose} />}
      <aside className={`sidebar ${open ? "open" : ""}`} aria-label="Main navigation">
        <div className="brand">
          <span className="brand-mark"><Sparkles size={18} aria-hidden="true" /></span>
          <span className="brand-name">MarketAI</span>
        </div>

        <nav className="nav-scroll">
          {NAV.map((n) =>
            n.type === "group" ? (
              <Group key={n.key} group={n} active={active} open={openGroups.has(n.key)}
                     onToggle={() => toggle(n.key)} onNavigate={go} />
            ) : (
              <NavButton key={n.key} item={n} active={active === n.key} onNavigate={go} />
            )
          )}
        </nav>

        <div className="nav-bottom">
          <NavButton item={SETTINGS_ITEM} active={active === "settings"} onNavigate={go} />
        </div>
      </aside>
    </>
  );
}
