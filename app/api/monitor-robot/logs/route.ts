import { proxyMonitorRead } from "@/src/server/monitorReadProxy";

export function GET(request: Request) {
  return proxyMonitorRead(request, "/api/logs", "No fue posible consultar los logs en FastAPI.");
}
