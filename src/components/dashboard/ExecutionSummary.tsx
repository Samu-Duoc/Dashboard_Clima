"use client";

import { useEffect, useState } from "react";
import { Activity, AlertTriangle, Bell, CalendarDays, CheckCircle2, Clock3, Fingerprint, MapPinned, Monitor, Timer, XCircle } from "lucide-react";
import { apiFetch } from "@/src/services/api";

type ExecutionSummaryData = {
  total: number;
  exitosas: number;
  fallidas: number;
  alertas_detectadas: number;
  ultimo_equipo: string | null;
  ultima_ejecucion: {
    id: number;
    clave_ejecucion: string | null;
    fecha_inicio: string;
    fecha_fin?: string | null;
    estado: string;
    mensaje: string | null;
    estaciones_procesadas?: number | null;
    alertas_detectadas?: number | null;
    duracion_segundos?: number | null;
  } | null;
};

export default function ExecutionSummary() {
  const [summary, setSummary] = useState<ExecutionSummaryData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch<ExecutionSummaryData>("/api/ejecuciones/resumen")
      .then((data) => { if (active) setSummary(data); })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "No fue posible consultar el historial.");
      });
    return () => { active = false; };
  }, []);

  const latest = summary?.ultima_ejecucion;
  const indicatorCards = [
    { label: "Ejecuciones registradas", value: summary?.total, icon: Activity },
    { label: "Ejecuciones exitosas", value: summary?.exitosas, icon: CheckCircle2 },
    { label: "Ejecuciones fallidas", value: summary?.fallidas, icon: XCircle },
    { label: "Alertas detectadas", value: summary?.alertas_detectadas, icon: AlertTriangle },
  ];
  const startedAt = latest?.fecha_inicio ? new Date(latest.fecha_inicio).getTime() : Number.NaN;
  const endedAt = latest?.fecha_fin ? new Date(latest.fecha_fin).getTime() : Number.NaN;
  const calculatedDuration = Number.isFinite(startedAt) && Number.isFinite(endedAt) && endedAt >= startedAt
    ? Math.round((endedAt - startedAt) / 1000)
    : null;
  const duration = latest?.duracion_segundos ?? calculatedDuration;
  const latestDetails = latest ? [
    { label: "Equipo", value: summary?.ultimo_equipo?.trim() || "Sin equipo informado", icon: Monitor },
    { label: "Fecha y hora", value: formatDate(latest.fecha_inicio), icon: CalendarDays },
    { label: "Inicio", value: formatDate(latest.fecha_inicio), icon: Clock3 },
    ...(latest.fecha_fin ? [{ label: "Término", value: formatDate(latest.fecha_fin), icon: Clock3 }] : []),
    ...(duration != null ? [{ label: "Duración", value: `${duration}s`, icon: Timer }] : []),
    ...(latest.estaciones_procesadas != null ? [{ label: "Estaciones", value: String(latest.estaciones_procesadas), icon: MapPinned }] : []),
    ...(latest.alertas_detectadas != null ? [{ label: "Alertas", value: String(latest.alertas_detectadas), icon: Bell }] : []),
    { label: "Estado", value: latest.estado, icon: CheckCircle2 },
    { label: "ID de ejecución", value: latest.clave_ejecucion ?? `#${latest.id}`, icon: Fingerprint },
  ] : [];

  return (
    <section className="execution-center" aria-label="Última ejecución registrada">
      <div className="execution-center-metrics" aria-label="Indicadores principales" data-indicator-set="execution-summary">
        {indicatorCards.map(({ label, value, icon: Icon }) => (
          <article className="stat-card" key={label}><div className="stat-icon cyan"><Icon size={20} /></div><div><span>{label}</span><strong>{typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("es-CL") : "No disponible"}</strong></div></article>
        ))}
      </div>
      <div className="execution-latest">
        {error ? <div className="empty-state">No fue posible consultar el historial: {error}</div> : !summary ? (
          <div className="empty-state">Consultando ejecuciones registradas en FastAPI…</div>
        ) : !latest ? (
          <div className="empty-state">No hay ejecuciones registradas.</div>
        ) : (
          <dl className="execution-latest-grid">
            {latestDetails.map(({ label, value, icon: Icon }) => <div className={label === "ID de ejecución" ? "execution-id-card" : ""} key={label}>
              <span className="execution-detail-icon"><Icon size={18} /></span>
              <span className="execution-detail-copy"><dt>{label}</dt><dd>{value}</dd></span>
            </div>)}
          </dl>
        )}
      </div>
    </section>
  );
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Sin dato" : date.toLocaleString("es-CL", { hourCycle: "h23" });
}
