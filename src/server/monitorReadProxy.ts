function isLoopbackHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    return (
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "::1"].includes(hostname)
    );
  } catch {
    return false;
  }
}

export async function proxyMonitorRead(
  request: Request,
  backendPath: string,
): Promise<Response> {
  const token = process.env.MONITOR_READ_API_TOKEN;
  const baseUrl =
    process.env.API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "https://api-clima-fgit.vercel.app";
  const localTestMode =
    process.env.MONITOR_LOCAL_TEST_MODE === "1" &&
    process.env.NODE_ENV !== "production" &&
    isLoopbackHttpUrl(baseUrl);
  if (!token && !localTestMode) {
    return Response.json(
      { detail: "La lectura segura del monitor no está configurada." },
      { status: 503 },
    );
  }

  try {
    const requestUrl = new URL(request.url);
    const target = new URL(backendPath, `${baseUrl.replace(/\/$/, "")}/`);
    target.search = requestUrl.search;
    const headers = new Headers({ Accept: "application/json" });
    if (token) {
      headers.set("X-Monitor-User-Token", token);
    }
    const backendResponse = await fetch(target, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    const body = await backendResponse.text();
    return new Response(body, {
      status: backendResponse.status,
      headers: {
        "content-type":
          backendResponse.headers.get("content-type") ?? "application/json",
        "cache-control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { detail: "No fue posible consultar el historial en FastAPI." },
      { status: 502 },
    );
  }
}
