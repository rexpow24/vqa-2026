-- Save a reported annotator's E entities under an authenticated admin without
-- changing auth.uid() or relaxing the annotator-facing save_video_entities RPC.
create or replace function public.admin_save_report_entities(
  p_report_id uuid, version text, entities jsonb, e_answer text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare report_row public.video_reports%rowtype;
declare e_draft uuid;
declare item jsonb;
declare keys text[];
declare saved public.qa_annotations;
declare max_parties int;
begin
  if not public.is_admin() or not public.is_active_user() then
    raise exception using message = 'Admin access required', hint = 'forbidden';
  end if;
  select * into report_row from public.video_reports where id = p_report_id for update;
  if not found or report_row.status <> 'open' then
    raise exception using message = 'Report is not open', hint = 'report_closed';
  end if;

  perform 1 from public.video_assignments a join public.videos v on v.id = a.video_id
  where a.video_id = report_row.video_id and a.annotator_id = report_row.annotator_id
    and v.status = 'active' and a.answer_format = 'slots'
  for update of a;
  if not found then
    raise exception using message = 'Slot answer: no slot assignment on this video', hint = 'forbidden';
  end if;
  if entities is null or jsonb_typeof(entities) <> 'array'
     or exists (select 1 from jsonb_array_elements(entities) e where jsonb_typeof(e.value) <> 'object') then
    raise exception using message = 'Slot answer: entities must be a list of {key, cells}', hint = 'invalid_value';
  end if;
  keys := array(select e.value->>'key' from jsonb_array_elements(entities) e);
  if exists (select 1 from unnest(keys) k where k is null or k !~ '^[A-Z]$')
     or cardinality(keys) <> (select count(distinct k) from unnest(keys) k) then
    raise exception using message = 'Slot answer: entity keys are single distinct capital letters', hint = 'entity_key';
  end if;
  select (c.content->>'max_entities')::int into max_parties
  from public.codebook_versions c where c.id = admin_save_report_entities.version and c.qgroup = 'E';
  if max_parties is not null and cardinality(keys) > max_parties then
    raise exception using message = format('Slot answer: %s takes at most %s entities', version, max_parties),
      hint = 'too_many_entities';
  end if;

  delete from public.video_entities e
  where e.video_id = report_row.video_id and e.annotator_id = report_row.annotator_id and e.entity_key <> all(keys);
  for item in select e.value from jsonb_array_elements(entities) e loop
    insert into public.video_entities as v (video_id, annotator_id, entity_key, cells, codebook_version)
    values (report_row.video_id, report_row.annotator_id, item->>'key', item->'cells', version)
    on conflict (video_id, annotator_id, entity_key) do update
      set cells = excluded.cells, codebook_version = excluded.codebook_version
      where (v.cells, v.codebook_version) is distinct from (excluded.cells, excluded.codebook_version);
  end loop;
  select d.id into e_draft from public.video_drafts d where d.video_id = report_row.video_id and d.qgroup = 'E';
  if e_draft is null then raise exception 'Active draft video not found'; end if;
  insert into public.qa_annotations as q
    (draft_id, annotator_id, verdict, reason_code, reason_note, edited_answer, slots, codebook_version, human_keyframes_s)
  values (e_draft, report_row.annotator_id, 'SLOTS', null, null, e_answer, '{}'::jsonb, version, '{}')
  on conflict (draft_id, annotator_id) do update
    set verdict = excluded.verdict, reason_code = null, reason_note = null, edited_answer = excluded.edited_answer,
        slots = excluded.slots, codebook_version = excluded.codebook_version
  returning q.* into saved;
  return jsonb_build_object('entities', saved.slots->'entities', 'edited_answer', saved.edited_answer, 'slots', saved.slots);
end;
$$;
revoke all on function public.admin_save_report_entities(uuid, text, jsonb, text) from public, anon;
grant execute on function public.admin_save_report_entities(uuid, text, jsonb, text) to authenticated;
