// Balık Günü (Site Ayarları › Balık Günü) — site ayarları anahtarı 'balik'.
// Perpa sitesinde: bir gün önce "yarın" (WhatsApp'tan ayırtma sadece o gün), o gün "bugün", kalan günler "her çarşamba".
const temiz = (s) => String(s || '').replace(/\u0307/g, '').replace(/\s+/g, ' ').trim();
export const BALIK_GUNLERI = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
export const BALIK_VARSAYILAN = {
  acik: true, gun: 2, foto: '', saatBas: '11:00', saatSon: '15:30', hafta: null, urunler: null,
  herBaslik: 'Her Çarşamba Balık Günü', herAlt: 'Taze hamsi var, çarşambaya söz vermeyin!',
  yarinBaslik: 'Yarın Balık Günü', yarinAlt: 'Taze hamsi, sınırlı sayıda. Ayırtmayı unutmayın!',
  bugunBaslik: 'Bugün Balık Günü', bugunAlt: 'Taze hamsi, sınırlı sayıda. Mevsim salata dahil.',
};
// Grup siparişi banner'ı — anahtar 'grupBanner' (açık/kapalı: Site ayarları › bannerGrup)
export const GRUP_VARSAYILAN = { foto: '', baslik: 'Ofisçe mi yiyorsunuz?', alt: 'Kim ne yiyecek seçin, herkesinkini ayrı koyalım.' };
export const grupAyari = (ayarlar = {}) => ({ ...GRUP_VARSAYILAN, ...(ayarlar.grupBanner || {}) });
export const balikAyari = (ayarlar = {}) => ({ ...BALIK_VARSAYILAN, ...(ayarlar.balik || {}) });
export const balikYemekleri = (products = []) => products.filter((p) => p.kategori === 'YEMEKLER' && !p.isAzVariant && Number(p.fiyat) > 0);
// Hiç seçim yapılmadıysa adında "hamsi" geçen yemekler (önce tava)
export function balikUrunIdleri(ayar, products) {
  if (Array.isArray(ayar.urunler)) return ayar.urunler.map(String);
  return balikYemekleri(products).filter((p) => /hamsi/i.test(temiz(p.ad))).sort((a, b) => Number(/bu[ğg]/i.test(temiz(a.ad))) - Number(/bu[ğg]/i.test(temiz(b.ad)))).slice(0, 4).map((p) => String(p.id));
}
// Siteye giden hâli: ad sitedeki menüyle aynı (Menü Düzenleme'deki site adı, yoksa kasadaki ad), fiyat kasadaki güncel fiyat (o gün menüde olmasa bile salı günü görünsün)
export function balikYayini(ayarlar, products) {
  const a = balikAyari(ayarlar);
  const byId = new Map(products.map((p) => [String(p.id), p]));
  return {
    ...a,
    urunler: balikUrunIdleri(a, products).map((id) => byId.get(id)).filter(Boolean).map((p) => ({
      key: `p:${p.id}`, ad: ayarlar[`p:${p.id}`]?.ad || temiz(p.satisAdi || p.ad).replace(/\s+ADET$/i, ''), fiyat: Number(p.fiyat) || 0, foto: ayarlar[`p:${p.id}`]?.foto || null,
    })),
  };
}
// Sıradaki balık gününün tarihi (bugünse bugün), 'YYYY-MM-DD', İstanbul'a göre
export function siradakiBalikGunu(gun, simdi = new Date()) {
  const bugun = simdi.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const d = new Date(`${bugun}T12:00:00Z`);
  const bugunGun = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() + ((Number(gun) - bugunGun + 7) % 7));
  return d.toISOString().slice(0, 10);
}
// 'acik' | 'dolu' | 'yok' | 'kapali' — dolu / yok sadece o tarihteki balık günü içindir, sonra kendiliğinden açılır
export function balikHali(a, simdi = new Date()) {
  if (a.acik === false) return 'kapali';
  return a.hafta?.tarih === siradakiBalikGunu(a.gun, simdi) ? a.hafta.durum : 'acik';
}
export function balikHaliYaz(a, hal, simdi = new Date()) {
  if (hal === 'kapali') return { ...a, acik: false, hafta: null };
  return { ...a, acik: true, hafta: hal === 'acik' ? null : { tarih: siradakiBalikGunu(a.gun, simdi), durum: hal } };
}
