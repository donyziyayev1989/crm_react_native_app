-- Kurka jo'jalarini boqish shabloni (barcha partiyalar uchun umumiy) va kunlik push eslatmalar.
-- Oqim: pg_cron (har kuni) -> crm.run_feeding_reminders() -> pg_net -> Edge Function `feeding-reminders` -> Expo Push.
-- Qayta ishga tushirishga chidamli.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ─── Boqish bosqichlari (shablon) ───────────────────────────────────────────
create table if not exists crm.feeding_steps (
  id uuid primary key default gen_random_uuid(),
  day int not null check (day >= 1),
  title text not null,
  note text,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

alter table crm.feeding_steps enable row level security;
grant select, insert, update, delete on crm.feeding_steps to authenticated;
revoke all on crm.feeding_steps from anon;
grant all on crm.feeding_steps to service_role;

drop policy if exists feeding_steps_staff_all on crm.feeding_steps;
create policy feeding_steps_staff_all on crm.feeding_steps
  for all to authenticated using (crm.is_staff()) with check (crm.is_staff());

-- Realtime DELETE/UPDATE hodisalarida eski qator to'liq kelishi uchun
alter table crm.feeding_steps replica identity full;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'crm' and tablename = 'feeding_steps'
  ) then
    alter publication supabase_realtime add table crm.feeding_steps;
  end if;
end $$;

-- ─── Yuborilgan eslatmalar jurnali (takror yuborilmasligi uchun) ────────────
-- lot_id: partiya id'si (crm jadvallaridagi kabi matn ko'rinishida).
-- Har bir qadam partiya uchun bir marta yuboriladi (keyin kun/sana o'zgartirilsa qayta yuborilmaydi).
-- RLS yoqilgan, siyosat yo'q: faqat service_role (Edge Function) yozadi/o'qiydi.
create table if not exists crm.feeding_reminder_log (
  lot_id text not null,
  step_id uuid not null references crm.feeding_steps (id) on delete cascade,
  sent_on date not null,
  primary key (lot_id, step_id)
);
alter table crm.feeding_reminder_log enable row level security;
revoke all on crm.feeding_reminder_log from anon, authenticated;
grant all on crm.feeding_reminder_log to service_role;

-- ─── Kunlik chaqiruv ───────────────────────────────────────────────────────
-- URL va sir crm.private_config'dan olinadi (`feeding_function_url`, `push_secret`); sozlanmagan bo'lsa jim.
create or replace function crm.run_feeding_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from crm.private_config where key = 'feeding_function_url';
  select value into v_secret from crm.private_config where key = 'push_secret';
  if v_url is null or v_secret is null then
    return; -- sozlanmagan: jim
  end if;

  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
    timeout_milliseconds := 10000
  );
exception when others then
  raise warning 'run_feeding_reminders: %', sqlerrm;
end;
$$;

revoke execute on function crm.run_feeding_reminders() from public, anon, authenticated;
grant execute on function crm.run_feeding_reminders() to service_role;

-- Har kuni 03:00 UTC (08:00 Toshkent vaqti). Avval mavjud jadvalni o'chiramiz.
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'feeding-reminders';
end $$;
select cron.schedule('feeding-reminders', '0 3 * * *', 'select crm.run_feeding_reminders()');
