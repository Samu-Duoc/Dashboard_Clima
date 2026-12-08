import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

export type EmailIdempotencyErrorCode =
  | "configuration-missing-url"
  | "configuration-missing-token"
  | "configuration-invalid-url"
  | "configuration-invalid-protocol"
  | "configuration-invalid-host"
  | "configuration-url-has-query-or-fragment"
  | "configuration-url-has-userinfo"
  | "credentials-rejected"
  | "connection-failed"
  | "command-invalid"
  | "redis-rejected"
  | "unexpected-response";

type RedisErrorDetails = {
  redisCode?: string;
  redisMessage?: string;
};

export class EmailIdempotencyError extends Error {
  constructor(
    public readonly code: EmailIdempotencyErrorCode,
    public readonly redisDetails?: RedisErrorDetails,
  ) {
    super(code);
    this.name = "EmailIdempotencyError";
  }
}

let redisClient: Redis | null = null;

function getRedisClient() {
  if (redisClient) return redisClient;

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url) throw new EmailIdempotencyError("configuration-missing-url");
  if (!token) throw new EmailIdempotencyError("configuration-missing-token");

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new EmailIdempotencyError("configuration-invalid-url");
  }
  if (parsedUrl.protocol !== "https:") throw new EmailIdempotencyError("configuration-invalid-protocol");
  if (!parsedUrl.hostname) throw new EmailIdempotencyError("configuration-invalid-host");
  if (parsedUrl.search || parsedUrl.hash) throw new EmailIdempotencyError("configuration-url-has-query-or-fragment");
  if (parsedUrl.username || parsedUrl.password) throw new EmailIdempotencyError("configuration-url-has-userinfo");

  parsedUrl.pathname = parsedUrl.pathname.replace(/\/+$/, "");
  redisClient = new Redis({ url: parsedUrl.toString().replace(/\/$/, ""), token });
  return redisClient;
}

function safeRedisErrorDetails(error: unknown): RedisErrorDetails | undefined {
  if (!(error instanceof Error) || error.name !== "UpstashError") return undefined;

  const rawMessage = error.message
    .split(/,\s*command was:/i, 1)[0]
    .replace(/^Command failed:\s*/i, "")
    .trim();
  const match = /^(ERR|NOPERM|NOAUTH|WRONGPASS|OOM|MISCONF|READONLY|BUSY|WRONGTYPE|EXECABORT|LOADING|UNAUTHORIZED)(?:\s+|:\s*)?(.*)$/i.exec(rawMessage);
  const redisCode = match?.[1]?.toUpperCase() ?? "UPSTASH_ERROR";
  const redisMessage = (match?.[2] || rawMessage)
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[URL]")
    .replace(/Bearer\s+[^\s"'<>]+/gi, "Bearer [REDACTED]")
    .replace(/meteostream:email-send:[a-f0-9]{64}/gi, "[IDEMPOTENCY_KEY]")
    .replace(/[\r\n\t\0-\x1f\x7f]/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 180);
  return { redisCode, redisMessage };
}

function classifyRedisError(error: unknown): EmailIdempotencyErrorCode {
  if (error instanceof EmailIdempotencyError) return error.code;
  const details = safeRedisErrorDetails(error);
  const message = `${details?.redisCode ?? ""} ${details?.redisMessage ?? ""}`.toLowerCase();
  if (/unauthori[sz]ed|wrongpass|noauth|invalid token|authentication/.test(message)) {
    return "credentials-rejected";
  }
  if (/not found|unknown endpoint|invalid url/.test(message) || (error instanceof Error && error.name === "UrlError")) {
    return "configuration-invalid-url";
  }
  if (details) {
    if (/syntax|wrong number of arguments|unknown command|invalid expire|not an integer|invalid argument/.test(message)) {
      return "command-invalid";
    }
    return "redis-rejected";
  }
  return "connection-failed";
}

async function withRedis<T>(operation: string, callback: (client: Redis) => Promise<T>): Promise<T> {
  try {
    return await callback(getRedisClient());
  } catch (error) {
    const code = classifyRedisError(error);
    const redisDetails = safeRedisErrorDetails(error);
    // Never log the exception object or command: SDK errors include key/value arguments.
    console.error("[email-idempotency] Upstash operation failed", {
      operation,
      code,
      ...redisDetails,
    });
    throw new EmailIdempotencyError(code, redisDetails);
  }
}

export function getEmailPayloadFingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function redisKey(fingerprint: string) {
  return `meteostream:email-send:${fingerprint}`;
}

export async function initializeEmailIdempotencyClient() {
  return withRedis("initialize", async () => true);
}

export async function verifyEmailIdempotencyConnection() {
  return withRedis("ping", async (client) => {
    const response = await client.ping();
    if (response !== "PONG") throw new EmailIdempotencyError("unexpected-response");
    return true;
  });
}

export async function reserveEmailSend(fingerprint: string): Promise<boolean> {
  return withRedis("reserve", async (client) => {
    const result = await client.set(
      redisKey(fingerprint),
      JSON.stringify({ status: "sending", startedAt: new Date().toISOString() }),
      { nx: true, ex: IDEMPOTENCY_TTL_SECONDS },
    );
    if (result === "OK") return true;
    if (result === null) return false;
    throw new EmailIdempotencyError("unexpected-response");
  });
}

export async function markEmailSend(
  fingerprint: string,
  status: "sent" | "uncertain",
) {
  return withRedis("mark-status", async (client) => {
    const result = await client.set(
      redisKey(fingerprint),
      JSON.stringify({ status, updatedAt: new Date().toISOString() }),
      { ex: IDEMPOTENCY_TTL_SECONDS },
    );
    if (result !== "OK") throw new EmailIdempotencyError("unexpected-response");
  });
}
