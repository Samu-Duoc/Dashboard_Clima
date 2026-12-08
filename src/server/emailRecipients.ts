export type ActiveEmailRecipient = {
  id: string;
  nombre: string | null;
  email: string;
};

export async function getActiveEmailRecipients(): Promise<ActiveEmailRecipient[]> {
  const internalKey = process.env.EMAIL_ADMIN_API_KEY;
  if (!internalKey) throw new Error("email-api-not-configured");

  const baseUrl =
    process.env.API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "https://api-clima-gray-six.vercel.app";
  const target = new URL(
    "/api/destinatarios-correo",
    `${baseUrl.replace(/\/$/, "")}/`,
  );
  const upstream = await fetch(target, {
    method: "GET",
    headers: { Accept: "application/json", "X-Email-Admin-Key": internalKey },
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!upstream.ok) throw new Error("email-recipient-upstream-failed");

  const payload: unknown = await upstream.json();
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("datos" in payload) ||
    !Array.isArray(payload.datos)
  ) {
    throw new Error("email-recipient-payload-invalid");
  }

  return payload.datos.map((item: unknown) => {
    if (
      typeof item !== "object" ||
      item === null ||
      !("id" in item) ||
      typeof item.id !== "string" ||
      !item.id ||
      !("nombre" in item) ||
      !(item.nombre === null || typeof item.nombre === "string") ||
      !("email" in item) ||
      typeof item.email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email)
    ) {
      throw new Error("email-recipient-payload-invalid");
    }
    return { id: item.id, nombre: item.nombre, email: item.email };
  });
}
