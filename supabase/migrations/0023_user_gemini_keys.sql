-- Har bir xodimning shaxsiy Gemini API kaliti (ovozli yordamchi uchun).
-- Kalit faqat service role (voice-agent Edge Function) orqali o'qiladi/yoziladi; ilova faqat
-- maskalangan ko'rinishini oladi (voice-agent `key_status`). Kalit bo'lmasa umumiy GEMINI_API_KEY ishlatiladi.
-- Qayta ishga tushirishga chidamli.
create table if not exists crm.user_api_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  gemini_key text not null,
  updated_at timestamptz not null default now()
);

alter table crm.user_api_keys enable row level security;
revoke all on crm.user_api_keys from anon, authenticated;
grant all on crm.user_api_keys to service_role;
-- authenticated uchun policy yo'q: to'g'ridan-to'g'ri o'qib bo'lmaydi.
