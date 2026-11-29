import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Find the next incomplete assignment by the current video's sequence number. */
export async function nextAssignedVideoAfter(supabase: Supabase, annotatorId: string, currentVideoId: string) {
  const { data: current, error: currentError } = await supabase.from("videos")
    .select("seq").eq("id", currentVideoId).maybeSingle();
  if (currentError) throw new Error(currentError.message);
  if (!current) throw new Error("Không tìm thấy video hiện tại.");

  const { data: assignments, error: assignmentsError } = await supabase.from("video_assignments")
    .select("video_id").eq("annotator_id", annotatorId).neq("status", "completed");
  if (assignmentsError) throw new Error(assignmentsError.message);
  const videoIds = (assignments ?? []).map((assignment) => assignment.video_id);
  if (videoIds.length === 0) return null;

  const { data: next, error: nextError } = await supabase.from("videos")
    .select("id,seq,filename").in("id", videoIds).eq("status", "active")
    .gt("seq", current.seq).order("seq", { ascending: true }).limit(1).maybeSingle();
  if (nextError) throw new Error(nextError.message);
  return next;
}
