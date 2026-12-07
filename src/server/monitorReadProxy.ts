export async function proxyMonitorRead(
  request: Request,
  backendPath: string,
  failureDetail = "No fue posible consultar el resumen público en FastAPI.",
): Promise<Response> {
  const baseUrl =
    process.env.API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "https://api-clima-gray-six.vercel.app";

  try {
    const requestUrl = new URL(request.url);
    const target = new URL(backendPath, `${baseUrl.replace(/\/$/, "")}/`);
    target.search = requestUrl.search;
    const headers = new Headers({ Accept: "application/json" });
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
      { detail: failureDetail },
      { status: 502 },
    );
  }
}
