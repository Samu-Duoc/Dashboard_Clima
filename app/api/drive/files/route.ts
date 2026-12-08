import {
  DriveIntegrationError,
  listDriveFiles,
} from "@/src/server/googleAppsScriptDrive";


export async function GET() {
  try {
    const archivos = await listDriveFiles();
    return Response.json(
      { archivos },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const status =
      error instanceof DriveIntegrationError ? error.statusCode : 502;
    const message =
      error instanceof DriveIntegrationError
        ? error.message
        : "No fue posible consultar Google Drive.";
    return Response.json(
      { error: message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}