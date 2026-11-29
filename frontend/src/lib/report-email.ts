import "server-only";
import nodemailer from "nodemailer";
import { createAdminClient } from "@/lib/supabase/admin";

type ReportForEmail = {
  id: string;
  video_id: string;
  reason: string;
  question_group: string | null;
  entity_key: string | null;
  target_label: string | null;
  target_cell: string | null;
  target_index: number | null;
  note: string | null;
  created_at: string;
};

type Reporter = { name: string; email: string };

export async function sendAnnotatorRelabelEmail(input: {
  eventId: string; videoSeq: number; filename: string; videoId: string; note: string;
}, annotator: Reporter): Promise<"sent" | "unconfigured"> {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const resendFrom = process.env.REPORT_EMAIL_FROM?.trim();
  const origin = process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://vqa-vn-traffic-labeling.vercel.app";
  const subject = `[VQA Traffic] Yêu cầu đánh lại video #${input.videoSeq}`;
  const text = [
    `Chào ${annotator.name},`,
    "",
    `Admin đề nghị bạn kiểm tra và đánh lại video #${input.videoSeq}: ${input.filename}.`,
    `Ghi chú: ${input.note}`,
    "",
    `Mở video để đánh lại: ${origin}/annotate/${input.videoId}`,
    `Mã video: ${input.videoId}`,
    `Mã yêu cầu: ${input.eventId}`,
  ].join("\n");

  // Gmail is preferred for delivery to annotators because the Resend test sender
  // (onboarding@resend.dev) can only deliver to the account owner.
  if (gmailUser && appPassword) {
    const transporter = nodemailer.createTransport({ service: "gmail", auth: { user: gmailUser, pass: appPassword },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 10000 });
    const result = await transporter.sendMail({ from: { name: "VQA Traffic", address: gmailUser },
      to: annotator.email, subject, text });
    if (result.rejected.length) throw new Error("Gmail rejected the annotator recipient");
    console.info("Sent annotator relabel request email", input.eventId, result.messageId);
    return "sent";
  }

  if (!resendKey || !resendFrom) return "unconfigured";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json",
      "Idempotency-Key": `annotator-relabel/${input.eventId}` },
    body: JSON.stringify({ from: resendFrom, to: [annotator.email], subject, text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    console.error("Resend rejected annotator relabel email", input.eventId, response.status, await response.text());
    throw new Error("Email provider rejected the annotator recipient");
  }
  console.info("Sent annotator relabel request through Resend", input.eventId);
  return "sent";
}

const reasonLabels: Record<string, string> = {
  overcut: "Video bị cắt quá mức",
  too_difficult: "Tình huống quá khó",
  entity_color_unclear: "Màu xe khó nhìn hoặc không rõ",
  cause_too_difficult: "Tình huống ở nhóm C quá khó",
  cell_conflict: "Xin hỗ trợ phân xử một ô",
};

export async function notifyAdminsOfVideoReport(report: ReportForEmail, reporter: Reporter): Promise<"sent" | "unconfigured"> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const resendFrom = process.env.REPORT_EMAIL_FROM?.trim() || "onboarding@resend.dev";
  const gmailUser = process.env.GMAIL_USER?.trim();
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!resendKey && (!gmailUser || !appPassword)) return "unconfigured";

  const db = createAdminClient();
  const [videoResult, adminsResult] = await Promise.all([
    db.from("videos").select("seq,filename").eq("id", report.video_id).single(),
    db.from("user_profiles").select("email").eq("role", "admin").eq("enabled", true),
  ]);
  if (videoResult.error || adminsResult.error || !videoResult.data) {
    throw new Error(videoResult.error?.message ?? adminsResult.error?.message ?? "Video not found");
  }
  const recipients = [...new Set((adminsResult.data ?? []).map((row) => row.email.trim().toLowerCase()).filter(Boolean))];
  if (!recipients.length) throw new Error("No enabled admin email address is available");

  const video = videoResult.data;
  const reason = reasonLabels[report.reason] ?? report.reason;
  const time = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(report.created_at));
  const cell = report.target_label || report.target_cell;
  const side = report.entity_key ? `Bên ${report.entity_key}`
    : report.target_index !== null ? `Bên ${report.target_index + 1}` : null;
  const lines = [
    "Có báo cáo mới cần admin xem trên VQA Clip Pipeline.",
    "",
    `STT video: #${video.seq}`,
    `Tên video: ${video.filename}`,
    `video_id: ${report.video_id}`,
    `report_id: ${report.id}`,
    `Người gửi: ${reporter.name} <${reporter.email}>`,
    `Thời gian: ${time} (Việt Nam)`,
    `Lý do: ${reason}`,
    ...(report.question_group ? [`Nhóm: ${report.question_group}`] : []),
    ...(side ? [`Bên: ${side}`] : []),
    ...(cell ? [`Ô: ${cell}${report.target_cell && report.target_label ? ` (${report.target_cell})` : ""}`] : []),
    ...(report.note ? [`Ghi chú: ${report.note}`] : []),
    "",
    "Xem và xử lý báo cáo: https://vqa-vn-traffic-labeling.vercel.app/admin/reports",
  ];
  const subject = `[VQA Traffic] Báo cáo mới - video #${video.seq} - ${reason}`;
  if (resendKey) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json",
        "Idempotency-Key": `video-report/${report.id}` },
      body: JSON.stringify({ from: resendFrom, to: recipients, subject, text: lines.join("\n") }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) {
      console.info("Sent video report email through Resend", report.id);
      return "sent";
    }
    console.error("Resend rejected video report email", report.id, response.status, await response.text());
  }
  if (!gmailUser || !appPassword) throw new Error("No working email provider is configured");
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: gmailUser, pass: appPassword },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });
  const result = await transporter.sendMail({
    from: { name: "VQA Traffic", address: gmailUser },
    to: recipients,
    subject,
    text: lines.join("\n"),
  });
  if (result.rejected.length) throw new Error(`Gmail rejected ${result.rejected.length} admin recipient(s)`);
  console.info("Sent video report email", report.id, result.messageId);
  return "sent";
}
