import { hasEmailAdminSession } from "@/src/server/emailAdminSession";

function noStoreHeaders() {
  return { "Cache-Control": "no-store" };
}

export async function GET(request: Request) {
  if (!hasEmailAdminSession(request)) {
    return Response.json(
      { detail: "Se requiere una sesión administrativa para consultar destinatarios." },
      { status: 401, headers: noStoreHeaders() },
    );
  }

  const internalKey = process.env.EMAIL_ADMIN_API_KEY;
  if (!internalKey) {
    return Response.json(
      { detail: "La consulta de destinatarios no está habilitada en el servidor." },
      { status: 503, headers: noStoreHeaders() },
    );
  }

  const baseUrl =
    process.env.API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "https://api-clima-gray-six.vercel.app";

  try {
    const target = new URL(
      "/api/destinatarios-correo",
      `${baseUrl.replace(/\/$/, "")}/`,
    );
    const upstream = await fetch(target, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-Email-Admin-Key": internalKey,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });

    if (!upstream.ok) {
      return Response.json(
        { detail: "FastAPI no pudo consultar los destinatarios." },
        { status: upstream.status, headers: noStoreHeaders() },
      );
    }

    const payload: unknown = await upstream.json();
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("datos" in payload) ||
      !Array.isArray(payload.datos)
    ) {
      return Response.json(
        { detail: "FastAPI devolvió un formato de destinatarios inválido." },
        { status: 502, headers: noStoreHeaders() },
      );
    }

    const datos = payload.datos.map((item: unknown) => {
      if (
        typeof item !== "object" ||
        item === null ||
        !("id" in item) ||
        typeof item.id !== "string" ||
        !("nombre" in item) ||
        !(item.nombre === null || typeof item.nombre === "string") ||
        !("email" in item) ||
        typeof item.email !== "string"
      ) {
        throw new Error("invalid-recipient");
      }
      return { id: item.id, nombre: item.nombre, email: item.email };
    });

    return Response.json(
      { total: datos.length, datos },
      { headers: noStoreHeaders() },
    );
  } catch (error) {
    const invalidPayload =
      error instanceof Error && error.message === "invalid-recipient";
    return Response.json(
      {
        detail: invalidPayload
          ? "FastAPI devolvió un destinatario inválido."
          : "No fue posible comunicarse con FastAPI.",
      },
      { status: 502, headers: noStoreHeaders() },
    );
  }
}
