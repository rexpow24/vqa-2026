import { requireApiProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const profile = await requireApiProfile();
  if (profile instanceof Response) return profile;
  const { id } = await context.params;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  // Difficulty is derived from the verdicts (see 20261105000008_derived_difficulty.sql).
  if (!["accident", "near-miss"].includes(String(body.event_label))) {
    return Response.json({ error: "Chọn loại sự kiện hợp lệ." }, { status: 422 });
  }
  const reportId = typeof body.admin_report_id === "string" ? body.admin_report_id : null;
  if (reportId && profile.role !== "admin") return Response.json({ error: "Chỉ admin mới được sửa báo cáo." }, { status: 403 });
  const supabase = reportId ? createAdminClient() : await createClient();
  let annotatorId = profile.id;
  if (reportId) {
    const { data: report } = await supabase.from("video_reports").select("annotator_id,video_id,status").eq("id", reportId).maybeSingle();
    if (!report || report.video_id !== id || report.status !== "open") return Response.json({ error: "Báo cáo không còn mở hoặc không thuộc video này." }, { status: 409 });
    annotatorId = report.annotator_id;
  }
  const { data, error } = await supabase.from("video_labels").upsert({
    video_id: id, annotator_id: annotatorId,
    event_label: body.event_label,
  }, { onConflict: "video_id,annotator_id" })
    .select("event_label,labeled_at").single();
  if (error) return Response.json({ error: error.message }, { status: 422 });
  return Response.json(data);
}
