"use client";
import { useEffect, useState } from "react";

export interface PublicConfig {
  demo: boolean;
  provider: string;
  serverTts: boolean;
  storage: "supabase" | "memory";
}

let cache: Promise<PublicConfig> | null = null;
export function usePublicConfig(): PublicConfig | null {
  const [cfg, setCfg] = useState<PublicConfig | null>(null);
  useEffect(() => {
    cache ??= fetch("/api/config").then((r) => r.json());
    cache.then(setCfg).catch(() => {});
  }, []);
  return cfg;
}

export function DemoBanner() {
  const cfg = usePublicConfig();
  if (!cfg?.demo) return null;
  return (
    <div role="note" className="bg-amber-300/10 px-4 py-2 text-center text-sm text-amber-100">
      Demo mode: no AI key is set, so lessons are sample scripts (the 3 seed doubts work fully). Add a key in <code>.env.local</code> for real lessons.
    </div>
  );
}
