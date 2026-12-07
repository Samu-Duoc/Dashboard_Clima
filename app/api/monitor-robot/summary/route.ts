import { proxyMonitorRead } from "@/src/server/monitorReadProxy";

export function GET(request: Request) {
  return proxyMonitorRead(request, "/api/monitor-robot/v1/summary");
}
