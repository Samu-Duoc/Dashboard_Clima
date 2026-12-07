import { proxyMonitorRead } from "@/src/server/monitorReadProxy";

export function GET(request: Request) {
  return proxyMonitorRead(
    request,
    "/api/robot/supervisor/eventos",
    "No fue posible consultar los eventos del supervisor en FastAPI.",
  );
}
