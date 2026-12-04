import { requireProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { VideoReports, type VideoReportRow } from "./video-reports";

type QueryResult<T> = { data: T[] | null; error: { message: string } | null };
const PAGE_SIZE = 500;
const ID_BATCH_SIZE = 100;

async function allRows<T>(source: string, query: (from: number, to: number) => PromiseLike<QueryResult<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await query(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${source}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

async function rowsForIds<T>(source: string, ids: string[], query: (batch: string[]) => PromiseLike<QueryResult<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < ids.length; from += ID_BATCH_SIZE * 5) {
    const batches = [];
    for (let start = from; start < Math.min(from + ID_BATCH_SIZE * 5, ids.length); start += ID_BATCH_SIZE) {
      batches.push(ids.slice(start, start + ID_BATCH_SIZE));
    }
    const results = await Promise.all(batches.map(query));
    for (const { data, error } of results) {
      if (error) throw new Error(`${source}: ${error.message}`);
      rows.push(...(data ?? []));
    }
  }
  return rows;
}

export default async function VideoReportsPage() {
  await requireProfile("admin");
  const supabase = await createClient();
  const reports = await allRows("video_reports", (from, to) => supabase.from("video_reports")
    .select("id,video_id,annotator_id,reason,question_group,entity_key,target_label,target_cell,target_index,report_snapshot,final_answer,note,vote_summary,status,created_at,resolved_at")
    .order("created_at", { ascending: false }).order("id").range(from, to));
  const votes = await allRows("cell_resolution_votes", (from, to) => supabase.from("cell_resolution_votes")
    .select("id,report_id,annotator_id,answer,created_at").order("created_at").order("id").range(from, to));
  const videoIds = [...new Set(reports.map((report) => report.video_id))];
  const annotatorIds = [...new Set(reports.map((report) => report.annotator_id))];
  const voterIds = [...new Set(votes.map((vote) => vote.annotator_id))];
  const profileIds = [...new Set([...annotatorIds, ...voterIds])];
  const [videos, profiles, drafts] = await Promise.all([
    rowsForIds("videos", videoIds, (batch) => supabase.from("videos").select("id,seq,filename").in("id", batch)),
    rowsForIds("user_profiles", profileIds, (batch) => supabase.from("user_profiles").select("id,name,email").in("id", batch)),
    rowsForIds("video_drafts", videoIds, (batch) => supabase.from("video_drafts").select("id,video_id,qgroup").in("video_id", batch)),
  ]);
  const draftIds = drafts.map((draft) => draft.id);
  const annotations = annotatorIds.length
    ? await rowsForIds("qa_annotations", draftIds, (batch) => supabase.from("qa_annotations")
      .select("draft_id,annotator_id,codebook_version").in("draft_id", batch).in("annotator_id", annotatorIds))
    : [];
  const videoById = new Map(videos.map((video) => [video.id, video]));
  const draftByTarget = new Map(drafts.map((draft) => [`${draft.video_id}:${draft.qgroup}`, draft.id]));
  const versionByAnnotation = new Map(annotations.map((annotation) => [`${annotation.draft_id}:${annotation.annotator_id}`, annotation.codebook_version]));
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
  const votesByReport = new Map<string, { id: string; answer: string; created_at: string; annotator: { id: string; name: string | null } | null }[]>();
  for (const vote of votes) votesByReport.set(vote.report_id, [...(votesByReport.get(vote.report_id) ?? []), {
    id: vote.id, answer: vote.answer, created_at: vote.created_at,
    annotator: profileById.get(vote.annotator_id) ? { id: vote.annotator_id, name: profileById.get(vote.annotator_id)!.name } : null,
  }]);
  const rows: VideoReportRow[] = reports.map((report) => ({
    ...report, video: videoById.get(report.video_id) ?? null, annotator: profileById.get(report.annotator_id) ?? null,
    answer_codebook_version: versionByAnnotation.get(`${draftByTarget.get(`${report.video_id}:${report.question_group}`)}:${report.annotator_id}`) ?? null,
    votes: votesByReport.get(report.id) ?? [],
  }));
  return <VideoReports initialReports={rows} />;
}
