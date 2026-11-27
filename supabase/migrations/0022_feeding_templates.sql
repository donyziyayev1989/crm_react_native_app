-- Boqish tartibi v3: bir nechta shablon va har partiya uchun sozlama (shablon, javobgar shaxs, eslatma soati).
-- Partiyaga shablon tayinlanmagan bo'lsa — standart (is_default) shablon; javobgar bo'lmasa — barcha xodimlarga.
-- `public.lots` sayt bilan umumiy, shuning uchun sozlama alohida crm.lot_feeding jadvalida (id = lot id).
-- Qayta ishga tushirishga chidamli.

-- ─── Shablonlar ────────────────────────────────────────────────────────────
create table if not exists crm.feeding_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists feeding_templates_one_default on crm.feeding_templates ((true)) where is_default;

alter table crm.feeding_templates enable row level security;
grant select, insert, update, delete on crm.feeding_templates to authenticated;
revoke all on crm.feeding_templates from anon;
grant all on crm.feeding_templates to service_role;

drop policy if exists feeding_templates_staff_all on crm.feeding_templates;
create policy feeding_templates_staff_all on crm.feeding_templates
  for all to authenticated using (crm.is_staff()) with check (crm.is_staff());

-- Mavjud qadamlar uchun standart shablon
insert into crm.feeding_templates (name, is_default)
select 'Asosiy', true
where not exists (select 1 from crm.feeding_templates where is_default);

-- Standart shablonni o'chirib bo'lmaydi
create or replace function crm.feeding_templates_protect_default()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.is_default then
    raise exception 'Standart shablonni o''chirib bo''lmaydi' using errcode = '23514';
  end if;
  return old;
end;
$$;
drop trigger if exists feeding_templates_protect_default on crm.feeding_templates;
create trigger feeding_templates_protect_default before delete on crm.feeding_templates
  for each row execute function crm.feeding_templates_protect_default();

-- ─── Qadamlar shablonga bog'lanadi ─────────────────────────────────────────
alter table crm.feeding_steps
  add column if not exists template_id uuid references crm.feeding_templates (id) on delete cascade;
update crm.feeding_steps
   set template_id = (select id from crm.feeding_templates where is_default limit 1)
 where template_id is null;

-- template_id'siz yozadigan eski build'lar uchun: standart shablon qo'yiladi
create or replace function crm.feeding_steps_default_template()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.template_id is null then
    new.template_id := (select id from crm.feeding_templates where is_default limit 1);
  end if;
  return new;
end;
$$;
drop trigger if exists feeding_steps_default_template on crm.feeding_steps;
create trigger feeding_steps_default_template before insert or update on crm.feeding_steps
  for each row execute function crm.feeding_steps_default_template();

alter table crm.feeding_steps alter column template_id set not null;
create index if not exists feeding_steps_template_idx on crm.feeding_steps (template_id);

-- ─── Partiya sozlamasi ─────────────────────────────────────────────────────
create table if not exists crm.lot_feeding (
  id text primary key, -- public.lots.id (matn)
  template_id uuid references crm.feeding_templates (id) on delete set null,
  responsible_id uuid references auth.users (id) on delete set null,
  notify_hour int check (notify_hour between 0 and 23), -- null: umumiy `feeding_notify_hour`
  updated_at timestamptz not null default now()
);

alter table crm.lot_feeding enable row level security;
grant select, insert, update, delete on crm.lot_feeding to authenticated;
revoke all on crm.lot_feeding from anon;
grant all on crm.lot_feeding to service_role;

drop policy if exists lot_feeding_staff_all on crm.lot_feeding;
create policy lot_feeding_staff_all on crm.lot_feeding
  for all to authenticated using (crm.is_staff()) with check (crm.is_staff());

-- ─── Realtime ──────────────────────────────────────────────────────────────
alter table crm.feeding_templates replica identity full;
alter table crm.lot_feeding replica identity full;
do $$
declare t text;
begin
  foreach t in array array['feeding_templates', 'lot_feeding'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'crm' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table crm.%I', t);
    end if;
  end loop;
end $$;
