import { requireApiProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { nextAssignedVideoAfter } from "@/lib/videos/next-assigned";

export async function GET(request: Request) {
  const profile = await requireApiProfile();
  if (profile instanceof Response) return profile;
  const afterVideoId = new URL(request.url).searchParams.get("after_video_id");
  if (!afterVideoId || !/^[0-9a-f-]{36}$/i.test(afterVideoId)) {
    return Response.json({ error: "Cần video hiện tại để tìm video tiếp theo." }, { status: 422 });
  }
  const supabase = await createClient();
  try {
    const next = await nextAssignedVideoAfter(supabase, profile.id, afterVideoId);
    return Response.json({ next_video_id: next?.id ?? null, next_filename: next?.filename ?? null });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Không tìm được video kế tiếp." }, { status: 422 });
  }
}
