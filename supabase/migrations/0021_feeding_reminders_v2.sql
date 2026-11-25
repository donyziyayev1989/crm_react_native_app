-- Boqish eslatmalari v2: jurnal holat ustunlari (birinchi/oxirgi yuborilgan sana, bajarilgan), "bajarildi" RPC,
-- soatlik cron (yuborish soati crm.settings'dagi `feeding_notify_hour`, Toshkent vaqti).
-- Qayta ishga tushirishga chidamli.

-- ─── Jurnal: ustunlar ──────────────────────────────────────────────────────
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'crm' and table_name = 'feeding_reminder_log' and column_name = 'sent_on'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'crm' and table_name = 'feeding_reminder_log' and column_name = 'first_sent_on'
  ) then
    alter table crm.feeding_reminder_log rename column sent_on to first_sent_on;
  end if;
end $$;

alter table crm.feeding_reminder_log add column if not exists last_sent_on date;
alter table crm.feeding_reminder_log add column if not exists done_at timestamptz;
alter table crm.feeding_reminder_log add column if not exists done_by uuid references auth.users (id) on delete set null;

-- v1 da yuborilgan eski qatorlar "kutilmoqda" bo'lib qolmasin (eski qadamlar oqimi bo'lmasin): done_at ham qo'yiladi.
update crm.feeding_reminder_log set last_sent_on = first_sent_on, done_at = coalesce(done_at, now()) where last_sent_on is null;

-- ─── Jurnal: xodimlar o'qiy oladi (yozish faqat service_role / RPC orqali) ──
grant select on crm.feeding_reminder_log to authenticated;

drop policy if exists feeding_reminder_log_staff_select on crm.feeding_reminder_log;
create policy feeding_reminder_log_staff_select on crm.feeding_reminder_log
  for select to authenticated using (crm.is_staff());

alter table crm.feeding_reminder_log replica identity full;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'crm' and tablename = 'feeding_reminder_log'
  ) then
    alter publication supabase_realtime add table crm.feeding_reminder_log;
  end if;
end $$;

-- ─── "Bajarildi" belgisi ───────────────────────────────────────────────────
create or replace function crm.mark_feeding_done(p_lot_id text, p_step_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not crm.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update crm.feeding_reminder_log
     set done_at = coalesce(done_at, now()),
         done_by = coalesce(done_by, auth.uid())
   where lot_id = p_lot_id and step_id = p_step_id;
end;
$$;

revoke execute on function crm.mark_feeding_done(text, uuid) from public, anon;
grant execute on function crm.mark_feeding_done(text, uuid) to authenticated, service_role;

-- ─── Yuborish soati (Toshkent vaqti) ───────────────────────────────────────
insert into crm.settings (id, text) values ('feeding_notify_hour', '8')
on conflict do nothing;

-- ─── Cron: har soatda (Edge Function soat mosligini o'zi tekshiradi) ───────
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'feeding-reminders';
end $$;
select cron.schedule('feeding-reminders', '0 * * * *', 'select crm.run_feeding_reminders()');
