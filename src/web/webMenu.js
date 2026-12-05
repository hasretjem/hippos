// Hippos ürünlerinden web sitesinin menüsünü (tek JSON) üretir. Saf fonksiyonlar — test edilebilir.
// Ürün başına ayarlar (gizle, fotoğraf, içerik, malzeme hapları, yanına iyi gider, kategori değiştirme)
// "Web Menü" sayfasından girilir ve web_urun_ayar'da tutulur; anahtar 'p:<ürün id>'.

export const WEB_KATEGORILER = [
  { key: 'kahvalti', ad: 'Kahvaltı', altlar: [['yap', 'Kendi Tabağını Yap'], ['tabak', 'Hazır Tabaklar'], ['omlet', 'Omletler'], ['sahanda', 'Sahanda Yumurtalar'], ['menemen', 'Menemenler']] },
  { key: 'sandvic', ad: 'Sandviç', altlar: [['yap', 'Kendi Sandviçini Yap'], ['hazir', 'Hazır Sandviçler'], ['yanina', 'Yanına']] },
  { key: 'sicak', ad: 'Sıcak Yemekler', altlar: [['corba', 'Çorba'], ['sicak', 'Sıcak Yemekler'], ['yardimci', 'Yardımcı Yemekler'], ['zeytinyagli', 'Zeytinyağlılar'], ['tatli', 'Tatlılar']] },
  { key: 'salata', ad: 'Salatalar', altlar: [] },
  { key: 'tatli', ad: 'Tatlılar', altlar: [] },
  { key: 'icecek', ad: 'İçecekler', altlar: [['soguk', 'Soğuk'], ['sicak', 'Sıcak']] },
];
const YEMEK_KATLARI = new Set(['sicak']);

const aktif = (p) => p && !p.isAzVariant && String(p.durum || '').toUpperCase() === 'AKTIF';
const buyukMu = (alt) => /büyük/i.test(alt || '');

// Hippos'taki bazı adlarda "İ" harfi ayrık nokta ile yazılmış (Pi̇lavi) — temizlenir.
export const noktaTemizle = (s) => String(s || '').replace(/\u0307/g, '').replace(/\s+/g, ' ').trim();

// Kasadaki ürünün web'de hangi kategoride görüneceği (varsayılan eşleme)
export function varsayilanYer(p) {
  const k = p.kategori;
  const a = p.altKategori || '';
  if (k === 'KAHVALTI' && a === 'Kahvaltı Tabağı') return ['kahvalti', 'tabak'];
  if (k === 'SICAK YUMURTA') {
    if (a === 'Omlet') return ['kahvalti', 'omlet'];
    if (a === 'Sahanda Yumurta') return ['kahvalti', 'sahanda'];
    if (a === 'Melemen') return ['kahvalti', 'menemen'];
  }
  if (k === 'SOĞUK SANDVİÇ' && /^Menü Sandviç/i.test(a)) return ['sandvic', 'hazir'];
  if (k === 'SICAK SANDVİÇ') return /tabak/i.test(a) ? ['sandvic', 'yanina'] : ['sandvic', 'hazir'];
  if (k === 'TATLI SANDVİÇ') return ['tatli', null];
  if (k === 'YEMEKLER') {
    const g = p.gununMenusuKategori;
    if (g === 'corba') return ['sicak', 'corba'];
    if (g === 'ana_yemek') return ['sicak', 'sicak'];
    if (g === 'yardimci_yemek') return ['sicak', 'yardimci'];
    if (g === 'zeytinyagli') return ['sicak', 'zeytinyagli'];
    if (/tatl/i.test(p.ad)) return ['sicak', 'tatli'];
    return ['sicak', 'yardimci'];
  }
  if (k === 'SALATALAR' && !/^(sos|ekstra)/i.test(noktaTemizle(p.ad))) return ['salata', null];
  if (k === 'İÇECEKLER') return ['icecek', /sıcak/i.test(a) ? 'sicak' : 'soguk'];
  return null;
}

// ---- Kendi sandviçini yap: soğuk sandviç malzemeleri büyük/küçük eşleştirilir ----
const KELIME_DUZELT = { 'peyn.': 'peynir', 'pat.': 'patates', kasar: 'kaşar', jamb: 'jambon', kepek: 'kepekli', 'kızartması': 'kızartma', 'peyn': 'peynir' };
export function malzemeAdi(ad) {
  return noktaTemizle(ad)
    .replace(/\*/g, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/^\s*\d+\s*-\s*/, '')
    .replace(/^(B|K)\.\s+/i, '')
    .replace(/\b\d+\s*(dlm|adt|ad|kşk)\.?/gi, ' ')
    .replace(/\b(BÜYÜK|KÜÇÜK)\b/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(\s+(bs|ks|b\.?|k\.?))+\s*$/iu, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const kucult = (s) => s.toLocaleLowerCase('tr-TR');
export const eslesmeAnahtari = (temiz) => kucult(temiz).split(' ').map((w) => KELIME_DUZELT[w] || w).sort().join(' ');
export const guzelAd = (temiz) => kucult(temiz).split(' ').map((w) => KELIME_DUZELT[w] || w).map((w, i) => (i === 0 ? w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1) : w)).join(' ');

export function byoOlustur(products, ayarlar = {}) {
  const ham = products.filter((p) => aktif(p) && p.kategori === 'SOĞUK SANDVİÇ' && /^(BÜYÜK|Küçük) Sandviç$/i.test(p.altKategori || ''));
  const gruplar = new Map();
  ham.forEach((p) => {
    if (/menü/i.test(p.ad)) return;
    const temiz = malzemeAdi(p.ad);
    if (!temiz) return;
    const anahtar = eslesmeAnahtari(temiz);
    const ekmek = /ekmek/i.test(temiz);
    const boy = buyukMu(p.altKategori) ? 'buyuk' : 'normal';
    const g = gruplar.get(anahtar) || { anahtar, ad: guzelAd(temiz), ekmek, fiyat: {}, id: {}, sira: Infinity };
    if (g.id[boy] == null) {
      g.id[boy] = p.id;
      g.fiyat[boy] = Number(p.fiyat) || 0;
    }
    g.sira = Math.min(g.sira, Number(p.menuSirasi) || 0);
    gruplar.set(anahtar, g);
  });
  const liste = [...gruplar.values()].sort((a, b) => a.sira - b.sira);
  const cevir = (g) => {
    const key = `m:${g.anahtar}`;
    const ay = ayarlar[key] || {};
    return ay.gizli ? null : { key, ad: ay.ad || g.ad, fiyat: g.fiyat, id: g.id, foto: ay.foto || null };
  };
  return {
    ekmekler: liste.filter((g) => g.ekmek).map(cevir).filter(Boolean),
    malzemeler: liste.filter((g) => !g.ekmek).map(cevir).filter(Boolean),
  };
}

// ---- Kendi kahvaltı tabağını yap: KAHVALTI › Kahvaltı Çeşitleri ürünleri tek tek ----
export function tabakAdi(ad) {
  const t = noktaTemizle(ad)
    .replace(/\(.*?\)/g, ' ')
    .replace(/\.?\s*\bkah(v)?\.?(?=\s|$)/giu, ' ')
    .replace(/\b\d+\s*(dlm|adt|ad)\.?/giu, ' ')
    .replace(/(\s+[a-zçğıöşü]\.?)+\s*$/iu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return guzelAd(t);
}
export function tabakOlustur(products, ayarlar = {}) {
  const liste = products.filter((p) => aktif(p) && p.kategori === 'KAHVALTI' && p.altKategori === 'Kahvaltı Çeşitleri');
  const kap = liste.find((p) => /köpük tabak/i.test(p.ad)) || null;
  const malzemeler = liste
    .filter((p) => Number(p.fiyat) > 0)
    .sort((a, b) => (Number(a.menuSirasi) || 0) - (Number(b.menuSirasi) || 0))
    .map((p) => {
      const key = `t:${p.id}`;
      const ay = ayarlar[key] || {};
      return ay.gizli ? null : { key, ad: ay.ad || tabakAdi(p.ad), fiyat: Number(p.fiyat), id: p.id, foto: ay.foto || null };
    })
    .filter(Boolean);
  return { malzemeler, kapId: kap ? kap.id : null };
}

export function webMenuOlustur(products, ayarlar = {}) {
  const urunler = [];
  products.forEach((p) => {
    if (!aktif(p)) return;
    const key = `p:${p.id}`;
    const ay = ayarlar[key] || {};
    if (ay.gizli) return;
    const yer = ay.kat ? [ay.kat, ay.alt || null] : varsayilanYer(p);
    if (!yer) return;
    const [kat, alt] = yer;
    const fiyat = Number(p.fiyat) || 0;
    if (fiyat <= 0) return;
    urunler.push({
      key,
      ad: ay.ad || noktaTemizle(p.ad),
      fiyat,
      azFiyat: p.azPorsiyon && p.azFiyat ? Number(p.azFiyat) : null,
      kat,
      alt,
      tip: YEMEK_KATLARI.has(kat) ? 'yemek' : 'urun',
      foto: ay.foto || null,
      icerik: ay.icerik || '',
      kisa: ay.kisa || '',
      malzemeler: Array.isArray(ay.malzemeler) ? ay.malzemeler : [],
      iyiGider: Array.isArray(ay.iyiGider) ? ay.iyiGider : [],
      sira: Number(p.menuSirasi) || 0,
    });
  });
  urunler.sort((a, b) => a.sira - b.sira);
  urunler.forEach((u) => delete u.sira);

  const byo = byoOlustur(products, ayarlar);
  const tabak = tabakOlustur(products, ayarlar);
  const kategoriler = WEB_KATEGORILER.map((k) => {
    const altlar = k.altlar
      .filter(([a]) => (a === 'yap' ? (k.key === 'kahvalti' ? tabak.malzemeler.length > 0 : byo.ekmekler.length > 0) : urunler.some((u) => u.kat === k.key && u.alt === a)))
      .map(([key, ad]) => ({ key, ad }));
    return { key: k.key, ad: k.ad, altlar, foto: ayarlar[`kat:${k.key}`]?.foto || null };
  }).filter((k) => k.altlar.some((a) => a.key === 'yap') || urunler.some((u) => u.kat === k.key));

  // Alt kategorisi olmayan kategorilerde ürünün alt'ı boş kalır
  urunler.forEach((u) => {
    const k = kategoriler.find((x) => x.key === u.kat);
    if (k && k.altlar.length === 0) u.alt = null;
  });
  return { surum: 1, kategoriler, urunler, byo, tabak };
}

// ---- Onaylanan web siparişini kasa kalemlerine çevirir (fiyatlar kasadaki güncel fiyattan) ----
function kasaKalemi(p) {
  return {
    id: Date.now() + Math.random(),
    ad: p.ad,
    satisAdi: p.satisAdi,
    fiyat: p.fiyat,
    kategori: p.kategori,
    altKategori: p.altKategori,
    selected: false,
    note: false,
    bicakGerekli: !!p.bicakGerekli,
    ekmekGerekli: !!p.ekmekGerekli,
  };
}
const notKalemi = (metin) => ({ id: Date.now() + Math.random(), ad: metin, fiyat: 0, selected: false, note: true });

export function siparisiKalemlereCevir(siparis, products, menu) {
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const items = [];
  const eksikler = [];
  (siparis.kalemler || []).forEach((k) => {
    const adet = Math.max(1, Math.min(50, Number(k.adet) || 1));
    if (k.tip === 'tabak') {
      const kap = menu?.tabak?.kapId != null ? byId.get(String(menu.tabak.kapId)) : null;
      for (let n = 0; n < adet; n++) {
        if (kap) items.push(kasaKalemi(kap));
        (k.malzemeler || []).forEach((m) => {
          const id = String(m.key || '').replace(/^t:/, '');
          const u = byId.get(id);
          for (let i = 0; i < Math.max(1, Math.min(5, Number(m.adet) || 1)); i++) {
            if (u) items.push(kasaKalemi(u));
            else if (n === 0 && i === 0) eksikler.push(m.ad || m.key);
          }
        });
        if (k.not) items.push(notKalemi(`Not: ${k.not}`));
      }
      return;
    }
    if (k.tip === 'byo') {
      const boy = k.boy === 'normal' ? 'normal' : 'buyuk';
      const bul = (liste, key) => (liste || []).find((x) => x.key === key);
      const ekmek = bul(menu?.byo?.ekmekler, k.ekmek?.key);
      const ekmekUrun = ekmek && byId.get(String(ekmek.id?.[boy]));
      for (let n = 0; n < adet; n++) {
        if (ekmekUrun) items.push(kasaKalemi(ekmekUrun));
        else if (n === 0) eksikler.push(k.ekmek?.ad || 'ekmek');
        (k.malzemeler || []).forEach((m) => {
          const mm = bul(menu?.byo?.malzemeler, m.key);
          const u = mm && byId.get(String(mm.id?.[boy]));
          for (let i = 0; i < Math.max(1, Math.min(5, Number(m.adet) || 1)); i++) {
            if (u) items.push(kasaKalemi(u));
            else if (n === 0 && i === 0) eksikler.push(m.ad || m.key);
          }
        });
        if (k.not) items.push(notKalemi(`Not: ${k.not}`));
      }
      return;
    }
    const id = String(k.key || '').replace(/^p:/, '');
    const ana = byId.get(id);
    let urun = ana;
    if (ana && k.porsiyon === 'az') urun = products.find((p) => String(p.parentId) === id && p.isAzVariant) || null;
    if (!urun) {
      eksikler.push(k.ad || k.key);
      items.push(notKalemi(`⚠ Bulunamadı: ${adet}× ${k.ad || k.key}`));
      return;
    }
    for (let n = 0; n < adet; n++) items.push(kasaKalemi(urun));
    if (k.not) items.push(notKalemi(`Not: ${k.not}`));
  });
  return { items, eksikler };
}

export function siparisNotu(s) {
  const m = s.musteri || {};
  return [`WEB #${s.kod}`, m.ad, `${m.blok} Blok ${m.kat}. Kat No ${m.daire}`, m.telefon, odemeAdi(s.odeme), s.not_metni].filter(Boolean).join(' · ');
}

const ODEME_AD = { nakit: 'Nakit', kart: 'Kredi kartı', pluxee: 'Pluxee', multinet: 'Multinet', edenred: 'Edenred', setcard: 'Setcard', metropol: 'Metropol', tokenflex: 'Tokenflex' };
export const odemeAdi = (id) => ODEME_AD[id] || id || '';
