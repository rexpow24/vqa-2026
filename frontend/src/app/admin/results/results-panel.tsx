"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { currentVersion, getCodebook } from "@/lib/codebook";

export type VideoResultAnnotator = { id: string; name: string; email: string; status: string; answer_format: string; answer_count: number };
export type VideoResultAnswer = { annotator_id: string; qgroup: string; group_name: string; question: string; draft_answer: string;
  verdict: string; edited_answer: string | null; generated_answer: string | null; slots: Record<string, unknown> | null;
  codebook_version: string | null; human_keyframes_s: number[]; annotated_at: string };
export type VideoResultEntity = { annotator_id: string; entity_key: string; cells: Record<string, unknown> };
export type ReviewEvent = { id: string; video_id: string; video_seq: number | null; annotator_id: string; admin_id: string; action: "flag" | "unflag" | "relabel_request";
  note: string | null; email_status: "not_applicable" | "pending" | "sent" | "failed" | "unconfigured"; created_at: string; sent_at: string | null };
type Video = { id: string; seq: number; filename: string; duration_s: number };
type Label = { annotator_id: string; event_label: string; difficulty: string; labeled_at: string };
type TimelineItem = { annotator_id: string; start_time: number; end_time: number; label: string; notes: string; updated_at: string };

function valueLabel(value: unknown, options: { id: string; label: string }[] = []): string {
  if (Array.isArray(value)) return value.map((item) => valueLabel(item, options)).filter(Boolean).join("; ");
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  const cell = value as { option?: unknown; options?: unknown; entity?: unknown; text?: unknown };
  const ids = Array.isArray(cell.options) ? cell.options : typeof cell.option === "string" ? [cell.option] : [];
  const labels = ids.map((id) => typeof id === "string" ? options.find((option) => option.id === id)?.label ?? id : String(id));
  if (typeof cell.entity === "string") labels.push(`Thực thể ${cell.entity}`);
  if (typeof cell.text === "string" && cell.text.trim()) labels.push(cell.text.trim());
  return labels.length ? labels.join(", ") : JSON.stringify(value);
}

const actionLabel = (event: ReviewEvent) => event.action === "flag" ? "Đánh dấu video không đạt"
  : event.action === "unflag" ? "Bỏ đánh dấu" : "Yêu cầu đánh lại";
const formatDate = (value: string) => new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
}).format(new Date(value));
const emailStatusLabel: Record<ReviewEvent["email_status"], string> = {
  not_applicable: "", pending: "Đang gửi", sent: "Đã gửi email", failed: "Gửi email thất bại", unconfigured: "Chưa cấu hình email",
};

export function AdminVideoResults({ searchedSeq, video, annotators = [], answers = [], entities = [], labels = [], timeline = [], events = [] }: {
  searchedSeq?: number; video?: Video; annotators?: VideoResultAnnotator[]; answers?: VideoResultAnswer[]; entities?: VideoResultEntity[];
  labels?: Label[]; timeline?: TimelineItem[]; events?: ReviewEvent[];
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [selectedId, setSelectedId] = useState(annotators[0]?.id ?? "");
  const [step, setStep] = useState(0.25);
  const [playhead, setPlayhead] = useState(0);
  const [reviewEvents, setReviewEvents] = useState(events);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const person = annotators.find((item) => item.id === selectedId);
  const personAnswers = answers.filter((answer) => answer.annotator_id === selectedId);
  const personEntities = entities.filter((entity) => entity.annotator_id === selectedId);
  const personLabel = labels.find((label) => label.annotator_id === selectedId);
  const personTimeline = timeline.filter((item) => item.annotator_id === selectedId);
  const personEvents = reviewEvents.filter((event) => event.annotator_id === selectedId);
  const personVideoEvents = personEvents.filter((event) => event.video_id === video?.id);
  const latestFlag = personVideoEvents.filter((event) => event.action === "flag" || event.action === "unflag").at(-1);
  const flagged = latestFlag?.action === "flag";
  const latestActionByVideo = new Map<string, ReviewEvent>();
  for (const event of personEvents) {
    if (event.action === "flag" || event.action === "unflag") latestActionByVideo.set(event.video_id, event);
  }
  const flaggedVideoCount = [...latestActionByVideo.values()].filter((event) => event.action === "flag").length;
  const note = notes[selectedId] ?? "";

  const stepVideo = useCallback((direction: -1 | 1) => {
    const element = videoRef.current;
    if (!element) return;
    element.pause();
    const duration = Number.isFinite(element.duration) ? element.duration : Number(video?.duration_s ?? 0);
    const next = Math.max(0, Math.min(duration, element.currentTime + direction * step));
    element.currentTime = next;
    setPlayhead(next);
  }, [step, video?.duration_s]);

  const togglePlay = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => setError("Không thể phát video."));
    else element.pause();
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, button, [contenteditable]")) return;
      if (!videoRef.current) return;
      if (event.code === "Space") {
        event.preventDefault();
        if (!event.repeat) togglePlay();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        stepVideo(event.key === "ArrowLeft" ? -1 : 1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [stepVideo, togglePlay]);

  async function act(action: ReviewEvent["action"]) {
    if (!video || !person) return;
    if (action === "relabel_request" && !note.trim()) {
      setError("Nhập ghi chú cho annotator trước khi gửi yêu cầu đánh lại.");
      return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/admin/annotator-reviews", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, video_id: video.id, annotator_id: person.id, note }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? `Lỗi ${response.status}`);
      const created = result.event as ReviewEvent;
      created.video_seq = video.seq;
      setReviewEvents((current) => [...current, created]);
      if (action === "relabel_request") {
        const status = result.notification_status as ReviewEvent["email_status"];
        setMessage(status === "sent" ? `Đã gửi email yêu cầu ${person.name} đánh lại video #${video.seq}.`
          : status === "unconfigured" ? "Đã lưu yêu cầu nhưng chưa cấu hình dịch vụ gửi email."
            : "Đã lưu yêu cầu nhưng gửi email thất bại; kiểm tra cấu hình email của ứng dụng.");
      } else setMessage(action === "flag" ? `Đã đánh dấu ${person.name} cần theo dõi.` : `Đã bỏ đánh dấu ${person.name}.`);
      if (action === "relabel_request") setNotes((current) => ({ ...current, [selectedId]: "" }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Không thể lưu thao tác."); }
    finally { setBusy(false); }
  }

  return <div className="flex flex-col gap-5">
    <header><h2 className="text-xl font-semibold">Kết quả theo video</h2>
      <p className="mt-1 text-sm text-muted">Chọn STT video, sau đó xem kết quả của từng annotator đã lưu câu trả lời.</p></header>
    <form action="/admin/results" className="flex flex-wrap items-end gap-3 rounded-md border border-border bg-surface p-4">
      <label className="flex flex-col gap-1 text-sm">Số thứ tự video (STT)
        <input name="seq" type="number" min="1" step="1" required defaultValue={video?.seq ?? searchedSeq ?? ""} placeholder="Ví dụ: 100"
          className="w-48 rounded border border-border bg-background px-3 py-2" />
      </label>
      <button className="rounded bg-accent px-4 py-2 text-sm font-semibold text-white">Xem kết quả</button>
      {video && <span className="text-sm text-muted">#{video.seq} · {video.filename}</span>}
    </form>
    {searchedSeq && !video && <p role="status" className="rounded border border-amber/40 bg-amber/5 p-3 text-sm text-amber">Không tìm thấy video STT #{searchedSeq}.</p>}
    {video && <>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(28rem,1fr)] xl:grid-cols-[minmax(0,calc(60vh*16/9))_minmax(28rem,1fr)]">
      <div className="flex flex-col gap-4 lg:sticky lg:top-4">
        <section className="rounded-md border border-border bg-surface p-4">
          <p className="text-xs text-muted">Video</p><p className="mt-1 font-semibold">#{video.seq} · {video.filename}</p>
          <p className="mt-1 break-all text-xs text-muted">Video ID: {video.id} · {Number(video.duration_s).toFixed(2)} giây</p>
        </section>
        <video ref={videoRef} src={`/api/videos/${video.id}/stream`} controls playsInline preload="metadata"
          onTimeUpdate={(event) => setPlayhead(event.currentTarget.currentTime)}
          onError={() => setError("Không thể tải hoặc giải mã video.")}
          className="max-h-[60vh] w-full rounded-md border border-border bg-black object-contain" />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" onClick={() => stepVideo(-1)} className="rounded border border-border px-3 py-1.5 tabular-nums">-{step.toFixed(2)}s</button>
          <button type="button" onClick={togglePlay} className="rounded border border-border px-3 py-1.5">Play / Pause</button>
          <button type="button" onClick={() => stepVideo(1)} className="rounded border border-border px-3 py-1.5 tabular-nums">+{step.toFixed(2)}s</button>
          <label className="ml-auto flex items-center gap-2 text-xs text-muted">Step
            <select value={step} onChange={(event) => setStep(Number(event.target.value))} className="rounded border border-border bg-background px-2 py-1.5">
              {[0.25, 0.2].map((value) => <option key={value} value={value}>{value.toFixed(2)}s</option>)}
            </select>
          </label>
          <span className="w-full text-xs text-muted">Space: play/pause · ← / →: tua từng bước</span>
        </div>
        <div className="rounded-md border border-border bg-surface p-3 text-xs text-muted">
          <div className="flex justify-between"><span>Vị trí hiện tại</span><span className="tabular-nums text-foreground">{playhead.toFixed(2)}s</span></div>
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <section className="rounded-md border border-border bg-surface p-4">
          <label className="flex flex-col gap-1 text-sm">Annotator
            <select value={selectedId} onChange={(event) => { setSelectedId(event.target.value); setError(""); setMessage(""); }}
              disabled={!annotators.length} className="rounded border border-border bg-background px-3 py-2">
              {!annotators.length && <option value="">Chưa có ai lưu kết quả</option>}
              {annotators.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.answer_count} mục đã lưu</option>)}
            </select>
          </label>
          {person && <p className="mt-2 text-xs text-muted">{person.email} · Trạng thái lượt gán: {person.status} · Dạng: {person.answer_format}</p>}
        </section>
      {!person ? <p className="rounded-md border border-border bg-surface p-4 text-sm text-muted">Chưa có annotator nào lưu kết quả cho video này.</p> : <>
        <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4">
          <div><h3 className="font-semibold">Kết quả của {person.name}</h3><p className="mt-1 text-xs text-muted">Chỉ hiển thị annotator đã có dữ liệu đã lưu cho video này.</p></div>
          {personLabel && <article className="rounded border border-border bg-background p-3 text-sm">
            <h4 className="font-semibold">Nhãn video</h4><p className="mt-1">Sự kiện: {personLabel.event_label} · Độ khó: {personLabel.difficulty}</p>
            <p className="mt-1 text-xs text-muted">Đã lưu: {formatDate(personLabel.labeled_at)}</p></article>}
          {personAnswers.map((answer) => {
            const candidateBook = answer.codebook_version ? getCodebook(answer.codebook_version) : undefined;
            const book = candidateBook?.group === answer.qgroup ? candidateBook : undefined;
            return <article key={`${answer.qgroup}-${answer.annotated_at}`} className="rounded border border-border bg-background p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><span className="font-bold text-accent">Nhóm {answer.qgroup} · {answer.group_name}</span>
                <span className="rounded border border-border px-1.5 py-0.5 text-xs">{answer.verdict}</span>
                {answer.codebook_version && <span className="text-xs text-muted">{answer.codebook_version}</span>}</div>
              <p className="mt-1 text-xs text-muted">{answer.question}</p>
              {answer.slots !== null ? <>
                {answer.edited_answer && <p className="mt-2 whitespace-pre-wrap"><strong>Câu ghép: </strong>{answer.edited_answer}</p>}
                {book ? <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(9rem,auto)_1fr]">
                  {book.cells.filter((cell) => answer.slots?.[cell.id] !== undefined).map((cell) => <div key={cell.id} className="contents">
                    <dt className="text-muted">{cell.label}</dt><dd className="break-words">{valueLabel(answer.slots?.[cell.id], cell.options ?? [])}</dd></div>)}
                </dl> : <p className="mt-2 text-amber">Không tìm thấy codebook {answer.codebook_version ?? "của câu trả lời"}.</p>}
                <details className="mt-2 text-xs"><summary className="cursor-pointer text-accent">Xem dữ liệu slots đã lưu</summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded bg-surface p-2">{JSON.stringify(answer.slots, null, 2)}</pre></details>
              </> : <p className="mt-2 whitespace-pre-wrap">{answer.edited_answer || answer.generated_answer || answer.draft_answer || "Chưa có nội dung trả lời."}</p>}
              <p className="mt-2 text-xs text-muted">Lưu lúc {formatDate(answer.annotated_at)}
                {answer.human_keyframes_s?.length ? ` · Mốc: ${answer.human_keyframes_s.join("s, ")}s` : ""}</p>
            </article>;
          })}
          {personEntities.length > 0 && <article className="rounded border border-border bg-background p-3 text-sm">
            <h4 className="font-semibold">Nhóm E · Thực thể</h4>
            {personEntities.map((entity) => {
              const book = getCodebook(currentVersion("E") ?? "");
              return <div key={entity.entity_key} className="mt-2 rounded border border-border/70 p-2">
                <p className="font-medium">Bên {entity.entity_key}</p><dl className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(9rem,auto)_1fr]">
                  {book?.cells.filter((cell) => entity.cells[cell.id] !== undefined).map((cell) => <div key={cell.id} className="contents">
                    <dt className="text-muted">{cell.label}</dt><dd className="break-words">{valueLabel(entity.cells[cell.id], cell.options ?? [])}</dd></div>)}
                </dl></div>;
            })}
          </article>}
          {personTimeline.length > 0 && <article className="rounded border border-border bg-background p-3 text-sm">
            <h4 className="font-semibold">Mốc hành động đã lưu</h4><div className="mt-2 flex flex-col gap-2">{personTimeline.map((item, index) => <p key={`${item.start_time}-${index}`}>
              <span className="font-mono text-accent">{item.start_time.toFixed(2)}–{item.end_time.toFixed(2)}s</span> · {item.label}{item.notes ? ` · ${item.notes}` : ""}</p>)}</div>
          </article>}
          {!personLabel && !personAnswers.length && !personEntities.length && !personTimeline.length
            && <p className="text-sm text-muted">Chưa có nội dung câu trả lời.</p>}
        </section>

        <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="font-semibold">Đánh giá chất lượng video này</h3><p className="mt-1 text-xs text-muted">Đánh dấu riêng cho cặp video và annotator đang chọn. Số video bị đánh dấu của annotator: <strong>{flaggedVideoCount}</strong>.</p></div>
            <span className={`rounded border px-2 py-1 text-xs font-semibold ${flagged ? "border-red/50 bg-red/10 text-red" : "border-border text-muted"}`}>
              {flagged ? "Video này: không đạt" : "Video này: chưa đánh dấu"}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void act(flagged ? "unflag" : "flag")}
              className={`rounded border px-3 py-2 text-sm font-medium disabled:opacity-50 ${flagged ? "border-border text-muted" : "border-red/60 bg-red/10 text-red hover:bg-red/20"}`}>
              {flagged ? `Bỏ đánh dấu video #${video.seq} không đạt` : `Đánh dấu video #${video.seq} không đạt`}</button>
          </div>
          <label className="flex flex-col gap-1 text-sm">Ghi chú gửi kèm email yêu cầu đánh lại
            <textarea value={note} maxLength={1000} onChange={(event) => setNotes((current) => ({ ...current, [selectedId]: event.target.value }))}
              placeholder="Nêu rõ phần cần kiểm tra hoặc lỗi cần sửa…" rows={3}
              className="rounded border border-border bg-background px-3 py-2" />
          </label>
          <div className="flex flex-wrap items-center gap-3"><button type="button" disabled={busy || !note.trim()} onClick={() => void act("relabel_request")}
            className="rounded bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? "Đang xử lý…" : `Gửi email yêu cầu ${person.name} đánh lại video #${video.seq}`}</button>
            <span className="text-xs text-muted">Gửi tới {person.email || "email annotator chưa được cấu hình"}.</span></div>
          {message && <p role="status" className="rounded border border-green/40 bg-green/10 p-3 text-sm text-green">{message}</p>}
          {error && <p role="alert" className="rounded border border-red/40 bg-red/10 p-3 text-sm text-red">{error}</p>}
          {personEvents.length > 0 && <div className="border-t border-border pt-3"><h4 className="text-sm font-semibold">Lịch sử thao tác với annotator này</h4>
            <ul className="mt-2 flex flex-col gap-2">{[...personEvents].reverse().map((event) => <li key={event.id} className="rounded border border-border bg-background p-2 text-xs">
              <p className="font-medium">{actionLabel(event)}{event.video_seq ? ` · video #${event.video_seq}` : ""}
                {event.action === "relabel_request" && <span className="ml-2 text-muted">{emailStatusLabel[event.email_status]}</span>}</p>
              {event.note && <p className="mt-1 whitespace-pre-wrap text-muted">{event.note}</p>}
              <p className="mt-1 text-muted">{formatDate(event.created_at)}</p>
            </li>)}</ul></div>}
        </section>
      </>}
      </div>
      </div>
    </>}
  </div>;
}
