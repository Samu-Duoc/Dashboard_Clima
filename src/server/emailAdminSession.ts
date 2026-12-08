import { createHmac, timingSafeEqual } from "node:crypto";

export const EMAIL_ADMIN_SESSION_COOKIE = "meteostream_email_admin_session";
export const EMAIL_ADMIN_SESSION_SECONDS = 8 * 60 * 60;

function getSessionSecret() {
  const secret = process.env.EMAIL_ADMIN_SESSION_SECRET;
  return secret && Buffer.byteLength(secret, "utf8") >= 32 ? secret : null;
}

export function createEmailAdminSession(now = Math.floor(Date.now() / 1000)) {
  const secret = getSessionSecret();
  if (!secret) return null;

  const expiresAt = String(now + EMAIL_ADMIN_SESSION_SECONDS);
  const signature = createHmac("sha256", secret)
    .update(`email-admin:${expiresAt}`)
    .digest("hex");
  return { token: `${expiresAt}.${signature}`, expiresAt: Number(expiresAt) };
}

export function safeAdminPasswordMatch(provided: string, expected: string) {
  const secret = getSessionSecret();
  if (!secret) return false;

  const providedDigest = createHmac("sha256", secret)
    .update(provided, "utf8")
    .digest();
  const expectedDigest = createHmac("sha256", secret)
    .update(expected, "utf8")
    .digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

/** Cookie payload: <unix-expiration>.<hex-hmac-sha256>. */
export function hasEmailAdminSession(request: Request): boolean {
  return getEmailAdminSessionExpiresAt(request) !== null;
}

export function getEmailAdminSessionExpiresAt(request: Request): number | null {
  const secret = getSessionSecret();
  if (!secret) return null;

  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${EMAIL_ADMIN_SESSION_COOKIE}=`));
  if (!cookie) return null;

  const value = cookie.slice(EMAIL_ADMIN_SESSION_COOKIE.length + 1);
  const separator = value.indexOf(".");
  if (separator <= 0) return null;

  const expirationText = value.slice(0, separator);
  const signatureText = value.slice(separator + 1);
  if (!/^\d{10}$/.test(expirationText) || !/^[a-f0-9]{64}$/i.test(signatureText)) {
    return null;
  }

  const expiration = Number(expirationText);
  const now = Math.floor(Date.now() / 1000);
  if (expiration <= now || expiration > now + EMAIL_ADMIN_SESSION_SECONDS) {
    return null;
  }

  const expected = createHmac("sha256", secret)
    .update(`email-admin:${expirationText}`)
    .digest();
  const provided = Buffer.from(signatureText, "hex");
  return provided.length === expected.length && timingSafeEqual(provided, expected)
    ? expiration
    : null;
}
