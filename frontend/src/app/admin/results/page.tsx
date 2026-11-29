import { requireProfile } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { GROUP_NAMES, groupOrder } from "@/lib/qgroups";
import { AdminVideoResults, type ReviewEvent, type VideoResultAnswer, type VideoResultAnnotator, type VideoResultEntity } from "./results-panel";

type PageProps = { searchParams: Promise<{ seq?: string | string[] }> };

export default async function AdminVideoResultsPage({ searchParams }: PageProps) {
  await requireProfile("admin");
  const params = await searchParams;
  const rawSeq = Array.isArray(params.seq) ? params.seq[0] : params.seq;
  const seq = /^\d{1,6}$/.test(rawSeq ?? "") ? Number(rawSeq) : null;
  const db = createAdminClient();

  if (!seq) return <AdminVideoResults />;
  const { data: video, error: videoError } = await db.from("videos").select("id,seq,filename,duration_s")
    .eq("seq", seq).maybeSingle();
  if (videoError) throw new Error(videoError.message);
  if (!video) return <AdminVideoResults searchedSeq={seq} />;

  const [draftResult, assignmentResult, labelResult, entityResult, timelineResult] = await Promise.all([
    db.from("video_drafts").select("id,qgroup,group_name,question,answer").eq("video_id", video.id).neq("qgroup", "V"),
    db.from("video_assignments").select("annotator_id,status,answer_format,user_profiles(name,email)").eq("video_id", video.id),
    db.from("video_labels").select("annotator_id,event_label,difficulty,labeled_at").eq("video_id", video.id),
    db.from("video_entities").select("annotator_id,entity_key,cells").eq("video_id", video.id).order("entity_key"),
    db.from("annotations").select("annotator_id,start_time,end_time,label,notes,updated_at").eq("video_id", video.id).order("start_time"),
  ]);
  const firstError = draftResult.error ?? assignmentResult.error ?? labelResult.error ?? entityResult.error ?? timelineResult.error;
  if (firstError) throw new Error(firstError.message);
  const drafts = draftResult.data ?? [];
  const draftIds = drafts.map((draft) => draft.id);
  const annotationResult = draftIds.length
    ? await db.from("qa_annotations").select("annotator_id,draft_id,verdict,edited_answer,generated_answer,slots,codebook_version,human_keyframes_s,annotated_at")
      .in("draft_id", draftIds)
    : { data: [], error: null };
  if (annotationResult.error) throw new Error(annotationResult.error.message);

  const assignmentById = new Map((assignmentResult.data ?? []).map((assignment) => [assignment.annotator_id, assignment]));
  const draftById = new Map(drafts.map((draft) => [draft.id, draft]));
  const answers: VideoResultAnswer[] = (annotationResult.data ?? []).flatMap((annotation) => {
    const assignment = assignmentById.get(annotation.annotator_id);
    const draft = draftById.get(annotation.draft_id);
    if (!assignment || !draft) return [];
    return [{ annotator_id: annotation.annotator_id, qgroup: draft.qgroup, group_name: GROUP_NAMES[draft.qgroup] ?? draft.group_name,
      question: draft.question, draft_answer: draft.answer, verdict: annotation.verdict, edited_answer: annotation.edited_answer,
      generated_answer: annotation.generated_answer, slots: annotation.slots as Record<string, unknown> | null,
      codebook_version: annotation.codebook_version, human_keyframes_s: annotation.human_keyframes_s as number[],
      annotated_at: annotation.annotated_at }];
  }).sort((a, b) => groupOrder(a.qgroup) - groupOrder(b.qgroup));

  const profiles = new Map<string, { name: string; email: string }>();
  for (const assignment of assignmentResult.data ?? []) {
    const profile = assignment.user_profiles as unknown as { name: string | null; email: string | null } | null;
    profiles.set(assignment.annotator_id, { name: profile?.name ?? "Chưa rõ tên", email: profile?.email ?? "" });
  }
  const answeredIds = new Set([
    ...answers.map((answer) => answer.annotator_id),
    ...(entityResult.data ?? []).map((row) => row.annotator_id),
    ...(labelResult.data ?? []).map((row) => row.annotator_id),
    ...(timelineResult.data ?? []).map((row) => row.annotator_id),
  ]);
  const annotators: VideoResultAnnotator[] = [...answeredIds].map((id) => {
    const assignment = assignmentById.get(id);
    const profile = profiles.get(id);
    return { id, name: profile?.name ?? "Chưa rõ tên", email: profile?.email ?? "", status: assignment?.status ?? "đã trả lời",
      answer_format: assignment?.answer_format ?? "text", answer_count: answers.filter((answer) => answer.annotator_id === id).length
        + ((entityResult.data ?? []).some((row) => row.annotator_id === id) ? 1 : 0)
        + ((labelResult.data ?? []).some((row) => row.annotator_id === id) ? 1 : 0)
        + ((timelineResult.data ?? []).some((row) => row.annotator_id === id) ? 1 : 0) };
  }).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const annotatorIds = annotators.map((person) => person.id);
  const { data: eventRows, error: eventError } = annotatorIds.length
    ? await db.from("annotator_review_actions").select("id,video_id,annotator_id,admin_id,action,note,email_status,created_at,sent_at")
      .in("annotator_id", annotatorIds).order("created_at", { ascending: true })
    : { data: [], error: null };
  if (eventError) throw new Error(eventError.message);
  const eventVideoIds = [...new Set((eventRows ?? []).map((event) => event.video_id))];
  const eventVideos = eventVideoIds.length
    ? await db.from("videos").select("id,seq").in("id", eventVideoIds)
    : { data: [], error: null };
  if (eventVideos.error) throw new Error(eventVideos.error.message);
  const seqByVideo = new Map((eventVideos.data ?? []).map((row) => [row.id, row.seq]));
  const events: ReviewEvent[] = (eventRows ?? []).map((event) => ({ ...event, video_seq: seqByVideo.get(event.video_id) ?? null }));
  const entities: VideoResultEntity[] = (entityResult.data ?? []).map((row) => ({ annotator_id: row.annotator_id,
    entity_key: row.entity_key, cells: row.cells as Record<string, unknown> }));

  return <AdminVideoResults key={video.id} video={video} searchedSeq={seq} annotators={annotators} answers={answers} entities={entities}
    labels={labelResult.data ?? []} timeline={(timelineResult.data ?? []).map((row) => ({ ...row, start_time: Number(row.start_time), end_time: Number(row.end_time) }))}
    events={events} />;
}
