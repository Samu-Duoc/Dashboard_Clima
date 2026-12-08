export type DriveFileMetadata = {
  id: string;
  nombre: string;
  fecha_creacion: string;
  mime_type: string;
  tamano_bytes: number;
};

export type DriveFileDownload = {
  id: string;
  nombre: string;
  mime_type: string;
  bytes: Uint8Array;
};

export class DriveIntegrationError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "DriveIntegrationError";
  }
}

const EXCEL_MIME_TYPES = new Set([
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel.sheet.macroEnabled.12",
]);

function getAppsScriptConfig() {
  const endpoint = process.env.GOOGLE_APPS_SCRIPT_URL?.trim();
  const key = process.env.GOOGLE_APPS_SCRIPT_KEY;
  if (!endpoint || !key) {
    throw new DriveIntegrationError(
      "Google Drive no está configurado en el servidor.",
      503,
    );
  }
  try {
    if (new URL(endpoint).protocol !== "https:") {
      throw new Error("protocol");
    }
  } catch {
    throw new DriveIntegrationError(
      "La URL server-side de Google Apps Script no es válida.",
      503,
    );
  }
  return { endpoint, key };
}

async function invokeAppsScript(
  operation: "list" | "download",
  fields: Record<string, string> = {},
): Promise<Record<string, unknown>> {
  const { endpoint, key } = getAppsScriptConfig();
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        operacion: operation,
        clave: key,
        ...fields,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new DriveIntegrationError(
      "No fue posible comunicarse con Google Apps Script.",
      502,
    );
  }

  if (!response.ok) {
    throw new DriveIntegrationError(
      "Google Apps Script respondió HTTP " + response.status + ".",
      502,
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new DriveIntegrationError(
      "Google Apps Script devolvió una respuesta que no es JSON.",
      502,
    );
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("status" in payload)
  ) {
    throw new DriveIntegrationError(
      "Google Apps Script devolvió una respuesta inválida.",
      502,
    );
  }

  const data = payload as Record<string, unknown>;
  if (data.status !== "ok") {
    const message =
      typeof data.message === "string"
        ? data.message.replaceAll(key, "[redactado]")
        : "operación rechazada";
    throw new DriveIntegrationError(
      "Google Apps Script: " + message,
      502,
    );
  }
  return data;
}

export async function listDriveFiles(): Promise<DriveFileMetadata[]> {
  const data = await invokeAppsScript("list");
  if (!Array.isArray(data.archivos)) {
    throw new DriveIntegrationError(
      "Google Apps Script no devolvió una lista de archivos.",
      502,
    );
  }

  const files = data.archivos.map((value: unknown) => {
    if (typeof value !== "object" || value === null) {
      throw new DriveIntegrationError(
        "Google Apps Script devolvió metadatos inválidos.",
        502,
      );
    }
    const file = value as Record<string, unknown>;
    const extension =
      typeof file.nombre === "string"
        ? file.nombre.match(/\.(xlsx?|xlsm)$/i)
        : null;
    if (
      typeof file.id !== "string" ||
      !file.id ||
      typeof file.nombre !== "string" ||
      !extension ||
      typeof file.fecha_creacion !== "string" ||
      Number.isNaN(Date.parse(file.fecha_creacion)) ||
      typeof file.mime_type !== "string" ||
      !EXCEL_MIME_TYPES.has(file.mime_type) ||
      typeof file.tamano_bytes !== "number" ||
      !Number.isSafeInteger(file.tamano_bytes) ||
      file.tamano_bytes < 0
    ) {
      throw new DriveIntegrationError(
        "Google Apps Script devolvió metadatos de archivo inválidos.",
        502,
      );
    }
    return file as DriveFileMetadata;
  });

  return files.sort(
    (left, right) =>
      Date.parse(right.fecha_creacion) - Date.parse(left.fecha_creacion),
  );
}

export async function downloadDriveFile(
  fileId: string,
): Promise<DriveFileDownload> {
  if (!/^[A-Za-z0-9_-]{5,200}$/.test(fileId)) {
    throw new DriveIntegrationError("El ID de archivo no es válido.", 400);
  }

  const data = await invokeAppsScript("download", { id: fileId });
  const name = data.nombre;
  const mimeType = data.mime_type;
  const base64 = data.contenido_b64;
  const extension =
    typeof name === "string" ? name.match(/\.(xlsx?|xlsm)$/i) : null;

  if (
    data.id !== fileId ||
    typeof name !== "string" ||
    /[\u0000-\u001f\u007f]/.test(name) ||
    !extension ||
    typeof mimeType !== "string" ||
    !EXCEL_MIME_TYPES.has(mimeType) ||
    typeof base64 !== "string" ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      base64,
    )
  ) {
    throw new DriveIntegrationError(
      "Google Apps Script devolvió un archivo con formato inválido.",
      502,
    );
  }

  const buffer = Buffer.from(base64, "base64");
  if (
    buffer.length === 0 ||
    buffer.toString("base64").replace(/=+$/, "") !==
      base64.replace(/=+$/, "")
  ) {
    throw new DriveIntegrationError(
      "Google Apps Script devolvió contenido Base64 inválido.",
      502,
    );
  }

  return {
    id: fileId,
    nombre: name,
    mime_type: mimeType,
    bytes: new Uint8Array(buffer),
  };
}