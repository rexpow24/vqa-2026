import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Prefer unfinished assignments, then allow browsing completed assignments. */
export async function nextAssignedVideoAfter(supabase: Supabase, annotatorId: string, currentVideoId: string) {
  const { data: current, error: currentError } = await supabase.from("videos")
    .select("seq").eq("id", currentVideoId).maybeSingle();
  if (currentError) throw new Error(currentError.message);
  if (!current) throw new Error("Không tìm thấy video hiện tại.");
  const currentSeq = current.seq;

  // Filter through the assignment relation in the database. Fetching every
  // assignment first silently loses videos beyond the API's row limit.
  async function find(unfinishedOnly: boolean, afterCurrent: boolean) {
    let query = supabase.from("videos")
      .select("id,seq,filename,video_assignments!inner(annotator_id,status)")
      .eq("status", "active")
      .eq("video_assignments.annotator_id", annotatorId)
      .order("seq", { ascending: true }).limit(1);
    if (unfinishedOnly) query = query.neq("video_assignments.status", "completed");
    query = afterCurrent ? query.gt("seq", currentSeq) : query.neq("id", currentVideoId);
    const { data, error } = await query.maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }

  // Continue forward when possible, then wrap to the first other video.
  // Completed assignments remain browsable when no unfinished work exists.
  for (const unfinishedOnly of [true, false]) {
    const next = await find(unfinishedOnly, true);
    if (next) return next;
    const first = await find(unfinishedOnly, false);
    if (first) return first;
  }
  return null;
}
