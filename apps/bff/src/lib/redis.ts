import Redis from "ioredis";
import crypto from "crypto";
import type { ChartConfig } from "@dashbuild/shared";

let client: Redis | null = null;

export function connect(): Redis {
  if (client) return client;

  const url = process.env.REDIS_URL;
  if (!url) {
    throw new Error("REDIS_URL environment variable is not set");
  }

  client = new Redis(url, {
    lazyConnect: false,
    maxRetriesPerRequest: 3,
  });

  client.on("error", (err: Error) => {
    console.error("[redis] connection error:", err.message);
  });

  client.on("connect", () => {
    console.log("[redis] connected");
  });

  return client;
}

export function getClient(): Redis {
  if (!client) {
    return connect();
  }
  return client;
}

export async function getCache<T>(key: string): Promise<T | null> {
  const raw = await getClient().get(key);
  if (raw === null) return null;
  return JSON.parse(raw) as T;
}

export async function setCache<T>(
  key: string,
  value: T,
  ttlSeconds: number,
): Promise<void> {
  await getClient().set(key, JSON.stringify(value), "EX", ttlSeconds);
}

export async function deleteCache(key: string): Promise<void> {
  await getClient().del(key);
}

export function generateQueryKey(config: ChartConfig, userId: string): string {
  const payload = JSON.stringify({ config, userId });
  return "query:" + crypto.createHash("sha256").update(payload).digest("hex");
}

export async function ping(): Promise<boolean> {
  try {
    const result = await getClient().ping();
    return result === "PONG";
  } catch {
    return false;
  }
}
