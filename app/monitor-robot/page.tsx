"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Cpu,
  Database,
  HardDrive,
  Monitor,
  Network,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  apiFetch,
  getSupervisorEvents,
  type SupervisorEvent,
} from "@/src/services/api";
import { useMiniAgent } from "@/src/components/dashboard/MiniAgentContext";

type Execution = {
  id: number;
  clave_ejecucion: string | null;
  computador: string | null;
  origen: string | null;
  estado: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  duracion_segundos: number | null;
  mensaje: string | null;
  estaciones_procesadas: number | null;
  alertas_detectadas: number | null;
  semaforo_global: string | null;
};

type Job = {
  id: number;
  clave_solicitud: string;
  tipo: string;
  robot: string;
  estado: string;
  agente_id: string | null;
  mensaje: string | null;
  fecha_creacion: string;
  fecha_inicio: string | null;
  fecha_finalizacion: string | null;
  intentos: number;
  intentos_maximos: number;
};

type MonitorDevice = {
  device_id: string;
  hostname: string | null;
  operating_system: {
    name: string;
    version: string;
    architecture: string;
  } | null;
  agent_version: string | null;
  last_seen_at: string | null;
  connection_status: "online" | "disconnected" | "never_seen";
  agent_status: string | null;
  rocketbot_status: string | null;
  cpu_percent: number | null;
  memory_percent: number | null;
};

type MonitorDevicePage = {
  items: MonitorDevice[];
  next_cursor: string | null;
  snapshot: string;
};

type MetricSample = {
  sample_id: string;
  device_id: string;
  observed_at: string;
  received_at: string;
  cpu_percent: number | null;
  memory_percent: number | null;
};

type MetricSamplePage = {
  total: number;
  items: MetricSample[];
};

type DeviceIncident = {
  incident_id: string;
  device_id: string;
  category: string;
  description: string;
  occurred_at: string;
  received_at: string;
  status: string;
};

type DeviceIncidentPage = {
  total: number;
  items: DeviceIncident[];
};

type DeviceActivity = {
  metrics: MetricSamplePage | null;
  metricsError: string;
  incidents: DeviceIncidentPage | null;
  incidentsError: string;
};

type Page<T> = {
  total: number;
  limite: number;
  offset: number;
  datos: T[];
};

type ErrorActivity = {
  id: string;
  source: string;
  date: string | null;
  status: string;
  detail: string;
};

const PAGE_SIZE = 10;
const MONITOR_READ_LIMIT = 100;

async function fetchAllMonitorDevices(): Promise<MonitorDevice[]> {
  const devices: MonitorDevice[] = [];
  let cursor: string | null = null;
  const usedCursors = new Set<string>();

  do {
    const query = new URLSearchParams({ limit: "200" });
    if (cursor) query.set("cursor", cursor);
    const page = await apiFetch<MonitorDevicePage>(
      `/api/monitor-robot/devices?${query}`,
    );
    devices.push(...page.items);
    if (page.next_cursor && usedCursors.has(page.next_cursor)) {
      throw new Error("FastAPI devolvió un cursor de dispositivos repetido.");
    }
    if (page.next_cursor) usedCursors.add(page.next_cursor);
    cursor = page.next_cursor;
  } while (cursor);

  return devices;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Sin datos";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "Sin datos"
    : parsed.toLocaleString("es-CL");
}

function formatDuration(start: string | null, end: string | null) {
  if (!start || !end) return "No disponible";
  const startTime = new Date(start).getTime();
  const endTime = new Date(end).getTime();
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime) {
    return "No disponible";
  }
  return `${Math.round((endTime - startTime) / 1000)} s`;
}

function isErrorLike(value: string | null | undefined) {
  return /ERROR|FALL|FAIL/i.test(value ?? "");
}

function describeError(error: unknown) {
  return error instanceof Error ? error.message : "No fue posible consultar FastAPI.";
}

function pageRange<T>(page: Page<T> | null) {
  if (!page || page.total === 0 || page.datos.length === 0) return "0 registros";
  return `${page.offset + 1}–${page.offset + page.datos.length} de ${page.total}`;
}

export default function MonitorRobotPage() {
  const miniAgent = useMiniAgent();
  const [executionPage, setExecutionPage] = useState<Page<Execution> | null>(null);
  const [jobPage, setJobPage] = useState<Page<Job> | null>(null);
  const [monitorDevices, setMonitorDevices] = useState<MonitorDevice[] | null>(null);
  const [monitorDeviceError, setMonitorDeviceError] = useState("");
  const [deviceActivity, setDeviceActivity] = useState<
    Record<string, DeviceActivity>
  >({});
  const [events, setEvents] = useState<SupervisorEvent[]>([]);
  const [eventsTotal, setEventsTotal] = useState<number | null>(null);
  const [completedCount, setCompletedCount] = useState<number | null>(null);
  const [failedCount, setFailedCount] = useState<number | null>(null);
  const [executionError, setExecutionError] = useState("");
  const [jobError, setJobError] = useState("");
  const [activityError, setActivityError] = useState("");
  const [executionOffset, setExecutionOffset] = useState(0);
  const [jobOffset, setJobOffset] = useState(0);
  const [eventOffset, setEventOffset] = useState(0);
  const [activityTab, setActivityTab] = useState<"events" | "alerts" | "errors">("events");
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const executionQuery = new URLSearchParams({
      limite: String(PAGE_SIZE),
      offset: String(executionOffset),
    });
    const jobQuery = new URLSearchParams({
      limite: String(PAGE_SIZE),
      offset: String(jobOffset),
    });
    const completedQuery = new URLSearchParams({
      estado: "completada",
      limite: "1",
      offset: "0",
    });
    const failedQuery = new URLSearchParams({
      estado: "fallida",
      limite: "1",
      offset: "0",
    });
    const [executions, jobs, completed, failed, activity, devices] =
      await Promise.allSettled([
        apiFetch<Page<Execution>>(`/api/ejecuciones?${executionQuery}`),
        apiFetch<Page<Job>>(`/api/monitor-robot/jobs?${jobQuery}`),
        apiFetch<Page<Execution>>(`/api/ejecuciones?${completedQuery}`),
        apiFetch<Page<Execution>>(`/api/ejecuciones?${failedQuery}`),
        getSupervisorEvents(200),
        fetchAllMonitorDevices(),
      ]);

    if (executions.status === "fulfilled") {
      setExecutionPage(executions.value);
      setExecutionError("");
    } else {
      setExecutionError(describeError(executions.reason));
    }

    if (jobs.status === "fulfilled") {
      setJobPage(jobs.value);
      setJobError("");
    } else {
      setJobError(describeError(jobs.reason));
    }

    if (completed.status === "fulfilled") {
      setCompletedCount(completed.value.total);
    } else {
      setCompletedCount(null);
    }

    if (failed.status === "fulfilled") {
      setFailedCount(failed.value.total);
    } else {
      setFailedCount(null);
    }

    if (activity.status === "fulfilled") {
      setEvents(activity.value.datos);
      setEventsTotal(activity.value.total);
      setActivityError("");
    } else {
      setEvents([]);
      setEventsTotal(null);
      setActivityError(describeError(activity.reason));
    }

    if (devices.status === "fulfilled") {
      setMonitorDevices(devices.value);
      setMonitorDeviceError("");
      const activities = await Promise.all(
        devices.value.map(async (device) => {
          const devicePath = `/api/monitor-robot/devices/${encodeURIComponent(device.device_id)}`;
          const [metrics, incidents] = await Promise.allSettled([
            apiFetch<MetricSamplePage>(
              `${devicePath}/metrics?limit=${MONITOR_READ_LIMIT}`,
            ),
            apiFetch<DeviceIncidentPage>(
              `${devicePath}/incidents?limit=${MONITOR_READ_LIMIT}`,
            ),
          ]);
          return [
            device.device_id,
            {
              metrics: metrics.status === "fulfilled" ? metrics.value : null,
              metricsError:
                metrics.status === "rejected"
                  ? describeError(metrics.reason)
                  : "",
              incidents:
                incidents.status === "fulfilled" ? incidents.value : null,
              incidentsError:
                incidents.status === "rejected"
                  ? describeError(incidents.reason)
                  : "",
            },
          ] as const;
        }),
      );
      setDeviceActivity(Object.fromEntries(activities));
    } else {
      setMonitorDevices(null);
      setDeviceActivity({});
      setMonitorDeviceError(describeError(devices.reason));
    }

    setLastUpdated(new Date().toLocaleString("es-CL"));
    setLoading(false);
  }, [executionOffset, jobOffset]);

  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 0);
    const interval = window.setInterval(() => void load(), 60000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [load]);

  const errorActivities = useMemo<ErrorActivity[]>(() => {
    const alertErrors = (miniAgent.state?.alertas ?? [])
      .filter((alert) => isErrorLike(alert.tipo))
      .map((alert) => ({
        id: `alert-${alert.id}`,
        source: "Alerta",
        date: alert.fecha,
        status: alert.tipo,
        detail: alert.descripcion ?? "Sin descripción",
      }));
    const eventErrors = events
      .filter((event) => isErrorLike(event.evento))
      .map((event) => ({
        id: `event-${event.id}`,
        source: "Evento",
        date: event.fecha,
        status: event.evento,
        detail: event.descripcion ?? "Sin descripción",
      }));
    const jobErrors = (jobPage?.datos ?? [])
      .filter((job) => isErrorLike(job.estado))
      .map((job) => ({
        id: `job-${job.id}`,
        source: "Trabajo",
        date: job.fecha_finalizacion ?? job.fecha_inicio ?? job.fecha_creacion,
        status: job.estado,
        detail: job.mensaje ?? job.clave_solicitud,
      }));
    return [...alertErrors, ...eventErrors, ...jobErrors].sort((a, b) => {
      const aTime = a.date ? new Date(a.date).getTime() : 0;
      const bTime = b.date ? new Date(b.date).getTime() : 0;
      return bTime - aTime;
    });
  }, [events, jobPage, miniAgent.state]);

  const visibleEvents = events.slice(eventOffset, eventOffset + PAGE_SIZE);
  const pageCount = executionPage?.total ?? null;
  const latestMonitorDevice = [...(monitorDevices ?? [])].sort((a, b) => {
    const aTime = a.last_seen_at ? new Date(a.last_seen_at).getTime() : 0;
    const bTime = b.last_seen_at ? new Date(b.last_seen_at).getTime() : 0;
    return bTime - aTime;
  })[0] ?? null;
  const onlineDeviceCount =
    monitorDevices?.filter((device) => device.connection_status === "online")
      .length ?? null;

  return (
    <div className="page monitor-page">
      <header className="monitor-page-heading">
        <div>
          <p className="monitor-eyebrow">METEOSTREAM · SUPERVISIÓN</p>
          <h1>Monitor Robot</h1>
          <p>Dispositivos, incidencias y ejecuciones consultados desde FastAPI.</p>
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
        <SectionHeading title="Indicadores principales" note="Conteos consultados directamente a FastAPI." />
        <div className="monitor-metrics-grid">
          <MetricCard
            icon={<Monitor size={19} />}
            label="Equipos registrados"
            value={monitorDeviceError ? null : monitorDevices?.length ?? null}
            note={monitorDeviceError ? "No disponible" : "Dispositivos provisionados"}
          />
          <MetricCard
            icon={<Network size={19} />}
            label="Equipos conectados"
            value={onlineDeviceCount}
            note="Estado calculado por FastAPI según el heartbeat"
            tone={onlineDeviceCount ? "petroleum" : "neutral"}
          />
          <MetricCard
            icon={<HardDrive size={19} />}
            label="Último computador"
            value={latestMonitorDevice?.hostname}
            note="Según el heartbeat más reciente"
          />
          <MetricCard
            icon={<Clock3 size={19} />}
            label="Último heartbeat"
            value={latestMonitorDevice?.last_seen_at ? formatDate(latestMonitorDevice.last_seen_at) : null}
            note="Fecha recibida y calculada por el backend"
          />
          <MetricCard
            icon={<Cpu size={19} />}
            label="Uso de CPU"
            value={latestMonitorDevice?.cpu_percent == null ? null : `${latestMonitorDevice.cpu_percent}%`}
            note="Última muestra recibida"
          />
          <MetricCard
            icon={<Database size={19} />}
            label="Uso de memoria RAM"
            value={latestMonitorDevice?.memory_percent == null ? null : `${latestMonitorDevice.memory_percent}%`}
            note="Última muestra recibida"
          />
          <MetricCard
            icon={<Activity size={19} />}
            label="Total de ejecuciones"
            value={pageCount}
            note="Total informado por el endpoint"
          />
          <MetricCard
            icon={<ShieldCheck size={19} />}
            label="Ejecuciones completadas"
            value={completedCount}
            note="Filtro estado=completada"
          />
          <MetricCard
            icon={<AlertTriangle size={19} />}
            label="Ejecuciones fallidas"
            value={failedCount}
            note="Filtro estado=fallida"
          />
        </div>
      </section>

      <section className="monitor-section">
        <SectionHeading
          title="Dispositivos, métricas e incidencias"
          note="Identidad, conectividad y estado provienen del historial de heartbeats de Monitor Robot."
        />
        {monitorDeviceError ? (
          <EmptyState title="No se pudieron consultar los dispositivos" detail={monitorDeviceError} />
        ) : monitorDevices === null ? (
          <EmptyState title="Consultando dispositivos…" />
        ) : monitorDevices.length === 0 ? (
          <EmptyState title="No disponible: no hay dispositivos registrados en Monitor Robot." />
        ) : (
          <div className="monitor-device-list">
            {monitorDevices.map((device) => {
              const activity = deviceActivity[device.device_id];
              const operatingSystem = device.operating_system
                ? `${device.operating_system.name} ${device.operating_system.version} · ${device.operating_system.architecture}`
                : null;
              const connectionLabel = {
                online: "Conectado",
                disconnected: "Desconectado",
                never_seen: "Sin heartbeat",
              }[device.connection_status];

              return (
                <article className="monitor-card" key={device.device_id}>
                  <h2>{device.hostname ?? "Nombre de equipo no disponible"}</h2>
                  <DefinitionList
                    items={[
                      ["Device ID", device.device_id],
                      ["Sistema operativo", operatingSystem],
                      ["Estado de conexión", connectionLabel],
                      ["Última comunicación", device.last_seen_at],
                      ["Estado del agente", device.agent_status],
                      ["Estado de RocketBot", device.rocketbot_status],
                      ["CPU actual", device.cpu_percent == null ? null : `${device.cpu_percent}%`],
                      ["RAM actual", device.memory_percent == null ? null : `${device.memory_percent}%`],
                      ["Versión del agente", device.agent_version],
                    ]}
                  />
                  <div className="monitor-two-columns monitor-device-history">
                    <section>
                      <h3>Historial de CPU y RAM</h3>
                      {!activity ? (
                        <EmptyState title="Consultando muestras…" />
                      ) : (
                        <ActivityTable
                          error={activity.metricsError}
                          emptyText="No disponible: no hay muestras históricas de CPU/RAM."
                          headers={["Muestra recibida", "CPU", "RAM"]}
                          rows={(activity.metrics?.items ?? []).map((sample) => [
                            formatDate(sample.received_at),
                            sample.cpu_percent == null ? "No disponible" : `${sample.cpu_percent}%`,
                            sample.memory_percent == null ? "No disponible" : `${sample.memory_percent}%`,
                          ])}
                          footer={
                            activity.metrics ? (
                              <p className="monitor-source-note">
                                Se muestran {activity.metrics.items.length} de {activity.metrics.total} muestras recibidas.
                              </p>
                            ) : null
                          }
                        />
                      )}
                    </section>
                    <section>
                      <h3>Incidentes del dispositivo</h3>
                      {!activity ? (
                        <EmptyState title="Consultando incidentes…" />
                      ) : (
                        <ActivityTable
                          error={activity.incidentsError}
                          emptyText="No disponible: no hay incidentes registrados."
                          headers={["Fecha", "Categoría", "Estado", "Descripción"]}
                          rows={(activity.incidents?.items ?? []).map((incident) => [
                            formatDate(incident.occurred_at),
                            incident.category,
                            incident.status,
                            incident.description,
                          ])}
                        />
                      )}
                    </section>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="monitor-section">
        <SectionHeading
          title="Registro de actividad y alertas"
          note="Los eventos, alertas y trabajos se muestran como fuentes independientes."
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

          {activityTab === "events" ? (
            <ActivityTable
              error={activityError}
              emptyText="El endpoint de eventos no devolvió registros."
              headers={["Fecha", "Tipo", "Trabajo", "Agente", "Descripción"]}
              rows={visibleEvents.map((event) => [
                formatDate(event.fecha),
                event.evento,
                event.trabajo_id ?? "Sin datos",
                event.agente_id,
                event.descripcion ?? "Sin descripción",
              ])}
              footer={events.length > 0 ? (
                <LocalPager
                  label={`${eventOffset + 1}–${Math.min(eventOffset + PAGE_SIZE, events.length)} de ${events.length} eventos recibidos${eventsTotal != null && eventsTotal > events.length ? ` · total API ${eventsTotal}` : ""}`}
                  offset={eventOffset}
                  limit={PAGE_SIZE}
                  total={events.length}
                  onOffsetChange={setEventOffset}
                  disabled={loading}
                />
              ) : null}
            />
          ) : activityTab === "alerts" ? (
            <ActivityTable
              error={!miniAgent.apiConnected && !miniAgent.loading ? "No hay conexión con el supervisor." : ""}
              emptyText="El supervisor no devolvió alertas."
              headers={["Fecha", "Tipo", "Trabajo", "Descripción"]}
              rows={(miniAgent.state?.alertas ?? []).map((alert) => [
                formatDate(alert.fecha),
                alert.tipo,
                alert.trabajo_id ?? "Sin identificador",
                alert.descripcion ?? "Sin descripción",
              ])}
            />
          ) : (
            <ActivityTable
              error={activityError || jobError}
              emptyText="No hay errores en las alertas, eventos y trabajos consultados."
              headers={["Fecha", "Fuente", "Estado", "Detalle"]}
              rows={errorActivities.slice(0, PAGE_SIZE).map((error) => [
                formatDate(error.date),
                error.source,
                error.status,
                error.detail,
              ])}
              footer={errorActivities.length > PAGE_SIZE ? (
                <p className="monitor-source-note">Se muestran los {PAGE_SIZE} errores más recientes encontrados en los datos recibidos.</p>
              ) : null}
            />
          )}
        </article>
      </section>

      <section className="monitor-section">
        <SectionHeading
          title="Historiales detallados de RocketBot"
          note="Ejecuciones y trabajos se consultan y paginan por separado, sin vincular registros."
        />
        <details className="monitor-history-disclosure">
          <summary>
            <span>Historial de ejecuciones</span>
            <strong>{executionPage?.total ?? "Sin datos"}</strong>
          </summary>
          <HistoryPanel
            title="Ejecuciones RocketBot"
            page={executionPage}
            error={executionError}
            loading={loading && executionPage === null && executionError === ""}
            offset={executionOffset}
            onOffsetChange={setExecutionOffset}
            renderRow={(execution) => (
              <tr key={execution.id}>
                <td>{execution.clave_ejecucion ?? `#${execution.id}`}</td>
                <td>{execution.computador ?? "Sin datos"}</td>
                <td>{execution.estado ?? "Sin datos"}</td>
                <td>{formatDate(execution.fecha_inicio)}</td>
                <td>{formatDate(execution.fecha_fin)}</td>
                <td>{execution.duracion_segundos == null ? "No disponible" : `${execution.duracion_segundos} s`}</td>
                <td>{execution.estaciones_procesadas ?? "Sin datos"}</td>
                <td>{execution.alertas_detectadas ?? "Sin datos"}</td>
                <td>{execution.semaforo_global ?? "Sin datos"}</td>
                <td>{execution.mensaje ?? "No disponible"}</td>
              </tr>
            )}
            headers={(
              <thead>
                <tr>
                  <th>Clave / ID</th>
                  <th>Computador</th>
                  <th>Estado</th>
                  <th>Inicio</th>
                  <th>Término</th>
                  <th>Duración</th>
                  <th>Estaciones</th>
                  <th>Alertas</th>
                  <th>Semáforo global</th>
                  <th>Detalle / error</th>
                </tr>
              </thead>
            )}
            totalLabel={pageRange(executionPage)}
          />
        </details>

        <details className="monitor-history-disclosure">
          <summary>
            <span>Historial de trabajos</span>
            <strong>{jobPage?.total ?? "Sin datos"}</strong>
          </summary>
          <HistoryPanel
            title="Trabajos"
            page={jobPage}
            error={jobError}
            loading={loading && jobPage === null && jobError === ""}
            offset={jobOffset}
            onOffsetChange={setJobOffset}
            renderRow={(job) => (
              <tr key={job.id}>
                <td>{job.clave_solicitud}</td>
                <td>{job.tipo}</td>
                <td>{job.robot}</td>
                <td>{job.estado}</td>
                <td>{job.agente_id ?? "Sin datos"}</td>
                <td>{formatDate(job.fecha_inicio)}</td>
                <td>{formatDate(job.fecha_finalizacion)}</td>
                <td>{formatDuration(job.fecha_inicio, job.fecha_finalizacion)}</td>
                <td>{job.mensaje ?? "Sin mensaje"}</td>
              </tr>
            )}
            headers={(
              <thead>
                <tr>
                  <th>Clave de solicitud</th>
                  <th>Tipo</th>
                  <th>Robot</th>
                  <th>Estado</th>
                  <th>Agente</th>
                  <th>Inicio</th>
                  <th>Término</th>
                  <th>Duración</th>
                  <th>Mensaje</th>
                </tr>
              </thead>
            )}
            totalLabel={pageRange(jobPage)}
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
  icon: React.ReactNode;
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
        <strong>{value == null || value === "" ? "Sin datos" : value}</strong>
        <small>{note}</small>
      </div>
    </article>
  );
}

function DefinitionList({ items }: { items: Array<[string, string | null]> }) {
  return (
    <dl className="monitor-definition-list">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ? formatDateOrText(label, value) : "No disponible"}</dd>
        </div>
      ))}
    </dl>
  );
}

function formatDateOrText(label: string, value: string) {
  return label === "Última comunicación" ? formatDate(value) : value;
}

function ActivityTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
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

function ActivityTable({
  headers,
  rows,
  error,
  emptyText,
  footer,
}: {
  headers: string[];
  rows: Array<Array<string | number>>;
  error?: string;
  emptyText: string;
  footer?: React.ReactNode;
}) {
  if (error) {
    return <EmptyState title="No se pudo consultar esta actividad" detail={error} />;
  }
  if (rows.length === 0) {
    return <EmptyState title={emptyText} />;
  }
  return (
    <>
      <div className="monitor-table-wrap">
        <table className="monitor-table">
          <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${String(row[0])}-${index}`}>
                {row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer}
    </>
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

function LocalPager({
  label,
  offset,
  limit,
  total,
  onOffsetChange,
  disabled,
}: {
  label: string;
  offset: number;
  limit: number;
  total: number;
  onOffsetChange: (offset: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="monitor-pager">
      <span>{label}</span>
      <div>
        <button type="button" disabled={offset === 0 || disabled} onClick={() => onOffsetChange(Math.max(0, offset - limit))}>
          <ChevronLeft size={15} /> Anterior
        </button>
        <button type="button" disabled={offset + limit >= total || disabled} onClick={() => onOffsetChange(offset + limit)}>
          Siguiente <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}

function HistoryPanel<T>({
  title,
  page,
  error,
  loading,
  offset,
  onOffsetChange,
  renderRow,
  headers,
  totalLabel,
}: {
  title: string;
  page: Page<T> | null;
  error: string;
  loading: boolean;
  offset: number;
  onOffsetChange: (offset: number) => void;
  renderRow: (item: T) => React.ReactNode;
  headers: React.ReactNode;
  totalLabel: string;
}) {
  return (
    <div className="monitor-history-panel">
      <div className="monitor-history-title">
        <h3>{title}</h3>
        <span>{totalLabel}</span>
      </div>
      {error ? (
        <EmptyState title="No se pudo consultar este historial" detail={error} />
      ) : loading ? (
        <EmptyState title="Consultando historial…" />
      ) : page && page.datos.length > 0 ? (
        <>
          <div className="monitor-table-wrap">
            <table className="monitor-table">
              {headers}
              <tbody>{page.datos.map(renderRow)}</tbody>
            </table>
          </div>
          <LocalPager
            label={pageRange(page)}
            offset={offset}
            limit={PAGE_SIZE}
            total={page.total}
            onOffsetChange={onOffsetChange}
            disabled={loading}
          />
        </>
      ) : (
        <EmptyState title={page ? "No hay registros en esta página." : "Sin datos."} />
      )}
    </div>
  );
}
