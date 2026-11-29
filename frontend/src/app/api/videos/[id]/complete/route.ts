import { requireApiProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { nextAssignedVideoAfter } from "@/lib/videos/next-assigned";
import { outcomeConflict, type StoredOutcome } from "@/lib/codebook/outcome";
import type { Slots } from "@/lib/codebook/compose";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  const profile = await requireApiProfile();
  if (profile instanceof Response) return profile;
  const { id } = await context.params;
  const supabase = await createClient();
  // O.v2 is derived from C; a C changed afterwards can leave an O that says
  // otherwise (features/o-codebook-v2). The video is not finished until it agrees.
  const conflict = await storedOutcomeConflict(supabase, id, profile.id);
  if (conflict) return Response.json({ error: conflict, code: "outcome_conflict" }, { status: 422 });
  const { data, error } = await supabase.from("video_assignments")
    .update({ status: "completed", completed_at: new Date().toISOString() })
    .eq("video_id", id).eq("annotator_id", profile.id)
    .select("id,status,completed_at").maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 422 });
  if (!data) return Response.json({ error: "Assignment not found" }, { status: 404 });

  // Advance by sequence from this video, even if an older assignment is still
  // unfinished. Query the caller's assignments directly so an outdated RPC
  // definition cannot send them backwards in the queue.
  let next: Awaited<ReturnType<typeof nextAssignedVideoAfter>>;
  try {
    next = await nextAssignedVideoAfter(supabase, profile.id, id);
  } catch (cause) {
    return Response.json({ error: cause instanceof Error ? cause.message : "Không tìm được video kế tiếp." }, { status: 422 });
  }
  return Response.json({
    ...data,
    next_video_id: next?.id ?? null,
    next_filename: next?.filename ?? null,
  });
}

async function storedOutcomeConflict(supabase: Awaited<ReturnType<typeof createClient>>, videoId: string,
  annotatorId: string): Promise<string | null> {
  const { data: drafts } = await supabase.from("video_drafts").select("id,qgroup").eq("video_id", videoId).in("qgroup", ["C", "O"]);
  const ids = (drafts ?? []).map((draft) => draft.id);
  if (ids.length !== 2) return null;
  const { data: answers } = await supabase.from("qa_annotations").select("draft_id,slots,codebook_version,edited_answer")
    .eq("annotator_id", annotatorId).eq("verdict", "SLOTS").in("draft_id", ids);
  const byGroup = (group: string) => {
    const draftId = drafts!.find((draft) => draft.qgroup === group)!.id;
    return (answers ?? []).find((answer) => answer.draft_id === draftId) ?? null;
  };
  const cause = byGroup("C");
  return outcomeConflict((cause?.slots as Slots | undefined) ?? null, byGroup("O") as StoredOutcome);
}
