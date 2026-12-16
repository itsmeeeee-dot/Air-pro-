-- Air-Pro Tech database setup. Paste this whole file into Supabase > SQL Editor > New query, then tap Run.
-- Safe to run more than once.

create table if not exists public.profiles(
  id uuid primary key references auth.users on delete cascade,
  name text default '',
  email text default '',
  role text not null default 'pending' check (role in ('owner','tech','pending','removed')),
  created_at timestamptz default now()
);

create table if not exists public.docs(
  coll text not null,
  id text not null,
  tech uuid,
  data jsonb not null,
  updated_at timestamptz default now(),
  primary key (coll, id)
);

alter table public.profiles enable row level security;
alter table public.docs enable row level security;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() $$;

-- The first person to sign up becomes the owner. Everyone after waits for the owner's approval.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, name, email, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'name',''), new.email,
          case when exists (select 1 from public.profiles where role = 'owner') then 'pending' else 'owner' end)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Profiles: members see the team; you can edit your own name; the owner approves and removes techs.
drop policy if exists "see team" on public.profiles;
create policy "see team" on public.profiles for select
  using (id = auth.uid() or public.my_role() in ('owner','tech'));
drop policy if exists "edit own" on public.profiles;
create policy "edit own" on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid() and role = public.my_role());
drop policy if exists "owner manages" on public.profiles;
create policy "owner manages" on public.profiles for update
  using (public.my_role() = 'owner') with check (public.my_role() = 'owner');

-- Shared data: jobs, schools and team info are shared with every approved member.
-- Hours (days) are private to each tech and visible to the owner. Company settings: owner only.
drop policy if exists "read" on public.docs;
create policy "read" on public.docs for select using (
  public.my_role() in ('owner','tech')
  and (coll <> 'days' or tech = auth.uid() or public.my_role() = 'owner'));
drop policy if exists "add" on public.docs;
create policy "add" on public.docs for insert with check (
  public.my_role() in ('owner','tech')
  and (coll <> 'config' or public.my_role() = 'owner')
  and (coll not in ('days','team') or tech = auth.uid() or public.my_role() = 'owner'));
drop policy if exists "change" on public.docs;
create policy "change" on public.docs for update using (
  public.my_role() in ('owner','tech')
  and (coll <> 'days' or tech = auth.uid() or public.my_role() = 'owner')
  and (coll <> 'config' or public.my_role() = 'owner'))
with check (
  public.my_role() in ('owner','tech')
  and (coll <> 'config' or public.my_role() = 'owner')
  and (coll not in ('days','team') or tech = auth.uid() or public.my_role() = 'owner'));
drop policy if exists "remove" on public.docs;
create policy "remove" on public.docs for delete using (
  public.my_role() = 'owner' or (coll = 'jobs' and tech = auth.uid()));

grant select, insert, update, delete on public.docs to authenticated;
grant select, update on public.profiles to authenticated;

-- Live updates for the Team screen.
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when others then null; end $$;
