// Web sipariş sitesinin (Perpa Sandviç müşteri sitesi) ayrı Supabase projesine bağlantı.
// Adres ve "publishable" anahtar herkese açıktır; kasa işlemleri ayrıca kasa anahtarı ister
// (Vercel ortam değişkeni: VITE_WEB_KASA_ANAHTARI).
import { surumKontrol } from '../services/surum';
const WEB_URL = 'https://vbammudduwqspiwxwudn.supabase.co';
const WEB_KEY = 'sb_publishable_U4oYzn_pN5JSiYdr9-yd7A_-Jqzn2H2';
export const KASA_ANAHTARI = import.meta.env.VITE_WEB_KASA_ANAHTARI || '';
export const webAktif = !!KASA_ANAHTARI;

// Siteye menü/ayar YAZAN çağrılar: yazmadan önce Hippos'un sürümüne bakılır. Yeni sürüm canlıya çıkmışsa
// bu ekran eski koddadır, yeni verinin üstüne yazmaz (17 ve 21 Aralık olayları). Sipariş onay/red etkilenmez.
const SURUM_KONTROLLU = new Set(['kasa_menu_yayinla', 'kasa_ayar_kaydet']);

async function rpc(ad, govde) {
  if (SURUM_KONTROLLU.has(ad) && (await surumKontrol(5000))) {
    throw new Error("Hippos'un yeni sürümü var, kaydedilmedi. Ekran yenilenince tekrar dene.");
  }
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
export const webMenuOku = () => rpc('web_menu_oku');
export const webAyarlar = () => rpc('kasa_ayarlar', { p_anahtar: KASA_ANAHTARI });
export const webAyarKaydet = (urun, ayar) => rpc('kasa_ayar_kaydet', { p_anahtar: KASA_ANAHTARI, p_urun: urun, p_ayar: ayar });
export const webSustur = () => rpc('kasa_sustur', { p_anahtar: KASA_ANAHTARI });
export const webMusteriOzet = (telefonlar) => rpc('kasa_musteri_ozet', { p_anahtar: KASA_ANAHTARI, p_telefonlar: telefonlar });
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
// Malzeme fotoğrafı: arka planı tarayıcıda silinir (ilk kullanımda model indirilir, sonra önbellekte),
// ürün kenarlarına göre kırpılıp kare, şeffaf PNG/WebP yapılır. Site bunu grup renginde daireye koyar.
export async function dekupeEt(dosya, enUzun = 600, durum) {
  durum?.('Arka plan siliniyor… (ilk seferde biraz sürer)');
  // Önce tarayıcının kendi resim okuyucusuyla açıp PNG'ye çeviriyoruz: bazı telefon fotoğrafları
  // (HEIC, garip etiketli JPEG) doğrudan verilince "could not be decoded" hatası veriyor; küçültmek de belleği korur.
  const giris = await pngYap(dosya, 1280);
  const { removeBackground } = await import('@imgly/background-removal');
  const blob = await removeBackground(giris, { model: 'isnet_fp16', output: { format: 'image/png' } });
  durum?.('Kırpılıyor…');
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((ok, hata) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => hata(new Error('Fotoğraf okunamadı')); i.src = url; });
    const W = img.naturalWidth, H = img.naturalHeight;
    const c0 = document.createElement('canvas');
    c0.width = W; c0.height = H;
    const x0 = c0.getContext('2d', { willReadFrequently: true });
    x0.drawImage(img, 0, 0);
    const kutu = alfaKutusu(x0.getImageData(0, 0, W, H).data, W, H);
    if (!kutu) throw new Error('Fotoğrafta ürün bulunamadı');
    const kenar = Math.max(kutu.w, kutu.h);
    const tuval = Math.round(kenar / 0.9); // ürün karenin %90'ı, kenarlarda az boşluk
    const hedef = Math.min(enUzun, tuval);
    const o = hedef / tuval;
    const c = document.createElement('canvas');
    c.width = hedef; c.height = hedef;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const dw = kutu.w * o, dh = kutu.h * o;
    ctx.drawImage(c0, kutu.x, kutu.y, kutu.w, kutu.h, (hedef - dw) / 2, (hedef - dh) / 2, dw, dh);
    const bl = (t, q) => new Promise((ok) => c.toBlob(ok, t, q));
    let b = await bl('image/webp', 0.86);
    if (!b || b.type !== 'image/webp') b = await bl('image/png');
    return b;
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function pngYap(dosya, enUzun) {
  const url = URL.createObjectURL(dosya);
  try {
    const img = await new Promise((ok, hata) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => hata(new Error('Bu fotoğraf açılamadı. JPEG ya da PNG olarak kaydedip tekrar dene.')); i.src = url; });
    const oran = Math.min(1, enUzun / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * oran);
    c.height = Math.round(img.naturalHeight * oran);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    if (!b) throw new Error('Fotoğraf hazırlanamadı');
    return b;
  } finally {
    URL.revokeObjectURL(url);
  }
}
// Şeffaf olmayan piksellerin sınır kutusu (yarı saydam hale kırıntıları sayılmaz)
export function alfaKutusu(veri, W, H, esik = 24) {
  let x1 = W, y1 = H, x2 = -1, y2 = -1;
  for (let y = 0; y < H; y++) {
    const s = y * W * 4;
    for (let x = 0; x < W; x++) {
      if (veri[s + x * 4 + 3] > esik) {
        if (x < x1) x1 = x;
        if (x > x2) x2 = x;
        if (y < y1) y1 = y;
        y2 = y;
      }
    }
  }
  return x2 < 0 ? null : { x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1 };
}
async function blobGonder(b) {
  const r = await fetch(`${FOTO_SITE}/api/foto`, { method: 'POST', headers: { 'Content-Type': b.type, 'x-kasa-anahtari': KASA_ANAHTARI }, body: b });
  let v = null;
  try { v = await r.json(); } catch { /* */ }
  if (!r.ok || !v?.yol) throw new Error(v?.hata || (r.status === 404 ? 'Fotoğraf deposu henüz kurulmadı' : `Yüklenemedi (${r.status})`));
  return v.yol;
}
export async function dekupeYukle(dosya, durum, enUzun = 600) {
  const b = await dekupeEt(dosya, enUzun, durum);
  durum?.('Yükleniyor…');
  return blobGonder(b);
}
export async function fotoYukle(dosya, enUzun) {
  const b = await fotoKucult(dosya, enUzun);
  const r = await fetch(`${FOTO_SITE}/api/foto`, { method: 'POST', headers: { 'Content-Type': b.type, 'x-kasa-anahtari': KASA_ANAHTARI }, body: b });
  let v = null;
  try { v = await r.json(); } catch { /* */ }
  if (!r.ok || !v?.yol) throw new Error(v?.hata || (r.status === 404 ? 'Fotoğraf deposu henüz kurulmadı' : `Yüklenemedi (${r.status})`));
  return v.yol;
}

// Kısa video (Kendi … yap kartları): olduğu gibi yüklenir, ses sitede zaten kapalı oynar
export async function videoYukle(dosya) {
  const tur = dosya.type === 'video/webm' ? 'video/webm' : dosya.type === 'video/mp4' ? 'video/mp4' : null;
  if (!tur) throw new Error('Sadece MP4 ya da WebM video yüklenebilir');
  if (dosya.size > 25 * 1024 * 1024) throw new Error('Video çok büyük (en çok 25 MB)');
  const r = await fetch(`${FOTO_SITE}/api/foto`, { method: 'POST', headers: { 'Content-Type': tur, 'x-kasa-anahtari': KASA_ANAHTARI }, body: dosya });
  let v = null;
  try { v = await r.json(); } catch { /* */ }
  if (!r.ok || !v?.yol) throw new Error(v?.hata || `Yüklenemedi (${r.status})`);
  return v.yol;
}
