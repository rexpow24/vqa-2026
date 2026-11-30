import { requireApiProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentVersion } from "@/lib/codebook";
import { compose, type Entity, type Slots } from "@/lib/codebook/compose";
import { derivePreventionFromCause } from "@/lib/codebook/derivation";
import { outcomeRow } from "@/lib/codebook/outcome";

type Context = { params: Promise<{ id: string }> };

/**
 * Idempotently synchronize the answers derived from the saved C and E: Prev,
 * and O when C fully decides it (a near miss) or an O.v2 answer with signs
 * needs its parties and sentence to follow C (features/o-codebook-v2).
 */
export async function POST(request: Request, context: Context) {
  const profile = await requireApiProfile();
  if (profile instanceof Response) return profile;
  const { id: videoId } = await context.params;
  let body: Record<string, unknown> = {};
  try { body = await request.json(); } catch { /* optional body */ }
  const reportId = typeof body.admin_report_id === "string" ? body.admin_report_id : null;
  if (reportId && profile.role !== "admin") return Response.json({ error: "Chỉ admin mới được sửa báo cáo." }, { status: 403 });
  const supabase = reportId ? createAdminClient() : await createClient();
  let annotatorId = profile.id;
  if (reportId) {
    const { data: report } = await supabase.from("video_reports").select("annotator_id,video_id,status").eq("id", reportId).maybeSingle();
    if (!report || report.video_id !== videoId || report.status !== "open") return Response.json({ error: "Báo cáo không còn mở." }, { status: 409 });
    annotatorId = report.annotator_id;
  }
  const { data: assignment } = await supabase.from("video_assignments").select("status,answer_format")
    .eq("video_id", videoId).eq("annotator_id", annotatorId).maybeSingle();
  if (!assignment || assignment.answer_format !== "slots" || (!reportId && assignment.status === "completed")) {
    return Response.json({ rows: [] });
  }
  const { data: drafts } = await supabase.from("video_drafts").select("id,qgroup")
    .eq("video_id", videoId).in("qgroup", ["C", "Prev", "O"]);
  const byGroup = new Map((drafts ?? []).map((row) => [row.qgroup, row.id]));
  const cDraftId = byGroup.get("C");
  const prevDraftId = byGroup.get("Prev");
  if (!cDraftId || !prevDraftId) return Response.json({ rows: [] });
  const { data: cause } = await supabase.from("qa_annotations").select("slots")
    .eq("draft_id", cDraftId).eq("annotator_id", annotatorId).eq("verdict", "SLOTS").maybeSingle();
  if (!cause?.slots) return Response.json({ rows: [] });
  const { data: entitiesData } = await supabase.from("video_entities").select("entity_key,cells")
    .eq("video_id", videoId).eq("annotator_id", annotatorId);
  const entities = (entitiesData ?? []).map((row) => ({ key: row.entity_key, cells: row.cells as Slots })) as Entity[];
  const slots = derivePreventionFromCause(cause.slots as Slots, entities);
  const version = currentVersion("Prev")!;
  const rows: Record<string, unknown>[] = [{ draft_id: prevDraftId, codebook_version: version, slots, human_keyframes_s: [],
    edited_answer: compose("Prev", slots, { version, entities }) }];
  const outcomeDraftId = byGroup.get("O") ?? null;
  if (outcomeDraftId) {
    const { data: stored } = await supabase.from("qa_annotations").select("slots,codebook_version,edited_answer")
      .eq("draft_id", outcomeDraftId).eq("annotator_id", annotatorId).eq("verdict", "SLOTS").maybeSingle();
    const outcome = outcomeRow(cause.slots as Slots, stored as Parameters<typeof outcomeRow>[1], entities, outcomeDraftId);
    if (outcome) rows.push(outcome);
  }
  const { data, error } = reportId
    ? await supabase.from("qa_annotations").upsert(rows.map((row) => ({ ...row, annotator_id: annotatorId, verdict: "SLOTS" })), { onConflict: "draft_id,annotator_id" }).select()
    : await supabase.rpc("save_slot_answers", { rows });
  if (error) return Response.json({ error: error.message, code: error.hint }, { status: 422 });
  return Response.json({ rows: data ?? [] });
}
