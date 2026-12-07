import { proxyMonitorRead } from "@/src/server/monitorReadProxy";

export function GET(request: Request) {
  return proxyMonitorRead(
    request,
    "/health",
    "No fue posible consultar el estado de FastAPI.",
  );
}
