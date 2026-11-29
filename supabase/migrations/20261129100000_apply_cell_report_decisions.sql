-- When an admin finalizes a cell conflict, apply the decision to the reporter's saved annotation in the same transaction.
-- This allows an admin decision to update an entity referenced by the reporter's other answers.
create or replace function public.guard_referenced_entity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare groups text[];
begin
  if tg_op = 'DELETE' and (not exists (select 1 from public.videos where id = old.video_id)
                           or not exists (select 1 from public.user_profiles where id = old.annotator_id)) then
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.entity_key, new.cells) is not distinct from (old.entity_key, old.cells) then
    return new;
  end if;
  if public.is_admin() then return new; end if;
  groups := array(
    select d.qgroup from public.qa_annotations q join public.video_drafts d on d.id = q.draft_id
    where d.video_id = old.video_id and q.annotator_id = old.annotator_id and d.qgroup <> 'E'
      and q.slots is not null
      and jsonb_path_exists(q.slots, '$.** ? (@.entity == $k)', jsonb_build_object('k', old.entity_key))
    order by d.qgroup);
  if cardinality(groups) > 0 then
    raise exception using
      message = format('Slot answer: entity %s is used by %s', old.entity_key, array_to_string(groups, ', ')),
      hint = 'entity_referenced',
      detail = jsonb_build_object('entity', old.entity_key, 'groups', to_jsonb(groups))::text;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- Drop the metadata-only finalizer and replace it with an atomic annotation update.
drop function public.admin_finalize_cell_report(uuid, text);
create function public.admin_finalize_cell_report(
  p_report_id uuid,
  p_answer text,
  p_value jsonb,
  p_edited_answer text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare report_row public.video_reports%rowtype;
declare draft_id uuid;
declare annotation_row public.qa_annotations%rowtype;
declare video_seq integer;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if length(trim(coalesce(p_answer, ''))) not between 1 and 1000 then raise exception 'Final answer must be 1 to 1000 characters'; end if;
  if p_value is null or jsonb_typeof(p_value) <> 'object' or p_value->>'option' is null then
    raise exception 'Final answer must be a codebook option';
  end if;
  if length(trim(coalesce(p_edited_answer, ''))) = 0 then raise exception 'Updated annotation sentence is required'; end if;

  select * into report_row from public.video_reports where id = p_report_id for update;
  if not found or report_row.reason <> 'cell_conflict' then raise exception 'Cell report not found'; end if;
  if report_row.status <> 'open' then raise exception 'Report was already finalized'; end if;
  if report_row.question_group is null or report_row.target_cell is null then raise exception 'Cell report target is incomplete'; end if;

  select d.id into draft_id from public.video_drafts d
  where d.video_id = report_row.video_id and d.qgroup = report_row.question_group;
  if draft_id is null then raise exception 'Reported question draft not found'; end if;
  select * into annotation_row from public.qa_annotations q
  where q.draft_id = draft_id and q.annotator_id = report_row.annotator_id for update;
  if not found then raise exception 'Reporter annotation not found'; end if;

  if report_row.question_group = 'E' then
    if report_row.entity_key is null then raise exception 'Reported entity is missing'; end if;
    update public.video_entities e
    set cells = jsonb_set(e.cells, array[report_row.target_cell], p_value, true)
    where e.video_id = report_row.video_id and e.annotator_id = report_row.annotator_id
      and e.entity_key = report_row.entity_key;
    if not found then raise exception 'Reported entity answer not found'; end if;
    update public.qa_annotations q set edited_answer = trim(p_edited_answer)
    where q.draft_id = draft_id and q.annotator_id = report_row.annotator_id;
  elsif report_row.target_index is not null then
    update public.qa_annotations q
    set slots = jsonb_set(q.slots, array['parties', report_row.target_index::text, report_row.target_cell], p_value, true),
        edited_answer = trim(p_edited_answer)
    where q.draft_id = draft_id and q.annotator_id = report_row.annotator_id;
  else
    update public.qa_annotations q
    set slots = jsonb_set(q.slots, array[report_row.target_cell], p_value, true),
        edited_answer = trim(p_edited_answer)
    where q.draft_id = draft_id and q.annotator_id = report_row.annotator_id;
  end if;

  update public.video_reports
  set status = 'resolved', final_answer = trim(p_answer), resolved_at = now(), resolved_by = (select auth.uid())
  where id = p_report_id;
  select seq into video_seq from public.videos where id = report_row.video_id;
  return jsonb_build_object('id', p_report_id, 'video_id', report_row.video_id, 'seq', video_seq,
    'question_group', report_row.question_group, 'target_cell', report_row.target_cell,
    'entity_key', report_row.entity_key, 'target_index', report_row.target_index, 'final_answer', trim(p_answer));
end;
$$;
revoke all on function public.admin_finalize_cell_report(uuid, text, jsonb, text) from public, anon;
grant execute on function public.admin_finalize_cell_report(uuid, text, jsonb, text) to authenticated;
