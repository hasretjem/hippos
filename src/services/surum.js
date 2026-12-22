// Hippos'un sürüm takibi: açık kalan eski ekranlar yeni sürümden sonra siteye eski bilgi yazmasın,
// satışı bölmeden kendini yenilesin.
//  - Canlıya her alışta yapım numarası değişir (vite.config.js → /surum.json ve __HIPPOS_SURUM__).
//  - Açık ekran dakikada bir ve pencereye dönünce /surum.json'a bakar (birkaç harflik dosya, PC'yi yormaz).
//  - Yeni sürüm varsa: siteye (Perpa Sandviç) menü/ayar yazmayı bırakır (webApi.js), üstte "Yenile" şeridi çıkar,
//    kimse 2 dk dokunmazsa ve satış ekranında yarım sepet / yarım yazılmış alan yoksa kendini yeniler.
//    Ekran gizliyken (telefon kilitli, pencere küçük) gelirse açıldığı an yenilenir.
/* global __HIPPOS_SURUM__ */
export const BU_SURUM = typeof __HIPPOS_SURUM__ !== 'undefined' ? String(__HIPPOS_SURUM__) : 'gelistirme';
const ACIK = import.meta.env.PROD && BU_SURUM !== 'gelistirme';

const BAKMA_ARALIGI = 60 * 1000;
const TIK = 15 * 1000;
const BOSTA_SURESI = 2 * 60 * 1000;
const TEKRAR_YENILEME_ARASI = 5 * 60 * 1000; // sunucu hâlâ eskiyi veriyorsa sürekli yenilenmesin
const YENILEME_IZI = 'hippos_surum_yenile_ts';

const durum = { yeni: false, sonBakis: 0 };
const aboneler = new Set();
const mesguller = new Set();
let sonDokunma = Date.now();
let basladi = false;

export function surumAbone(fn) {
  aboneler.add(fn);
  fn(durum.yeni);
  return () => aboneler.delete(fn);
}
export const eskiSurumdeyiz = () => durum.yeni;

function yeniIsaretle() {
  if (durum.yeni) return;
  durum.yeni = true;
  aboneler.forEach((fn) => { try { fn(true); } catch { /* yok say */ } });
}

// Sunucudaki sürüme bakar; bu ekran eskiyse true. Ağ yoksa bildiğini söyler (yazmayı engellemez).
// enGec: son bakış bu kadar ms içindeyse tekrar sormaz.
export async function surumKontrol(enGec = 0) {
  if (!ACIK || durum.yeni) return durum.yeni;
  if (enGec && Date.now() - durum.sonBakis < enGec) return durum.yeni;
  try {
    const r = await fetch(`/surum.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return durum.yeni;
    const j = await r.json();
    durum.sonBakis = Date.now();
    if (j && j.surum && String(j.surum) !== BU_SURUM) yeniIsaretle();
  } catch { /* ağ yoksa sonra */ }
  return durum.yeni;
}

// Yarım iş varken (ör. satış ekranında gönderilmemiş sepet) yenileme beklesin
export function mesgulAyarla(anahtar, var_) {
  if (var_) mesguller.add(anahtar); else mesguller.delete(anahtar);
}

// Odaktaki yazı alanında yazılmış bir şey varsa (kaydedilmemiş form) yenileme beklesin
function alanDolu() {
  const el = typeof document !== 'undefined' ? document.activeElement : null;
  if (!el) return false;
  if (el.isContentEditable) return (el.textContent || '').trim() !== '';
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return String(el.value || '').trim() !== '';
  if (tag === 'INPUT') {
    const t = (el.type || 'text').toLowerCase();
    if (['button', 'submit', 'checkbox', 'radio', 'range', 'color', 'file'].includes(t)) return false;
    return String(el.value || '').trim() !== '';
  }
  return false;
}

export function simdiYenile() {
  try { sessionStorage.setItem(YENILEME_IZI, String(Date.now())); } catch { /* */ }
  window.location.reload();
}

function yenilemeyiDene(gorunurOldu = false) {
  if (!durum.yeni) return;
  if (document.visibilityState !== 'visible') return; // gizliyken değil, açılınca
  if (mesguller.size > 0 || alanDolu()) return;
  if (!gorunurOldu && Date.now() - sonDokunma < BOSTA_SURESI) return;
  let son = 0;
  try { son = Number(sessionStorage.getItem(YENILEME_IZI)) || 0; } catch { /* */ }
  if (Date.now() - son < TEKRAR_YENILEME_ARASI) return;
  simdiYenile();
}

// main.jsx'te bir kez çağrılır (ana panel, /mutfak, /paketci hepsi)
export function surumIzle() {
  if (!ACIK || basladi || typeof window === 'undefined') return;
  basladi = true;
  const dokundu = () => { sonDokunma = Date.now(); };
  ['pointerdown', 'keydown', 'touchstart', 'wheel', 'input'].forEach((ev) => window.addEventListener(ev, dokundu, { capture: true, passive: true }));
  let sayac = 0;
  setInterval(() => {
    sayac += 1;
    if (!durum.yeni && sayac % Math.round(BAKMA_ARALIGI / TIK) === 0) surumKontrol().then(() => yenilemeyiDene());
    else yenilemeyiDene();
  }, TIK);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') surumKontrol(5000).then((yeni) => { if (yeni) yenilemeyiDene(true); });
  });
  // Açılıştan biraz sonra ilk bakış
  setTimeout(() => { surumKontrol(); }, 20 * 1000);
}
