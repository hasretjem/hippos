// Toplu Fiyat Güncelleme — Supabase okuma/yazma.
// Ürün fiyatları yalnızca fiyat_paketi_uygula / fiyat_paketi_geri_al fonksiyonlarıyla (veritabanında, tek seferde) değişir;
// her değişiklik products tablosundaki tetikleyiciyle fiyat_gecmisi'ne düşer.
import { supabase } from '../../services/supabase';
import { olYukle } from '../OnlineSiparis/olVeri';
import { maliyetHaritasi } from '../KasaRapor/beyin/beyinHesap';
import { eskiAdHaritasi } from './tfHesap';

function kontrol(s) {
  if (s.error) throw new Error(s.error.message);
  return s.data;
}

// Maliyet (İşletmenin Beyni'ndeki eşleştirmelerden) + son 30 gün satış + Online Sipariş verisi
export async function tfYukle() {
  const [esl, malz, sand, satis, ol, rc] = await Promise.all([
    supabase.from('beyin_eslestirme').select('*'),
    supabase.from('ol_malzemeler').select('id, ad, birim_adi, birim_gram, fiyat_turu, fiyat, tur'),
    supabase.from('ol_sandvicler').select('id, ad, normal, buyuk'),
    supabase.rpc('fiyat_satis_30'),
    olYukle().catch(() => null),
    // Reçeteler sayfasındaki reçeteler (malzeme fiyatları faturalardan) — asıl maliyet kaynağı
    fetch('/api/recete?resource=ozet').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  const malzemeler = (kontrol(malz) || []).map((m) => ({ ...m, birim_gram: m.birim_gram === null ? null : Number(m.birim_gram), fiyat: Number(m.fiyat) }));
  const maliyet = maliyetHaritasi(kontrol(esl) || [], malzemeler, kontrol(sand) || []);
  const satisListe = kontrol(satis) || [];
  const satisMap = new Map(satisListe.map((r) => [r.u, { a: Number(r.a) || 0, c: Number(r.c) || 0, k: r.k }]));
  const kat = new Map(satisListe.map((r) => [r.u, r.k]));
  // Eski adlar: satılan adlar (kategori bilinir) + maliyet eşleştirmesi olan adlar
  const adlar = [...satisListe.map((r) => ({ ad: r.u, k: r.k })), ...[...maliyet.keys()].map((ad) => ({ ad, k: kat.get(ad) || null }))];
  const recete = new Map();
  (rc?.urunler || []).forEach((u) => {
    if (u.durum === 'tamam' && Number(u.maliyet) > 0) recete.set(String(u.id), Number(u.maliyet));
  });
  return { maliyet, satis: satisMap, ol, adlar, recete };
}

export async function paketleriGetir() {
  return kontrol(await supabase.from('fiyat_paketleri').select('*').order('olusturma', { ascending: false }).limit(50)) || [];
}
export async function paketGetir(id) {
  return kontrol(await supabase.from('fiyat_paketleri').select('*').eq('id', id).maybeSingle());
}
export async function gecmisGetir(limit = 500) {
  return kontrol(await supabase.from('fiyat_gecmisi').select('*').order('zaman', { ascending: false }).limit(limit)) || [];
}
export async function etkiGetir(id) {
  return kontrol(await supabase.rpc('fiyat_paket_etki', { p_id: id, p_gun: 30 }));
}

export async function paketOlustur({ ad, yururZaman, kalemler, olDukkan, ozet, notu }) {
  return kontrol(
    await supabase
      .from('fiyat_paketleri')
      .insert({ ad, yurur_zaman: yururZaman, kalemler, ol_dukkan: olDukkan || [], ozet: ozet || {}, notu: notu || null })
      .select('*')
      .single(),
  );
}
export async function paketUygula(id) {
  return kontrol(await supabase.rpc('fiyat_paketi_uygula', { p_id: id }));
}
export async function paketGeriAl(id) {
  return kontrol(await supabase.rpc('fiyat_paketi_geri_al', { p_id: id }));
}
export async function paketOzetGuncelle(id, ozet) {
  return kontrol(await supabase.from('fiyat_paketleri').update({ ozet }).eq('id', id).select('*').single());
}

// Hippos'taki Online Sipariş fiyatlarına bir platformun fiyatlarını yazar.
// alan: 'eski' (zam öncesi değerleri açıkça kaydet — platforma girilene kadar hiçbir şey değişmesin) ya da 'yeni'.
// Yemeksepeti: sandviçte platform_fiyat, ekstrada fiyat_kucuk/fiyat_buyuk, içecekte fiyat (liste fiyatları).
// Diğer platformlar: sandviçte boy.pf[anahtar], ekstrada platform_fiyat[anahtar][boy], içecekte platform_fiyat[anahtar].
export async function olFiyatlariYaz(platformlar, alan) {
  const [s, e, i] = await Promise.all([
    supabase.from('ol_sandvicler').select('id, normal, buyuk'),
    supabase.from('ol_ekstralar').select('id, fiyat_kucuk, fiyat_buyuk, platform_fiyat'),
    supabase.from('ol_icecekler').select('id, fiyat, platform_fiyat'),
  ]);
  const sMap = new Map((kontrol(s) || []).map((r) => [r.id, { ...r, normal: { ...(r.normal || {}) }, buyuk: { ...(r.buyuk || {}) } }]));
  const eMap = new Map((kontrol(e) || []).map((r) => [r.id, { ...r, platform_fiyat: { ...(r.platform_fiyat || {}) } }]));
  const iMap = new Map((kontrol(i) || []).map((r) => [r.id, { ...r, platform_fiyat: { ...(r.platform_fiyat || {}) } }]));
  const degisen = { s: new Set(), e: new Set(), i: new Set() };
  platformlar.forEach((pl) => {
    const ana = pl.anahtar === 'yemeksepeti';
    pl.satirlar.forEach((r) => {
      const v = Number(r[alan]);
      if (!(v > 0)) return;
      if (r.tur === 'sandvic') {
        const x = sMap.get(r.id);
        if (!x) return;
        const b = x[r.boy];
        if (ana) b.platform_fiyat = v;
        else b.pf = { ...(b.pf || {}), [pl.anahtar]: v };
        degisen.s.add(r.id);
      } else if (r.tur === 'ekstra') {
        const x = eMap.get(r.id);
        if (!x) return;
        if (ana) x[r.boy === 'buyuk' ? 'fiyat_buyuk' : 'fiyat_kucuk'] = v;
        else {
          const o = x.platform_fiyat[pl.anahtar];
          x.platform_fiyat[pl.anahtar] = { ...(o && typeof o === 'object' ? o : {}), [r.boy === 'buyuk' ? 'buyuk' : 'kucuk']: v };
        }
        degisen.e.add(r.id);
      } else if (r.tur === 'icecek') {
        const x = iMap.get(r.id);
        if (!x) return;
        if (ana) x.fiyat = v;
        else x.platform_fiyat[pl.anahtar] = v;
        degisen.i.add(r.id);
      }
    });
  });
  const isler = [];
  degisen.s.forEach((id) => { const x = sMap.get(id); isler.push(supabase.from('ol_sandvicler').update({ normal: x.normal, buyuk: x.buyuk, updated_at: new Date().toISOString() }).eq('id', id)); });
  degisen.e.forEach((id) => { const x = eMap.get(id); isler.push(supabase.from('ol_ekstralar').update({ fiyat_kucuk: x.fiyat_kucuk, fiyat_buyuk: x.fiyat_buyuk, platform_fiyat: x.platform_fiyat }).eq('id', id)); });
  degisen.i.forEach((id) => { const x = iMap.get(id); isler.push(supabase.from('ol_icecekler').update({ fiyat: x.fiyat, platform_fiyat: x.platform_fiyat }).eq('id', id)); });
  const sonuc = await Promise.all(isler);
  sonuc.forEach(kontrol);
  return isler.length;
}
