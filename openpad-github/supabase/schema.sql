-- Run this in the Supabase SQL Editor for the project used by Openpad.
create table if not exists public.rooms (
  code text primary key check (char_length(code) between 1 and 48),
  content jsonb not null default '{"html":"","files":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.rooms enable row level security;
-- Clients use these functions so they must present a room code. Direct table
-- access remains disabled for anonymous clients.
revoke all on public.rooms from anon, authenticated;
grant usage on schema public to anon;

create or replace function public.room_get(room_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
  select content into result from public.rooms where code = lower(trim(room_code));
  return result;
end;
$$;
create or replace function public.room_save(room_code text, room_content jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if room_code is null or char_length(trim(room_code)) not between 1 and 48 then
    raise exception 'Invalid room code';
  end if;
  insert into public.rooms(code, content, updated_at)
  values (lower(trim(room_code)), room_content, now())
  on conflict (code) do update set content = excluded.content, updated_at = now();
end;
$$;
revoke all on function public.room_get(text) from public;
revoke all on function public.room_save(text, jsonb) from public;
grant execute on function public.room_get(text) to anon;
grant execute on function public.room_save(text, jsonb) to anon;

insert into storage.buckets (id, name, public, file_size_limit)
values ('room-media', 'room-media', true, 52428800)
on conflict (id) do nothing;
create policy "Anyone can upload room media" on storage.objects for insert to anon with check (bucket_id = 'room-media');
create policy "Anyone can view room media" on storage.objects for select to anon using (bucket_id = 'room-media');
