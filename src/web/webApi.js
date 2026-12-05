// Web sipariş sitesinin (Perpa Sandviç müşteri sitesi) ayrı Supabase projesine bağlantı.
// Adres ve "publishable" anahtar herkese açıktır; kasa işlemleri ayrıca kasa anahtarı ister
// (Vercel ortam değişkeni: VITE_WEB_KASA_ANAHTARI).
const WEB_URL = 'https://vbammudduwqspiwxwudn.supabase.co';
const WEB_KEY = 'sb_publishable_U4oYzn_pN5JSiYdr9-yd7A_-Jqzn2H2';
export const KASA_ANAHTARI = import.meta.env.VITE_WEB_KASA_ANAHTARI || '';
export const webAktif = !!KASA_ANAHTARI;

async function rpc(ad, govde) {
  const r = await fetch(`${WEB_URL}/rest/v1/rpc/${ad}`, {
    method: 'POST',
    headers: { apikey: WEB_KEY, Authorization: `Bearer ${WEB_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(govde || {}),
  });
  const metin = await r.text();
  let veri = null;
  try { veri = metin ? JSON.parse(metin) : null; } catch { veri = metin; }
  if (!r.ok) throw new Error((veri && veri.message) || `Web bağlantı hatası (${r.status})`);
  return veri;
}

export const webBekleyenler = () => rpc('kasa_bekleyenler', { p_anahtar: KASA_ANAHTARI });
export const webKarar = (id, durum, sebep = null) => rpc('kasa_karar', { p_anahtar: KASA_ANAHTARI, p_id: id, p_durum: durum, p_sebep: sebep });
export const webMenuYayinla = (veri) => rpc('kasa_menu_yayinla', { p_anahtar: KASA_ANAHTARI, p_veri: veri });
export const webAyarlar = () => rpc('kasa_ayarlar', { p_anahtar: KASA_ANAHTARI });
export const webAyarKaydet = (urun, ayar) => rpc('kasa_ayar_kaydet', { p_anahtar: KASA_ANAHTARI, p_urun: urun, p_ayar: ayar });
export const webSustur = () => rpc('kasa_sustur', { p_anahtar: KASA_ANAHTARI });
export const webPaketAc = (id, paket) => rpc('kasa_paket_ac', { p_anahtar: KASA_ANAHTARI, p_id: id, p_paket: paket });

// Ürün fotoğrafı: tarayıcıda küçültülüp sıkıştırılır, sipariş sitesinin deposuna (Cloudflare R2) yüklenir.
export const FOTO_SITE = 'https://perpasandvic.hasretcem23.workers.dev';
export async function fotoKucult(dosya, enUzun = 1200) {
  const url = URL.createObjectURL(dosya);
  try {
    const img = await new Promise((ok, hata) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => hata(new Error('Fotoğraf okunamadı')); i.src = url; });
    const oran = Math.min(1, enUzun / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * oran);
    const h = Math.round(img.naturalHeight * oran);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const blob = (t, q) => new Promise((ok) => c.toBlob(ok, t, q));
    let b = await blob('image/webp', 0.82);
    if (!b || b.type !== 'image/webp') b = await blob('image/jpeg', 0.85);
    return b;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function fotoYukle(dosya, enUzun) {
  const b = await fotoKucult(dosya, enUzun);
  const r = await fetch(`${FOTO_SITE}/api/foto`, { method: 'POST', headers: { 'Content-Type': b.type, 'x-kasa-anahtari': KASA_ANAHTARI }, body: b });
  let v = null;
  try { v = await r.json(); } catch { /* */ }
  if (!r.ok || !v?.yol) throw new Error(v?.hata || (r.status === 404 ? 'Fotoğraf deposu henüz kurulmadı' : `Yüklenemedi (${r.status})`));
  return v.yol;
}
