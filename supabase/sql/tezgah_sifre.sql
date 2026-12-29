-- Tabletteki tezgahtar şifreleri (4 rakam). Şifrenin kendisi saklanmaz, yalnız özeti durur; tabloya kimse doğrudan ulaşamaz.
create table if not exists public.tezgah_sifre (
  ad text primary key,
  ozet text not null,
  guncelleme timestamptz not null default now()
);
create table if not exists public.tezgah_sifre_deneme (
  kullanici uuid primary key,
  sayi int not null default 0,
  son timestamptz not null default now()
);
alter table public.tezgah_sifre enable row level security;
alter table public.tezgah_sifre_deneme enable row level security;
revoke all on public.tezgah_sifre, public.tezgah_sifre_deneme from public, anon, authenticated;

create or replace function public.tezgah_sifre_liste() returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.girisli_mi() then raise exception 'YETKI'; end if;
  return coalesce((select array_agg(s.ad order by s.ad) from public.tezgah_sifre s), '{}');
end $$;

-- Doğruysa { ad }, 5 yanlıştan sonra 3 dakika { bekle: true }, yanlışsa {}
create or replace function public.tezgah_sifre_bak(p_sifre text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.tezgah_sifre_deneme; v_ad text;
begin
  if not public.girisli_mi() then raise exception 'YETKI'; end if;
  insert into public.tezgah_sifre_deneme(kullanici) values (auth.uid()) on conflict do nothing;
  select * into d from public.tezgah_sifre_deneme where kullanici = auth.uid() for update;
  if d.son < now() - interval '3 minutes' then d.sayi := 0; end if;
  if d.sayi >= 5 then return '{"bekle": true}'; end if;
  select s.ad into v_ad from public.tezgah_sifre s where s.ozet = extensions.crypt(coalesce(p_sifre, ''), s.ozet) limit 1;
  update public.tezgah_sifre_deneme set sayi = case when v_ad is null then d.sayi + 1 else 0 end, son = now() where kullanici = auth.uid();
  if v_ad is null then return case when d.sayi + 1 >= 5 then '{"bekle": true}'::jsonb else '{}'::jsonb end; end if;
  return jsonb_build_object('ad', v_ad);
end $$;

create or replace function public.tezgah_sifre_yaz(p_ad text, p_sifre text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ad text := regexp_replace(btrim(coalesce(p_ad, '')), '\s+', ' ', 'g');
begin
  if not exists (select 1 from public.kullanicilar k where k.id = auth.uid() and k.aktif and k.rol = 'yonetici') then raise exception 'YETKI'; end if;
  if v_ad = '' or length(v_ad) > 20 or coalesce(p_sifre, '') !~ '^[0-9]{4}$' then raise exception 'GECERSIZ'; end if;
  lock table public.tezgah_sifre in share row exclusive mode;
  select coalesce((select s.ad from public.tezgah_sifre s where lower(s.ad) = lower(v_ad) limit 1), v_ad) into v_ad;
  if exists (select 1 from public.tezgah_sifre s where s.ad <> v_ad and s.ozet = extensions.crypt(p_sifre, s.ozet)) then raise exception 'AYNI'; end if;
  insert into public.tezgah_sifre(ad, ozet) values (v_ad, extensions.crypt(p_sifre, extensions.gen_salt('bf', 8)))
  on conflict (ad) do update set ozet = excluded.ozet, guncelleme = now();
end $$;

create or replace function public.tezgah_sifre_sil(p_ad text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.kullanicilar k where k.id = auth.uid() and k.aktif and k.rol = 'yonetici') then raise exception 'YETKI'; end if;
  delete from public.tezgah_sifre where ad = p_ad;
end $$;

revoke execute on function public.tezgah_sifre_liste(), public.tezgah_sifre_bak(text), public.tezgah_sifre_yaz(text, text), public.tezgah_sifre_sil(text) from public, anon;
grant execute on function public.tezgah_sifre_liste(), public.tezgah_sifre_bak(text), public.tezgah_sifre_yaz(text, text), public.tezgah_sifre_sil(text) to authenticated;
notify pgrst, 'reload schema';
