# Edge Functions (CRM bot)

- `telegram-webhook` — Telegram bot webhook (Firebase `functions/index.js` o'rniga).
- `send-telegram` — ilovadan operator xabarini yuborish (JWT + faol staff tekshiruvi).
- `_shared/` — sof mantiq (`geo.ts`, `menu.ts`, `bot.ts`, `telegram.ts`), `_tests/` — testlar.
- `pub` (`supabase.schema("public")`) — umumiy `products` va `faqs` jadvallari (`published = true`, matn `->>uz`); `crm` — leads, customers, bot_sessions, settings.

## Sozlash

`supabase/config.toml` ga (webhook Telegram'dan keladi, Supabase JWT yo'q):

```toml
[functions.telegram-webhook]
verify_jwt = false
```

`send-telegram` JWT ni o'zi tekshiradi (`verify_jwt` default true qolishi mumkin).

Sirlar (`supabase secrets set`):

```
TELEGRAM_BOT_TOKEN=...
TELEGRAM_WEBHOOK_SECRET=<tasodifiy uzun satr, A-Za-z0-9_->
```

`SUPABASE_URL` va `SUPABASE_SERVICE_ROLE_KEY` avtomatik beriladi. Ixtiyoriy (test): `TELEGRAM_API_BASE`, `NOMINATIM_BASE`.

Webhook'ni ro'yxatdan o'tkazish (cutover paytida):

```
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://<project-ref>.supabase.co/functions/v1/telegram-webhook" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET" \
  -d 'allowed_updates=["message","callback_query","widget_query"]'
```

### HTML widgetlar (Bot API 10.4)

Bot `sendWidget` orqali uchta widget yuboradi (`_shared/widgets.ts`): mahsulot + soni tanlash (stepper,
`o:<productId>:<count>` so'rovi), FAQ akkordeon (`f:<faqId>`, javob `answerWidgetQuery` bilan) va buyurtma
xulosasi kartasi. So'rovlar `update.widget_query` sifatida keladi, shuning uchun `allowed_updates` da
`widget_query` bo'lishi shart. Telefon, ism va lokatsiya oddiy xabar/klaviatura bilan olinadi (widgetda
input va tarmoq yo'q). `sendWidget` xato bersa (masalan HTML zlib bilan 4 KB dan oshsa) bot avtomatik eski
klaviatura oqimiga qaytadi.

## Testlar

`node --test "supabase/functions/_tests/*.test.mjs"` (Node 22+; Deno shart emas — `_shared` Deno API ishlatmaydi).

## Yangi lead push bildirishnomalari (`notify-lead`)

Sayt (`public.create_lead`) va Telegram bot `crm.leads` ga yozadi; `crm.notify_new_lead` triggeri (migratsiya
`0019_push_notifications.sql`, pg_net) `notify-lead` ni chaqiradi, u faol admin/operator qurilmalariga
Expo Push yuboradi. `legacy` (import qilingan) va `state <> 'new'` leadlar bildirishnoma bermaydi.

`supabase/config.toml`:

```toml
[functions.notify-lead]
verify_jwt = false
```

Sozlash (bir marta):

```
supabase secrets set PUSH_WEBHOOK_SECRET=<tasodifiy uzun satr>
supabase functions deploy notify-lead --no-verify-jwt
```

SQL muharririda (qiymatlar migratsiyada yo'q, `crm.private_config` ga yoziladi; sir yuqoridagi bilan bir xil):

```sql
insert into crm.private_config (key, value) values
  ('push_function_url', 'https://<project-ref>.supabase.co/functions/v1/notify-lead'),
  ('push_secret', '<PUSH_WEBHOOK_SECRET>')
on conflict (key) do update set value = excluded.value;
```

Android uchun Expo'ga FCM V1 kaliti kerak: `eas credentials` -> Android -> Google Service Account Key (FCM V1).
Ilova qayta build qilinadi (`expo-notifications`, `google-services.json` qo'shildi).
Ixtiyoriy: `EXPO_ACCESS_TOKEN` (Expo "enhanced push security" yoqilgan bo'lsa).

## Jo'ja oziqlantirish eslatmalari (`feeding-reminders`)

Shablon `crm.feeding_steps` da (ilovada tahrirlanadi). Migratsiya `0021_feeding_reminders_v2.sql` pg_cron orqali **har soatda**
`crm.run_feeding_reminders()` ni ishga tushiradi, u `feeding-reminders` ni chaqiradi. Funksiya faqat `crm.settings` dagi
`feeding_notify_hour` (Toshkent vaqti, 0..23, standart 8) soatida ishlaydi, boshqa soatlarda `{"skipped":"hour"}` qaytaradi.
U bugun nechanchi kunligini (partiya sanasi = 1-kun) hisoblaydi, to'liq sotilgan partiyalarni o'tkazib yuboradi va har partiya
uchun bitta jamlangan push yuboradi: bugungi qadamlar + oldin yuborilgan, lekin ilovada hali "bajarildi" deb belgilanmagan
(kechikkan) qadamlar. Jurnal `crm.feeding_reminder_log` da (`first_sent_on`, `last_sent_on`, `done_at`), qayta chaqiruv takrorlamaydi.
`0021` migratsiyasi va shu funksiyani birga deploy qiling (eski funksiya `sent_on` ustuniga yozadi va 0021 dan keyin ishlamaydi).
Sir `notify-lead` bilan bir xil (`PUSH_WEBHOOK_SECRET`; `crm.private_config` dagi `push_secret` ham shu).

`supabase/config.toml` bo'lsa:

```toml
[functions.feeding-reminders]
verify_jwt = false
```

Deploy (config.toml bo'lmasa `--no-verify-jwt` shart):

```
supabase secrets set PUSH_WEBHOOK_SECRET=<notify-lead dagi bilan bir xil>   # hali o'rnatilmagan bo'lsa
supabase functions deploy feeding-reminders --no-verify-jwt
```

SQL muharririda (`push_secret` `notify-lead` uchun allaqachon kiritilgan bo'lishi kerak):

```sql
insert into crm.private_config (key, value) values
  ('feeding_function_url', 'https://<project-ref>.supabase.co/functions/v1/feeding-reminders')
on conflict (key) do update set value = excluded.value;
```

## voice-agent (ovozli yordamchi)

Ilovadagi `VoiceAssistant` (mikrofon tugmasi) uchun Gemini proksi. Kalit faqat serverda:

```
supabase secrets set GEMINI_API_KEY=...            # ixtiyoriy: GEMINI_MODEL=gemini-3.5-flash-lite
supabase functions deploy voice-agent
```

JWT + faol staff talab qilinadi (`send-telegram` kabi). Tool deklaratsiyalari `_shared/voice_tools.ts`, bajarilishi
ilovada (`src/utils/voice_tools.ts`, ReferenceData + `db`). Yozish tool'lari (`propose_*`) bazaga yozmaydi —
ilova qoralamani `OrderModal` / `CustomerForm`'da ochadi, saqlashni operator tasdiqlaydi.
