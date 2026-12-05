-- Correct K02 in place across C versions without introducing a new version.
-- Normalize current answers first; revision history remains an audit of what was entered.
-- The normal answer trigger rejects edits to archived videos and adjudicated answers.
-- This data correction must cover those rows too, without creating a new annotator revision.
alter table public.qa_annotations disable trigger validate_qa_annotation_trigger;
alter table public.qa_annotations disable trigger record_qa_annotation_revision_trigger;

update public.qa_annotations q
set slots = case
    when q.slots->'action'->>'option' = 'action.k02.sudden_stop'
      then jsonb_set(q.slots, '{action,option}', '"action.k02.hard_brake"'::jsonb)
    else jsonb_set(q.slots, '{parties}', (
      select jsonb_agg(
        case when party->'action'->>'option' = 'action.k02.sudden_stop'
          then jsonb_set(party, '{action,option}', '"action.k02.hard_brake"'::jsonb)
          else party end order by position)
      from jsonb_array_elements(q.slots->'parties') with ordinality as parties(party, position)
    )) end,
    edited_answer = replace(replace(q.edited_answer, 'dừng đột ngột', 'phanh gấp'),
      'Dừng đột ngột', 'Phanh gấp')
where q.codebook_version in ('C.v1', 'C.v2', 'C.v3', 'C.v4', 'C.v5', 'C.v6')
  and q.slots->'conflict_type'->>'option' = 'conflict_type.k02'
  and (q.slots->'action'->>'option' = 'action.k02.sudden_stop'
    or exists (select 1 from jsonb_array_elements(coalesce(q.slots->'parties', '[]'::jsonb)) as item(value)
               where item.value->'action'->>'option' = 'action.k02.sudden_stop'));

alter table public.qa_annotations enable trigger record_qa_annotation_revision_trigger;
alter table public.qa_annotations enable trigger validate_qa_annotation_trigger;

update public.codebook_versions c
set content = jsonb_set(c.content, '{cells}', (
  select jsonb_agg(
    case when cell->>'id' = 'action' then jsonb_set(cell, '{options}', (
      select jsonb_agg(choice order by choice_position)
      from jsonb_array_elements(cell->'options') with ordinality as choices(choice, choice_position)
      where choice->>'id' <> 'action.k02.sudden_stop'
    )) else cell end order by cell_position)
  from jsonb_array_elements(c.content->'cells') with ordinality as cells(cell, cell_position)
)),
sha256 = case c.id
  when 'C.v1' then '77fd51f7004dff0bf35926c49597b24605034c7d56987f1cb3be18cdc9c6a3f3'
  when 'C.v2' then '94874464534ec1f65085fb117a8ed92caad9563be2bdb13ac037e20acbaf62e9'
  when 'C.v3' then '00552a543e6482dc63e0dba250bbef8da7b18e60def9c35a7691702bcf6062ae'
  when 'C.v4' then 'e6c90429479695562769b127bde987032c8888f7b55416b545895155f39b3fc1'
  when 'C.v5' then '27aed04b1c50a3b99507b8e79e6ed8489098bbee0adecdeca61e763cedecfe18'
  when 'C.v6' then '689721e5d10f1209a5980c98293302953ded02a1511d3a23d466035bfd51b133'
end
where c.id in ('C.v1', 'C.v2', 'C.v3', 'C.v4', 'C.v5', 'C.v6');
