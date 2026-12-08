"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Search } from "lucide-react";
import { apiFetch } from "@/src/services/api";

type Execution = {
  id: number;
  clave_ejecucion: string | null;
  fecha_inicio: string;
  fecha_fin: string | null;
  estado: string;
  estaciones_procesadas: number | null;
  alertas_detectadas: number | null;
  semaforo_global: string | null;
  duracion_segundos: number | null;
  mensaje: string | null;
};
type ExecutionsResponse = { total: number; datos: Execution[] };

export default function ExecutionsHistory({ embedded = false }: { embedded?: boolean }) {
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("todos");
  const [date, setDate] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ limite: "100" });
    if (date) {
      params.set("fecha_desde", `${date}T00:00:00Z`);
      params.set("fecha_hasta", `${date}T23:59:59Z`);
    }
    if (query.trim()) params.set("busqueda", query.trim());
    if (status !== "todos") params.set("estado", status);
    try {
      const response = await apiFetch<ExecutionsResponse>(`/api/ejecuciones?${params}`);
      setExecutions(response.datos);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No fue posible consultar las ejecuciones");
    } finally {
      setLoading(false);
    }
  }, [date, query, status]);

  useEffect(() => {
    const task = window.setTimeout(() => { void load(); }, 350);
    return () => window.clearTimeout(task);
  }, [load]);

  const pageCount = Math.ceil(executions.length / 5);
  const pageExecutions = executions.slice((page - 1) * 5, page * 5);

  return (
    <div className="page">
      {!embedded && <div className="page-heading"><div><p className="eyebrow">HISTORIAL RPA</p><h1>Ejecuciones</h1></div></div>}
      <section className="filter-bar">
        <label><span>Buscar ID</span><div className="input-with-icon"><Search size={16} /><input value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} placeholder="ID de ejecución" /></div></label>
        <label><span>Estado</span><select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}><option value="todos">Todos</option><option value="completada">Exitosa</option><option value="fallida">Fallida</option><option value="abandonada">Abandonada</option></select></label>
        <label><span>Fecha</span><input type="date" value={date} onChange={(event) => { setPage(1); setDate(event.target.value); }} /></label>
      </section>
      {error && <div className="error-banner"><AlertTriangle size={18} /><div><strong>Error al consultar ejecuciones</strong><span>{error}</span></div></div>}
      <article className="panel">
        {loading ? <div className="empty-state">Consultando registros reales…</div> : executions.length ? (
          <div className="table-wrap"><table className="data-table"><thead><tr><th>ID</th><th>Fecha</th><th>Estado</th><th>Estaciones</th><th>Alertas</th><th>Semáforo</th><th>Duración</th><th>Mensaje</th></tr></thead><tbody>
            {pageExecutions.map((item) => <tr key={item.id}>
              <td>{item.clave_ejecucion ?? `#${item.id}`}</td>
              <td>{new Date(item.fecha_inicio).toLocaleString("es-CL", { hourCycle: "h23" })}</td>
              <td><span className={`table-status ${item.estado?.toLowerCase()}`}>{item.estado}</span></td>
              <td>{item.estaciones_procesadas ?? "—"}</td>
              <td>{item.alertas_detectadas ?? "—"}</td>
              <td>{item.semaforo_global ?? "—"}</td>
              <td>{item.duracion_segundos == null ? "—" : `${item.duracion_segundos}s`}</td>
              <td>{item.mensaje ?? "—"}</td>
            </tr>)}
          </tbody></table></div>
        ) : <div className="empty-state">No existen ejecuciones para los filtros seleccionados.</div>}
        {!loading && pageCount > 1 && <div className="list-pagination"><span>{(page - 1) * 5 + 1}–{Math.min(page * 5, executions.length)} de {executions.length}</span><div><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>Anterior</button><span>Página {page} de {pageCount}</span><button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount}>Siguiente</button></div></div>}
      </article>
    </div>
  );
}
