-- Acil geri dönüş: kilit.sql'den önceki (herkese açık) erişim. Kayıtlara dokunmaz.
set local lock_timeout = '5s';
do $$
declare p record; f record;
begin
  for p in select tablename, policyname from pg_policies
           where schemaname = 'public' and cmd = 'ALL' and qual like '%girisli_mi()%' and tablename <> 'ayarlar' loop
    execute format('alter policy %I on public.%I to anon, authenticated using (true) with check (true)', p.policyname, p.tablename);
    execute format('grant select, insert, update, delete on public.%I to anon', p.tablename);
  end loop;
  for f in select oid::regprocedure::text ad from pg_proc
           where pronamespace = 'public'::regnamespace and prokind = 'f' and proname <> 'girisli_mi'
             and has_function_privilege('authenticated', oid, 'execute') loop
    execute format('grant execute on function %s to anon', f.ad);
  end loop;
end $$;
grant select on public.m2_firma_bakiye, public.m2_firma_ozet, public.m2_datalar, public.m2_cari_ozet, public.m2_rc_son_fiyat, public.m3_hesap_bakiye to anon;
alter policy "teslimat foto herkes silebilir" on storage.objects to public using (bucket_id = 'teslimat-fotograflari');
alter policy "teslimat foto herkes yukleyebilir" on storage.objects to public with check (bucket_id = 'teslimat-fotograflari');
alter policy "teslimat foto herkese acik okuma" on storage.objects to public using (bucket_id = 'teslimat-fotograflari');
update public.giris_ayar set zorunlu = false where id = 1;
