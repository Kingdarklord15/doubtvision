/** Stub for the future Manim "Download MP4" path. See lib/export/mp4.ts. */
import { mp4Exporter } from "@/lib/export/mp4";

export function POST() {
  if (!mp4Exporter) {
    return Response.json({ error: "MP4 download is not available yet." }, { status: 501 });
  }
  return Response.json({ error: "Not implemented" }, { status: 501 });
}
