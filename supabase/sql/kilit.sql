-- Hippos veritabanı kilidi: veriye sadece giriş yapmış ve açık (aktif) kullanıcılar ulaşır.
-- KAPANIŞTAN SONRA, önce giris_ayar.zorunlu = true yapılıp en az 1 dakika beklendikten sonra çalıştırılır.
-- Hiçbir kayıt değişmez, sadece erişim izinleri değişir. Geri almak için: kilit_geri_al.sql
set local lock_timeout = '5s';

create or replace function public.girisli_mi() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.kullanicilar k where k.id = auth.uid() and k.aktif) $$;

do $$
declare p record; f record; v record;
begin
  -- "herkese açık" politikalar -> "giriş yapmış kullanıcı"
  for p in select tablename, policyname from pg_policies
           where schemaname = 'public' and cmd = 'ALL' and qual = 'true'
             and roles && array['anon', 'public']::name[] loop
    execute format('alter policy %I on public.%I to authenticated using ((select public.girisli_mi())) with check ((select public.girisli_mi()))', p.policyname, p.tablename);
  end loop;
  -- Görünümler tabloların kilidini atlamasın
  for v in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'v' loop
    execute format('alter view public.%I set (security_invoker = true)', v.relname);
  end loop;
  -- Fonksiyonlar: girişsiz çağrılamaz; eskiden girişli kullanıcıya açık olanlar açık kalır
  for f in select oid::regprocedure::text ad, has_function_privilege('authenticated', oid, 'execute') acik
           from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f' loop
    if f.acik then execute format('grant execute on function %s to authenticated, service_role', f.ad); end if;
    execute format('revoke execute on function %s from public, anon', f.ad);
  end loop;
end $$;

alter table if exists public.yedek_20261229_platform enable row level security;
drop policy if exists "girisli kullanici" on public.ayarlar;
create policy "girisli kullanici" on public.ayarlar for all to authenticated
  using ((select public.girisli_mi())) with check ((select public.girisli_mi()));

-- Girişsiz erişim boş liste değil HATA alsın; yalnız "giriş zorunlu mu" ayarı okunur
revoke all on all tables in schema public from anon;
grant select on public.giris_ayar to anon;

-- Teslimat fotoğraflarını yalnız girişli kullanıcı yükler, listeler, siler
alter policy "teslimat foto herkes silebilir" on storage.objects to authenticated using (bucket_id = 'teslimat-fotograflari' and (select public.girisli_mi()));
alter policy "teslimat foto herkes yukleyebilir" on storage.objects to authenticated with check (bucket_id = 'teslimat-fotograflari' and (select public.girisli_mi()));
alter policy "teslimat foto herkese acik okuma" on storage.objects to authenticated using (bucket_id = 'teslimat-fotograflari' and (select public.girisli_mi()));

-- Dışarıdan üye olunamaz: kullanıcıyı yalnız Hippos (yönetici) açar; onun açtığı hesapların adresi hep bu alandadır.
-- Bu alana e-posta gitmediği için dışarıdan aynı alanla açılan hesap da onaylanamaz, giriş yapamaz.
create or replace function public.dis_uyelik_engelle() returns trigger
language plpgsql security definer set search_path = '' as
$$ begin
  if coalesce(new.email, '') not like '%@kullanici.perpasandvic.com' then raise exception 'Dışarıdan üyelik kapalı'; end if;
  return new;
end $$;
revoke execute on function public.dis_uyelik_engelle() from public, anon, authenticated;
drop trigger if exists dis_uyelik_engelle on auth.users;
create trigger dis_uyelik_engelle before insert on auth.users for each row execute function public.dis_uyelik_engelle();
