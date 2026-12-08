import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import nodemailer from "nodemailer";
import {
  downloadDriveFile,
  DriveIntegrationError,
  listDriveFiles,
} from "@/src/server/googleAppsScriptDrive";
import { getEmailAdminSessionExpiresAt } from "@/src/server/emailAdminSession";
import { getActiveEmailRecipients } from "@/src/server/emailRecipients";
import {
  EmailIdempotencyError,
  type EmailIdempotencyErrorCode,
  verifyEmailIdempotencyConnection,
} from "@/src/server/emailSendIdempotency";
import {
  getEmailPayloadFingerprint,
  markEmailSend,
  reserveEmailSend,
} from "@/src/server/emailSendIdempotency";

const noStoreHeaders = { "Cache-Control": "no-store" };
const EXCEL_MIME_TYPES = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
]);
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

type ExecutionSnapshot = {
  status: string;
  date: string;
  team: string;
  duration: string;
  stations: string;
  alerts: string;
};

function jsonError(detail: string, status: number) {
  return Response.json({ detail }, { status, headers: noStoreHeaders });
}

function idempotencyErrorResponse(error: unknown) {
  const code: EmailIdempotencyErrorCode = error instanceof EmailIdempotencyError
    ? error.code
    : "connection-failed";
  switch (code) {
    case "configuration-missing-url":
    case "configuration-missing-token":
    case "configuration-invalid-url":
    case "configuration-invalid-protocol":
    case "configuration-invalid-host":
    case "configuration-url-has-query-or-fragment":
    case "configuration-url-has-userinfo":
      return jsonError("El control de duplicados no está configurado correctamente en el servidor.", 503);
    case "credentials-rejected":
      return jsonError("Upstash rechazó las credenciales del control de duplicados. Revisa la configuración del servidor.", 503);
    case "command-rejected":
      return jsonError("Upstash rechazó la operación de idempotencia. El correo no se envió.", 503);
    case "unexpected-response":
      return jsonError("Upstash respondió en un formato inesperado. El correo no se envió.", 503);
    case "connection-failed":
      return jsonError("No fue posible conectar con Upstash. El correo no se envió.", 503);
  }
}

function hasAuthorizedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

function isConsolidatedReport(filename: string) {
  if (filename.toLowerCase() === "maestro_umbrales_clima.xlsx") return false;
  const match = /^clima_consolidado_(\d{4})-(\d{2})-(\d{2})\.xlsx$/i.exec(filename);
  if (!match) return false;
  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === `${match[1]}-${match[2]}-${match[3]}`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function stringValue(value: unknown, fallback = "No disponible") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

async function getExecutionSnapshot(): Promise<ExecutionSnapshot> {
  const baseUrl =
    process.env.API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "https://api-clima-gray-six.vercel.app";
  try {
    const url = new URL("/api/ejecuciones/resumen", `${baseUrl.replace(/\/$/, "")}/`);
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("execution-summary-unavailable");
    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null || !("ultima_ejecucion" in payload)) {
      throw new Error("execution-summary-invalid");
    }
    const summary = payload as Record<string, unknown>;
    const latest = summary.ultima_ejecucion;
    if (typeof latest !== "object" || latest === null) {
      return {
        status: "Sin ejecución registrada",
        date: "No disponible",
        team: stringValue(summary.ultimo_equipo),
        duration: "No disponible",
        stations: "No disponible",
        alerts: typeof summary.alertas_detectadas === "number" ? String(summary.alertas_detectadas) : "No disponible",
      };
    }
    const execution = latest as Record<string, unknown>;
    const startedAt = typeof execution.fecha_inicio === "string" ? execution.fecha_inicio : "";
    const endedAt = typeof execution.fecha_fin === "string" ? execution.fecha_fin : "";
    const durationSeconds = typeof execution.duracion_segundos === "number"
      ? execution.duracion_segundos
      : startedAt && endedAt && Date.parse(endedAt) >= Date.parse(startedAt)
        ? Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000)
        : null;
    const parsedDate = startedAt ? new Date(startedAt) : null;
    return {
      status: stringValue(execution.estado),
      date: parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toLocaleString("es-CL", { timeZone: "America/Santiago" })
        : "No disponible",
      team: stringValue(summary.ultimo_equipo),
      duration: durationSeconds === null ? "No disponible" : `${durationSeconds} segundos`,
      stations: typeof execution.estaciones_procesadas === "number" ? String(execution.estaciones_procesadas) : "No disponible",
      alerts: typeof execution.alertas_detectadas === "number"
        ? String(execution.alertas_detectadas)
        : typeof summary.alertas_detectadas === "number"
          ? String(summary.alertas_detectadas)
          : "No disponible",
    };
  } catch {
    return {
      status: "No disponible",
      date: "No disponible",
      team: "No disponible",
      duration: "No disponible",
      stations: "No disponible",
      alerts: "No disponible",
    };
  }
}

function createEmailContent(message: string, execution: ExecutionSnapshot, filename: string) {
  const summaryRows = [
    ["Estado de la ejecución", execution.status],
    ["Fecha y hora", execution.date],
    ["Equipo", execution.team],
    ["Duración", execution.duration],
    ["Estaciones procesadas", execution.stations],
    ["Alertas detectadas", execution.alerts],
    ["Excel adjunto", filename],
  ];
  const rowsHtml = summaryRows.map(([label, value]) =>
    `<tr><td style="padding:9px 12px;border-bottom:1px solid #e4e7eb;color:#52606d;font-size:13px">${escapeHtml(label)}</td><td style="padding:9px 12px;border-bottom:1px solid #e4e7eb;color:#172b3a;font-size:13px;font-weight:600">${escapeHtml(value)}</td></tr>`,
  ).join("");
  const summaryText = summaryRows.map(([label, value]) => `${label}: ${value}`).join("\n");
  return {
    text: `${message}\n\nResumen METEOSTREAM\n${summaryText}`,
    html: `<!doctype html><html><body style="margin:0;background:#f3f6f8;font-family:Arial,Helvetica,sans-serif;color:#172b3a"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 12px;background:#f3f6f8"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #d9e1e7;border-radius:12px;overflow:hidden"><tr><td style="padding:24px 28px;background:#155e75;color:#ffffff"><div style="font-size:11px;letter-spacing:2px;font-weight:700">METEOSTREAM CLIMA CHILE</div><h1 style="margin:9px 0 0;font-size:21px">Reporte consolidado</h1></td></tr><tr><td style="padding:24px 28px;font-size:14px;line-height:1.65;white-space:pre-wrap">${escapeHtml(message)}</td></tr><tr><td style="padding:0 28px 26px"><h2 style="margin:0 0 12px;font-size:16px;color:#155e75">Resumen de la ejecución más reciente</h2><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e4e7eb;border-radius:8px;border-spacing:0;overflow:hidden">${rowsHtml}</table></td></tr><tr><td style="padding:14px 28px;background:#f7f9fa;color:#667580;font-size:11px">Mensaje automático de METEOSTREAM. El archivo Excel original se incluye como adjunto.</td></tr></table></td></tr></table></body></html>`,
  };
}

function getTransport() {
  const user = process.env.GMAIL_USER?.trim();
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!user || !appPassword) throw new Error("smtp-not-configured");
  return {
    user,
    transporter: nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user, pass: appPassword },
      connectionTimeout: 15000,
      greetingTimeout: 10000,
      socketTimeout: 30000,
      logger: false,
      debug: false,
    }),
  };
}

export async function POST(request: Request) {
  if (!hasAuthorizedOrigin(request)) {
    return jsonError("Solicitud de origen no autorizado.", 403);
  }
  if (getEmailAdminSessionExpiresAt(request) === null) {
    return jsonError("La sesión administrativa venció. Inicia sesión nuevamente.", 401);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonError("La solicitud de envío no tiene un formato válido.", 400);
  }
  if (typeof payload !== "object" || payload === null) {
    return jsonError("La solicitud de envío no tiene un formato válido.", 400);
  }
  const data = payload as Record<string, unknown>;
  const recipientIds = data.recipientIds;
  const subject = data.subject;
  const message = data.message;
  const attachmentId = data.attachmentId;
  if (
    !Array.isArray(recipientIds) ||
    recipientIds.length < 1 || recipientIds.length > 50 ||
    recipientIds.some((id) => typeof id !== "string" || !id.trim()) ||
    new Set(recipientIds).size !== recipientIds.length ||
    typeof subject !== "string" || !subject.trim() || subject.length > 200 || /[\r\n\0-\x1f\x7f]/.test(subject) ||
    typeof message !== "string" || !message.trim() || message.length > 20000 ||
    typeof attachmentId !== "string" || !/^[A-Za-z0-9_-]{5,200}$/.test(attachmentId)
  ) {
    return jsonError("Completa asunto, mensaje, destinatarios y archivo Excel válido.", 400);
  }

  try {
    await verifyEmailIdempotencyConnection();
  } catch (error) {
    return idempotencyErrorResponse(error);
  }

  let activeRecipients;
  try {
    activeRecipients = await getActiveEmailRecipients();
  } catch {
    return jsonError("No fue posible verificar los destinatarios activos en Neon.", 502);
  }
  const selectedRecipients = recipientIds.map((id) => activeRecipients.find((recipient) => recipient.id === id));
  if (selectedRecipients.some((recipient) => recipient === undefined)) {
    return jsonError("Uno o más destinatarios ya no están activos. Actualiza la lista e inténtalo nuevamente.", 400);
  }

  let file;
  try {
    const availableFiles = await listDriveFiles();
    const selectedMetadata = availableFiles.find((entry) => entry.id === attachmentId);
    if (!selectedMetadata || !isConsolidatedReport(selectedMetadata.nombre)) {
      return jsonError("El Excel seleccionado no existe en la carpeta configurada o no es un reporte consolidado permitido.", 400);
    }
    file = await downloadDriveFile(attachmentId);
    if (
      file.id !== attachmentId ||
      file.nombre !== selectedMetadata.nombre ||
      !isConsolidatedReport(file.nombre) ||
      !EXCEL_MIME_TYPES.has(file.mime_type) ||
      file.bytes.byteLength === 0 || file.bytes.byteLength > MAX_ATTACHMENT_BYTES
    ) {
      return jsonError("El archivo Excel no está disponible o excede el tamaño permitido.", 400);
    }
    const workbook = new ExcelJS.Workbook();
    const workbookBuffer = Buffer.from(file.bytes) as unknown as Parameters<typeof workbook.xlsx.load>[0];
    await workbook.xlsx.load(workbookBuffer);
    if (workbook.worksheets.length === 0) {
      return jsonError("El archivo descargado no contiene hojas Excel válidas.", 400);
    }
  } catch (error) {
    if (error instanceof DriveIntegrationError) {
      return jsonError("No fue posible descargar el Excel original desde Google Drive.", error.statusCode);
    }
    return jsonError("No fue posible validar el archivo Excel seleccionado.", 400);
  }

  let transport;
  try {
    transport = getTransport();
  } catch {
    return jsonError("El envío de correo no está configurado en el servidor.", 503);
  }

  const execution = await getExecutionSnapshot();
  const emailContent = createEmailContent(message.trim(), execution, file.nombre);
  const orderedRecipientIds = [...recipientIds].sort();
  const fingerprint = getEmailPayloadFingerprint({
    recipientIds: orderedRecipientIds,
    attachmentId,
    attachmentSha256: createHash("sha256").update(file.bytes).digest("hex"),
    subject: subject.trim(),
    message: message.trim(),
  });

  try {
    if (!(await reserveEmailSend(fingerprint))) {
      return jsonError("Este mismo envío ya fue iniciado o procesado. Revisa la bandeja antes de volver a intentarlo.", 409);
    }
  } catch (error) {
    return idempotencyErrorResponse(error);
  }

  try {
    const result = await transport.transporter.sendMail({
      from: { name: "METEOSTREAM Clima Chile", address: transport.user },
      to: selectedRecipients.map((recipient) => ({
        name: recipient!.nombre?.trim() || undefined,
        address: recipient!.email,
      })),
      subject: subject.trim(),
      text: emailContent.text,
      html: emailContent.html,
      attachments: [{
        filename: file.nombre,
        content: Buffer.from(file.bytes),
        contentType: file.mime_type,
      }],
    });
    const expectedCount = selectedRecipients.length;
    if (result.accepted.length !== expectedCount || result.rejected.length > 0) {
      await markEmailSend(fingerprint, "uncertain").catch(() => undefined);
      return jsonError("Gmail no confirmó la aceptación para todos los destinatarios. Revisa la bandeja antes de reintentar.", 502);
    }
    await markEmailSend(fingerprint, "sent").catch(() => undefined);
    return Response.json(
      { sent: true, detail: `Correo aceptado por Gmail para ${expectedCount} destinatario(s).` },
      { headers: noStoreHeaders },
    );
  } catch {
    await markEmailSend(fingerprint, "uncertain").catch(() => undefined);
    return jsonError("No fue posible confirmar el envío con Gmail. El reintento de este mismo contenido queda bloqueado para evitar duplicados; verifica la bandeja.", 502);
  } finally {
    transport.transporter.close();
  }
}
