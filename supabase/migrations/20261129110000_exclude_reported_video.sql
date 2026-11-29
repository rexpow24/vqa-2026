-- Let an admin remove a globally unsuitable video from every annotator queue
-- while retaining its assignments, annotations, and report history.
alter table public.video_reports drop constraint video_reports_status_check;
alter table public.video_reports add constraint video_reports_status_check
  check (status in ('open', 'needs_relabel', 'dismissed', 'resolved', 'excluded'));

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
  if report_row.reason not in ('overcut', 'too_difficult') then
    raise exception 'Only whole-video reports can exclude a video';
  end if;

  resolution_note := coalesce(nullif(trim(p_vote_summary), ''), 'Video đã bị admin loại khỏi tập gán nhãn.');
  update public.videos set status = 'archived', available = false where id = report_row.video_id;
  if not found then raise exception 'Video not found'; end if;

  -- Close any other open report for this video as a consequence of removing
  -- the video, without deleting any report or annotation history.
  update public.video_reports
    set status = 'excluded', vote_summary = resolution_note,
        resolved_at = now(), resolved_by = (select auth.uid())
    where video_id = report_row.video_id and status = 'open';

  return jsonb_build_object('id', p_report_id, 'video_id', report_row.video_id,
    'assignment_id', report_row.assignment_id, 'status', 'excluded', 'vote_summary', resolution_note);
end;
$$;
revoke all on function public.admin_exclude_video_report(uuid, text) from public, anon;
grant execute on function public.admin_exclude_video_report(uuid, text) to authenticated;
