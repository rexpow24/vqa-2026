import { requireApiProfile } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendAnnotatorRelabelEmail } from "@/lib/report-email";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Action = "flag" | "unflag" | "relabel_request";

export async function POST(request: Request) {
  const admin = await requireApiProfile("admin");
  if (admin instanceof Response) return admin;
  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return Response.json({ error: "JSON không hợp lệ." }, { status: 400 }); }

  const action = body.action as Action;
  const videoId = body.video_id;
  const annotatorId = body.annotator_id;
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (!["flag", "unflag", "relabel_request"].includes(action)
    || typeof videoId !== "string" || !UUID.test(videoId)
    || typeof annotatorId !== "string" || !UUID.test(annotatorId)) {
    return Response.json({ error: "Video, annotator hoặc thao tác không hợp lệ." }, { status: 422 });
  }
  if (typeof body.note === "string" && body.note.length > 1000) {
    return Response.json({ error: "Ghi chú tối đa 1000 ký tự." }, { status: 422 });
  }
  if (action === "relabel_request" && !note) {
    return Response.json({ error: "Nhập ghi chú để gửi kèm email yêu cầu đánh lại." }, { status: 422 });
  }

  const db = createAdminClient();
  const [videoResult, profileResult, assignmentResult] = await Promise.all([
    db.from("videos").select("id,seq,filename").eq("id", videoId).maybeSingle(),
    db.from("user_profiles").select("id,name,email,role,enabled").eq("id", annotatorId).maybeSingle(),
    db.from("video_assignments").select("id").eq("video_id", videoId).eq("annotator_id", annotatorId).maybeSingle(),
  ]);
  const queryError = videoResult.error ?? profileResult.error ?? assignmentResult.error;
  if (queryError) return Response.json({ error: queryError.message }, { status: 422 });
  const video = videoResult.data;
  const target = profileResult.data;
  if (!video || !target || target.role !== "annotator" || !assignmentResult.data) {
    return Response.json({ error: "Không tìm thấy video, annotator hoặc lượt gán nhãn tương ứng." }, { status: 404 });
  }

  const { data: created, error: insertError } = await db.from("annotator_review_actions").insert({
    video_id: video.id, annotator_id: target.id, admin_id: admin.id, action,
    note: note || null,
    email_status: action === "relabel_request" ? "pending" : "not_applicable",
  }).select("id,video_id,annotator_id,admin_id,action,note,email_status,created_at,sent_at").single();
  if (insertError || !created) return Response.json({ error: insertError?.message ?? "Không lưu được thao tác." }, { status: 422 });

  if (action !== "relabel_request") return Response.json({ event: created, notification_status: "not_applicable" });
  let status: "sent" | "failed" | "unconfigured" = "failed";
  try {
    status = await sendAnnotatorRelabelEmail({ eventId: created.id, videoSeq: video.seq, filename: video.filename,
      videoId: video.id, note }, { name: target.name, email: target.email });
  } catch (error) {
    console.error("Could not send annotator relabel request", created.id, error);
  }
  const { data: updated, error: updateError } = await db.from("annotator_review_actions")
    .update({ email_status: status, sent_at: status === "sent" ? new Date().toISOString() : null })
    .eq("id", created.id)
    .select("id,video_id,annotator_id,admin_id,action,note,email_status,created_at,sent_at").single();
  if (updateError) console.error("Could not update annotator review email status", created.id, updateError.message);
  return Response.json({ event: updated ?? { ...created, email_status: status }, notification_status: status });
}
