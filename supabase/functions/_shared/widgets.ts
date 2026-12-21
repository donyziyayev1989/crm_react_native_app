// Telegram HTML widgetlari (Bot API 10.4, 2026-11-09). Sof mantiq: HTML quruvchilar va query parse.
//
// Widget qanday ishlaydi (qisqa):
// - Bot `sendWidget` bilan HTML yuboradi (≤32 KB, zlib bilan ≤4 KB). Faqat private chatga.
// - HTML QuickJS ichida ishlaydi: tarmoq yo'q, tashqi resurs yo'q, input/select yo'q — faqat tugmalar (tap).
// - Holat: `chat_data` (shu xabarga xos, ≤1024 bayt) va `public_data` (shared widget uchun).
//   Widget o'zi o'zgartira olmaydi, faqat `TelegramWidget.request(data)` (1–64 bayt) bilan botdan so'raydi.
// - Bot `update.widget_query` oladi, 15 soniya ichida `answerWidgetQuery` (≤1024 bayt) bilan javob beradi,
//   holatni `editMessageWidgetData` bilan yangilaydi (widget `chatDataChanged` hodisasini oladi).
// - Limit: foydalanuvchi bo'yicha 5 so'rov / 5 soniya.

export interface WidgetProduct {
  id: string;
  name: string;
  price: number | null;
}

export interface WidgetFaq {
  id: string;
  question: string;
}

/** sendWidget parametrlari (chat_id dan tashqari). */
export interface WidgetPayload {
  html: string;
  height?: number;
  chat_data?: string;
  allow_queries?: boolean;
}

export const MAX_WIDGET_HTML_BYTES = 32768;
export const MAX_QUERY_BYTES = 64;
export const MAX_DATA_BYTES = 1024;

const byteLen = (s: string) => new TextEncoder().encode(s).length;

/** HTML ichidagi <script> uchun xavfsiz JSON (`</script>` va HTML belgilarini qochiradi). */
export function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

/** Matnni byte chegarasiga kesadi (UTF-8 belgini buzmasdan). */
export function truncateBytes(s: string, max: number): string {
  if (byteLen(s) <= max) return s;
  let out = s;
  while (out.length && byteLen(out + "…") > max) out = out.slice(0, -1);
  return out + "…";
}

// Umumiy uslub: Telegram mavzusi CSS o'zgaruvchilari orqali (light/dark avtomatik).
const BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{font:15px/1.35 -apple-system,system-ui,sans-serif;color:var(--tg-theme-text-color);background:transparent;padding:10px}
h3{font-size:16px;margin-bottom:8px}
.hint{color:var(--tg-theme-hint-color);font-size:13px}
.card{background:var(--tg-theme-secondary-bg-color);border-radius:12px;padding:10px;margin-bottom:8px}
button{font:inherit;border:0;border-radius:10px;padding:10px 12px;cursor:pointer;
  background:var(--tg-theme-secondary-bg-color);color:var(--tg-theme-text-color)}
button.main{width:100%;background:var(--tg-theme-button-color);color:var(--tg-theme-button-text-color);font-weight:600}
button:disabled{opacity:.5}
.row{display:flex;align-items:center;gap:8px}
.sel{outline:2px solid var(--tg-theme-button-color)}
.err{color:var(--tg-theme-destructive-text-color);font-size:13px;margin-top:6px;min-height:1em}
`;

// Widget ichida xato kodlarini o'zbekchaga o'girish (WidgetRequestError.code).
const ERR_JS = `
function errText(e){var c=e&&e.code;return c==='RATE_LIMITED'?"Juda tez, biroz kuting":
c==='TIMEOUT'?"Javob kelmadi, qayta urinib ko'ring":c==='BUSY'?"Kuting...":"Xatolik, qayta urinib ko'ring";}
`;

/**
 * Mahsulot tanlash widgeti. Mahsulot ustiga bosilganda `o:<productId>` so'rovi yuboriladi,
 * soni keyin oddiy matn bilan so'raladi. Bot qabul qilsa chat_data = {"done":{name,price}}.
 */
export function buildOrderWidget(products: WidgetProduct[]): WidgetPayload {
  const items = products.map((p) => ({ i: p.id, n: p.name, p: p.price }));
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
.prod{width:100%;text-align:left;margin-bottom:6px;display:flex;justify-content:space-between}
</style></head><body><div id="app"></div><script>
var W=window.TelegramWidget,P=${safeJson(items)},S={busy:-1,err:""};
${ERR_JS}
function money(v){return v==null?"Narx kelishiladi":String(v).replace(/\\B(?=(\\d{3})+(?!\\d))/g," ")+" so'm";}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
function done(){try{return JSON.parse(W.chatData||"{}").done;}catch(e){return null;}}
function render(){
  var d=done(),a=document.getElementById("app");
  if(d){a.innerHTML='<div class="card"><h3>✅ Tanlandi</h3><div>'+esc(d.name)+'</div><div class="hint">'+money(d.price)+'</div></div>'
    +'<div class="hint">Endi nechta kerakligini raqam bilan yozing.</div>';return;}
  var h='<h3>🛍 Mahsulotni tanlang</h3>';
  P.forEach(function(p,k){h+='<button class="prod" data-k="'+k+'"'+(S.busy>=0?' disabled':'')+'><span>'+esc(p.n)+'</span><span class="hint">'
    +(S.busy===k?"Yuborilmoqda...":money(p.p))+'</span></button>';});
  h+='<div class="err">'+esc(S.err)+'</div>';
  a.innerHTML=h;
}
document.addEventListener("click",function(e){
  var b=e.target.closest&&e.target.closest("button");if(!b||done()||S.busy>=0||b.dataset.k==null)return;
  var k=+b.dataset.k;S.busy=k;S.err="";render();
  // request() tap ichida sinxron chaqirilishi shart
  W.request("o:"+P[k].i).then(function(r){S.busy=-1;if(r.result&&r.result!=="ok")S.err=r.result;render();},
    function(er){S.busy=-1;S.err=errText(er);render();});
});
W.onEvent("chatDataChanged",render);
render();
</script></body></html>`;
  return { html, allow_queries: true, chat_data: "" };
}

/**
 * FAQ akkordeon widgeti. Savollar HTML ichida, javob `f:<id>` so'rovi bilan olinadi
 * (answerWidgetQuery data ≤1024 bayt) va widget ichida keshlanadi.
 */
export function buildFaqWidget(faqs: WidgetFaq[]): WidgetPayload {
  const qs = faqs.map((f) => ({ i: f.id, q: f.question }));
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
.q{width:100%;text-align:left;margin-bottom:6px;display:block}
.a{padding:4px 4px 10px;white-space:pre-wrap}
</style></head><body><div id="app"></div><script>
var W=window.TelegramWidget,Q=${safeJson(qs)},A={},open=-1,busy=-1,err="";
${ERR_JS}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
function render(){
  var h='<h3>❓ Tez-tez beriladigan savollar</h3>';
  Q.forEach(function(q,k){
    h+='<button class="q'+(k===open?' sel':'')+'" data-k="'+k+'">'+(k===open?'▾ ':'▸ ')+esc(q.q)+'</button>';
    if(k===open)h+='<div class="a">'+(busy===k?'<span class="hint">Yuklanmoqda...</span>':esc(A[q.i]||""))+'</div>';
  });
  h+='<div class="err">'+esc(err)+'</div>';
  document.getElementById("app").innerHTML=h;
}
document.addEventListener("click",function(e){
  var b=e.target.closest&&e.target.closest("button");if(!b||b.dataset.k==null)return;
  var k=+b.dataset.k;err="";
  if(open===k){open=-1;render();return;}
  open=k;var q=Q[k];
  if(A[q.i]==null&&busy<0){
    busy=k;
    W.request("f:"+q.i).then(function(r){busy=-1;A[q.i]=r.result||"Javob topilmadi.";render();},
      function(er){busy=-1;open=-1;err=errText(er);render();});
  }
  render();
});
render();
</script></body></html>`;
  return { html, allow_queries: true };
}

/** Buyurtma qabul qilingani haqida xulosa kartasi (so'rovsiz, faqat ko'rsatish). */
export function buildLeadSummaryWidget(s: {
  name: string;
  phone: string;
  product: string;
  count: number;
  total: number | null;
  region: string;
  district: string;
}): WidgetPayload {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
.kv{display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--tg-theme-section-separator-color)}
.kv:last-child{border:0}.kv span:first-child{color:var(--tg-theme-hint-color)}
</style></head><body><div id="app"></div><script>
var D=${safeJson(s)};
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
function money(v){return v==null?"Narx kelishiladi":String(v).replace(/\\B(?=(\\d{3})+(?!\\d))/g," ")+" so'm";}
var rows=[["Ism",D.name],["Telefon",D.phone],["Mahsulot",D.product],["Soni",D.count+" dona"],["Jami",money(D.total)],["Manzil",D.region+", "+D.district]];
document.getElementById("app").innerHTML='<h3>🎉 Buyurtma qabul qilindi</h3><div class="card">'
  +rows.map(function(r){return '<div class="kv"><span>'+r[0]+'</span><span>'+esc(r[1])+'</span></div>';}).join("")
  +'</div><div class="hint">Operatorlarimiz tez orada siz bilan bog\\'lanishadi.</div>';
</script></body></html>`;
  return { html };
}

export type WidgetQueryAction =
  | { kind: "order"; productId: string }
  | { kind: "faq"; faqId: string }
  | { kind: "unknown" };

/** Widget so'rovi `data` satrini (1–64 bayt) tahlil qiladi. */
export function parseWidgetQuery(data: string | undefined): WidgetQueryAction {
  if (!data) return { kind: "unknown" };
  // `o:<id>` (yangi) yoki `o:<id>:<n>` (eski widget xabarlari; soni endi e'tiborga olinmaydi)
  const order = /^o:([\w-]{1,48})(?::\d{1,6})?$/.exec(data);
  if (order) return { kind: "order", productId: order[1] };
  const faq = /^f:([\w-]{1,60})$/.exec(data);
  if (faq) return { kind: "faq", faqId: faq[1] };
  return { kind: "unknown" };
}

/** HTML limiti ichidami (zlib 4 KB chegarasini Telegram tekshiradi; xato bo'lsa bot eski oqimga qaytadi). */
export const fitsWidgetLimit = (w: WidgetPayload) => byteLen(w.html) <= MAX_WIDGET_HTML_BYTES;
