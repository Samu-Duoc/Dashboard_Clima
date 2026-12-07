import { proxyMonitorRead } from "@/src/server/monitorReadProxy";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { path } = await context.params;
  const backendPath = `/api/clima/${path.map(encodeURIComponent).join("/")}`;
  return proxyMonitorRead(
    request,
    backendPath,
    "No fue posible consultar los datos de clima en FastAPI.",
  );
}
