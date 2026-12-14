-- Apply once to the existing project AFTER supabase-setup.sql.
-- Safe to re-run. Does not modify or delete existing catalogue records.
begin;

create table if not exists public.catalogue_workbook (
  id text primary key check (id = 'main'),
  revision bigint not null,
  workbook bytea not null check (octet_length(workbook) between 22 and 20971520),
  saved_at timestamptz not null default now()
);
alter table public.catalogue_workbook enable row level security;
-- The XLSX is private; only the authenticated and checked RPCs can access it.
revoke all on public.catalogue_workbook from public, anon, authenticated;

create or replace function public.get_catalogue_workbook()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not exists (select 1 from public.catalogue_admins where user_id = auth.uid()) then
    raise exception 'Only approved catalogue administrators can access the workbook' using errcode = '42501';
  end if;
  select jsonb_build_object('revision', w.revision, 'workbook_base64', encode(w.workbook, 'base64'))
    into result
    from public.catalogue_workbook w
    join public.catalogue c on c.id = w.id and c.revision = w.revision
    where w.id = 'main';
  return result;
end;
$$;

create or replace function public.save_catalogue_workbook(
  p_expected_revision bigint,
  p_workbook_base64 text,
  p_data jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_revision bigint;
  current_data jsonb;
  xlsx bytea;
begin
  if not exists (select 1 from public.catalogue_admins where user_id = auth.uid()) then
    raise exception 'Only approved catalogue administrators can save the workbook' using errcode = '42501';
  end if;
  if p_workbook_base64 is null or length(p_workbook_base64) > 28000000 then
    raise exception 'Workbook is missing or exceeds 20 MB';
  end if;
  xlsx := decode(p_workbook_base64, 'base64');
  if octet_length(xlsx) not between 22 and 20971520 or substring(xlsx from 1 for 4) <> decode('504b0304','hex') then
    raise exception 'Invalid Excel workbook or workbook exceeds 20 MB';
  end if;

  select c.revision, c.data into current_revision, current_data
    from public.catalogue c where c.id = 'main' for update;
  if not found then raise exception 'Catalogue not initialized'; end if;
  if current_revision is distinct from p_expected_revision then
    raise exception 'Another administrator changed the catalogue. Reload before trying again.';
  end if;

  -- Null data initializes/repairs the workbook for the current revision without
  -- modifying published product records. Normal publication increments revision.
  if p_data is not null then
    if jsonb_typeof(p_data) is distinct from 'object'
       or jsonb_typeof(p_data->'products') is distinct from 'array'
       or jsonb_typeof(p_data->'brands') is distinct from 'array' then
      raise exception 'Invalid catalogue data';
    end if;
    current_revision := current_revision + 1;
    current_data := p_data;
    update public.catalogue set data = current_data, revision = current_revision where id = 'main';
  end if;

  insert into public.catalogue_workbook(id, revision, workbook, saved_at)
    values ('main', current_revision, xlsx, now())
    on conflict (id) do update set revision = excluded.revision, workbook = excluded.workbook, saved_at = excluded.saved_at;
  return jsonb_build_object('data',current_data,'revision',current_revision);
end;
$$;

revoke all on function public.get_catalogue_workbook() from public, anon, authenticated;
revoke all on function public.save_catalogue_workbook(bigint,text,jsonb) from public, anon, authenticated;
grant execute on function public.get_catalogue_workbook() to authenticated;
grant execute on function public.save_catalogue_workbook(bigint,text,jsonb) to authenticated;
-- Prevent older admin scripts from publishing JSON alone and leaving the workbook stale.
-- Public reads and admin authentication are unchanged.
revoke update on public.catalogue from public, authenticated, anon;

commit;
