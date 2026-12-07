import { proxyMonitorRead } from "@/src/server/monitorReadProxy";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ deviceId: string }> },
) {
  const { deviceId } = await params;
  return proxyMonitorRead(
    request,
    `/api/monitor-robot/v1/devices/${encodeURIComponent(deviceId)}/incidents`,
  );
}
