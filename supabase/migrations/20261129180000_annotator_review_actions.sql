create table public.annotator_review_actions (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  annotator_id uuid not null references public.user_profiles(id) on delete cascade,
  admin_id uuid not null references public.user_profiles(id) on delete restrict,
  action text not null check (action in ('flag', 'unflag', 'relabel_request')),
  note text check (note is null or length(note) <= 1000),
  email_status text not null check (email_status in ('not_applicable', 'pending', 'sent', 'failed', 'unconfigured')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  check (
    (action = 'relabel_request' and email_status in ('pending', 'sent', 'failed', 'unconfigured'))
    or (action in ('flag', 'unflag') and email_status = 'not_applicable')
  )
);

create index annotator_review_actions_annotator_idx
  on public.annotator_review_actions (annotator_id, created_at desc);
create index annotator_review_actions_video_idx
  on public.annotator_review_actions (video_id, annotator_id, created_at desc);

alter table public.annotator_review_actions enable row level security;
grant select on public.annotator_review_actions to authenticated;
create policy annotator_review_actions_admin_read
  on public.annotator_review_actions for select to authenticated
  using (public.is_admin());
