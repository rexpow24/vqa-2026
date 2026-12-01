-- features/report-workspace-edit-delete
--
-- (1) Admin edits in a report workspace saved C together with its derived rows
--     (O, Prev, R) in ONE multi-row upsert. The O row's validation trigger reads
--     the annotator's stored C, and inside one statement it still saw the old C:
--     changing C from a collision to a near miss failed with
--     "Slot answer: cell signs is required" (shown as "Chưa chọn ô.").
--     The annotator path never hit this because save_slot_answers inserts row by
--     row. This RPC is the same loop for an admin acting on an open report,
--     writing under the reported annotator's id.
-- (2) Excluding a video ("Loại video") was allowed only for whole-video reports;
--     any open report may now exclude its video. Exclusion stays an archive
--     (status = 'archived', available = false) so history is kept, as decided in
--     20261129110000_exclude_reported_video.sql.
-- (3) An archived video must leave every downstream output: the answers export
--     (agreement CSV) and the adjudication export / summary did not filter it.

create or replace function public.admin_save_report_slot_answers(p_report_id uuid, rows jsonb)
returns setof public.qa_annotations
language plpgsql security definer set search_path = '' as $$
declare report_row public.video_reports%rowtype;
declare item jsonb;
declare saved public.qa_annotations;
begin
  if not public.is_admin() or not public.is_active_user() then
    raise exception using message = 'Admin access required', hint = 'forbidden';
  end if;
  select * into report_row from public.video_reports where id = p_report_id for update;
  if not found or report_row.status <> 'open' then
    raise exception using message = 'Report is not open', hint = 'report_closed';
  end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) not between 1 and 9 then
    raise exception using message = 'Slot answer: send one to nine answers', hint = 'invalid_slots';
  end if;
  if exists (select 1 from jsonb_array_elements(rows) r
             left join public.video_drafts d on d.id = (r.value->>'draft_id')::uuid
             where d.video_id is distinct from report_row.video_id) then
    raise exception using message = 'Slot answer: draft is not on the reported video', hint = 'forbidden';
  end if;
  for item in select value from jsonb_array_elements(rows) loop
    insert into public.qa_annotations as q
      (draft_id, annotator_id, verdict, reason_code, reason_note, edited_answer, slots, codebook_version, human_keyframes_s)
    values ((item->>'draft_id')::uuid, report_row.annotator_id, 'SLOTS', null, null, item->>'edited_answer',
            item->'slots', item->>'codebook_version',
            coalesce((select array_agg(k.value::numeric(9,3) order by k.ordinality)
                      from jsonb_array_elements_text(item->'human_keyframes_s') with ordinality as k(value, ordinality)),
                     '{}'))
    on conflict (draft_id, annotator_id) do update
      set verdict = excluded.verdict, reason_code = null, reason_note = null,
          edited_answer = excluded.edited_answer, slots = excluded.slots,
          codebook_version = excluded.codebook_version, human_keyframes_s = excluded.human_keyframes_s
    returning q.* into saved;
    return next saved;
  end loop;
end;
$$;
revoke all on function public.admin_save_report_slot_answers(uuid, jsonb) from public, anon;
grant execute on function public.admin_save_report_slot_answers(uuid, jsonb) to authenticated;

create or replace function public.admin_exclude_video_report(p_report_id uuid, p_vote_summary text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare report_row public.video_reports%rowtype;
declare resolution_note text;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if p_vote_summary is not null and length(p_vote_summary) > 500 then raise exception 'Resolution note is too long'; end if;

  select * into report_row from public.video_reports where id = p_report_id for update;
  if not found then raise exception 'Video report not found'; end if;
  if report_row.status <> 'open' then raise exception 'Video report was already resolved'; end if;

  resolution_note := coalesce(nullif(trim(p_vote_summary), ''), 'Video đã bị admin loại khỏi tập gán nhãn.');
  update public.videos set status = 'archived', available = false where id = report_row.video_id;
  if not found then raise exception 'Video not found'; end if;

  -- Every open report of the video (whole-video and cell reports alike) closes with it.
  update public.video_reports
    set status = 'excluded', vote_summary = resolution_note,
        resolved_at = now(), resolved_by = (select auth.uid())
    where video_id = report_row.video_id and status = 'open';

  return jsonb_build_object('id', p_report_id, 'video_id', report_row.video_id,
    'assignment_id', report_row.assignment_id, 'status', 'excluded', 'vote_summary', resolution_note);
end;
$$;

create or replace function public.answers_export(only_agreement boolean, seq_from integer, seq_to integer)
returns table (
  seq integer, filename text, agreement boolean, annotator_email text, annotator_name text,
  assignment_status text, batch text, answer_format text, codebook_version text, slots jsonb,
  qgroup text, question text, draft_answer text,
  verdict text, reason_code text, reason_note text, edited_answer text, effective_answer text,
  human_keyframes_s text, annotated_at timestamptz, event_label text,
  draft_id uuid, video_id uuid, annotator_id uuid
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  return query
  select v.seq, v.filename, v.agreement_sample, p.email, p.name,
    a.status, a.batch, coalesce(a.answer_format, 'text'), q.codebook_version, q.slots,
    d.qgroup, d.question, d.answer,
    q.verdict, q.reason_code, q.reason_note, q.edited_answer,
    public.effective_answer(q.verdict, q.edited_answer, d.answer),
    array_to_string(q.human_keyframes_s, ';'), q.annotated_at, l.event_label,
    d.id, v.id, q.annotator_id
  from public.qa_annotations q
  join public.video_drafts d on d.id = q.draft_id
  join public.videos v on v.id = d.video_id
  join public.user_profiles p on p.id = q.annotator_id
  left join public.video_assignments a on a.video_id = v.id and a.annotator_id = q.annotator_id
  left join public.video_labels l on l.video_id = v.id and l.annotator_id = q.annotator_id
  where v.status = 'active'
    and (not only_agreement or v.agreement_sample)
    and (seq_from is null or v.seq >= seq_from)
    and (seq_to is null or v.seq <= seq_to)
  order by v.seq, d.qgroup, p.email, d.id;
end;
$$;

create or replace function public.adjudication_export()
returns table (kind text, video_id uuid, filename text, draft_id uuid, qgroup text, question text,
               draft_answer text, fingerprint text, annotators jsonb)
language sql stable security definer set search_path = '' as $$
  select 'answer', f.video_id, v.filename, f.draft_id, f.qgroup, d.question, d.answer, f.fingerprint,
         (select jsonb_agg(jsonb_build_object('name', p.name, 'verdict', q.verdict, 'reason', q.reason_code,
                   'note', q.reason_note, 'answer', public.effective_answer(q.verdict, q.edited_answer, d.answer),
                   'keyframes', q.human_keyframes_s) order by q.annotator_id)
          from public.qa_annotations q join public.user_profiles p on p.id = q.annotator_id
          where q.draft_id = f.draft_id and q.annotator_id = any(f.annotator_ids))
  from public.final_answers f
  join public.video_drafts d on d.id = f.draft_id
  join public.videos v on v.id = f.video_id
  where f.source = 'conflict' and v.status = 'active' and public.is_admin()
  union all
  select 'event', l.video_id, v.filename, null, null, null, null, l.fingerprint,
         (select jsonb_agg(jsonb_build_object('name', p.name, 'answer', x.event_label) order by x.annotator_id)
          from public.video_labels x join public.user_profiles p on p.id = x.annotator_id
          where x.video_id = l.video_id and x.annotator_id = any(l.annotator_ids))
  from public.final_video_labels l
  join public.videos v on v.id = l.video_id
  where l.source = 'conflict' and v.status = 'active' and public.is_admin()
  order by 3, 1, 5
$$;

create or replace function public.adjudication_summary()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then jsonb_build_object(
    'answers', (select coalesce(jsonb_object_agg(source, n), '{}'::jsonb)
                from (select f.source, count(*) as n from public.final_answers f
                      join public.videos v on v.id = f.video_id where v.status = 'active' group by f.source) s),
    'labels', (select coalesce(jsonb_object_agg(source, n), '{}'::jsonb)
               from (select l.source, count(*) as n from public.final_video_labels l
                     join public.videos v on v.id = l.video_id where v.status = 'active' group by l.source) s)) end
$$;

-- (4) The root cause of the failed C save: O.v6 (20261130100000) marked the
--     `signs` cell required, so validate_slots refused every derived
--     "không va chạm" O (a near miss has no sign), for annotators and admins
--     alike. O.v5 had it optional; a collision still needs a sign, enforced by
--     validate_outcome_slots ("signs is required for a collision level") and the
--     save route. Revised in place, like E.v6 in 20261124130000: it only relaxes
--     a rule, so every stored O.v6 row stays valid. sha256 = codebook/O.v6.json.
update public.codebook_versions c
set content = jsonb_set(c.content, array['cells', (s.idx - 1)::text, 'required'], 'false'::jsonb),
    sha256 = '3989360b5a613523b3f8a983eb654625f3b4d147d975e729cd02faf6ca6e157c'
from (select ordinality as idx from public.codebook_versions b,
        jsonb_array_elements(b.content->'cells') with ordinality
      where b.id = 'O.v6' and value->>'id' = 'signs') s
where c.id = 'O.v6';
