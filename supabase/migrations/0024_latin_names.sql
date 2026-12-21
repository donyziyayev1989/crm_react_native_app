-- Telegram/sayt leadlari ba'zan ismni kirillda yozadi: ovozli qidiruv (Gemini) va ro'yxat qidiruvi
-- lotin bo'yicha ishlaydi. crm.leads va crm.customers ismi yozilishda lotinga o'giriladi
-- (src/utils/translit.ts bilan bir xil qoidalar). Qayta ishga tushirishga chidamli.

create or replace function crm.uz_to_latin(p text)
returns text
language plpgsql
immutable
as $$
declare
  src text[] := array['а','б','в','г','д','е','ё','ж','з','и','й','к','л','м','н','о','п','р','с','т','у','ф',
                      'х','ц','ч','ш','щ','ъ','ы','ь','э','ю','я','ў','қ','ғ','ҳ'];
  dst text[] := array['a','b','v','g','d','e','yo','j','z','i','y','k','l','m','n','o','p','r','s','t','u','f',
                      'x','ts','ch','sh','sh','''','i','','e','yu','ya','o''','q','g''','h'];
  s text := p;
  i int;
begin
  if s is null or s !~* '[а-яёўқғҳ]' then
    return s;
  end if;
  -- "е" so'z boshida "ye"
  s := regexp_replace(s, '(^|[^a-zA-Zа-яА-ЯёЁўЎқҚғҒҳҲ])Е', '\1Ye', 'g');
  s := regexp_replace(s, '(^|[^a-zA-Zа-яА-ЯёЁўЎқҚғҒҳҲ])е', '\1ye', 'g');
  for i in 1 .. array_length(src, 1) loop
    s := replace(s, upper(src[i]), initcap(dst[i]));
    s := replace(s, src[i], dst[i]);
  end loop;
  return s;
end;
$$;

create or replace function crm.latin_name_trg()
returns trigger
language plpgsql
as $$
begin
  new.name := crm.uz_to_latin(new.name);
  return new;
end;
$$;

drop trigger if exists leads_latin_name on crm.leads;
create trigger leads_latin_name
  before insert or update of name on crm.leads
  for each row execute function crm.latin_name_trg();

drop trigger if exists customers_latin_name on crm.customers;
create trigger customers_latin_name
  before insert or update of name on crm.customers
  for each row execute function crm.latin_name_trg();

-- Mavjud yozuvlar
update crm.leads set name = crm.uz_to_latin(name) where name ~* '[а-яёўқғҳ]';
update crm.customers set name = crm.uz_to_latin(name) where name ~* '[а-яёўқғҳ]';
