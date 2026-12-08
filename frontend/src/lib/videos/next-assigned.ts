import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Find the next incomplete assignment by the current video's sequence number. */
export async function nextAssignedVideoAfter(supabase: Supabase, annotatorId: string, currentVideoId: string) {
  const { data: current, error: currentError } = await supabase.from("videos")
    .select("seq").eq("id", currentVideoId).maybeSingle();
  if (currentError) throw new Error(currentError.message);
  if (!current) throw new Error("Không tìm thấy video hiện tại.");

  // Filter through the assignment relation in the database. Fetching every
  // assignment first silently loses videos beyond the API's row limit.
  const query = () => supabase.from("videos")
    .select("id,seq,filename,video_assignments!inner(annotator_id,status)")
    .eq("status", "active")
    .eq("video_assignments.annotator_id", annotatorId)
    .neq("video_assignments.status", "completed")
    .order("seq", { ascending: true }).limit(1);
  const { data: next, error: nextError } = await query().gt("seq", current.seq).maybeSingle();
  if (nextError) throw new Error(nextError.message);
  if (next) return next;

  // Once the highest assigned number is done, continue with any earlier
  // unfinished assignment instead of leaving the annotator at a dead end.
  const { data: first, error: firstError } = await query().maybeSingle();
  if (firstError) throw new Error(firstError.message);
  return first;
}
