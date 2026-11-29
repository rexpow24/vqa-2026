"use client";

import Link from "next/link";
import { useState } from "react";
import { ReportVideoEvidence } from "./report-video-evidence";

type Reason = "overcut" | "too_difficult" | "entity_color_unclear" | "cause_too_difficult" | "cell_conflict";
type Status = "open" | "needs_relabel" | "dismissed" | "resolved" | "excluded";
type Vote = { id: string; answer: string; created_at: string; annotator: { id: string; name: string | null } | null };
export type VideoReportRow = {
  id: string; video_id: string; annotator_id: string; reason: Reason; question_group: "S" | "E" | "C" | "R" | "O" | null;
  entity_key: string | null; target_label: string | null; target_cell: string | null; target_index: number | null;
  report_snapshot: Record<string, unknown> | null; final_answer: string | null; vote_summary: string | null; note: string | null;
  status: Status; created_at: string; resolved_at: string | null; votes: Vote[];
  video: { id: string; seq: number; filename: string } | null;
  annotator: { id: string; name: string | null; email: string | null } | null;
};
const reasonLabel: Record<Reason, string> = {
  overcut: "Video bị cắt quá mức", too_difficult: "Tình huống quá khó",
  entity_color_unclear: "Màu xe khó nhìn hoặc không rõ", cause_too_difficult: "Tình huống ở nhóm C quá khó",
  cell_conflict: "Xin phân xử một ô",
};
const statusLabel: Record<Status, string> = { open: "Còn cần xử lý", resolved: "Admin đã chốt", needs_relabel: "Cần gán nhãn lại", dismissed: "Đã đóng", excluded: "Đã loại video" };

export function VideoReports({ initialReports }: { initialReports: VideoReportRow[] }) {
  const [reports, setReports] = useState(initialReports);
  const [filter, setFilter] = useState<Status | "all">("open");
  const [annotatorFilter, setAnnotatorFilter] = useState("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [summaries, setSummaries] = useState<Record<string, string>>({});
  const openCount = reports.filter((report) => report.status === "open").length;
  const resolvedCount = reports.length - openCount;
  const annotators = [...new Map(reports.filter((report) => report.annotator_id).map((report) => [report.annotator_id, {
    id: report.annotator_id,
    label: report.annotator?.name || report.annotator?.email || report.annotator_id,
  }])).values()].sort((a, b) => a.label.localeCompare(b.label, "vi"));
  const visible = reports.filter((report) => (filter === "all" || report.status === filter)
    && (annotatorFilter === "all" || report.annotator_id === annotatorFilter));
  function tally(report: VideoReportRow) {
    const counts = new Map<string, number>();
    for (const vote of report.votes) counts.set(vote.answer, (counts.get(vote.answer) ?? 0) + 1);
    return [...counts].map(([answer, count]) => ({ answer, count })).sort((a, b) => b.count - a.count || a.answer.localeCompare(b.answer, "vi"));
  }

  async function finalize(report: VideoReportRow) {
    setBusy(report.id); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/reports/${report.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer: answers[report.id] ?? (tally(report)[0]?.count > report.votes.length / 2 ? tally(report)[0].answer : "") }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? `Lỗi ${response.status}`);
      setReports((current) => current.map((row) => row.id === report.id ? { ...row, status: "resolved", final_answer: result.final_answer, resolved_at: new Date().toISOString() } : row));
      setMessage(`Đã chốt và cập nhật ô ${report.target_label ?? "được báo cáo"} trong câu trả lời của ${report.annotator?.name || "annotator"} ở video #${report.video?.seq ?? "?"}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Không lưu được kết quả."); }
    finally { setBusy(null); }
  }

  async function closeLegacy(report: VideoReportRow, action: "needs_relabel" | "dismissed") {
    setBusy(report.id); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/video-reports/${report.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, vote_summary: summaries[report.id] ?? "" }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? `Lỗi ${response.status}`);
      setReports((current) => current.map((row) => row.id === report.id ? { ...row, status: action, vote_summary: summaries[report.id]?.trim() || null, resolved_at: new Date().toISOString() } : row));
      setMessage(`Đã lưu kết quả xử lý video #${report.video?.seq ?? "?"}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Không xử lý được báo cáo."); }
    finally { setBusy(null); }
  }

  async function excludeVideo(report: VideoReportRow) {
    const videoLabel = `#${report.video?.seq ?? "?"} ${report.video?.filename ?? ""}`.trim();
    if (!window.confirm(`Loại ${videoLabel} khỏi tập gán nhãn? Video sẽ biến mất với tất cả annotator, còn dữ liệu và lịch sử báo cáo vẫn được giữ cho admin.`)) return;
    setBusy(report.id); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/video-reports/${report.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "excluded", vote_summary: summaries[report.id] ?? "" }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? `Lỗi ${response.status}`);
      setReports((current) => current.map((row) => row.video_id === report.video_id && row.status === "open"
        ? { ...row, status: "excluded", vote_summary: result.vote_summary ?? "Video đã được admin loại khỏi tập gán nhãn.", resolved_at: new Date().toISOString() }
        : row));
      setMessage(`Đã loại video ${videoLabel} khỏi tập gán nhãn cho tất cả annotator. Lịch sử vẫn được giữ trong trang admin.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Không thể loại video."); }
    finally { setBusy(null); }
  }

  return <div className="flex flex-col gap-5">
    <header><h2 className="text-xl font-semibold">Báo cáo và phân xử</h2>
      <p className="mt-1 text-sm text-muted">Annotator bỏ phiếu trên web. Khi admin chốt, đáp án được cập nhật trực tiếp vào ô đã báo cáo trong câu trả lời của người gửi.</p></header>
    <section aria-label="Thống kê conflict" className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-lg border border-border bg-surface p-4"><p className="text-sm text-muted">Tổng báo cáo conflict</p><p className="mt-1 text-3xl font-semibold">{reports.length}</p></div>
      <div className="rounded-lg border border-amber/40 bg-amber/5 p-4"><p className="text-sm text-amber">Còn dư / chưa chốt</p><p className="mt-1 text-3xl font-semibold">{openCount}</p></div>
      <div className="rounded-lg border border-green/40 bg-green/5 p-4"><p className="text-sm text-green">Đã xử lý / chốt</p><p className="mt-1 text-3xl font-semibold">{resolvedCount}</p></div>
    </section>
    <div className="flex flex-wrap gap-2">
      {(["open", "resolved", "needs_relabel", "dismissed", "excluded", "all"] as const).map((value) => <button key={value} type="button" onClick={() => setFilter(value)}
        className={`rounded border px-3 py-1.5 text-sm ${filter === value ? "border-accent bg-accent/15 text-foreground" : "border-border text-muted hover:text-foreground"}`}>
        {value === "all" ? "Tất cả" : statusLabel[value]} <span className="ml-1 text-xs">{value === "all" ? reports.length : reports.filter((row) => row.status === value).length}</span>
      </button>)}
    </div>
    <label className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted">Lọc theo annotator</span>
      <select value={annotatorFilter} onChange={(event) => setAnnotatorFilter(event.target.value)}
        className="min-w-56 rounded border border-border bg-background px-3 py-2 text-foreground">
        <option value="all">Tất cả annotator</option>
        {annotators.map((annotator) => <option key={annotator.id} value={annotator.id}>{annotator.label}</option>)}
      </select>
      {annotatorFilter !== "all" && <button type="button" onClick={() => setAnnotatorFilter("all")}
        className="rounded border border-border px-3 py-2 text-muted hover:text-foreground">Xóa lọc</button>}
      <span className="text-xs text-muted">Hiển thị {visible.length} / {reports.length} báo cáo</span>
    </label>
    {message && <p role="status" className="rounded border border-green/40 bg-green/10 p-3 text-sm text-green">{message}</p>}
    {error && <p role="alert" className="rounded border border-red/40 bg-red/10 p-3 text-sm text-red">{error}</p>}
    {visible.length === 0 ? <p className="rounded-md border border-border bg-surface p-5 text-sm text-muted">Không có conflict trong mục này.</p>
      : <div className="flex flex-col gap-3">{visible.map((report) => <article key={report.id} className="rounded-md border border-border bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0">
          <h3 className="font-semibold">{report.video ? <><span className="text-accent">#{report.video.seq}</span> {report.video.filename}</> : "Video không còn tồn tại"}</h3>
          <p className="mt-1 text-sm text-amber">{reasonLabel[report.reason]}{report.question_group ? ` · Nhóm ${report.question_group}` : ""}</p>
          {report.target_label && <p className="mt-1 text-sm">{report.reason === "cell_conflict" && report.entity_key ? `Bên ${report.entity_key} · ` : report.reason === "cell_conflict" && report.target_index !== null ? `Bên ${report.target_index + 1} · ` : ""}{report.target_label}</p>}
          <p className="mt-1 text-xs text-muted">Báo cáo bởi {report.annotator?.name || report.annotator?.email || "annotator"} · {new Date(report.created_at).toLocaleString("vi-VN")}</p>
        </div><span className={`rounded border px-2 py-1 text-xs ${report.status === "open" ? "border-amber/50 text-amber" : "border-green/50 text-green"}`}>{statusLabel[report.status]}</span></div>
        {report.note && <p className="mt-3 whitespace-pre-wrap rounded border border-border bg-background p-3 text-sm">{report.note}</p>}
        {report.reason === "cell_conflict" && report.report_snapshot && <details className="mt-3 rounded border border-border bg-background p-3"><summary className="cursor-pointer text-sm">Câu trả lời đã che ô cần phân xử</summary>
          <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(report.report_snapshot, null, 2)}</pre></details>}
        {report.video && <ReportVideoEvidence videoId={report.video.id} seq={report.video.seq} />}
        {report.reason === "cell_conflict" && <div className="mt-3 rounded border border-border p-3">
          <h4 className="text-sm font-semibold">Ý kiến annotator ({report.votes.length})</h4>
          {tally(report).length > 0 && <p className="mt-2 rounded border border-accent/40 bg-accent/5 p-2 text-sm">
            {tally(report)[0].count > report.votes.length / 2 ? "Đa số chọn" : "Phiếu cao nhất"}: <strong>{tally(report)[0].answer}</strong> ({tally(report)[0].count}/{report.votes.length})
            {tally(report)[0].count <= report.votes.length / 2 ? " · chưa có đa số" : ""}
            <span className="mt-1 block text-xs text-muted">{tally(report).map((item) => `${item.answer}: ${item.count}`).join(" · ")}</span>
          </p>}
          {report.votes.length ? <ul className="mt-2 flex flex-col gap-1 text-sm">{report.votes.map((vote) => <li key={vote.id} className="rounded bg-background p-2"><strong>{vote.annotator?.name ?? "Annotator"}:</strong> {vote.answer}</li>)}</ul>
            : <p className="mt-2 text-sm text-muted">Chưa có annotator gửi lựa chọn.</p>}
          {report.status === "open" ? <><label className="mt-3 block text-sm font-medium">Đáp án cuối cùng do admin chốt
            <input value={answers[report.id] ?? (tally(report)[0]?.count > report.votes.length / 2 ? tally(report)[0].answer : "")} maxLength={1000} onChange={(event) => setAnswers((current) => ({ ...current, [report.id]: event.target.value }))}
              className="mt-1 block w-full max-w-2xl rounded border border-border bg-background px-3 py-2 text-foreground" placeholder="Nhập đáp án chính thức" />
          </label><button type="button" disabled={busy !== null} onClick={() => void finalize(report)} className="mt-3 rounded bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy === report.id ? "Đang chốt…" : "Chốt đáp án"}</button></>
            : report.final_answer && <div className="mt-3 rounded border border-green/30 bg-green/10 p-3"><p className="text-sm"><strong>Đáp án admin:</strong> {report.final_answer}</p>
              <p className="mt-1 text-xs text-green">Ô này đã được cập nhật vào câu trả lời đã lưu của người báo cáo.</p></div>}
        </div>}
        {report.status === "open" && <div className="mt-3 flex flex-wrap gap-2">
          <label className="basis-full text-xs text-muted">Ghi chú xử lý<input value={summaries[report.id] ?? ""} maxLength={500} onChange={(event) => setSummaries((current) => ({ ...current, [report.id]: event.target.value }))}
            className="mt-1 block w-full max-w-xl rounded border border-border bg-background px-2 py-1.5 text-sm text-foreground" /></label>
          {report.reason !== "cell_conflict" && <button type="button" disabled={busy !== null} onClick={() => void closeLegacy(report, "needs_relabel")} className="rounded bg-accent px-3 py-1.5 text-sm text-white">Cần gán nhãn lại</button>}
          <button type="button" disabled={busy !== null} onClick={() => void closeLegacy(report, "dismissed")} className="rounded border border-amber/70 bg-amber/10 px-3 py-1.5 text-sm font-medium text-amber hover:bg-amber/20">Đóng báo cáo nhầm</button>
          {(report.reason === "overcut" || report.reason === "too_difficult") && <button type="button" disabled={busy !== null} onClick={() => void excludeVideo(report)} className="rounded border border-red/60 bg-red/10 px-3 py-1.5 text-sm font-semibold text-red hover:bg-red/20">{busy === report.id ? "Đang loại video…" : "Loại video khỏi tập gán nhãn"}</button>}
        </div>}
        {report.reason !== "cell_conflict" && report.vote_summary && <p className="mt-3 rounded border border-border bg-background p-2 text-sm">Ghi chú xử lý: {report.vote_summary}</p>}
        {report.video && <Link href={`/annotate/${report.video.id}?format=slots`} className="mt-3 inline-block rounded border border-border px-3 py-1.5 text-sm hover:border-accent">Mở video dạng slots</Link>}
      </article>)}</div>}
  </div>;
}
