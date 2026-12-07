import { proxyMonitorRead } from "@/src/server/monitorReadProxy";

export function GET(request: Request) {
  return proxyMonitorRead(
    request,
    "/api/robot/supervisor/estado",
    "No fue posible consultar el estado del agente en FastAPI.",
  );
}
