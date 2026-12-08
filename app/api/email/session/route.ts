import {
  createEmailAdminSession,
  EMAIL_ADMIN_SESSION_COOKIE,
  EMAIL_ADMIN_SESSION_SECONDS,
  getEmailAdminSessionExpiresAt,
  safeAdminPasswordMatch,
} from "@/src/server/emailAdminSession";

function noStoreHeaders() {
  return { "Cache-Control": "no-store" };
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

function sessionCookie(value: string) {
  return `${EMAIL_ADMIN_SESSION_COOKIE}=${value}; Path=/api/email; Max-Age=${EMAIL_ADMIN_SESSION_SECONDS}; HttpOnly; Secure; SameSite=Strict`;
}

export function GET(request: Request) {
  const expiresAt = getEmailAdminSessionExpiresAt(request);
  return Response.json(
    { authenticated: expiresAt !== null, expiresAt },
    { headers: noStoreHeaders() },
  );
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json(
      { detail: "Solicitud de origen inválido." },
      { status: 403, headers: noStoreHeaders() },
    );
  }

  const adminPassword = process.env.EMAIL_ADMIN_PASSWORD;
  const session = createEmailAdminSession();
  if (
    !adminPassword ||
    Buffer.byteLength(adminPassword, "utf8") < 32 ||
    !session
  ) {
    return Response.json(
      { detail: "La sesión administrativa no está configurada en el servidor." },
      { status: 503, headers: noStoreHeaders() },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json(
      { detail: "Solicitud inválida." },
      { status: 400, headers: noStoreHeaders() },
    );
  }

  const password =
    typeof payload === "object" && payload !== null && "password" in payload
      ? payload.password
      : undefined;
  if (
    typeof password !== "string" ||
    password.length === 0 ||
    password.length > 1024 ||
    !safeAdminPasswordMatch(password, adminPassword)
  ) {
    return Response.json(
      { detail: "No fue posible iniciar la sesión administrativa." },
      { status: 401, headers: noStoreHeaders() },
    );
  }

  return Response.json(
    { authenticated: true, expiresAt: session.expiresAt },
    {
      headers: {
        ...noStoreHeaders(),
        "Set-Cookie": sessionCookie(session.token),
      },
    },
  );
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json(
      { detail: "Solicitud de origen inválido." },
      { status: 403, headers: noStoreHeaders() },
    );
  }

  return Response.json(
    { authenticated: false },
    {
      headers: {
        ...noStoreHeaders(),
        "Set-Cookie": `${EMAIL_ADMIN_SESSION_COOKIE}=; Path=/api/email; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,
      },
    },
  );
}
