import { requireApiProfile } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";

type Context = { params: Promise<{ id: string }> };

/** Explicitly finish the report after the admin has saved the target workspace. */
export async function POST(request: Request, context: Context) {
  const admin = await requireApiProfile("admin");
  if (admin instanceof Response) return admin;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (body.action !== "resolve") return Response.json({ error: "Hành động báo cáo không hợp lệ." }, { status: 422 });

  const { id } = await context.params;
  const db = createAdminClient();
  const { data: report, error: reportError } = await db.from("video_reports")
    .select("id,status,video_id,annotator_id").eq("id", id).maybeSingle();
  if (reportError || !report) return Response.json({ error: reportError?.message ?? "Không tìm thấy báo cáo." }, { status: 404 });
  if (report.status !== "open") return Response.json({ error: "Báo cáo này không còn mở." }, { status: 409 });

  const { data: drafts, error: draftsError } = await db.from("video_drafts").select("id,qgroup")
    .eq("video_id", report.video_id).neq("qgroup", "V");
  if (draftsError) return Response.json({ error: draftsError.message }, { status: 422 });
  if (!drafts?.length) return Response.json({ error: "Không tìm thấy các nhóm cần xử lý." }, { status: 409 });
  const { data: saved, error: savedError } = await db.from("qa_annotations").select("draft_id")
    .eq("annotator_id", report.annotator_id).in("draft_id", drafts.map((draft) => draft.id));
  if (savedError) return Response.json({ error: savedError.message }, { status: 422 });
  const savedIds = new Set((saved ?? []).map((row) => row.draft_id));
  const missing = drafts.filter((draft) => !savedIds.has(draft.id)).map((draft) => draft.qgroup);
  if (missing.length) return Response.json({
    error: `Lưu các nhóm còn thiếu trước khi xử lý: ${missing.join(", ")}.`, missing_groups: missing,
  }, { status: 409 });

  const { data, error } = await db.from("video_reports").update({
    status: "resolved", resolved_at: new Date().toISOString(), resolved_by: admin.id,
  }).eq("id", id).eq("status", "open").select("id,status,resolved_at,resolved_by").maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 422 });
  if (!data) return Response.json({ error: "Báo cáo này không còn mở." }, { status: 409 });
  return Response.json(data);
}
