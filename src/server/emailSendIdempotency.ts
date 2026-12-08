import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

export type EmailIdempotencyErrorCode =
  | "configuration-missing"
  | "configuration-invalid"
  | "credentials-rejected"
  | "connection-failed"
  | "command-rejected"
  | "unexpected-response";

export class EmailIdempotencyError extends Error {
  constructor(public readonly code: EmailIdempotencyErrorCode) {
    super(code);
    this.name = "EmailIdempotencyError";
  }
}

let redisClient: Redis | null = null;

function getRedisClient() {
  if (redisClient) return redisClient;

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) throw new EmailIdempotencyError("configuration-missing");

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new EmailIdempotencyError("configuration-invalid");
  }
  if (
    parsedUrl.protocol !== "https:" ||
    !parsedUrl.hostname ||
    parsedUrl.pathname !== "/" ||
    parsedUrl.search ||
    parsedUrl.hash ||
    parsedUrl.username ||
    parsedUrl.password
  ) {
    throw new EmailIdempotencyError("configuration-invalid");
  }

  redisClient = new Redis({ url: parsedUrl.origin, token });
  return redisClient;
}

function classifyRedisError(error: unknown): EmailIdempotencyErrorCode {
  if (error instanceof EmailIdempotencyError) return error.code;
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (/unauthori[sz]ed|wrongpass|invalid token|authentication/.test(message)) {
    return "credentials-rejected";
  }
  if (error instanceof Error && error.name === "UpstashError") {
    return "command-rejected";
  }
  return "connection-failed";
}

async function withRedis<T>(operation: string, callback: (client: Redis) => Promise<T>): Promise<T> {
  try {
    return await callback(getRedisClient());
  } catch (error) {
    const code = classifyRedisError(error);
    // Never log the exception object: SDK errors can include request details.
    console.error("[email-idempotency] Upstash operation failed", { operation, code });
    throw new EmailIdempotencyError(code);
  }
}

export function getEmailPayloadFingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function redisKey(fingerprint: string) {
  return `meteostream:email-send:${fingerprint}`;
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
