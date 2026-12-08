"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { CalendarDays, ChevronDown, ChevronUp, Download, FileSpreadsheet, ShieldAlert, UsersRound, X } from "lucide-react";
import ExecutionSummary from "@/src/components/dashboard/ExecutionSummary";
import LogsPage from "@/app/logs/page";
import ExecutionsHistory from "@/src/components/dashboard/ExecutionsHistory";

function dateValue(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

type HistoricalReport = {
  id: string;
  filename: string;
  generatedAt: string;
  downloadUrl: string;
  sizeBytes: number | null;
};

type EmailRecipient = {
  id: string;
  nombre: string | null;
  email: string;
};

async function fetchEmailRecipients(): Promise<EmailRecipient[]> {
  const response = await fetch("/api/email/destinatarios", {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const detail =
      typeof payload === "object" &&
      payload !== null &&
      "detail" in payload &&
      typeof payload.detail === "string"
        ? payload.detail
        : "No fue posible consultar los destinatarios.";
    throw new Error(detail);
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("datos" in payload) ||
    !Array.isArray(payload.datos)
  ) {
    throw new Error("La respuesta de destinatarios tiene un formato inválido.");
  }
  return payload.datos.map((item: unknown) => {
    if (
      typeof item !== "object" ||
      item === null ||
      !("id" in item) ||
      typeof item.id !== "string" ||
      !("nombre" in item) ||
      !(item.nombre === null || typeof item.nombre === "string") ||
      !("email" in item) ||
      typeof item.email !== "string"
    ) {
      throw new Error("La respuesta contiene un destinatario inválido.");
    }
    return { id: item.id, nombre: item.nombre, email: item.email };
  });
}

export default function MonitoringCenter() {
  const [expanded, setExpanded] = useState(false);
  const [subject, setSubject] = useState("METEOSTREAM - Reporte climático y sísmico");
  const [body, setBody] = useState("Estimado/a:\n\nAdjunto el reporte consolidado disponible de METEOSTREAM.\n\nSaludos cordiales,\n\nSistema METEOSTREAM Clima Chile.");
  const [emailAdminState, setEmailAdminState] = useState<"checking" | "anonymous" | "authenticated">("checking");
  const [emailAdminExpiresAt, setEmailAdminExpiresAt] = useState<number | null>(null);
  const [emailAdminPassword, setEmailAdminPassword] = useState("");
  const [emailAdminBusy, setEmailAdminBusy] = useState(false);
  const [emailAdminError, setEmailAdminError] = useState("");
  const [emailSendBusy, setEmailSendBusy] = useState(false);
  const [emailSendMessage, setEmailSendMessage] = useState("");
  const [emailSendError, setEmailSendError] = useState("");
  const [emailRecipients, setEmailRecipients] = useState<EmailRecipient[]>([]);
  const [emailRecipientsLoading, setEmailRecipientsLoading] = useState(false);
  const [emailRecipientsError, setEmailRecipientsError] = useState("");
  const [selectedEmailRecipientIds, setSelectedEmailRecipientIds] = useState<string[]>([]);
  const [recipientsOpen, setRecipientsOpen] = useState(false);
  const [selectedAttachmentId, setSelectedAttachmentId] = useState("");
  const [attachmentOpen, setAttachmentOpen] = useState(false);
  const [reports, setReports] = useState<HistoricalReport[]>([]);
  const [reportsDate, setReportsDate] = useState("");
  const [reportsPage, setReportsPage] = useState(1);
  const [loadingReports, setLoadingReports] = useState(true);
  const [reportsError, setReportsError] = useState("");
  const reportsDatePicker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!expanded) return;
    let active = true;
    async function checkEmailAdminSession() {
      setEmailAdminState("checking");
      setEmailAdminError("");
      try {
        const response = await fetch("/api/email/session", {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        const payload: unknown = await response.json();
        const expiresAt =
          typeof payload === "object" &&
          payload !== null &&
          "expiresAt" in payload &&
          typeof payload.expiresAt === "number" &&
          Number.isSafeInteger(payload.expiresAt)
            ? payload.expiresAt
            : null;
        const authenticated =
          response.ok &&
          typeof payload === "object" &&
          payload !== null &&
          "authenticated" in payload &&
          payload.authenticated === true &&
          expiresAt !== null &&
          expiresAt * 1000 > Date.now();
        if (!active) return;
        if (!authenticated) {
          setEmailAdminState("anonymous");
          setEmailAdminExpiresAt(null);
          setEmailRecipients([]);
          setSelectedEmailRecipientIds([]);
          return;
        }
        setEmailAdminState("authenticated");
        setEmailAdminExpiresAt(expiresAt);
        setEmailRecipientsLoading(true);
        try {
          const recipients = await fetchEmailRecipients();
          if (active) setEmailRecipients(recipients);
        } catch (error) {
          if (active) {
            setEmailRecipients([]);
            setEmailRecipientsError(
              error instanceof Error
                ? error.message
                : "No fue posible consultar los destinatarios.",
            );
          }
        } finally {
          if (active) setEmailRecipientsLoading(false);
        }
      } catch {
        if (active) {
          setEmailAdminState("anonymous");
          setEmailAdminExpiresAt(null);
          setEmailAdminError("No se pudo verificar la sesión administrativa.");
        }
      }
    }
    void checkEmailAdminSession();
    return () => {
      active = false;
    };
  }, [expanded]);

  useEffect(() => {
    if (emailAdminState !== "authenticated" || emailAdminExpiresAt === null) return;
    let active = true;
    async function revalidateEmailAdminSession() {
      try {
        const response = await fetch("/api/email/session", {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        const payload: unknown = await response.json();
        const valid =
          response.ok &&
          typeof payload === "object" &&
          payload !== null &&
          "authenticated" in payload &&
          payload.authenticated === true &&
          "expiresAt" in payload &&
          typeof payload.expiresAt === "number" &&
          payload.expiresAt * 1000 > Date.now();
        if (!active) return;
        if (!valid) {
          setEmailAdminState("anonymous");
          setEmailAdminExpiresAt(null);
          setEmailRecipients([]);
          setSelectedEmailRecipientIds([]);
          return;
        }
        setEmailAdminExpiresAt(payload.expiresAt as number);
      } catch {
        if (active) {
          setEmailAdminState("anonymous");
          setEmailAdminExpiresAt(null);
          setEmailRecipients([]);
          setSelectedEmailRecipientIds([]);
        }
      }
    }
    const delay = Math.max(0, emailAdminExpiresAt * 1000 - Date.now());
    const timeoutId = window.setTimeout(
      () => void revalidateEmailAdminSession(),
      delay,
    );
    const onFocus = () => void revalidateEmailAdminSession();
    window.addEventListener("focus", onFocus);
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      window.removeEventListener("focus", onFocus);
    };
  }, [emailAdminState, emailAdminExpiresAt]);

  async function startEmailAdminSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailAdminBusy(true);
    setEmailAdminError("");
    setEmailRecipientsError("");
    try {
      const response = await fetch("/api/email/session", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({ password: emailAdminPassword }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const detail =
          typeof payload === "object" &&
          payload !== null &&
          "detail" in payload &&
          typeof payload.detail === "string"
            ? payload.detail
            : "No fue posible iniciar la sesión administrativa.";
        throw new Error(detail);
      }
      const expiresAt =
        typeof payload === "object" &&
        payload !== null &&
        "expiresAt" in payload &&
        typeof payload.expiresAt === "number" &&
        Number.isSafeInteger(payload.expiresAt) &&
        payload.expiresAt * 1000 > Date.now()
          ? payload.expiresAt
          : null;
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("authenticated" in payload) ||
        payload.authenticated !== true ||
        expiresAt === null
      ) {
        throw new Error("La respuesta de sesión administrativa es inválida.");
      }
      setEmailAdminPassword("");
      setEmailAdminState("authenticated");
      setEmailAdminExpiresAt(expiresAt);
      setEmailRecipientsLoading(true);
      setEmailRecipients(await fetchEmailRecipients());
      setSelectedEmailRecipientIds([]);
    } catch (error) {
      setEmailAdminError(
        error instanceof Error
          ? error.message
          : "No fue posible iniciar la sesión administrativa.",
      );
    } finally {
      setEmailAdminPassword("");
      setEmailRecipientsLoading(false);
      setEmailAdminBusy(false);
    }
  }

  async function endEmailAdminSession() {
    setEmailAdminBusy(true);
    setEmailAdminError("");
    try {
      const response = await fetch("/api/email/session", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error("No fue posible cerrar la sesión.");
      setEmailAdminState("anonymous");
      setEmailAdminExpiresAt(null);
      setEmailRecipients([]);
      setSelectedEmailRecipientIds([]);
      setEmailAdminPassword("");
    } catch (error) {
      setEmailAdminError(
        error instanceof Error ? error.message : "No fue posible cerrar la sesión.",
      );
    } finally {
      setEmailAdminBusy(false);
    }
  }

  async function sendEmailReport() {
    setEmailSendBusy(true);
    setEmailSendMessage("");
    setEmailSendError("");
    try {
      const response = await fetch("/api/email/send", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          recipientIds: selectedEmailRecipientIds,
          attachmentId: selectedAttachmentId,
          subject,
          message: body,
        }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const detail = typeof payload === "object" && payload !== null && "detail" in payload && typeof payload.detail === "string"
          ? payload.detail
          : "No fue posible enviar el correo.";
        if (response.status === 401) {
          setEmailAdminState("anonymous");
          setEmailAdminExpiresAt(null);
          setEmailRecipients([]);
          setSelectedEmailRecipientIds([]);
        }
        throw new Error(detail);
      }
      if (typeof payload !== "object" || payload === null || !("sent" in payload) || payload.sent !== true) {
        throw new Error("El servidor no confirmó el envío del correo.");
      }
      setEmailSendMessage("detail" in payload && typeof payload.detail === "string" ? payload.detail : "Correo aceptado por Gmail para los destinatarios seleccionados.");
    } catch (error) {
      setEmailSendError(error instanceof TypeError ? "No fue posible comunicarse con el servicio de envío." : error instanceof Error ? error.message : "No fue posible enviar el correo.");
    } finally {
      setEmailSendBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function loadDriveReports() {
      setLoadingReports(true);
      setReportsError("");
      try {
        const response = await fetch("/api/drive/files", {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        const payload: unknown = await response.json();
        if (!response.ok) {
          const message =
            typeof payload === "object" &&
            payload !== null &&
            "error" in payload &&
            typeof payload.error === "string"
              ? payload.error
              : "No fue posible consultar los archivos de Google Drive.";
          throw new Error(message);
        }
        if (
          typeof payload !== "object" ||
          payload === null ||
          !("archivos" in payload) ||
          !Array.isArray(payload.archivos)
        ) {
          throw new Error("La respuesta de Google Drive tiene un formato inválido.");
        }

        const nextReports = payload.archivos.map((value: unknown) => {
          if (typeof value !== "object" || value === null) {
            throw new Error("La respuesta contiene un archivo inválido.");
          }
          const file = value as Record<string, unknown>;
          if (
            typeof file.id !== "string" ||
            typeof file.nombre !== "string" ||
            typeof file.fecha_creacion !== "string" ||
            !(file.tamano_bytes === undefined || (typeof file.tamano_bytes === "number" && Number.isSafeInteger(file.tamano_bytes) && file.tamano_bytes >= 0))
          ) {
            throw new Error("La respuesta contiene metadatos incompletos.");
          }
          return {
            id: file.id,
            filename: file.nombre,
            generatedAt: file.fecha_creacion,
            downloadUrl: "/api/drive/files/" + encodeURIComponent(file.id) + "/download",
            sizeBytes: typeof file.tamano_bytes === "number" ? file.tamano_bytes : null,
          };
        }).filter((report: HistoricalReport) => /^clima_consolidado_\d{4}-\d{2}-\d{2}(?:_\d{6})?\.xlsx$/i.test(report.filename) && report.filename.toLowerCase() !== "maestro_umbrales_clima.xlsx");
        nextReports.sort(
          (left: HistoricalReport, right: HistoricalReport) =>
            Date.parse(right.generatedAt) - Date.parse(left.generatedAt),
        );
        if (active) {
          setReports(nextReports);
          setReportsPage(1);
        }
      } catch (caught) {
        if (active) {
          setReports([]);
          setReportsError(
            caught instanceof Error
              ? caught.message
              : "No fue posible consultar los archivos de Google Drive.",
          );
        }
      } finally {
        if (active) setLoadingReports(false);
      }
    }
    void loadDriveReports();
    return () => {
      active = false;
    };
  }, []);
  const visibleReports = useMemo(() => reports.filter((report) => { if (!reportsDate) return true; const created = new Date(report.generatedAt); return !Number.isNaN(created.getTime()) && dateValue(created) === reportsDate; }), [reports, reportsDate]);
  const reportPageCount = Math.ceil(visibleReports.length / 5);
  const pageReports = visibleReports.slice((reportsPage - 1) * 5, reportsPage * 5);
  const emailAdminSessionValid = emailAdminState === "authenticated" && emailAdminExpiresAt !== null && emailAdminExpiresAt * 1000 > Date.now();
  const selectedAttachment = reports.find((report) => report.id === selectedAttachmentId);
  const canSendEmail = emailAdminSessionValid && !emailSendBusy && !emailAdminBusy && selectedEmailRecipientIds.length > 0 && selectedEmailRecipientIds.every((id) => emailRecipients.some((recipient) => recipient.id === id)) && subject.trim().length > 0 && subject.length <= 200 && body.trim().length > 0 && body.length <= 20000 && Boolean(selectedAttachment) && !loadingReports && !reportsError;

  return (
    <div className="page monitoring-center">
      <div className="page-heading">
        <div><p className="eyebrow">METEOSTREAM CLIMA CHILE</p><h1>Centro de Monitoreo</h1><p className="center-intro">Ejecuciones, actividad y reportes del sistema.</p></div>
      </div>

      <section className="center-section">
        <div className="center-section-heading"><div><p className="eyebrow">ESTADO OPERACIONAL</p><h2>Última ejecución</h2></div></div>
        <ExecutionSummary />
      </section>

      <section className="center-section">
        <details className="monitor-history-disclosure">
          <summary><span>Registro de actividad</span><ChevronDown size={19} aria-hidden="true" /></summary>
          <div className="monitor-history-panel"><LogsPage embedded /></div>
        </details>
      </section>

      <section className="center-section">
        <details className="monitor-history-disclosure">
          <summary><span>Ejecuciones</span><ChevronDown size={19} aria-hidden="true" /></summary>
          <div className="monitor-history-panel"><ExecutionsHistory embedded /></div>
        </details>
      </section>

      <section className="center-section" id="envio-reporte">
        <article className="panel email-entry">
          <button className="email-toggle" type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded}>
            <span className="email-toggle-copy"><strong>Enviar reporte por correo</strong></span>
            <span className="email-toggle-chevron">{expanded ? <ChevronUp size={19} /> : <ChevronDown size={19} />}</span>
          </button>
          {expanded && <div className="email-form">
            <div className="email-security-note"><ShieldAlert size={19} /><span>{emailAdminState === "authenticated" ? "Sesión administrativa activa. Los destinatarios y el archivo se verificarán nuevamente antes del envío." : emailAdminState === "checking" ? "Verificando la sesión administrativa…" : "Inicia una sesión administrativa para consultar destinatarios activos."}</span></div>
            {emailAdminState === "anonymous" && <form className="email-fields" onSubmit={startEmailAdminSession}>
              <label className="email-wide"><span>Contraseña administrativa</span><input type="password" value={emailAdminPassword} onChange={(event) => setEmailAdminPassword(event.target.value)} autoComplete="current-password" maxLength={1024} required disabled={emailAdminBusy} /></label>
              <button className="primary-button full-button email-submit" type="submit" disabled={emailAdminBusy || !emailAdminPassword}>{emailAdminBusy ? "Verificando…" : "Iniciar sesión administrativa"}</button>
            </form>}
            {emailAdminError && <p className="email-disabled-help" role="alert">{emailAdminError}</p>}
            <div className="email-fields">
              <div className="email-wide recipient-field">
                <span className="recipient-field-title">Destinatarios</span>
                <div className="recipient-picker">
                  <button className="recipient-picker-trigger" type="button" onClick={() => setRecipientsOpen((open) => !open)} aria-expanded={recipientsOpen} aria-haspopup="listbox" disabled={emailAdminState !== "authenticated" || emailRecipientsLoading || emailRecipients.length === 0}>
                    <UsersRound size={18} aria-hidden="true" />
                    <span>Seleccionar destinatarios</span>
                    <ChevronDown size={17} aria-hidden="true" />
                  </button>
                  {recipientsOpen && <div className="recipient-picker-menu" role="listbox" aria-multiselectable="true" aria-label="Destinatarios activos">
                    {emailRecipients.map((recipient) => <label className="recipient-option" key={recipient.id}>
                      <input type="checkbox" checked={selectedEmailRecipientIds.includes(recipient.id)} onChange={(event) => { setSelectedEmailRecipientIds((selected) => event.target.checked ? [...selected, recipient.id] : selected.filter((id) => id !== recipient.id)); setRecipientsOpen(false); }} />
                      <span><strong>{recipient.nombre?.trim() || recipient.email}</strong>{recipient.nombre?.trim() && <small>{recipient.email}</small>}</span>
                    </label>)}
                  </div>}
                </div>
                <div className="recipient-selection" aria-live="polite">{selectedEmailRecipientIds.length ? emailRecipients.filter((recipient) => selectedEmailRecipientIds.includes(recipient.id)).map((recipient) => <span className="recipient-chip" key={recipient.id}><span className="recipient-chip-copy"><strong>{recipient.nombre?.trim() || recipient.email}</strong>{recipient.nombre?.trim() && <small>{recipient.email}</small>}</span><button type="button" onClick={() => setSelectedEmailRecipientIds((selected) => selected.filter((id) => id !== recipient.id))} aria-label={`Quitar ${recipient.nombre?.trim() || recipient.email}`} title="Quitar destinatario"><X size={13} aria-hidden="true" /></button></span>) : <small className="field-help">{emailRecipientsError || (emailRecipientsLoading ? "Consultando destinatarios…" : emailAdminState === "authenticated" ? "No hay destinatarios seleccionados." : "Inicia sesión para consultar destinatarios activos.")}</small>}</div>
              </div>
              <label className="email-wide"><span>Asunto</span><input value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
              <label className="email-wide"><span>Mensaje</span><textarea rows={6} value={body} onChange={(event) => setBody(event.target.value)} /></label>
            </div>
            {emailAdminState === "authenticated" && <button className="primary-button full-button" type="button" onClick={endEmailAdminSession} disabled={emailAdminBusy}>Cerrar sesión administrativa</button>}
            <div className="attachment-block recipient-field">
              <span className="recipient-field-title">Excel adjunto</span>
              <div className="recipient-picker">
                <button className="recipient-picker-trigger" type="button" onClick={() => setAttachmentOpen((open) => !open)} aria-expanded={attachmentOpen} aria-haspopup="listbox" disabled={loadingReports || Boolean(reportsError) || reports.length === 0}>
                  <FileSpreadsheet size={18} aria-hidden="true" />
                  <span>{selectedAttachment?.filename ?? "Escoger reporte"}</span>
                  <ChevronDown size={17} aria-hidden="true" />
                </button>
                {attachmentOpen && <div className="recipient-picker-menu" role="radiogroup" aria-label="Reportes consolidados disponibles">
                  {reports.slice(0, 3).map((report) => <label className="recipient-option" key={report.id}>
                    <input type="radio" name="email-attachment" value={report.id} checked={selectedAttachmentId === report.id} onChange={() => { setSelectedAttachmentId(report.id); setAttachmentOpen(false); }} />
                    <FileSpreadsheet size={16} aria-hidden="true" />
                    <span><strong>{report.filename}</strong><small>{report.filename.match(/\d{4}-\d{2}-\d{2}/)?.[0] || new Date(report.generatedAt).toLocaleDateString("es-CL")}{report.sizeBytes !== null ? ` · ${(report.sizeBytes / 1024).toFixed(1)} KB` : ""}</small></span>
                  </label>)}
                </div>}
              </div>
              {loadingReports ? <div className="attachment-preview"><span>Consultando reportes en Google Drive…</span></div> : reportsError ? <div className="attachment-preview attachment-error" role="alert"><span>{reportsError}</span></div> : reports.length === 0 ? <div className="attachment-preview"><span>No hay reportes consolidados disponibles en Google Drive.</span></div> : <div className="attachment-preview"><div><strong>Adjunto seleccionado</strong><span>{selectedAttachment?.filename ?? "Escoger reporte"}</span></div>{selectedAttachment && <a className="report-download-button" href={selectedAttachment.downloadUrl} aria-label={`Descargar ${selectedAttachment.filename}`} title="Descargar original"><Download size={17} /></a>}</div>}
            </div>
            <button className="primary-button full-button email-submit" type="button" onClick={() => void sendEmailReport()} disabled={!canSendEmail}>{emailSendBusy ? "Enviando…" : "Enviar correo"}</button>
            {emailSendMessage && <p className="email-send-message" role="status">{emailSendMessage}</p>}
            {emailSendError && <p className="email-send-error" role="alert">{emailSendError}</p>}
          </div>}
        </article>
      </section>

      <section className="center-section report-history-section">
        <details className="monitor-history-disclosure">
          <summary><span>Excel y reportes</span><ChevronDown size={19} aria-hidden="true" /></summary>
          <div className="monitor-history-panel">
            <article className="panel report-history-panel">
              <div className="report-history-toolbar">
                <button type="button" className="activity-categories-button active" onClick={() => { setReportsDate(""); setReportsPage(1); }}>Todos</button>
                <span className="activity-date-control">
                  <button type="button" className={reportsDate ? "activity-date-button selected" : "activity-date-button"} onClick={() => { const picker = reportsDatePicker.current; if (!picker) return; if ("showPicker" in picker && typeof picker.showPicker === "function") picker.showPicker(); else picker.click(); }} aria-label={reportsDate ? `Cambiar fecha, seleccionada ${reportsDate}` : "Filtrar reportes por fecha"} title={reportsDate || "Filtrar por fecha"}><CalendarDays size={17} /></button>
                  <input ref={reportsDatePicker} className="activity-date-native" type="date" value={reportsDate} onChange={(event) => { setReportsDate(event.target.value); setReportsPage(1); }} aria-label="Fecha de generación del reporte" />
                </span>
              </div>
              <div className="table-wrap report-history-table-wrap"><table className="data-table report-history-table"><thead><tr><th>Nombre del archivo</th><th>Fecha de creación</th><th>Descarga</th></tr></thead><tbody>
                {loadingReports ? <tr><td colSpan={3}><div className="report-history-state">Consultando reportes disponibles…</div></td></tr> : reportsError ? <tr><td colSpan={3}><div className="report-history-state error">{reportsError}</div></td></tr> : pageReports.length ? pageReports.map((report) => <tr key={report.id}><td><span className="report-file-name"><FileSpreadsheet size={16} />{report.filename}</span></td><td>{new Date(report.generatedAt).toLocaleString("es-CL", { hourCycle: "h23" })}</td><td><a className="report-download-button" href={report.downloadUrl} aria-label={`Descargar ${report.filename}`} title="Descargar"><Download size={17} /></a></td></tr>) : <tr><td colSpan={3}><div className="report-history-state"><FileSpreadsheet size={20} /><strong>No hay archivos Excel disponibles en Google Drive.</strong></div></td></tr>}
              </tbody></table></div>
              {!loadingReports && !reportsError && reportPageCount > 1 && <div className="list-pagination report-history-pagination"><div><button type="button" onClick={() => setReportsPage((current) => Math.max(1, current - 1))} disabled={reportsPage <= 1}>Anterior</button><span>Página {reportsPage} de {reportPageCount}</span><button type="button" onClick={() => setReportsPage((current) => Math.min(reportPageCount, current + 1))} disabled={reportsPage >= reportPageCount}>Siguiente</button></div></div>}
            </article>
          </div>
        </details>
      </section>

    </div>
  );
}
