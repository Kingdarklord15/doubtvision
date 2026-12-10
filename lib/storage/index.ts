/**
 * Storage: Supabase when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set,
 * otherwise an in-memory store so the app runs locally with zero setup.
 * (In-memory data is lost on restart and is per-server-instance.)
 * Schema: supabase/schema.sql
 */
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getConfig } from "@/lib/config";
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";

export interface Report {
  lessonId: string;
  sceneId?: string;
  messageId?: string;
  kind: "scene" | "chat";
  note: string;
  context?: unknown;
}

export interface ChatRecord {
  lessonId: string;
  sessionId: string;
  role: "user" | "assistant";
  content: string;
}

/** A doubt the clarify model judged clear, and what it meant (lets the next identical doubt skip the LLM). */
export interface DoubtAlias {
  mostLikely: string;
  canonicalTopic: string;
  subject: "math" | "physics" | "other";
}

export interface Store {
  readonly kind: "supabase" | "memory";
  getLesson(id: string): Promise<Lesson | null>;
  saveLesson(lesson: Lesson): Promise<void>;
  saveReport(report: Report): Promise<void>;
  saveChat(records: ChatRecord[]): Promise<void>;
  /* Optional extras (older stores and test doubles may not have them). */
  getAlias?(key: string): Promise<DoubtAlias | null>;
  saveAlias?(key: string, alias: DoubtAlias): Promise<void>;
  /** Scene-level cache of fully verified scenes (see lib/pipeline/scene-cache.ts). */
  getScene?(key: string): Promise<VerifiedScene | null>;
  saveScene?(key: string, scene: VerifiedScene): Promise<void>;
}

class MemoryStore implements Store {
  readonly kind = "memory" as const;
  private lessons = new Map<string, Lesson>();
  private aliases = new Map<string, DoubtAlias>();
  private scenes = new Map<string, VerifiedScene>();
  reports: (Report & { createdAt: string })[] = [];
  chats: (ChatRecord & { createdAt: string })[] = [];
  private static MAX_LESSONS = 500;

  async getLesson(id: string) {
    return this.lessons.get(id) ?? null;
  }
  async saveLesson(lesson: Lesson) {
    if (this.lessons.size >= MemoryStore.MAX_LESSONS) {
      const oldest = this.lessons.keys().next().value;
      if (oldest) this.lessons.delete(oldest);
    }
    this.lessons.set(lesson.id, lesson);
  }
  async getAlias(key: string) {
    return this.aliases.get(key) ?? null;
  }
  async saveAlias(key: string, alias: DoubtAlias) {
    if (this.aliases.size >= 5000) this.aliases.delete(this.aliases.keys().next().value as string);
    this.aliases.set(key, alias);
  }
  async getScene(key: string) {
    return this.scenes.get(key) ?? null;
  }
  async saveScene(key: string, scene: VerifiedScene) {
    if (this.scenes.size >= 5000) this.scenes.delete(this.scenes.keys().next().value as string);
    this.scenes.set(key, scene);
  }
  async saveReport(report: Report) {
    this.reports.push({ ...report, createdAt: new Date().toISOString() });
    console.info("[report]", JSON.stringify(report).slice(0, 500));
  }
  async saveChat(records: ChatRecord[]) {
    const now = new Date().toISOString();
    this.chats.push(...records.map((r) => ({ ...r, createdAt: now })));
    if (this.chats.length > 5000) this.chats.splice(0, this.chats.length - 5000);
  }
}

class SupabaseStore implements Store {
  readonly kind = "supabase" as const;
  constructor(private db: SupabaseClient) {}

  async getLesson(id: string) {
    const { data, error } = await this.db.from("lessons").select("data").eq("id", id).maybeSingle();
    if (error) throw error;
    return (data?.data as Lesson) ?? null;
  }
  async saveLesson(lesson: Lesson) {
    const { error } = await this.db
      .from("lessons")
      .upsert({ id: lesson.id, title: lesson.title, level: lesson.level, data: lesson, created_at: lesson.createdAt });
    if (error) throw error;
  }
  async getAlias(key: string) {
    const { data, error } = await this.db.from("doubt_aliases").select("data").eq("key", key).maybeSingle();
    if (error) throw error;
    return (data?.data as DoubtAlias) ?? null;
  }
  async saveAlias(key: string, alias: DoubtAlias) {
    const { error } = await this.db.from("doubt_aliases").upsert({ key, data: alias });
    if (error) throw error;
  }
  async getScene(key: string) {
    const { data, error } = await this.db.from("scene_cache").select("data").eq("key", key).maybeSingle();
    if (error) throw error;
    return (data?.data as VerifiedScene) ?? null;
  }
  async saveScene(key: string, scene: VerifiedScene) {
    const { error } = await this.db.from("scene_cache").upsert({ key, data: scene });
    if (error) throw error;
  }
  async saveReport(r: Report) {
    const { error } = await this.db.from("reports").insert({
      lesson_id: r.lessonId,
      scene_id: r.sceneId ?? null,
      message_id: r.messageId ?? null,
      kind: r.kind,
      note: r.note,
      context: r.context ?? null,
    });
    if (error) throw error;
  }
  async saveChat(records: ChatRecord[]) {
    if (!records.length) return;
    const { error } = await this.db.from("chat_messages").insert(
      records.map((r) => ({ lesson_id: r.lessonId, session_id: r.sessionId, role: r.role, content: r.content })),
    );
    if (error) throw error;
  }
}

const g = globalThis as unknown as { __dvStore?: Store };

export function getStore(): Store {
  if (g.__dvStore) return g.__dvStore;
  const { supabase } = getConfig();
  g.__dvStore =
    supabase.url && supabase.serviceKey
      ? new SupabaseStore(createClient(supabase.url, supabase.serviceKey, { auth: { persistSession: false } }))
      : new MemoryStore();
  return g.__dvStore;
}
