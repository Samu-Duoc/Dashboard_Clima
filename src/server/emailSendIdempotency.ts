import { createHash } from "node:crypto";

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

type RedisResult = { result?: unknown };

function getRedisConfig() {
  const endpoint = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!endpoint || !token) throw new Error("email-idempotency-not-configured");
  const url = new URL(endpoint);
  if (url.protocol !== "https:") throw new Error("email-idempotency-not-configured");
  return { endpoint: url.toString().replace(/\/$/, ""), token };
}

async function redisCommand(command: string[]): Promise<unknown> {
  const { endpoint, token } = getRedisConfig();
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("email-idempotency-unavailable");
  const payload: unknown = await response.json();
  if (typeof payload !== "object" || payload === null || !("result" in payload)) {
    throw new Error("email-idempotency-unavailable");
  }
  return (payload as RedisResult).result;
}

export function getEmailPayloadFingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function redisKey(fingerprint: string) {
  return `meteostream:email-send:${fingerprint}`;
}

export async function reserveEmailSend(fingerprint: string): Promise<boolean> {
  const result = await redisCommand([
    "SET",
    redisKey(fingerprint),
    JSON.stringify({ status: "sending", startedAt: new Date().toISOString() }),
    "NX",
    "EX",
    String(IDEMPOTENCY_TTL_SECONDS),
  ]);
  return result === "OK";
}

export async function markEmailSend(
  fingerprint: string,
  status: "sent" | "uncertain",
) {
  await redisCommand([
    "SET",
    redisKey(fingerprint),
    JSON.stringify({ status, updatedAt: new Date().toISOString() }),
    "EX",
    String(IDEMPOTENCY_TTL_SECONDS),
  ]);
}
