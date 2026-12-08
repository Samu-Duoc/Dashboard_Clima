"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Bot,
  LayoutDashboard,
  MapPinned,
  Menu,
  Network,
  Radio,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

const navigation = [
  { href: "/", label: "Inicio", icon: LayoutDashboard },
  { href: "/zonas", label: "Análisis por zona", icon: MapPinned },
  { href: "/monitor-robot", label: "Centro de Monitoreo", icon: Bot },
  { href: "/api-status", label: "Verificación API", icon: Network },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className="app-shell app-light">
      <aside className={`sidebar ${collapsed ? "sidebar-collapsed" : ""} ${mobileOpen ? "sidebar-mobile-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Radio size={21} /></div>
          {!collapsed && (
            <div>
              <strong>METEOSTREAM</strong>
              <span>Monitoreo automatizado</span>
            </div>
          )}
        </div>
        <button className="sidebar-collapse" onClick={() => setCollapsed((value) => !value)} aria-label="Plegar menú">
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
        <nav>
          {navigation.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} className={active ? "nav-link active" : "nav-link"} title={collapsed ? item.label : undefined} onClick={() => setMobileOpen(false)}>
                <Icon size={19} />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>
      </aside>
      {mobileOpen && <button className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setMobileOpen(false)} />}

      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Abrir menú"><Menu size={20} /></button>
          <div className="topbar-context">
            <span>METEOSTREAM CLIMA CHILE</span>
            <strong>{navigation.find((item) => item.href === "/" ? pathname === "/" : pathname.startsWith(item.href))?.label ?? "MeteoStream"}</strong>
          </div>
          <div className="topbar-actions">
            <div className="live-status"><span /> API</div>
          </div>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
