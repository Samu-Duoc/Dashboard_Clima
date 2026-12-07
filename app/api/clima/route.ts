import { proxyMonitorRead } from "@/src/server/monitorReadProxy";

export function GET(request: Request) {
  return proxyMonitorRead(
    request,
    "/api/clima",
    "No fue posible consultar los datos de clima en FastAPI.",
  );
}
