/**
 * Simple sliding-window rate limiter keyed by route + client IP.
 * In-memory: per server instance. Good enough for an MVP; for multi-instance
 * production use a shared store (e.g. Redis) — see README.
 */
import "server-only";

const hits = new Map<string, number[]>();

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();
}

export function rateLimit(
  req: Request,
  bucket: string,
  limitPerHour: number,
): { ok: true } | { ok: false; retryAfterSec: number } {
  const key = `${bucket}:${clientIp(req)}`;
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= limitPerHour) {
    hits.set(key, list);
    return { ok: false, retryAfterSec: Math.ceil((windowMs - (now - list[0])) / 1000) };
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
  }
  return { ok: true };
}

export function tooMany(retryAfterSec: number) {
  return Response.json(
    { error: "You're asking very fast! Please wait a little and try again." },
    { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
  );
}
