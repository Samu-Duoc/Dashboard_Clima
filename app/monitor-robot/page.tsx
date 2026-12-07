"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  Clock3,
  Cpu,
  Database,
  Monitor,
  Network,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { apiFetch } from "@/src/services/api";

type MonitorPublicSummary = {
  available: boolean;
  total_devices: number | null;
  online_devices: number | null;
  disconnected_devices: number | null;
  never_seen_devices: number | null;
  average_cpu_percent: number | null;
  average_memory_percent: number | null;
  total_executions: number | null;
  completed_executions: number | null;
  failed_executions: number | null;
};

function describeError(error: unknown) {
  return error instanceof Error ? error.message : "No fue posible consultar FastAPI.";
}

function formatPercent(value: number | null) {
  return value == null ? null : `${value.toFixed(1)}%`;
}

export default function MonitorRobotPage() {
  const [summary, setSummary] = useState<MonitorPublicSummary | null>(null);
  const [summaryError, setSummaryError] = useState("");
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState("");
  const [activityTab, setActivityTab] = useState<"events" | "alerts" | "errors">("events");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch<MonitorPublicSummary>(
        "/api/monitor-robot/summary",
      );
      setSummary(response);
      setSummaryError("");
    } catch (error) {
      setSummary(null);
      setSummaryError(describeError(error));
    } finally {
      setLastUpdated(new Date().toLocaleString("es-CL"));
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 0);
    const interval = window.setInterval(() => void load(), 60000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [load]);

  const summaryNote = summaryError
    ? "No disponible: no se pudo consultar la API."
    : summary?.available === false
      ? "Agregados no disponibles para publicación."
      : summary?.available
        ? "Indicador global agregado."
        : "Consultando resumen público.";

  const averageCpuNote =
    summary?.available && summary.average_cpu_percent == null
      ? "No hay un agregado público disponible."
      : "Promedio global redondeado.";
  const averageMemoryNote =
    summary?.available && summary.average_memory_percent == null
      ? "No hay un agregado público disponible."
      : "Promedio global redondeado.";

  return (
    <div className="page monitor-page">
      <header className="monitor-page-heading">
        <div>
          <p className="monitor-eyebrow">METEOSTREAM · SUPERVISIÓN</p>
          <h1>Monitor Robot</h1>
          <p>Indicadores globales agregados consultados desde FastAPI.</p>
        </div>
        <div className="monitor-refresh">
          <span>{lastUpdated ? `Actualizado ${lastUpdated}` : "Esperando consulta"}</span>
          <button type="button" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={16} className={loading ? "spin" : ""} />
            Actualizar
          </button>
        </div>
      </header>

      <section className="monitor-section">
        <SectionHeading
          title="Indicadores principales"
          note="Solo se muestran agregados globales; no se publican datos por dispositivo."
        />
        <div className="monitor-metrics-grid">
          <MetricCard
            icon={<Monitor size={19} />}
            label="Equipos provisionados"
            value={summary?.available ? summary.total_devices : null}
            note={summaryNote}
          />
          <MetricCard
            icon={<Network size={19} />}
            label="Equipos conectados"
            value={summary?.available ? summary.online_devices : null}
            note={summaryNote}
            tone={summary?.online_devices ? "petroleum" : "neutral"}
          />
          <MetricCard
            icon={<Network size={19} />}
            label="Equipos desconectados"
            value={summary?.available ? summary.disconnected_devices : null}
            note={summaryNote}
          />
          <MetricCard
            icon={<Clock3 size={19} />}
            label="Sin heartbeat"
            value={summary?.available ? summary.never_seen_devices : null}
            note={summaryNote}
          />
          <MetricCard
            icon={<Cpu size={19} />}
            label="CPU promedio global"
            value={summary?.available ? formatPercent(summary.average_cpu_percent) : null}
            note={summary?.available ? averageCpuNote : summaryNote}
          />
          <MetricCard
            icon={<Database size={19} />}
            label="RAM promedio global"
            value={summary?.available ? formatPercent(summary.average_memory_percent) : null}
            note={summary?.available ? averageMemoryNote : summaryNote}
          />
          <MetricCard
            icon={<Activity size={19} />}
            label="Total de ejecuciones"
            value={summary?.available ? summary.total_executions : null}
            note={summaryNote}
          />
          <MetricCard
            icon={<ShieldCheck size={19} />}
            label="Ejecuciones completadas"
            value={summary?.available ? summary.completed_executions : null}
            note={summaryNote}
          />
          <MetricCard
            icon={<AlertTriangle size={19} />}
            label="Ejecuciones fallidas"
            value={summary?.available ? summary.failed_executions : null}
            note={summaryNote}
          />
        </div>
        {summaryError && (
          <EmptyState title="No se pudo consultar el resumen público" detail={summaryError} />
        )}
      </section>

      <section className="monitor-section">
        <SectionHeading
          title="Dispositivos, métricas e incidencias"
          note="Esta sección requiere información individual que no se publica."
        />
        <EmptyState
          title="Detalle por dispositivo no disponible en la vista pública"
          detail="Identidad, última comunicación, métricas individuales, historial de muestras e incidencias se mantienen protegidos."
        />
      </section>

      <section className="monitor-section">
        <SectionHeading
          title="Registro de actividad y alertas"
          note="Los registros individuales no forman parte del resumen público."
        />
        <article className="monitor-card">
          <div className="monitor-tabs" role="tablist" aria-label="Actividad del Mini Agente">
            <ActivityTab active={activityTab === "events"} onClick={() => setActivityTab("events")}>
              Eventos
            </ActivityTab>
            <ActivityTab active={activityTab === "alerts"} onClick={() => setActivityTab("alerts")}>
              Alertas
            </ActivityTab>
            <ActivityTab active={activityTab === "errors"} onClick={() => setActivityTab("errors")}>
              Errores
            </ActivityTab>
          </div>
          <EmptyState
            title={`${activityTab === "events" ? "Eventos" : activityTab === "alerts" ? "Alertas" : "Errores"} no disponibles públicamente`}
            detail="No se consultan ni muestran registros que puedan identificar dispositivos, trabajos o detalles operativos."
          />
        </article>
      </section>

      <section className="monitor-section">
        <SectionHeading
          title="Historiales detallados de RocketBot"
          note="Los historiales por ejecución y trabajo no se publican."
        />
        <details className="monitor-history-disclosure">
          <summary>
            <span>Historial de ejecuciones</span>
            <strong>No disponible</strong>
          </summary>
          <EmptyState
            title="Historial no disponible en la vista pública"
            detail="La vista pública no consulta identificadores, equipos, mensajes ni resultados individuales."
          />
        </details>
        <details className="monitor-history-disclosure">
          <summary>
            <span>Historial de trabajos</span>
            <strong>No disponible</strong>
          </summary>
          <EmptyState
            title="Historial no disponible en la vista pública"
            detail="La vista pública no consulta identificadores, agentes, mensajes ni estados por trabajo."
          />
        </details>
      </section>
    </div>
  );
}

function SectionHeading({ title, note }: { title: string; note?: string }) {
  return (
    <div className="monitor-section-heading">
      <h2>{title}</h2>
      {note && <p>{note}</p>}
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  note,
  tone = "default",
}: {
  icon: ReactNode;
  label: string;
  value: string | number | null;
  note: string;
  tone?: "default" | "petroleum" | "neutral";
}) {
  return (
    <article className={`monitor-metric-card ${tone}`}>
      <div className="monitor-metric-icon">{icon}</div>
      <div className="monitor-metric-copy">
        <span>{label}</span>
        <strong>{value == null || value === "" ? "No disponible" : value}</strong>
        <small>{note}</small>
      </div>
    </article>
  );
}

function ActivityTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={active ? "active" : ""}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="monitor-empty-state">
      <strong>{title}</strong>
      {detail && <span>{detail}</span>}
    </div>
  );
}
