import {
  downloadDriveFile,
  DriveIntegrationError,
} from "@/src/server/googleAppsScriptDrive";


type RouteContext = {
  params: Promise<{ fileId: string }>;
};

function encodeFilename(name: string) {
  return encodeURIComponent(name).replace(
    /['()*]/g,
    (character) =>
      "%" + character.charCodeAt(0).toString(16).toUpperCase(),
  );
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { fileId } = await context.params;
    const file = await downloadDriveFile(fileId);
    const body = new ArrayBuffer(file.bytes.byteLength);
    new Uint8Array(body).set(file.bytes);
    return new Response(body, {
      headers: {
        "Content-Type": file.mime_type,
        "Content-Length": String(file.bytes.byteLength),
        "Content-Disposition":
          "attachment; filename*=UTF-8''" + encodeFilename(file.nombre),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const status =
      error instanceof DriveIntegrationError ? error.statusCode : 502;
    const message =
      error instanceof DriveIntegrationError
        ? error.message
        : "No fue posible descargar el archivo.";
    return Response.json(
      { error: message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
