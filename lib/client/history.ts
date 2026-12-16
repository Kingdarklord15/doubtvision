"use client";
/**
 * Browser-side history (localStorage) and session context (sessionStorage).
 * Lessons are stored locally too, so history works even when the server uses
 * the in-memory store and has restarted.
 */
import type { Lesson } from "@/lib/schema/lesson";

const HISTORY_KEY = "dv:history";
const LESSON_PREFIX = "dv:lesson:";
const SESSION_DOUBTS = "dv:sessionDoubts";
const MAX_HISTORY = 20;

export interface HistoryItem {
  id: string;
  title: string;
  doubt: string;
  level: string;
  createdAt: string;
  /** Topic + level, so the same doubt asked again opens at once. */
  key?: string;
}

export const historyKey = (topicKey: string, level: string) =>
  `${topicKey.trim().toLowerCase()}|${level}`;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function getHistory(): HistoryItem[] {
  return safe(() => JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as HistoryItem[], []);
}

export function saveLessonLocally(lesson: Lesson, key: string) {
  safe(() => {
    const item: HistoryItem = {
      id: lesson.id,
      title: lesson.title,
      doubt: lesson.doubt,
      level: lesson.level,
      createdAt: lesson.createdAt,
      key,
    };
    const list = [item, ...getHistory().filter((h) => h.id !== lesson.id)];
    const removed = list.slice(MAX_HISTORY);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY)));
    for (const r of removed) localStorage.removeItem(LESSON_PREFIX + r.id);
    localStorage.setItem(LESSON_PREFIX + lesson.id, JSON.stringify(lesson));
  }, undefined);
}

export function getLocalLesson(id: string): Lesson | null {
  return safe(() => {
    const raw = localStorage.getItem(LESSON_PREFIX + id);
    return raw ? (JSON.parse(raw) as Lesson) : null;
  }, null);
}

/** A finished lesson for this topic, if this browser has one. Demo and "unverified" lessons get a fresh try. */
export function findLocalLesson(key: string): Lesson | null {
  const item = getHistory().find((h) => h.key === key);
  const lesson = item ? getLocalLesson(item.id) : null;
  return lesson && !lesson.demo && lesson.scenes.every((s) => s.verification.badge !== "unverified")
    ? lesson
    : null;
}

export function clearHistory() {
  safe(() => {
    for (const h of getHistory()) localStorage.removeItem(LESSON_PREFIX + h.id);
    localStorage.removeItem(HISTORY_KEY);
  }, undefined);
}

/** Earlier doubts in this browser session — context for the clarify step. */
export function getSessionDoubts(): string[] {
  return safe(() => JSON.parse(sessionStorage.getItem(SESSION_DOUBTS) ?? "[]") as string[], []);
}

export function addSessionDoubt(d: string) {
  safe(
    () =>
      sessionStorage.setItem(SESSION_DOUBTS, JSON.stringify([...getSessionDoubts(), d].slice(-10))),
    undefined,
  );
}

export function getSessionId(): string {
  return safe(() => {
    let id = sessionStorage.getItem("dv:sid");
    if (!id) {
      id = Math.random().toString(36).slice(2, 12);
      sessionStorage.setItem("dv:sid", id);
    }
    return id;
  }, "anon");
}
