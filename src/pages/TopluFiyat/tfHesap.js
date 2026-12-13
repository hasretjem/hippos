// Toplu Fiyat Güncelleme — saf hesap fonksiyonları (ekrandan bağımsız, node ile test edilebilir).
import { icecekEslestir, noktaTemizle } from '../../web/webMenu.js';

export const HARIC_KATEGORILER = new Set(['Hazır Notlar']);
export const MODLAR = [
  ['yok', 'Zam yok'],
  ['yuzde', '% artış'],
  ['tutar', '+ ₺ artış'],
  ['marj', 'Hedef marj'],
];

const kurus = (n) => Math.round((Number(n) || 0) * 100) / 100;
// 5'in katına YUKARI yuvarla (100,01 → 105; 100 → 100)
export const yukari5 = (x) => Math.ceil(kurus(x) / 5 - 1e-9) * 5;
// Platform fiyatı: ,90 ile biten en küçük değer (≥ x). 247,30 → 247,90; 247,95 → 248,90
export const yukari90 = (x) => kurus(Math.ceil(kurus(x) - 0.9 - 1e-9) + 0.9);
export const sayiOku = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

// Bir ürünün yeni fiyatı. ayar: { mod, deger, yuvarla }. maliyet: birim maliyet (yoksa null).
export function otomatikFiyat(eski, ayar, maliyet) {
  const e = Number(eski) || 0;
  const d = sayiOku(ayar?.deger);
  let y = e;
  if (ayar?.mod === 'yuzde' && d !== null) y = e * (1 + d / 100);
  else if (ayar?.mod === 'tutar' && d !== null) y = e + d;
  else if (ayar?.mod === 'marj' && d !== null && d < 100 && maliyet > 0) {
    // Hedef marj: fiyat = maliyet / (1 − marj). Fiyat hiçbir zaman düşürülmez.
    y = Math.max(e, maliyet / (1 - d / 100));
  }
  if (y === e) return e;
  return ayar?.yuvarla ? yukari5(y) : kurus(y);
}

// Kategoriye göre listeler: ana ürünler ve hemen altında Az porsiyon varyantları.
export function kategoriListesi(products, categories) {
  const sira = new Map((categories || []).map((c) => [c.name, Number(c.menuSirasi) || 0]));
  const gruplar = new Map();
  const varyant = new Map();
  (products || []).forEach((p) => {
    if (HARIC_KATEGORILER.has(p.kategori) || !(Number(p.fiyat) > 0)) return;
    if (p.isAzVariant && p.parentId != null) {
      varyant.set(String(p.parentId), p);
      return;
    }
    if (!gruplar.has(p.kategori)) gruplar.set(p.kategori, []);
    gruplar.get(p.kategori).push(p);
  });
  return [...gruplar.entries()]
    .sort((a, b) => (sira.get(a[0]) ?? 999) - (sira.get(b[0]) ?? 999) || a[0].localeCompare(b[0], 'tr'))
    .map(([kategori, liste]) => {
      const sirali = liste.slice().sort((a, b) => String(a.altKategori || '').localeCompare(String(b.altKategori || ''), 'tr') || (Number(a.menuSirasi) || 0) - (Number(b.menuSirasi) || 0) || a.ad.localeCompare(b.ad, 'tr'));
      const satirlar = [];
      sirali.forEach((p) => {
        satirlar.push(p);
        const v = varyant.get(String(p.id));
        if (v && Number(v.fiyat) > 0) satirlar.push(v);
      });
      return { kategori, urunler: satirlar };
    });
}

export const gorunenAd = (p) => noktaTemizle(p.satisAdi || p.ad);

// Bir satırın tüm hesapları. satis: { a: 30 günlük adet } ; maliyet: birim maliyet ya da null ; kayip: satış kaybı oranı (0–1)
export function satirHesap(p, { ayar, elle, haric, maliyet, satis, kayip = 0 }) {
  const eski = Number(p.fiyat) || 0;
  const elleSayi = sayiOku(elle);
  const yeni = haric ? eski : elleSayi !== null && elleSayi > 0 ? kurus(elleSayi) : otomatikFiyat(eski, ayar, maliyet);
  const adet = Number(satis?.a) || 0;
  const mal = maliyet > 0 ? maliyet : null;
  const kar = mal !== null ? eski - mal : null;
  const yKar = mal !== null ? yeni - mal : null;
  const yAdet = adet * (1 - (Number(kayip) || 0));
  return {
    p,
    eski,
    yeni,
    degisti: Math.abs(yeni - eski) >= 0.005,
    elle: elleSayi !== null && elleSayi > 0 && !haric,
    haric: !!haric,
    yuzde: eski > 0 ? (yeni - eski) / eski : null,
    maliyet: mal,
    kar,
    marj: mal !== null && eski > 0 ? kar / eski : null,
    yKar,
    yMarj: mal !== null && yeni > 0 ? yKar / yeni : null,
    adet,
    ciro: adet * eski,
    yCiro: yAdet * yeni,
    aylikKar: mal !== null ? adet * kar : null,
    yAylikKar: mal !== null ? yAdet * yKar : null,
    // Yuvarlama yüzünden istenenden çok fazla artış (ör. 6 ₺ → 10 ₺)
    sicrama: ayar?.mod === 'yuzde' && ayar?.yuvarla && !haric && elleSayi === null && sayiOku(ayar.deger) !== null && eski > 0
      ? (yeni - eski) / eski - sayiOku(ayar.deger) / 100 > 0.1
      : false,
  };
}

export function toplamlar(satirlar) {
  const t = { n: 0, degisen: 0, ciro: 0, yCiro: 0, kar: 0, yKar: 0, karBilinen: 0, ortYuzde: null };
  let yz = 0;
  let yzN = 0;
  satirlar.forEach((s) => {
    t.n += 1;
    if (s.degisti) {
      t.degisen += 1;
      if (s.yuzde !== null) { yz += s.yuzde; yzN += 1; }
    }
    t.ciro += s.ciro;
    t.yCiro += s.yCiro;
    if (s.aylikKar !== null) {
      t.kar += s.aylikKar;
      t.yKar += s.yAylikKar;
      t.karBilinen += 1;
    }
  });
  t.ortYuzde = yzN ? yz / yzN : null;
  return t;
}

// ---------- Platformlar ----------
const kucuk = (x) => noktaTemizle(x).toLocaleLowerCase('tr-TR').replace(/\(|\)/g, ' ').replace(/[^a-zçğıöşü0-9 ]/giu, ' ').replace(/\s+/g, ' ').trim();
const kelimeler = (x) => kucuk(x).split(' ').filter((w) => w.length > 1);

// Ekstranın (platformdaki malzeme) kasadaki soğuk sandviç karşılığı (boyuna göre)
export function ekstraEslestir(ad, products, boy) {
  const ek = kelimeler(ad);
  if (!ek.length) return null;
  const adaylar = products.filter((p) => p.kategori === 'SOĞUK SANDVİÇ' && !p.isAzVariant && /sandviç$/i.test(p.altKategori || '') && !/menü/i.test(p.altKategori || '')
    && (boy === 'buyuk' ? /büyük/i.test(p.altKategori || '') : /küçük/i.test(p.altKategori || '')));
  let enIyi = null;
  adaylar.forEach((p) => {
    const pk = kelimeler(p.satisAdi || p.ad);
    if (!pk.length) return;
    const ortak = pk.filter((w) => ek.includes(w)).length;
    const tam = ortak === pk.length || ortak === ek.length;
    if (!tam || ortak === 0) return;
    const puan = ortak * 10 - Math.abs(pk.length - ek.length);
    if (!enIyi || puan > enIyi.puan) enIyi = { p, puan };
  });
  return enIyi ? enIyi.p : null;
}

// Ürün id → oran (yeni/eski). Değişmeyen ürünler 1.
export function oranHaritasi(satirlar) {
  const m = new Map();
  satirlar.forEach((s) => { if (s.eski > 0) m.set(String(s.p.id), s.yeni / s.eski); });
  return m;
}
// Bir kategorinin ağırlıklı ortalama oranı (satış cirosuna göre; satış yoksa düz ortalama)
export function kategoriOrani(satirlar, kategori) {
  const l = satirlar.filter((s) => s.p.kategori === kategori && !s.p.isAzVariant && s.eski > 0);
  if (!l.length) return 1;
  const ciro = l.reduce((t, s) => t + s.ciro, 0);
  if (ciro > 0) return l.reduce((t, s) => t + s.ciro * (s.yeni / s.eski), 0) / ciro;
  return l.reduce((t, s) => t + s.yeni / s.eski, 0) / l.length;
}

const yuvarlaPlatform = (eski, oran) => (Math.abs(oran - 1) < 1e-6 || !(eski > 0) ? kurus(eski) : yukari90(eski * oran));

// Online Sipariş verisi (ol) + yeni fiyatlardan platform listeleri.
// Dönüş: { platformlar: [{ anahtar, ad, renk, yazi, satirlar: [{ key, tur, id, boy, ad, eski, yeni, oran, kaynak }] }], olDukkan: [{id, boy, eski, yeni}] }
export function platformHesap(ol, products, satirlar) {
  if (!ol?.p || !Array.isArray(ol.platformlar) || !ol.platformlar.length) return { platformlar: [], olDukkan: [] };
  const oranlar = oranHaritasi(satirlar);
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const sandvicOrani = kategoriOrani(satirlar, 'SOĞUK SANDVİÇ');
  const icecekOrani = kategoriOrani(satirlar, 'İÇECEKLER');
  const eskiF = (id) => Number(byId.get(String(id))?.fiyat) || 0;
  const yeniF = (id) => eskiF(id) * (oranlar.get(String(id)) ?? 1);
  const olDukkan = [];

  // Sandviç boyları: dükkân fiyatının değişim oranı
  const sandvic = [];
  (ol.sandvicler || []).forEach((s) => {
    ['normal', 'buyuk'].forEach((boy) => {
      const b = s[boy] || {};
      if (!(b.kalemler || []).length) return;
      const idler = (b.dukkan_urunler || []).map(Number);
      let dEski = 0;
      let dYeni = 0;
      let kaynak = 'dükkân ürünleri';
      if (idler.length) {
        dEski = idler.reduce((t, id) => t + eskiF(id), 0);
        dYeni = idler.reduce((t, id) => t + yeniF(id), 0);
      } else if (sayiOku(b.dukkan_fiyat) > 0) {
        dEski = sayiOku(b.dukkan_fiyat);
        dYeni = Math.abs(sandvicOrani - 1) < 1e-6 ? dEski : yukari5(dEski * sandvicOrani);
        kaynak = 'soğuk sandviç ortalaması';
        if (dYeni !== dEski) olDukkan.push({ id: s.id, boy, eski: dEski, yeni: dYeni });
      }
      const oran = dEski > 0 ? dYeni / dEski : 1;
      const carpan = sayiOku(b.carpan) > 0 ? sayiOku(b.carpan) : Number(ol.p.carpan) || 1;
      const liste = sayiOku(b.platform_fiyat) > 0 ? sayiOku(b.platform_fiyat) : dEski > 0 ? Math.ceil(dEski * carpan - 1e-9) : 0;
      if (!(liste > 0)) return;
      sandvic.push({ s, boy, b, oran, liste, kaynak, dEski, dYeni });
    });
  });

  const platformlar = ol.platformlar.map((pl) => {
    const ana = pl.anahtar === 'yemeksepeti';
    const ind = Number(pl.indirim) || 0;
    const satirlarP = [];
    sandvic.forEach(({ s, boy, b, oran, liste, kaynak }) => {
      const eski = ana ? liste : sayiOku(b.pf?.[pl.anahtar]) > 0 ? sayiOku(b.pf[pl.anahtar]) : kurus(liste * (1 - ind));
      satirlarP.push({ key: `s:${s.id}:${boy}`, tur: 'sandvic', id: s.id, boy, ad: `${s.ad} (${boy === 'buyuk' ? 'Büyük' : 'Küçük'})`, eski, yeni: yuvarlaPlatform(eski, oran), oran, kaynak });
    });
    (ol.ekstralar || []).filter((x) => x.aktif !== false).forEach((x) => {
      ['kucuk', 'buyuk'].forEach((boy) => {
        const listeF = Number(boy === 'buyuk' ? x.fiyat_buyuk : x.fiyat_kucuk) || 0;
        if (!(listeF > 0)) return;
        const es = ekstraEslestir(x.ad, products, boy === 'buyuk' ? 'buyuk' : 'normal');
        const oran = es ? oranlar.get(String(es.id)) ?? 1 : sandvicOrani;
        const ozel = x.platform_fiyat?.[pl.anahtar];
        const eski = ana ? listeF : sayiOku(ozel?.[boy]) > 0 ? sayiOku(ozel[boy]) : kurus(listeF * (1 - ind));
        satirlarP.push({ key: `e:${x.id}:${boy}`, tur: 'ekstra', id: x.id, boy, ad: `${x.ad} (${boy === 'buyuk' ? 'Büyük' : 'Küçük'})`, eski, yeni: yuvarlaPlatform(eski, oran), oran, kaynak: es ? gorunenAd(es) : 'soğuk sandviç ortalaması' });
      });
    });
    (ol.icecekler || []).filter((x) => x.aktif !== false).forEach((x) => {
      const listeF = Number(x.fiyat) || 0;
      if (!(listeF > 0)) return;
      const esId = icecekEslestir(x.ad, products);
      const oran = esId != null ? oranlar.get(String(esId)) ?? 1 : icecekOrani;
      const ozel = x.platform_fiyat?.[pl.anahtar];
      const eski = ana ? listeF : sayiOku(ozel) > 0 ? sayiOku(ozel) : kurus(listeF * (1 - ind));
      satirlarP.push({ key: `i:${x.id}`, tur: 'icecek', id: x.id, boy: null, ad: x.ad, eski, yeni: yuvarlaPlatform(eski, oran), oran, kaynak: esId != null ? gorunenAd(byId.get(String(esId)) || { ad: '' }) : 'içecek ortalaması' });
    });
    return {
      anahtar: pl.anahtar,
      ad: pl.ad,
      renk: pl.renk || '#555',
      yazi: pl.yazi || '#fff',
      indirim: ind,
      fiyatTuru: ana ? 'liste fiyatı (indirimden önce)' : 'müşterinin ödediği fiyat',
      satirlar: satirlarP,
    };
  });
  return { platformlar, olDukkan };
}

// Perpa sitesi: eski ve yeni menüdeki fiyat farkları. menuOlustur = webMenuOlustur(products, ayarlar, ol)
export function siteFarklari(eskiMenu, yeniMenu) {
  const duz = (m) => {
    const r = new Map();
    (m?.urunler || []).forEach((u) => {
      if (u.boylar) Object.entries(u.boylar).forEach(([b, x]) => r.set(`${u.key}|${b}`, { ad: `${u.ad} (${b === 'buyuk' ? 'Büyük' : 'Küçük'})`, fiyat: Number(x.fiyat) || 0 }));
      else if (Array.isArray(u.porsiyonlar) && u.porsiyonlar.length) u.porsiyonlar.forEach((x) => r.set(`${u.key}|${x.key}`, { ad: `${u.ad} (${x.ad})`, fiyat: Number(x.fiyat) || 0 }));
      else r.set(u.key, { ad: u.ad, fiyat: Number(u.fiyat) || 0 });
      if (u.azFiyat) r.set(`${u.key}|az`, { ad: `${u.ad} (az porsiyon)`, fiyat: Number(u.azFiyat) || 0 });
    });
    ['ekmekler', 'malzemeler'].forEach((k) => (m?.byo?.[k] || []).forEach((x) => Object.entries(x.fiyat || {}).forEach(([b, f]) => r.set(`byo:${x.key}|${b}`, { ad: `Kendi sandviçin: ${x.ad} (${b === 'buyuk' ? 'Büyük' : 'Küçük'})`, fiyat: Number(f) || 0 }))));
    (m?.tabak?.malzemeler || []).forEach((x) => r.set(`tabak:${x.key}`, { ad: `Kendi tabağın: ${x.ad}`, fiyat: Number(x.fiyat) || 0 }));
    return r;
  };
  const a = duz(eskiMenu);
  const b = duz(yeniMenu);
  const fark = [];
  b.forEach((y, k) => {
    const e = a.get(k);
    if (e && Math.abs(e.fiyat - y.fiyat) >= 0.005) fark.push({ key: k, ad: y.ad, eski: e.fiyat, yeni: y.fiyat });
  });
  return fark.sort((x, y) => x.ad.localeCompare(y.ad, 'tr'));
}

// Ürünlere yeni fiyatları uygulanmış kopya (önizleme için)
export function yeniUrunler(products, satirlar) {
  const m = new Map(satirlar.filter((s) => s.degisti).map((s) => [String(s.p.id), s.yeni]));
  return products.map((p) => {
    const y = m.get(String(p.id));
    let q = y !== undefined ? { ...p, fiyat: y } : p;
    if (q.azPorsiyon) {
      const v = products.find((x) => x.isAzVariant && String(x.parentId) === String(p.id));
      if (v && m.has(String(v.id))) q = { ...q, azFiyat: m.get(String(v.id)) };
    }
    return q;
  });
}

export const tarihSaat = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
export const gunIso = (iso) => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }) : null);

// ---------- Az porsiyon kuralı ----------
// Az porsiyon = ana ürünün yeni fiyatı × 0,65, 5'in katına yukarı. Ana ürün değişmiyorsa az porsiyon da değişmez.
export const AZ_ORAN = 0.65;
export const azKurali = (anaYeni) => yukari5(Number(anaYeni) * AZ_ORAN);

// ---------- Eski adlarla eşleştirme ----------
// Menü Düzenle'de ürün adları değişince (ör. "Domates .Kah." → "Domates (Kahvaltı Tabağı)") eski satışlar ve
// İşletmenin Beyni'ndeki maliyet eşleştirmeleri eski adla kalır. Adlar sadeleştirilip kelime kelime karşılaştırılır.
const ATILAN = new Set(['kah', 'kahvalti', 'kahvaltı', 'tabak', 'tabağı', 'tabagi', 'dilimi', 'dilim', 'kaşık', 'dlm', 'adt', 'ad', 'kşk', 'tutam']);
function adKelimeleri(ad) {
  return noktaTemizle(ad)
    .toLocaleLowerCase('tr-TR')
    .replace(/\b\d+[.,]?\d*\b/g, ' ')
    .replace(/[^a-zçğıöşü ]/giu, ' ')
    .split(/\s+/)
    .filter((w) => w && !ATILAN.has(w));
}
function benzer(a, b) {
  if (a === b) return true;
  const [k, u] = a.length <= b.length ? [a, b] : [b, a];
  if (u.startsWith(k)) return true; // kısaltma: "patat" → "patates", "t" → "tatlı"
  if (k.length >= 5 && k.length === u.length) {
    let fark = 0;
    for (let i = 0; i < k.length; i++) if (k[i] !== u[i]) fark += 1;
    return fark <= 1; // yazım hatası: maydonoz / maydanoz
  }
  return false;
}
function kelimelerUyar(x, y) {
  if (!x.length || !y.length) return false;
  const tumu = (a, b) => a.every((w) => b.some((v) => benzer(w, v)));
  return tumu(x, y) && tumu(y, x);
}
// adlar: [{ ad, k (kategori, varsa) }] — dönüş: Map(ürün id → [eski adlar])
export function eskiAdHaritasi(products, adlar) {
  const sonuc = new Map();
  const mevcut = new Set(products.map((p) => p.ad));
  const adaylar = products.filter((p) => !p.isAzVariant && Number(p.fiyat) > 0).map((p) => ({
    p,
    kelime: [adKelimeleri(p.ad), p.satisAdi ? adKelimeleri(p.satisAdi) : null].filter(Boolean),
  }));
  const gorulen = new Set();
  adlar.forEach(({ ad, k }) => {
    if (!ad || mevcut.has(ad) || gorulen.has(ad)) return;
    gorulen.add(ad);
    const kw = adKelimeleri(ad);
    if (!kw.length) return;
    const bulunan = adaylar.filter((a) => (!k || a.p.kategori === k) && a.kelime.some((x) => kelimelerUyar(kw, x)));
    if (bulunan.length !== 1) return; // belirsizse hiç eşleme yapma
    const id = String(bulunan[0].p.id);
    if (!sonuc.has(id)) sonuc.set(id, []);
    sonuc.get(id).push(ad);
  });
  return sonuc;
}
