/**
 * Scene-level cache: a fully verified scene is reused when the same outline stub
 * comes up again (same template, goal, key equations, level, language, subject,
 * units and mode). Typical hits: the title scene of a doubt asked again, and
 * stubs repeated by a re-planned lesson after an earlier attempt had an
 * unverified scene.
 */
import { createHash } from "node:crypto";
import { normaliseTopic } from "@/lib/cache-key";
import type { Level, SceneStub, Subject } from "@/lib/schema/lesson";

export interface SceneCacheContext {
  level: Level;
  language: string;
  subject: Subject;
  units?: Record<string, string>;
  demo: boolean;
}

export function sceneCacheKey(stub: SceneStub, c: SceneCacheContext): string {
  const units = c.units ? Object.keys(c.units).sort().map((k) => `${k}=${c.units![k]}`) : [];
  const parts = [
    stub.template,
    normaliseTopic(stub.goal),
    (stub.key_equations ?? []).map((e) => e.replace(/\s+/g, "")),
    c.level,
    c.language,
    c.subject,
    units,
    c.demo ? "demo" : "real",
  ];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24);
}
