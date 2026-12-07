import { proxyMonitorRead } from "@/src/server/monitorReadProxy";

export function GET(request: Request) {
  return proxyMonitorRead(
    request,
    "/api/sismos",
    "No fue posible consultar los datos de sismos en FastAPI.",
  );
}
