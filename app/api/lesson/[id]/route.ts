/** GET /api/lesson/[id] — a stored lesson (404 if unknown or evicted from memory). */
import { getStore } from "@/lib/storage";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[a-f0-9]{16}$/.test(id)) return Response.json({ error: "Not found" }, { status: 404 });
  const lesson = await getStore()
    .getLesson(id)
    .catch(() => null);
  if (!lesson) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(lesson);
}
