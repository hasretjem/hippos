// İşletmenin Beyni — Supabase okuma/yazma. Satış, cari ve muhasebe tablolarına HİÇ yazmaz:
// yazdığı tek yerler bu sayfanın kendi beyin_* tablolarıdır.
import { supabase } from '../../../services/supabase';
import { maliyetSerisiGetir } from '../maliyetMotoru';

// Ana rapor hesabı (beyin_veri, son 17 haftanın tüm satışları) canlı çağrılınca Supabase'in 3 sn sınırına
// takılabiliyor. Bu yüzden pg_cron her dakika (gece 10 dk'da bir) hesaplayıp beyin_onbellek'e yazar; sayfa onu okur.
async function anaVeriGetir() {
  // 1) Veritabanının dakikada bir arka planda hazırladığı sonuç (anında gelir)
  try {
    const h = await supabase.rpc('beyin_veri_hazir');
    if (!h.error && h.data) return { data: h.data, error: null };
  } catch {
    // aşağıda canlı hesap denenir
  }
  // 2) Hazır sonuç yoksa / 10 dakikadan eskiyse canlı hesap
  try {
    const r = await fetch('/api/recete?resource=beyinVeri');
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.veri) return { data: j.veri, error: null };
  } catch {
    // aşağıda doğrudan denenir
  }
  return supabase.rpc('beyin_veri', { p_hafta: 17 });
}

// Son başarılı yükleme bu bilgisayarda saklanır: sayfa açılınca hemen gösterilir, taze veri arkadan gelir.
const SON_ANAHTAR = 'hippos-beyin-son-v1';
export function sonBeyinVerisi() {
  try {
    const j = JSON.parse(localStorage.getItem(SON_ANAHTAR) || 'null');
    return j && j.d ? j : null;
  } catch {
    return null;
  }
}
function sonuSakla(d) {
  try {
    localStorage.setItem(SON_ANAHTAR, JSON.stringify({ zaman: Date.now(), d }));
  } catch {
    // yer yoksa önemli değil
  }
}

function kontrol(s) {
  if (s.error) throw new Error(s.error.message);
  return s.data;
}

// Tek seferde sayfanın ihtiyaç duyduğu her şey.
export async function beyinYukle() {
  const d = await beyinYukleHam();
  sonuSakla(d);
  return d;
}

async function beyinYukleHam() {
  const [veri, malz, sand, par, esl, ayar, isaret, notlar, deney, alim, fiyatGec, sandvic, urunler, seri] = await Promise.all([
    anaVeriGetir(),
    supabase.from('ol_malzemeler').select('id, ad, birim_adi, birim_gram, fiyat_turu, fiyat, tur').order('sira'),
    supabase.from('ol_sandvicler').select('id, ad, normal, buyuk'),
    supabase.from('ol_parametreler').select('*').eq('id', 1).maybeSingle(),
    supabase.from('beyin_eslestirme').select('*'),
    supabase.from('beyin_ayarlar').select('*').eq('id', 1).maybeSingle(),
    supabase.from('beyin_isaretler').select('*'),
    supabase.from('beyin_notlar').select('*').order('tarih', { ascending: false }),
    supabase.from('beyin_deneyler').select('*').order('baslangic', { ascending: false }),
    supabase.from('beyin_alimlar').select('*').order('tarih', { ascending: false }),
    supabase.from('beyin_fiyat_gecmisi').select('*').order('zaman', { ascending: false }).limit(200),
    supabase.rpc('beyin_sandvic', { p_hafta: 17 }),
    supabase.from('products').select('ad, fiyat, kategori'),
    // Tek kaynak maliyet (Reçeteler / fatura, tarihli). Gelmezse sayfa eski hesapla açılır.
    maliyetSerisiGetir().catch(() => null),
  ]);
  return {
    veri: kontrol(veri),
    malzemeler: (kontrol(malz) || []).map((m) => ({ ...m, birim_gram: m.birim_gram === null ? null : Number(m.birim_gram), fiyat: Number(m.fiyat) })),
    sandvicler: kontrol(sand) || [],
    parametre: kontrol(par) || {},
    eslestirme: kontrol(esl) || [],
    ayarlar: kontrol(ayar) || { id: 1, calisma_gunu: 26 },
    isaretler: kontrol(isaret) || [],
    notlar: kontrol(notlar) || [],
    deneyler: kontrol(deney) || [],
    alimlar: kontrol(alim) || [],
    fiyatGecmisi: kontrol(fiyatGec) || [],
    sandvic: kontrol(sandvic) || { fis: [], kalem: [] },
    urunler: kontrol(urunler) || [],
    maliyetSerisi: seri,
  };
}

// Gün sonu tahmini için son aynı günlerin saatlik toplamları (hafif sorgu, dakikada bir çağrılabilir)
export async function gunSonuVeriGetir() {
  return kontrol(await supabase.rpc('gun_sonu_veri'));
}

export async function isaretKoy(anahtar, imza) {
  kontrol(await supabase.from('beyin_isaretler').upsert({ anahtar, imza: imza ?? null, zaman: new Date().toISOString() }));
}
export async function isaretSil(anahtar) {
  kontrol(await supabase.from('beyin_isaretler').delete().eq('anahtar', anahtar));
}

export async function ayarKaydet(alanlar) {
  kontrol(await supabase.from('beyin_ayarlar').upsert({ id: 1, ...alanlar, guncelleme: new Date().toISOString() }));
}

export async function eslestirmeKaydet(satir) {
  kontrol(
    await supabase.from('beyin_eslestirme').upsert({
      urun_ad: satir.urun_ad,
      kalemler: satir.kalemler || [],
      hazir: satir.hazir || null,
      grup: satir.grup || null,
      birlesik_ad: satir.birlesik_ad ? String(satir.birlesik_ad).trim() || null : null,
      sabit_maliyet: satir.sabit_maliyet === '' || satir.sabit_maliyet === null || satir.sabit_maliyet === undefined ? null : Number(satir.sabit_maliyet),
      guncelleme: new Date().toISOString(),
    }),
  );
}
export async function eslestirmeSil(urunAd) {
  kontrol(await supabase.from('beyin_eslestirme').delete().eq('urun_ad', urunAd));
}

export async function notEkle(n) {
  kontrol(await supabase.from('beyin_notlar').insert({ tarih: n.tarih, bitis: n.bitis || null, metin: n.metin }));
}
export async function notSil(id) {
  kontrol(await supabase.from('beyin_notlar').delete().eq('id', id));
}

export async function deneyEkle(d) {
  kontrol(await supabase.from('beyin_deneyler').insert({ ad: d.ad, baslangic: d.baslangic, kategori: d.kategori || null, urunler: d.urunler || [], notu: d.notu || null }));
}
export async function deneySil(id) {
  kontrol(await supabase.from('beyin_deneyler').delete().eq('id', id));
}

export async function alimEkle(a) {
  kontrol(await supabase.from('beyin_alimlar').insert({ tarih: a.tarih, malzeme_id: Number(a.malzeme_id), miktar: Number(a.miktar), tutar: Number(a.tutar), notu: a.notu || null }));
}
export async function alimSil(id) {
  kontrol(await supabase.from('beyin_alimlar').delete().eq('id', id));
}

// Kategori sayfası için fiş bazlı istatistikler (kategori açılınca çekilir).
export async function kategoriYukle(kategori) {
  return kontrol(await supabase.rpc('beyin_kategori', { p_kategori: kategori }));
}
