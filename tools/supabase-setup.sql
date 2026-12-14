-- Run once in the Supabase SQL Editor. No secret key belongs in the website.
create table public.catalogue_admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.catalogue_admins enable row level security;
create policy "Admins see own membership" on public.catalogue_admins for select to authenticated using (user_id = (select auth.uid()));
grant select on public.catalogue_admins to authenticated;
create table public.catalogue (
  id text primary key check (id = 'main'),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision bigint not null default 0
);
alter table public.catalogue enable row level security;
create policy "Public catalogue read" on public.catalogue for select to anon, authenticated using (true);
create policy "Approved admins update catalogue" on public.catalogue for update to authenticated
using (exists(select 1 from public.catalogue_admins where user_id = (select auth.uid())))
with check (exists(select 1 from public.catalogue_admins where user_id = (select auth.uid())));
grant select on public.catalogue to anon, authenticated;
grant update on public.catalogue to authenticated;
insert into public.catalogue (id,data) values ('main','{"business":{"address":"71/1, Near Geeta Bhawan, Parade Road, Jammu, Jammu & Kashmir 180001","email":"","phone":"","whatsapp":""},"demo":false,"brands":[],"products":[]}');
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('catalogue-images','catalogue-images',true,2097152,array['image/jpeg','image/png','image/webp','image/avif']);
create policy "Approved admins upload catalogue images" on storage.objects for insert to authenticated
with check (bucket_id = 'catalogue-images' and exists(select 1 from public.catalogue_admins where user_id = (select auth.uid())));
-- After creating a user under Authentication > Users, grant access manually:
-- insert into public.catalogue_admins(user_id) values ('YOUR-AUTH-USER-UUID');
