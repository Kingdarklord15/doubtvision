"use client";
import Link from "next/link";
import { usePublicConfig } from "@/lib/client/public-config";

export function SiteHeader({ children }: { children?: React.ReactNode }) {
  const demo = usePublicConfig()?.demo;
  return (
    <header className="flex h-14 shrink-0 items-center gap-4 px-4 lg:px-6">
      <Link href="/" className="text-lg font-extrabold tracking-tight">
        DoubtVision
      </Link>
      <div className="min-w-0 flex-1">{children}</div>
      {demo && (
        <details className="relative text-sm">
          <summary className="cursor-pointer list-none rounded-md bg-chalk-yellow px-2.5 py-1 font-semibold">
            Demo mode
          </summary>
          <p className="absolute right-0 top-full z-40 mt-2 w-72 rounded-lg border border-rule bg-sheet p-3 shadow-lg">
            No AI key is set, so only the sample lessons play. Add a key to <code>.env.local</code>{" "}
            and restart to get a lesson on any doubt.
          </p>
        </details>
      )}
    </header>
  );
}
