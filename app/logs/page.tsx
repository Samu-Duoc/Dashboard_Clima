"use client";

import { useCallback, useEffect, useState } from "react";
import { useRef } from "react";
import { AlertTriangle, CalendarDays, Download, RefreshCw } from "lucide-react";
import { apiFetch } from "@/src/services/api";

type ExecutionLog = {
  id: number;
  clave_ejecucion: string | null;
  fecha_inicio: string;
  estado: string;
  mensaje: string | null;
  duracion_segundos: number | null;
  origen: string | null;
};
type LogsResponse = { total: number; datos: ExecutionLog[] };

function categoryOf(log: ExecutionLog) {
  const value = `${log.estado} ${log.origen ?? ""} ${log.mensaje ?? ""}`.toLowerCase();
  if (value.includes("error") || value.includes("fall")) return "Error";
  if (value.includes("warning") || value.includes("advert")) return "Warning";
  if (value.includes("info")) return "Info";
  return "Eventos";
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sin dato";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
}

export default function LogsPage({ embedded = false }: { embedded?: boolean }) {
  const [logs, setLogs] = useState<ExecutionLog[]>([]);
  const [date, setDate] = useState("");
  const [category, setCategory] = useState("Todos");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const datePickerRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ limite: "100" });
    if (date) {
      params.set("fecha_desde", `${date}T00:00:00Z`);
      params.set("fecha_hasta", `${date}T23:59:59Z`);
    }
    try {
      const response = await apiFetch<LogsResponse>(`/api/logs?${params}`);
      setLogs(response.datos);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No fue posible consultar los logs");
    } finally {
      setLoading(false);
    }
  }, [date]);

  const visibleLogs = category === "Todos" ? logs : logs.filter((log) => categoryOf(log) === category);
  const pageCount = Math.ceil(visibleLogs.length / 5);
  const pageLogs = visibleLogs.slice((page - 1) * 5, page * 5);

  useEffect(() => {
    const task = window.setTimeout(() => { void load(); }, 350);
    return () => window.clearTimeout(task);
  }, [load]);

  function downloadCsv() {
    if (!logs.length) return;
    const header = ["Fecha", "ID ejecucion", "Estado", "Duracion segundos", "Mensaje"];
    const rows = logs.map((log) => [
      log.fecha_inicio,
      log.clave_ejecucion ?? log.id,
      log.estado,
      log.duracion_segundos ?? "",
      log.mensaje ?? "",
    ]);
    const csv = [header, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = "MeteoStream_logs.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className="page">
      {!embedded && <div className="page-heading">
        <div><p className="eyebrow">AUDITORÍA RPA</p><h1>Logs de ejecución</h1></div>
        <div className="heading-actions">
          <button className="secondary-button" onClick={() => void load()} disabled={loading}><RefreshCw size={16} className={loading ? "spin" : ""} />Actualizar</button>
          <button className="secondary-button" onClick={downloadCsv} disabled={!logs.length}><Download size={16} />Descargar</button>
        </div>
      </div>}
      <div className="activity-categories" role="group" aria-label="Categorías de actividad">
        {["Todos", "Eventos", "Info", "Error", "Warning"].map((item) => <button key={item} type="button" className={category === item ? "active" : ""} onClick={() => { setPage(1); setCategory(item); if (item === "Todos") setDate(""); }}>{item}</button>)}
        <span className="activity-date-control">
          <button type="button" className={date ? "activity-date-button selected" : "activity-date-button"} onClick={() => { const picker = datePickerRef.current; if (!picker) return; if ("showPicker" in picker && typeof picker.showPicker === "function") picker.showPicker(); else picker.click(); }} aria-label={date ? `Cambiar fecha de actividad, seleccionada ${date}` : "Filtrar actividad por fecha"} title={date || "Filtrar por fecha"}><CalendarDays size={17} /></button>
          <input ref={datePickerRef} className="activity-date-native" type="date" value={date} onChange={(event) => { setPage(1); setDate(event.target.value); }} aria-label="Fecha de actividad" />
        </span>
      </div>
      {error && <div className="error-banner"><AlertTriangle size={18} /><div><strong>Error al consultar logs</strong><span>{error}</span></div></div>}
      <article className="panel">
        {loading ? <div className="empty-state">Consultando registros reales…</div> : visibleLogs.length ? (
          <div className="table-wrap"><table className="data-table"><thead><tr><th>Fecha y hora</th><th>ID ejecución</th><th>Origen</th><th>Estado</th><th>Duración</th><th>Mensaje</th></tr></thead><tbody>
            {pageLogs.map((log) => (
              <tr key={log.id}>
                <td>{formatDateTime(log.fecha_inicio)}</td>
                <td>{log.clave_ejecucion ?? `#${log.id}`}</td>
                <td>{log.origen ?? "—"}</td>
                <td><span className={`table-status activity-status ${categoryOf(log).toLowerCase()}`}>{log.estado}</span></td>
                <td>{log.duracion_segundos == null ? "—" : `${log.duracion_segundos}s`}</td>
                <td>{log.mensaje ?? "Sin mensaje"}</td>
              </tr>
            ))}
          </tbody></table></div>
        ) : <div className="empty-state">No existen registros de ejecución para los filtros seleccionados.</div>}
        {!loading && pageCount > 1 && <div className="list-pagination activity-pagination"><div><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>Anterior</button><span>Página {page} de {pageCount}</span><button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount}>Siguiente</button></div></div>}
      </article>
    </div>
  );
}
