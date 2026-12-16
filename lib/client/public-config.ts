"use client";
import { useEffect, useState } from "react";

export interface PublicConfig {
  demo: boolean;
  provider: string;
  serverTts: boolean;
  storage: "supabase" | "memory";
}

let request: Promise<PublicConfig> | null = null;

/** Server settings the browser may know about. Fetched once and shared by every component. */
export function usePublicConfig(): PublicConfig | null {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  useEffect(() => {
    request ??= fetch("/api/config").then((r) => r.json());
    request.then(setConfig).catch(() => {});
  }, []);
  return config;
}
