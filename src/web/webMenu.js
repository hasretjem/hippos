import { balikYayini, grupAyari } from './balikAyar.js';
import { porsiyonBulucu, turBul } from './porsiyon.js';
import { yeniKalemId } from '../utils/kalemId.js';
// Hippos ürünlerinden web sitesinin menüsünü (tek JSON) üretir. Saf fonksiyonlar — test edilebilir.
// Ürün başına ayarlar (gizle, fotoğraf, içerik, malzeme hapları, yanına iyi gider, kategori değiştirme)
// "Web Menü" sayfasından girilir ve web_urun_ayar'da tutulur; anahtar 'p:<ürün id>'.

export const WEB_KATEGORILER = [
  { key: 'kahvalti', ad: 'Kahvaltı', altlar: [['yap', 'Kendi Tabağını Yap'], ['tabak', 'Hazır Tabaklar']] },
  { key: 'sahanda', ad: 'Sahanda & Omlet', altlar: [['omlet', 'Omletler'], ['sahanda', 'Sahanda Yumurtalar'], ['menemen', 'Menemenler']] },
  { key: 'sandvic', ad: 'Sandviç', altlar: [['yap', 'Kendi Sandviçini Yap'], ['hazir', 'Sandviçler'], ['yanina', 'Yanına']] },
  { key: 'sicak', ad: 'Sıcak Yemekler', altlar: [['corba', 'Çorba'], ['sicak', 'Sıcak Yemekler'], ['yardimci', 'Yardımcı Yemekler'], ['zeytinyagli', 'Zeytinyağlılar'], ['tatli', 'Tatlılar']] },
  { key: 'salata', ad: 'Salatalar', altlar: [] },
  { key: 'icecek', ad: 'İçecekler', altlar: [['soguk', 'Soğuk'], ['sicak', 'Sıcak']] },
];
const YEMEK_KATLARI = new Set(['sicak', 'salata']);

const aktif = (p) => p && !p.isAzVariant && String(p.durum || '').toUpperCase() === 'AKTIF';
const buyukMu = (alt) => /büyük/i.test(alt || '');

// Hippos'taki bazı adlarda "İ" harfi ayrık nokta ile yazılmış (Pi̇lavi) — temizlenir.
export const noktaTemizle = (s) => String(s || '').replace(/\u0307/g, '').replace(/\s+/g, ' ').trim();

// Kasadaki ürünün web'de hangi kategoride görüneceği (varsayılan eşleme)
// Ürün adetle mi satılır? Kayıt: site ayarları `p:<id>`.adet (Menü penceresi ve Menü Düzenleme aynı kaydı yazar).
// Hiç seçilmediyse kasadaki adın sonundaki "ADET" sayılır. Günün Menüsü görseli de buna bakar.
export function urunAdetMi(ayarlar, p) {
  const ay = ayarlar?.[`p:${p?.id}`] || {};
  return ay.adet != null ? !!ay.adet : /\sADET$/i.test(String(p?.satisAdi || p?.ad || '').trim());
}

// Kasadaki genel "Tatlı" ürünü: o gün adıyla açılmış bir tatlı varsa sitede ayrıca görünmez (kasada yedek durur).
// Un Helvası sayılmaz: farklı fiyatlı, balık gününde genel tatlının yanında satılır.
export const genelTatliMi = (p) => p?.kategori === 'YEMEKLER' && noktaTemizle(p.ad).toLocaleLowerCase('tr-TR') === 'tatlı';
export const adliTatliVar = (products) => products.some((p) => aktif(p) && p.gununMenusuKategori === 'tatli' && !genelTatliMi(p) && !/helva/i.test(p.ad) && Number(p.fiyat) > 0);

export function varsayilanYer(p) {
  const k = p.kategori;
  const a = p.altKategori || '';
  if (k === 'KAHVALTI' && a === 'Kahvaltı Tabağı') return ['kahvalti', 'tabak'];
  if (k === 'SICAK YUMURTA') {
    if (a === 'Omlet') return ['sahanda', 'omlet'];
    if (a === 'Sahanda Yumurta') return ['sahanda', 'sahanda'];
    if (a === 'Menemen' || a === 'Melemen') return ['sahanda', 'menemen'];
  }
  // Sandviçler artık Online Sipariş'teki sandviçlerden gelir; Hippos'un sandviç ürünleri
  // (menü / sıcak / tatlı sandviç, yanına) varsayılan olarak sitede yok — Web Menü'den tek tek eklenebilir.
  if (k === 'SOĞUK SANDVİÇ' || k === 'SICAK SANDVİÇ' || k === 'TATLI SANDVİÇ') return null;
  if (k === 'YEMEKLER') {
    const g = p.gununMenusuKategori;
    const adk = noktaTemizle(p.satisAdi || p.ad).toLocaleLowerCase('tr-TR');
    if (!g && (adk === 'mevsim salata' || adk === 'yoğurt')) return ['sicak', 'zeytinyagli'];
    if (g === 'tatli') return ['sicak', 'tatli'];
    if (!g && /helva/.test(adk)) return ['sicak', 'tatli'];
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

// Menü yapısı değişince artır: eski kodla açık kalmış kasa sekmeleri yeni menünün üstüne yazmaz, kendini yeniler.
export const MENU_SURUMU = 9; // (Artık zorunlu değil: eski ekranlar yapım numarasıyla otomatik yakalanır, services/surum.js) 9: hızlı stok (stok, tamTukendi) · 7: Kendi Yap videoları, ekmek tükendi + süre · 8: site ayarları yayından önce taze okunur (eski sekmeler yenilensin)

// ---- Malzeme grupları: arka planı silinmiş (dekupe) malzeme fotoğrafı sitede bu renkte dairede durur ----
export const MALZEME_GRUPLARI = [
  { key: 'sebze', ad: 'Sebze / yeşillik', renk: '#2E3236' },
  { key: 'zeytin', ad: 'Zeytin', renk: '#4A5320' },
  { key: 'peynir', ad: 'Peynir', renk: '#1E3A5F' },
  { key: 'sarkuteri', ad: 'Şarküteri', renk: '#6E1F35' },
  { key: 'surulebilir', ad: 'Sürülebilir / ezme', renk: '#9A4A2A' },
  { key: 'tatli', ad: 'Bal ve tatlı', renk: '#4A2A5E' },
  { key: 'kizartma', ad: 'Kızartma', renk: '#4E3020' },
  { key: 'yumurta', ad: 'Yumurta', renk: '#9C7A14' },
];
const GRUP_SIRA = [
  ['surulebilir', /ezme|krem peynir|amerikan|labne|tahin|humus|(^|\s)sos(\s|$)/],
  ['tatli', /\bbal\b|kaymak|çikolata|helva|reçel|pekmez|nutella/],
  ['zeytin', /zeytin/],
  ['peynir', /peynir|kaşar|çedar|cheddar|mozzarella|lor|tulum|ezine/],
  ['kizartma', /kızartma|patates|nugget|şinitsel/],
  ['sarkuteri', /jambon|salam|sosis|sucuk|kavurma|pastırma|füme|hindi|tavuk|ton balığı/],
  ['yumurta', /yumurta/],
];
export function grupTahmin(ad) {
  const t = String(ad || '').toLocaleLowerCase('tr-TR');
  const g = GRUP_SIRA.find(([, r]) => r.test(t));
  return g ? g[0] : 'sebze';
}
export const grupRengi = (g) => (MALZEME_GRUPLARI.find((x) => x.key === g) || MALZEME_GRUPLARI[0]).renk;
// Malzeme ayarından sitenin göreceği alanlar: foto, dekupe ise grup rengi (zemin)
// grup 'yok' = daire renksiz kalsın (sadece arka planı silinmiş ürün)
function malzemeGorsel(ay, ad) {
  if (!ay.foto || !ay.dekupe) return { foto: ay.foto || null };
  if (ay.grup === 'yok') return { foto: ay.foto, dekupe: true };
  const grup = ay.grup || grupTahmin(ad);
  return { foto: ay.foto, dekupe: true, grup, zemin: grupRengi(grup) };
}
// Aynı adlı malzeme (Kendi Sandviçini Yap ↔ Kendi Tabağını Yap) tek fotoğrafla yetinsin:
// fotoğrafı olmayan, fotoğrafı olan adaşından alır.
// Parantez içi porsiyon bilgisi ("Eski Kaşar (Dilim)") eşleştirmede yok sayılır
export const malzemeFotoAnahtari = (ad) => String(ad || '').replace(/\(.*?\)/g, ' ').toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();
export function malzemeFotoPaylas(...listeler) {
  const ad = (m) => malzemeFotoAnahtari(m.ad);
  const kaynak = new Map();
  listeler.flat().forEach((m) => { if (m.foto && !kaynak.has(ad(m))) kaynak.set(ad(m), m); });
  listeler.flat().forEach((m) => {
    if (m.foto) return;
    const k = kaynak.get(ad(m));
    if (!k) return;
    m.foto = k.foto;
    if (k.dekupe) { m.dekupe = true; m.grup = k.grup; m.zemin = k.zemin; }
  });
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

// Her kelimenin ilk harfi büyük ("Burger (Çedar) Peyniri")
export const kelimeBuyuk = (s) => String(s || '').split(' ').map((w) => w.replace(/^(\(?)(\p{L})/u, (_, a, b) => a + b.toLocaleUpperCase('tr-TR'))).join(' ');
const SITE_MALZEME_DOSYALARI = ['mozzarella', 'misir', 'ton-baligi', 'tiftik-tavuk', 'soya-soslu-tavuk', 'kofte'];
function malzemeDosyasi(ad) {
  const d = malzemeFotoAnahtari(ad).replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return SITE_MALZEME_DOSYALARI.includes(d) ? d : null;
}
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
    // Görünen ad: Menü Düzenleme'deki satış adı (ekmeklerde "Büyük Beyaz" gibi boy içerdiği için temizlenmiş ad)
    const gorunen = !ekmek && p.satisAdi && noktaTemizle(p.satisAdi).trim() ? noktaTemizle(p.satisAdi).trim() : guzelAd(temiz);
    const g = gruplar.get(anahtar) || { anahtar, ad: kelimeBuyuk(gorunen), ekmek, fiyat: {}, id: {}, sira: Infinity };
    if (g.id[boy] == null) {
      g.id[boy] = p.id;
      g.fiyat[boy] = Number(p.fiyat) || 0;
    }
    g.sira = Math.min(g.sira, Number(p.menuSirasi) || 0);
    if (p.tabletYeri) g.tablet = p.tabletYeri; // sadece tezgah tabletinde (Menü Düzenleme'den)
    gruplar.set(anahtar, g);
  });
  const liste = [...gruplar.values()].sort((a, b) => a.sira - b.sira);
  const cevir = (g) => {
    const key = `m:${g.anahtar}`;
    const ay = ayarlar[key] || {};
    if (ay.gizli) return null;
    const ad = ay.ad || g.ad;
    const m = { key, ad, fiyat: g.fiyat, id: g.id, ...malzemeGorsel(ay, ad) };
    if (g.tablet) m.tablet = g.tablet;
    // Web Menü'den fotoğraf yüklenmemişse sitenin /malzeme/ klasöründeki aynı adlı, arka planı silinmiş görsel
    // (mozzarella, mısır, ton balığı, tavuklar). Web Menü'den fotoğraf yüklenince o geçer.
    const dosya = !m.foto && malzemeDosyasi(ad);
    if (dosya) Object.assign(m, { foto: `/malzeme/${dosya}.webp?v=5`, dekupe: true, grup: grupTahmin(ad), zemin: grupRengi(grupTahmin(ad)) });
    return m;
  };
  return {
    ekmekler: liste.filter((g) => g.ekmek).map(cevir).filter(Boolean),
    malzemeler: liste.filter((g) => !g.ekmek).map(cevir).filter(Boolean),
  };
}

// Sitede (müşteriye) yayınlanan menü: sadece tezgah tabletine ait malzemeler çıkar
export function siteMenusu(menu) {
  if (!menu?.byo?.malzemeler?.some((m) => m.tablet)) return menu;
  return { ...menu, byo: { ...menu.byo, malzemeler: menu.byo.malzemeler.filter((m) => !m.tablet) } };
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
  // Web Menü'de sürükleyerek / fiyata göre verilen sıra ('kahvalti/yap'); yoksa Hippos menü sırası
  const kayitli = ayarlar.siralama?.urunler?.['kahvalti/yap'] || [];
  const tabakSira = (p) => { const i = kayitli.indexOf(`t:${p.id}`); return i >= 0 ? i : 10000 + (Number(p.menuSirasi) || 0); };
  const liste = products.filter((p) => aktif(p) && p.kategori === 'KAHVALTI' && p.altKategori === 'Kahvaltı Çeşitleri');
  const kap = liste.find((p) => /köpük tabak/i.test(p.ad)) || null;
  const malzemeler = liste
    .filter((p) => Number(p.fiyat) > 0)
    .sort((a, b) => tabakSira(a) - tabakSira(b))
    .map((p) => {
      const key = `t:${p.id}`;
      const ay = ayarlar[key] || {};
      const ad = ay.ad || (p.satisAdi ? noktaTemizle(p.satisAdi) : tabakAdi(p.ad));
      return ay.gizli ? null : { key, ad, fiyat: Number(p.fiyat), id: p.id, ...malzemeGorsel(ay, ad) };
    })
    .filter(Boolean);
  return { malzemeler, kapId: kap ? kap.id : null };
}


// ---- Sıralama (Web Menü'de sürükle-bırak) — anahtar 'siralama' ----
// { kategoriler: [key…], altlar: { kat: [altKey…] }, urunler: { 'kat/alt': [urunKey…] } }
const siraUygula = (liste, sira, anahtar) => {
  if (!Array.isArray(sira) || !sira.length) return liste;
  const r = (x) => { const i = sira.indexOf(anahtar(x)); return i >= 0 ? i : 1000 + liste.indexOf(x); };
  return [...liste].sort((a, b) => r(a) - r(b));
};
// Alt kategoriler Web Menü'den eklenip silinip yeniden adlandırılabilir (anahtar 'altlar': { kat: [[key, ad], ...] }).
// 'yap' (Kendi … Yap) özel bölümdür, silinemez.
export function katAltlari(k, ayarlar = {}) {
  const ozel = ayarlar.altlar?.[k.key];
  if (!Array.isArray(ozel)) return k.altlar;
  const liste = ozel.filter((a) => Array.isArray(a) && a[0] && a[0] !== 'yap').map(([key, ad]) => [key, ad || key]);
  const yap = k.altlar.find((a) => a[0] === 'yap');
  return yap ? [yap, ...liste] : liste;
}
export function siraliKategoriler(ayarlar = {}) {
  const sr = ayarlar.siralama || {};
  let katSira = sr.kategoriler;
  if (Array.isArray(katSira) && !katSira.includes('sahanda')) {
    const i = katSira.indexOf('kahvalti');
    katSira = [...katSira.slice(0, i + 1), 'sahanda', ...katSira.slice(i + 1)];
  }
  return siraUygula(WEB_KATEGORILER, katSira, (k) => k.key)
    .map((k) => ({ ...k, altlar: siraUygula(katAltlari(k, ayarlar), sr.altlar?.[k.key], (a) => a[0]) }));
}
// Ürünün alt kategorisi silinmişse (ya da hiç yoksa) kategorinin ilk alt kategorisine düşer
// 12 Aralık: omlet/sahanda/menemen Kahvaltı'dan "Sahanda & Omlet"e, ayrı Tatlılar kategorisi Sıcak Yemekler'e taşındı
const ESKI_ALT = { omlet: 1, sahanda: 1, menemen: 1 };
export function gecerliYer(yer, kategoriler) {
  if (!yer) return yer;
  if (yer[0] === 'tatli') yer = ['sicak', 'tatli'];
  else if (yer[0] === 'kahvalti' && ESKI_ALT[yer[1]]) yer = ['sahanda', yer[1]];
  const k = kategoriler.find((x) => x.key === yer[0]);
  if (!k) return null;
  const altlar = k.altlar.filter((a) => a[0] !== 'yap');
  if (!altlar.length) return [yer[0], null];
  return altlar.some((a) => a[0] === yer[1]) ? yer : [yer[0], altlar[0][0]];
}



// ---- Yemeksepeti'deki ürün açıklamaları (varsayılan içerik yazısı; Web Menü'de yazılan öncelikli) ----
const YS_SANDVIC = {
  1: { normal: 'Seçtiğiniz baget ekmeğine; beyaz peynir (50 g), domates, salatalık, kıvırcık', buyuk: 'Seçtiğiniz baget ekmeğine; beyaz peynir (75 g), domates, salatalık, tatlı biber' },
  2: { normal: 'Seçeceğiniz baget ekmeğine çift sıra hindi salam (75 gram), çift sıra taze kaşar peyniri (55 gram), domates, turşu ile hazırlanan lezzetli sandviç.', buyuk: 'Seçeceğiniz baget ekmeğine; çift sıra salam (96 g), çift sıra taze kaşar peyniri (75 g), domates, turşu' },
  3: { normal: 'Seçeceğiniz baget ekmeğine; dana jambon, sebzeli tavuk jambon, hindi salam, sosis, patates kızartması, biber kızartması, taze kaşar peyniri, domates, salatalık', buyuk: 'Seçeceğiniz baget ekmeğine; dana jambon, sebzeli tavuk jambon, hindi salam, sosis, patates kızartması, biber kızartması, kaşar peyniri, domates, salatalık' },
  4: { normal: 'Seçeceğiniz baget ekmeğine; 45 g beyaz peynir, 30 g kaşar peyniri, krem peynir, maydanoz, domates, salatalık', buyuk: 'Seçeceğiniz baget ekmeğine; 70 g beyaz peynir, 40 g kaşar peyniri, krem peynir, maydanoz, domates, salatalık' },
  5: { normal: 'Seçeceğiniz baget ekmeğine; 60 g dana kavurma, 35 g eski kaşar, domates, turşu', buyuk: 'Seçeceğiniz baget ekmeği arasına; 120 g dana kavurma, 65 g eski kaşar peyniri, domates, turşu' },
  6: { normal: 'Seçeceğiniz baget ekmeğine; haşlanmış yumurta, beyaz peynir, tavuk jambon, patates kızartması, kahvaltılık ezme, karışık kesim zeytin, domates, salatalık', buyuk: 'Seçeceğiniz baget ekmeğine; haşlanmış yumurta, beyaz peynir, tavuk jambon, patates kızartması, kahvaltılık ezme, karışık kesim zeytin, domates, salatalık' },
  7: { normal: 'Seçeceğiniz baget ekmeğine; sosis, patates & biber kızartması, kaşar peyniri, krem peynir, salatalık', buyuk: 'Seçeceğiniz baget ekmeğine; sosis, patates & biber kızartması, kaşar peyniri, krem peynir, salatalık' },
};
const YS_ICECEK = {
  1: 'Kutu içecek', 2: 'Kutu içecek', 3: 'Kutu içecek', 4: 'Kutu içecek', 5: 'Kutu içecek',
  6: 'Kutu içecek', 7: 'Kutu içecek', 8: 'Kutu içecek', 9: 'Kutu içecek', 10: 'Kutu içecek', 11: 'Kutu içecek', 12: 'Kutu içecek',
  13: 'Cam şişe', 14: 'Cam şişe', 15: 'Karton kutu', 16: 'Büyük boy', 17: 'Cam şişe', 18: 'Cam şişe', 19: 'Pet şişe',
};

// ---- Online Sipariş içecekleri: platformdaki adlarıyla, fiyat ve kasa kalemi Hippos'taki eşleşen üründen ----
const kucukHarf = (x) => noktaTemizle(x).toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').replace(/\(.*?\)/g, ' ').replace(/[^a-zçğıöşü0-9 ]/giu, ' ').replace(/\s+/g, ' ').trim();
const ICECEK_KURAL = [
  [/ice tea.*seftali|ice tea.*şeftali/, 'ice tea şeftali'], [/ice tea.*limon/, 'ice tea limon'], [/ice tea/, 'ice tea şeftali'],
  [/zero/, 'coca cola zero'], [/coca|kola/, 'coca cola'], [/fanta/, 'fanta'], [/sprite/, 'sprite'],
  [/gazoz/, 'çamlıca gazoz'], [/ayran/, 'ayran'], [/limonlu soda/, 'limonlu soda'], [/soda/, 'sade soda'],
  [/şalgam/, 'şalgam suyu'], [/limonata/, 'limonata'], [/portakal/, 'taze portakal suyu'],
  [/^(.* )?su$/, 'su'], [/dimes|meyve|aroma|cappy|kayısı/, 'kutu meyve suyu'],
];
export function icecekEslestir(ad, products) {
  const n = kucukHarf(ad);
  const icecekler = products.filter((p) => aktif(p) && p.kategori === 'İÇECEKLER');
  // Önce Hippos'ta adı platform adının içinde birebir geçen ürün (en uzun eşleşme): "Dimes Karışık", "Ice Tea Mango"…
  const sarili = ` ${n} `;
  const birebir = icecekler
    .map((p) => ({ p, a: kucukHarf(p.ad) }))
    .filter(({ a }) => a.length >= 4 && sarili.includes(` ${a} `))
    .sort((x, y) => y.a.length - x.a.length)[0];
  if (birebir) return birebir.p.id;
  const kural = ICECEK_KURAL.find(([r]) => r.test(n));
  if (!kural) return null;
  const hedef = kural[1];
  const tam = icecekler.find((p) => kucukHarf(p.ad) === hedef);
  if (tam) return tam.id;
  const iceren = icecekler.find((p) => kucukHarf(p.ad).includes(hedef));
  return iceren ? iceren.id : null;
}
export function olIcecekleri(ol, products, ayarlar = {}) {
  if (!ol?.icecekler) return [];
  const byId = new Map(products.map((p) => [String(p.id), p]));
  return ol.icecekler.filter((x) => x.aktif !== false).map((x, i) => {
    const key = `oli:${x.id}`;
    const ay = ayarlar[key] || {};
    const urunId = ay.urun ?? icecekEslestir(x.ad, products);
    const p = urunId != null ? byId.get(String(urunId)) : null;
    return { key, x, ay, urunId: p ? p.id : null, p, ad: ay.ad || x.ad, sira: -1000 + i };
  });
}

// ---- Site genel ayarları (Web Menü › Site ayarları) — anahtar 'site' ----
export const SITE_VARSAYILAN = {
  acilis: '08:00', kapanis: '17:00', siparisAcik: true, kapaliMesaj: '',
  whatsapp: '905510086248',
  odemeler: ['nakit', 'kart', 'pluxee', 'multinet', 'edenred', 'setcard', 'metropol', 'tokenflex'],
  bannerGunun: true, bannerYap: true, bannerTabak: true, bannerGrup: true, bannerMetin: '',
  yemekSaati: '10:00',
  // Ana sayfa: saate göre büyük kartta öne çıkan kategori (her dilim kendi başlangıç saatinden bir sonrakine kadar).
  // 'sicak' seçiliyse ve mutfak o gün menüyü göndermediyse yedek kategori öne çıkar. 'serit' = en alttaki ince kart.
  oneCikan: [
    { bas: '08:00', kat: 'kahvalti' },
    { bas: '11:00', kat: 'sicak', yedek: 'sandvic' },
    { bas: '15:00', kat: 'sandvic' },
  ],
  serit: 'icecek',
};
// Ana sayfa kartlarının alt başlığı (Web Menü'de kategori kutusuna tıklayıp değiştirilebilir)
export const KAT_ALT_BASLIK = {
  kahvalti: 'Hazır tabaklar, kendi tabağın',
  sahanda: 'Omlet, menemen, sahanda',
  sandvic: 'Küçük ya da büyük ekmek',
  sicak: 'Bugün mutfakta ne var?',
  salata: 'Küçük ya da büyük boy',
  icecek: 'Yanına bir içecek?',
};
// ---- Tükendi (sadece site) ve mutfak menüsü günü ----
// ayarlar.tukendi = { [hippos ürün id]: 'YYYY-MM-DD' } — site yalnızca bugünün tarihlilerini tükendi sayar (sabah kendiliğinden açılır)
// ayarlar.mutfak = { tarih: 'YYYY-MM-DD' } — mutfak o gün menüyü gönderdi mi
export const bugunTarih = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
// Az porsiyon kendi id'siyle ayrı tükendi olur (az tükenince tam da tükendi sayılır: webMenuOlustur / kasa görünümü)
export const tukendiId = (p) => String(p?.id);
// ayarlar.tukendiSure = { [id]: ms } — süreli tükendi (ekmekler): o an gelince kendiliğinden açılır
export const tkAktif = (tarih, bitis) => tarih === bugunTarih() && !(bitis && Date.now() >= bitis);
export function tukendiMi(ayarlar, p) {
  if (!p) return false;
  const id = tukendiId(p);
  return tkAktif((ayarlar?.tukendi || {})[id], (ayarlar?.tukendiSure || {})[id]);
}
// Süreli tükendide kalan ms (yoksa null)
export function tukendiKalan(ayarlar, p) {
  if (!tukendiMi(ayarlar, p)) return null;
  const b = (ayarlar?.tukendiSure || {})[tukendiId(p)];
  return b ? Math.max(0, b - Date.now()) : null;
}
// Soğuk Sandviç malzemesi (Büyük/Küçük Sandviç içinde, ekmek değil): Büyük ve Küçük taraf aynı adla eşleşir
export const sandvicMalzemesiMi = (p) => !!p && p.kategori === 'SOĞUK SANDVİÇ' && /^(BÜYÜK|Küçük) Sandviç$/i.test(p.altKategori || '') && !/ekmek/i.test(p.ad || '');
export const sandvicMalzemeAdi = (p) => String(p?.satisAdi || p?.ad || '').trim().toLocaleLowerCase('tr');
// Kahvaltı › Kahvaltı Çeşitleri malzemesi (Kendi Tabağını Yap) — tabaklar (köpük/porselen) hariç
export const kahvaltiMalzemesiMi = (p) => !!p && p.kategori === 'KAHVALTI' && p.altKategori === 'Kahvaltı Çeşitleri' && !/tabak/i.test(p.ad || '');
// Eşleşme adı: parantez içi (Dilim, 1 Tutam…) atılır, küçük harf
export const ortakMalzemeAdi = (p) => noktaTemizle(String(p?.satisAdi || p?.ad || '').replace(/\(.*?\)/g, ' ')).toLocaleLowerCase('tr');
// Aynı malzemenin eşleri: sandviçte Büyük ↔ Küçük, ayrıca sandviç ↔ kahvaltı malzemesi (kahvaltıdakiler kendi arasında eşleşmez).
// Birinde tükendi / hızlı stok olunca hepsi birlikte kapanır, aynı stoktan düşer.
export function malzemeEsleri(p, products = []) {
  const sandvic = sandvicMalzemesiMi(p);
  if (!sandvic && !kahvaltiMalzemesiMi(p)) return [];
  const ad = ortakMalzemeAdi(p);
  if (!ad) return [];
  return products.filter((x) => {
    if (x.id === p.id || ortakMalzemeAdi(x) !== ad) return false;
    if (sandvicMalzemesiMi(x)) return !sandvic || x.altKategori !== p.altKategori;
    return sandvic && kahvaltiMalzemesiMi(x);
  });
}
// Kasadaki ekmek ürünleri (Soğuk Sandviç › Büyük/Küçük Sandviç içindeki "… Ekmek"): süreli tükendi verilebilir
export const ekmekUrunuMu = (p) => !!p && p.kategori === 'SOĞUK SANDVİÇ' && /^(BÜYÜK|Küçük) Sandviç$/i.test(p.altKategori || '') && /ekmek/i.test(p.ad || '') && !/menü/i.test(p.ad || '');

// ---- Hızlı stok (Hippos'taki hizli_stok tablosu): { [stok anahtarı]: kalan adet } — sadece bugünün kayıtları ----
// Soğuk Sandviç malzemesi Büyük/Küçük tarafta ayrı ürün ama tek stok: anahtar eşlerin en küçük id'si
// Hesap bütün ürün listesini tarar; kasada her düğme için her çizimde sorulur. Bu yüzden sonuç,
// ürün listesi değişene kadar saklanır (liste değişince yeni dizi gelir, saklananlar kendiliğinden geçersiz olur).
const stokAnahtarSaklanan = new WeakMap();
export function stokAnahtari(p, products = []) {
  if (!p) return null;
  let liste = stokAnahtarSaklanan.get(products);
  if (!liste) { liste = new WeakMap(); stokAnahtarSaklanan.set(products, liste); }
  let k = liste.get(p);
  if (k === undefined) { k = stokAnahtariHesapla(p, products); liste.set(p, k); }
  return k;
}
function stokAnahtariHesapla(p, products) {
  const esler = malzemeEsleri(p, products);
  if (!esler.length) return String(p.id);
  // Grup her üründen bakınca aynı olsun: eşlerin eşleri de katılır (kahvaltı → büyük → küçük)
  const grup = new Map([[String(p.id), p]]);
  esler.forEach((x) => { grup.set(String(x.id), x); malzemeEsleri(x, products).forEach((y) => grup.set(String(y.id), y)); });
  const idler = [...grup.keys()];
  return idler.sort((a, b) => (Number(a) - Number(b)) || a.localeCompare(b))[0];
}

export const siteAyari = (ayarlar = {}) => ({ ...SITE_VARSAYILAN, ...(ayarlar.site || {}) });

// ---- Online Sipariş sandviçleri ----
export const yuvarla5 = (x) => Math.round((Number(x) || 0) / 5) * 5;
const BOY_ADI = { normal: 'Küçük ekmek', buyuk: 'Büyük ekmek' };
export const boyAdi = (b) => BOY_ADI[b] || b;

// Bir sandviç boyunun fiyat ayarı: Web Menü'de girilen yoksa Online Sipariş'teki dükkan ayarı.
//  mod 'urun'   → fiyat = seçili dükkan ürünlerinin Hippos'taki güncel toplamı (zamlar kendiliğinden yansır)
//  mod 'manuel' → elle yazılan fiyat; 'taban' o gün ürünlerin toplamıdır.
//                 oto açıksa ürünler zamlandıkça aynı oranda artar (5 ₺'ye yuvarlanır),
//                 kapalıysa toplam değişince "güncel değil" uyarısı verilir.
export function boyAyari(ay, olBoy) {
  const kayitli = ay?.fiyat?.[olBoy?.__boy] || null;
  if (kayitli) return { mod: kayitli.mod === 'manuel' ? 'manuel' : 'urun', urunler: (kayitli.urunler?.length ? kayitli.urunler : olBoy?.dukkan_urunler || []).map(Number), tutar: Number(kayitli.tutar) || 0, taban: Number(kayitli.taban) || 0, oto: !!kayitli.oto };
  const urunler = (olBoy?.dukkan_urunler || []).map(Number);
  const df = Number(olBoy?.dukkan_fiyat) || 0;
  if (df > 0) return { mod: 'manuel', urunler, tutar: df, taban: 0, oto: false };
  return { mod: 'urun', urunler, tutar: 0, taban: 0, oto: false };
}
export function urunToplami(ids, byId) {
  return Math.round(ids.reduce((t, id) => t + (Number(byId.get(String(id))?.fiyat) || 0), 0) * 100) / 100;
}
export function boyFiyati(cfg, byId) {
  const toplam = urunToplami(cfg.urunler, byId);
  if (cfg.mod === 'urun') return { fiyat: toplam, toplam, uyari: null };
  let fiyat = cfg.tutar;
  let uyari = null;
  if (cfg.taban > 0 && toplam > 0 && Math.abs(toplam - cfg.taban) >= 0.01) {
    const oneri = yuvarla5(cfg.tutar * (toplam / cfg.taban));
    if (cfg.oto) fiyat = oneri;
    else uyari = { taban: cfg.taban, toplam, oneri };
  }
  return { fiyat, toplam, uyari };
}

// ---- Sandviçte 2× malzeme: ekmek boyunun Hippos ürün listesinde aynı ürün kaç kez geçiyor ----
// Hap adları Online Sipariş reçetesinden ("Kaşar peynir"), ürünler kasa adıyla ("Kaşar") gelir; kelime kelime eşleştirilir.
const kelimeler = (s) => noktaTemizle(s).toLocaleLowerCase('tr-TR').split(/[^a-zçğıöşü0-9]+/i).filter(Boolean);
const kelimeEs = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
const icindeMi = (alt, ust) => alt.length > 0 && alt.every((w) => ust.some((u) => kelimeEs(w, u)));
function hapUrunPuani(hap, urunAd) {
  const h = kelimeler(hap);
  const u = kelimeler(urunAd);
  if (!h.length || !u.length) return 0;
  if (h.join(' ') === u.join(' ')) return 3;
  if (kelimeEs(h[0], u[0]) && icindeMi(u, h)) return 2;
  if (icindeMi(u, h) || icindeMi(h, u)) return 1;
  return 0;
}
export function hapTekrarlari(haplar, urunIdleri, byId) {
  const sayac = new Map();
  (urunIdleri || []).forEach((id) => sayac.set(String(id), (sayac.get(String(id)) || 0) + 1));
  const sonuc = {};
  (haplar || []).forEach((hap) => {
    let enIyi = null;
    let puan = 0;
    sayac.forEach((adet, id) => {
      const p = byId.get(id);
      if (!p) return;
      const ad = p.satisAdi || p.ad;
      const x = hapUrunPuani(hap, ad);
      if (x > puan || (x === puan && x > 0 && enIyi && ad.length > enIyi.ad.length)) { puan = x; enIyi = { ad, adet }; }
    });
    if (enIyi && enIyi.adet >= 2) sonuc[hap] = enIyi.adet;
  });
  return sonuc;
}
// Ürün listesinde birden fazla geçen Hippos ürünleri: [{ ad, adet }]
export function urunTekrarlari(urunIdleri, byId) {
  const sayac = new Map();
  (urunIdleri || []).forEach((id) => sayac.set(String(id), (sayac.get(String(id)) || 0) + 1));
  return [...sayac.entries()].filter(([, n]) => n >= 2).map(([id, adet]) => ({ ad: noktaTemizle(byId.get(id)?.satisAdi || byId.get(id)?.ad || id), adet }));
}

// Hazır sandviç kendin yap ekranında açılır: içindekiler seçili, altta diğer malzemeler görselleriyle (Hasret, 30 Aralık).
// Bal Kaymak, Ton Balıklı, Soya Soslu Tavuklu, Tiftik Tavuklu; Web Menü ayarında yapla: true/false ile değiştirilebilir.
const YAPLA_VARSAYILAN = new Set([8, 9, 10, 11]);
// Web Menü'den fotoğraf yüklenmemişse sitenin /kart/ klasöründeki görsel (Gemini, 30 Aralık)
const KART_VARSAYILAN = { 8: '/kart/bal-kaymak.webp?v=1', 9: '/kart/ton-balikli.webp?v=1', 10: '/kart/soya-soslu-tavuklu.webp?v=1', 11: '/kart/tiftik-tavuklu.webp?v=1' };
export function olSandvicleri(ol, products, ayarlar = {}) {
  if (!ol?.sandvicler) return [];
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const malz = new Map((ol.malzemeler || []).map((m) => [Number(m.id), m]));
  return ol.sandvicler.map((s) => {
    const key = `ol:${s.id}`;
    const ay = ayarlar[key] || {};
    if (ay.gizli) return null;
    const boylar = {};
    const boyUrunleri = {};
    ['normal', 'buyuk'].forEach((b) => {
      const olBoy = { ...(s[b] || {}), __boy: b };
      const cfg = boyAyari(ay, olBoy);
      const { fiyat } = boyFiyati(cfg, byId);
      if (fiyat > 0) boylar[b] = { fiyat };
      boyUrunleri[b] = cfg.urunler;
    });
    if (!Object.keys(boylar).length) return null;
    const kaynak = s.buyuk?.kalemler?.length ? s.buyuk : s.normal;
    const sorular = (kaynak?.kalemler || [])
      .map((k, index) => ({ k, index }))
      .filter(({ k }) => k.secimli && (k.secenekler || []).length)
      .map(({ k, index }) => ({
        index,
        soru: k.soru || 'Seçiminiz',
        secenekler: k.secenekler.map((id) => ({ id: Number(id), ad: malz.get(Number(id))?.ad || String(id) })),
      }));
    const varsayilanHaplar = (kaynak?.kalemler || [])
      .filter((k) => !k.secimli)
      .map((k) => malz.get(Number(k.malzeme_id)))
      .filter((m) => m && m.tur !== 'ambalaj' && m.tur !== 'ekmek')
      .map((m) => m.ad);
    const haplar = Array.isArray(ay.malzemeler) && ay.malzemeler.length ? ay.malzemeler : varsayilanHaplar;
    return {
      key,
      ad: ay.ad || s.ad,
      tip: 'sandvic',
      kat: 'sandvic',
      alt: 'hazir',
      fiyat: Math.min(...Object.values(boylar).map((x) => x.fiyat)),
      boylar,
      sorular,
      foto: ay.foto || KART_VARSAYILAN[Number(s.id)] || null,
      // Yeni hazır sandviçler (Bal Kaymak, Ton, tavuklular) diğerleri gibi adı görselin sol altında yazar
      adYeri: AD_YERLERI.includes(ay.adYeri) ? ay.adYeri : YAPLA_VARSAYILAN.has(Number(s.id)) ? 'yazi' : 'alt',
      // Ekmek boyuna göre içerik yazısı (Yemeksepeti'deki gibi küçük/büyük ayrı)
      icerik: ay.icerik || YS_SANDVIC[s.id]?.normal || '',
      icerikBuyuk: ay.icerikBuyuk || ay.icerik || YS_SANDVIC[s.id]?.buyuk || '',
      kisa: ay.kisa || '',
      malzemeler: haplar,
      // 2× malzemeler ekmek boyuna göre: { normal: { 'Kaşar peynir': 2 }, buyuk: {...} }
      haplarBoy: { normal: hapTekrarlari(haplar, boyUrunleri.normal, byId), buyuk: hapTekrarlari(haplar, boyUrunleri.buyuk, byId) },
      // İçindeki malzemelerin kasa ürünleri (ekmek hariç) — tükendi kontrolü için, menüde silinir
      __tkIdler: [...new Set([...(boyUrunleri.normal || []), ...(boyUrunleri.buyuk || [])])].filter((id) => !/ekmek/i.test(byId.get(String(id))?.ad || '')),
      iyiGider: Array.isArray(ay.iyiGider) ? ay.iyiGider : [],
      ...((ay.yapla ?? YAPLA_VARSAYILAN.has(Number(s.id))) ? { yapla: true } : {}),
    };
  }).filter(Boolean);
}

// Web Menü'de "zam sonrası güncellenmemiş" elle fiyatlar
export function guncelOlmayanlar(ol, products, ayarlar = {}) {
  if (!ol?.sandvicler) return [];
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const liste = [];
  ol.sandvicler.forEach((s) => {
    const ay = ayarlar[`ol:${s.id}`] || {};
    if (ay.gizli) return;
    ['normal', 'buyuk'].forEach((b) => {
      const cfg = boyAyari(ay, { ...(s[b] || {}), __boy: b });
      const { uyari } = boyFiyati(cfg, byId);
      if (uyari) liste.push({ key: `ol:${s.id}`, ad: ay.ad || s.ad, boy: b, ...uyari });
    });
  });
  return liste;
}

// ---- Boy çiftleri: Salatalar'da "Küçük X" + "Büyük X" sitede tek satır (Küçük boy / Büyük boy) ----
// Ad, satış adından (yoksa asıl addan) okunur. Dönen harita: her iki ürünün id'si → { ad, kucuk, buyuk, ana }
export function boyCiftleri(products) {
  const gruplar = new Map();
  products.forEach((p) => {
    if (!aktif(p) || p.kategori !== 'SALATALAR') return;
    const m = noktaTemizle(p.satisAdi || p.ad).match(/^(küçük|büyük)\s+(.+)$/iu);
    if (!m) return;
    const boy = m[1].toLocaleLowerCase('tr-TR').startsWith('k') ? 'kucuk' : 'buyuk';
    const taban = m[2].toLocaleLowerCase('tr-TR');
    const g = gruplar.get(taban) || { ad: m[2] };
    g[boy] = p;
    gruplar.set(taban, g);
  });
  const esler = new Map();
  gruplar.forEach((g) => {
    if (!g.kucuk || !g.buyuk) return;
    const c = { ...g, ana: g.buyuk };
    esler.set(String(g.kucuk.id), c);
    esler.set(String(g.buyuk.id), c);
  });
  return esler;
}

// ---- Seçenek şablonları (Web Menü › Seçenek Şablonları; anahtar 'secenekler') ----
// { sablonlar: [{ id, ad, zorunlu, min, max (0 = sınırsız), tekrar, secenekler: [{ id, urunId?, ad, fiyat, foto }] }] }
export function secenekGruplari(ids, ayarlar, byId) {
  if (!Array.isArray(ids) || !ids.length) return [];
  const sablonlar = ayarlar.secenekler?.sablonlar || [];
  return ids
    .map((id) => sablonlar.find((x) => x.id === id))
    .filter(Boolean)
    .map((s) => {
      const secenekler = (s.secenekler || []).map((o) => {
        const p = o.urunId != null ? byId.get(String(o.urunId)) : null;
        if (o.urunId != null && (!p || !aktif(p))) return null;
        return {
          id: o.id,
          ad: o.ad || noktaTemizle(p?.satisAdi || p?.ad || ''),
          fiyat: p ? Number(p.fiyat) || 0 : Number(o.fiyat) || 0,
          foto: o.foto || null,
          urunId: p ? p.id : null,
        };
      }).filter(Boolean);
      const max = Math.max(0, Number(s.max) || 0);
      let min = Math.max(0, Number(s.min) || 0);
      if (s.zorunlu) min = Math.max(1, min);
      return { id: s.id, ad: s.ad || 'Seçenekler', min, max: max && max < min ? min : max, tekrar: !!s.tekrar, secenekler };
    })
    .filter((g) => g.secenekler.length);
}

// ---- Sitede ürün adının yeri: görselin altında / görselin sol altında (gölgeli) / görselin sol altında (etiketli) ----
export const AD_YERLERI = ['alt', 'yazi', 'golge', 'etiket'];
export const AD_YERI_ADLARI = {
  alt: ['Görselin altında', 'Ad, fotoğrafın altında ayrı satırda durur (eski görünüm).'],
  yazi: ['Görselde, sade yazı', 'Ad, fotoğrafın sol altında kutusuz, Perpa kırmızısıyla yazılır. Beyaz zeminli fotoğraflarda en iyisi.'],
  golge: ['Görselde, gölgeli', 'Ad, fotoğrafın sol altında beyaz yazıyla; altında hafif koyu geçiş olur.'],
  etiket: ['Görselde, etiketli', 'Ad, fotoğrafın sol altında krem renkli küçük bir kutunun içinde durur.'],
};

// ---- Sandviç sayfasındaki 4 ekmek kartı (Online sandviçler) ----
// Kasaya giren ekmek: Kendi Sandviçini Yap'taki beyaz / kepekli ekmek ürünü (boya göre)
export const EKMEK_KARTLARI = [
  { kod: 'buyuk-beyaz', boy: 'buyuk', tur: 'beyaz', ad: 'Büyük Beyaz Baget Ekmeği', kisa: 'Büyük Beyaz' },
  { kod: 'buyuk-kepek', boy: 'buyuk', tur: 'kepek', ad: 'Domatesli Fesleğenli Tam Tahıllı Baget Ekmeği', kisa: 'Büyük Tam Tahıllı' },
  { kod: 'normal-beyaz', boy: 'normal', tur: 'beyaz', ad: 'Küçük Beyaz Baget Ekmeği', kisa: 'Küçük Beyaz' },
  { kod: 'normal-kepek', boy: 'normal', tur: 'kepek', ad: 'Küçük Kepek Baget Ekmeği', kisa: 'Küçük Kepek' },
];
const ekmekTuru = (e) => (/kepek|tah[ıi]l/i.test(`${e?.key || ''} ${e?.ad || ''}`) ? 'kepek' : 'beyaz');
// stokOf(id): ekmek ürününün hızlı stoku (sitede "Son N adet"; ekmeği kullanan bütün sandviçler birlikte sayılır)
export function ekmekKartlariOlustur(byo, ayarlar = {}, stokOf = null) {
  const ay = ayarlar.ekmekKartlari || {};
  const tk = ayarlar.tukendi || {};
  const sure = ayarlar.tukendiSure || {};
  return EKMEK_KARTLARI.map((k) => {
    const e = (byo?.ekmekler || []).find((x) => ekmekTuru(x) === k.tur && x.id?.[k.boy] != null);
    const a = ay[k.kod] || {};
    if (a.gizli) return null;
    // Kasada ekmek düğmesine basılı tutunca tükendi; süre verildiyse sitede geri sayım
    const id = e?.id?.[k.boy] != null ? String(e.id[k.boy]) : null;
    const tkBilgi = id && tk[id] ? { tukendi: tk[id], ...(sure[id] ? { tukendiBitis: sure[id] } : {}) } : {};
    const kalan = id && stokOf ? stokOf(id) : undefined;
    return { kod: k.kod, boy: k.boy, ekmekKey: e?.key || null, ad: a.ad || k.ad, kisa: a.kisa || k.kisa, foto: a.foto || null, ...tkBilgi, ...(Number.isFinite(kalan) ? { stok: { tam: kalan } } : {}) };
  }).filter(Boolean);
}

export function webMenuOlustur(products, ayarlar = {}, ol = null, stok = {}) {
  const urunler = [];
  const esler = boyCiftleri(products);
  const byIdTum = new Map(products.map((p) => [String(p.id), p]));
  const katListesi = siraliKategoriler(ayarlar);
  const tkHarita = ayarlar.tukendi || {};
  const tkTarih = (...ids) => ids.filter((i) => i != null).map((i) => tkHarita[String(i)]).filter(Boolean).sort().pop() || null;
  const tkSure = ayarlar.tukendiSure || {};
  const tkBitis = (...ids) => ids.filter((i) => i != null).map((i) => tkSure[String(i)]).filter(Boolean).sort().pop() || undefined;
  // Az porsiyon ürünü (ana ürünün id'sine göre)
  const azlar = new Map(products.filter((x) => x.isAzVariant && x.parentId != null).map((x) => [String(x.parentId), x]));
  const kalanOf = (x) => { const v = x ? stok?.[stokAnahtari(x, products)] : undefined; return Number.isFinite(v) ? v : undefined; };
  const salataAy = salataAyari(ayarlar);
  const stokObj = (o) => { const r = {}; Object.entries(o).forEach(([k, v]) => { if (v !== undefined) r[k] = v; }); return Object.keys(r).length ? r : undefined; };
  const adliTatli = adliTatliVar(products);
  products.forEach((p) => {
    if (!aktif(p)) return;
    if (adliTatli && genelTatliMi(p)) return;
    const es = esler.get(String(p.id));
    if (es && es.ana.id !== p.id) return; // küçük boy, büyüğün satırında gösterilir
    const key = `p:${p.id}`;
    const ay = ayarlar[key] || {};
    if (ay.gizli) return;
    const yer = gecerliYer(ay.kat ? [ay.kat, ay.alt || null] : varsayilanYer(p), katListesi);
    if (!yer) return;
    const [kat, alt] = yer;
    // Kategori "Hippos'tan otomatik al" kapalıysa sadece elle eklenen (kategorisi seçilmiş) ürünler girer
    if (!ay.kat && ayarlar[`kat:${kat}`]?.otomatik === false) return;
    // Platform içecekleri açıkken Hippos'un soğuk içecekleri ayrıca listelenmez (elle eklenenler hariç)
    if (!ay.kat && ol?.icecekler?.length && kat === 'icecek' && alt === 'soguk' && ayarlar['kat:icecek']?.olIcecek !== false) return;
    const fiyat = Number(es ? es.kucuk.fiyat : p.fiyat) || 0;
    if (fiyat <= 0) return;
    const az = !es && p.azPorsiyon && p.azFiyat ? azlar.get(String(p.id)) : null;
    const st = stokObj(es ? { kucuk: kalanOf(es.kucuk), buyuk: kalanOf(es.buyuk) } : { tam: kalanOf(p), az: az ? kalanOf(az) : undefined });
    urunler.push({
      key,
      // Kasadaki adın sonundaki "ADET" sitede yazmaz; o ürün adetle satılır sayılır (Site Ayarları'ndan değiştirilebilir)
      ad: ay.ad || (es ? es.ad : noktaTemizle(p.satisAdi || p.ad).replace(/\s+ADET$/i, '')),
      adet: urunAdetMi(ayarlar, p),
      fiyat,
      ...(es ? { porsiyonlar: [
        { key: 'kucuk', ad: 'Küçük boy', fiyat: Number(es.kucuk.fiyat) || 0 },
        { key: 'buyuk', ad: 'Büyük boy', fiyat: Number(es.buyuk.fiyat) || 0 },
      ].filter((x) => x.fiyat > 0) } : {}),
      secenekler: secenekGruplari(ay.secenekler, ayarlar, byIdTum),
      azFiyat: p.azPorsiyon && p.azFiyat ? Number(p.azFiyat) : null,
      kat,
      alt,
      tip: YEMEK_KATLARI.has(kat) ? 'yemek' : 'urun',
      // Hazır salatalar: Salata Ayarları'ndaki fotoğraf, yoksa sitedeki kase fotoğrafı
      foto: ay.foto || (kat === 'salata' ? salataAy.hazirFoto[key] || hazirSalataVarsayilanFoto(p.ad) : null) || null,
      adYeri: AD_YERLERI.includes(ay.adYeri) ? ay.adYeri : 'alt',
      icerik: ay.icerik || '',
      kisa: ay.kisa || '',
      malzemeler: Array.isArray(ay.malzemeler) ? ay.malzemeler : [],
      iyiGider: Array.isArray(ay.iyiGider) ? ay.iyiGider : [],
      sira: Number((es ? es.kucuk : p).menuSirasi) || 0,
      gm: p.kategori === 'YEMEKLER' && p.gununMenusuSira != null ? Number(p.gununMenusuSira) : null,
      // Az porsiyonu olan yemek: az tükenince hepsi tükendi; tam tükenince sadece tam kapanır (az satılır)
      tukendi: az ? tkTarih(az.id) : tkTarih(p.id, es?.kucuk?.id),
      tukendiBitis: az ? tkBitis(az.id) : tkBitis(p.id, es?.kucuk?.id),
      ...(az && tkTarih(p.id) ? { tamTukendi: tkTarih(p.id) } : {}),
      ...(st ? { stok: st } : {}),
    });
  });
  if (ol && ayarlar['kat:icecek']?.olIcecek !== false) {
    olIcecekleri(ol, products, ayarlar).forEach((d) => {
      if (d.ay.gizli || !d.p || !(Number(d.p.fiyat) > 0)) return;
      urunler.push({
        key: d.key, ad: d.ad, fiyat: Number(d.p.fiyat), azFiyat: null, kat: 'icecek', alt: 'soguk', tip: 'urun',
        foto: d.ay.foto || null, adYeri: AD_YERLERI.includes(d.ay.adYeri) ? d.ay.adYeri : 'alt', icerik: d.ay.icerik || YS_ICECEK[d.x.id] || '', kisa: d.ay.kisa || d.ay.icerik || YS_ICECEK[d.x.id] || '', malzemeler: [], iyiGider: d.ay.iyiGider || [], sira: d.sira, tukendi: tkTarih(d.p.id),
        ...(kalanOf(d.p) !== undefined ? { stok: { tam: kalanOf(d.p) } } : {}),
      });
    });
  }
  if (ol && ayarlar['kat:sandvic']?.olSandvic !== false) {
    olSandvicleri(ol, products, ayarlar).forEach((u, i) => {
      const { __tkIdler, ...rest } = u;
      // İçindeki bir malzeme tükendiyse hazır sandviç de tükendi
      const t = tkTarih(...(__tkIdler || []));
      urunler.push({ ...rest, ...(t ? { tukendi: t } : {}), sira: -1000 + i });
    });
  }
  // Web Menü'de sürükleyerek verilen sıra; sıralanmamışlar Hippos menü sırasıyla sona
  const sr = ayarlar.siralama || {};
  const rank = (u) => {
    const l = sr.urunler?.[`${u.kat}/${u.alt || '_'}`] || (u.kat === 'sahanda' ? sr.urunler?.[`kahvalti/${u.alt}`] : null) || [];
    const i = l.indexOf(u.key);
    const ince = i >= 0 ? i : 10000 + u.sira;
    // Sıcak yemekler: önce Günün Menüsü sırası (görselle aynı), aynı numaralılar Web Menü'de sürüklenen sırayla
    if (u.kat === 'sicak') return (u.gm ?? 999) * 1e6 + ince;
    return ince;
  };
  urunler.forEach((u) => { u.sira = rank(u); });
  urunler.sort((a, b) => a.sira - b.sira);
  urunler.forEach((u) => { delete u.sira; delete u.gm; });

  const byo = byoOlustur(products, ayarlar);
  const tabak = tabakOlustur(products, ayarlar);
  // Kahvaltı malzemelerine (yumurta vb.) hızlı stok: sitede "Son N" ve sınır (Kendi Salatanı Yap'ta da kullanılır)
  tabak.malzemeler.forEach((m) => { const k = kalanOf(byIdTum.get(String(m.id))); if (k !== undefined) m.stok = { tam: k }; });
  malzemeFotoPaylas(byo.malzemeler, tabak.malzemeler);
  urunler.forEach((u) => { const y = gecerliYer([u.kat, u.alt], katListesi); if (y) u.alt = y[1]; });
  const kategoriler = katListesi.map((k) => {
    const altlar = k.altlar
      .filter(([a]) => (a === 'yap' ? (k.key === 'kahvalti' ? tabak.malzemeler.length > 0 : byo.ekmekler.length > 0) : urunler.some((u) => u.kat === k.key && u.alt === a)))
      .map(([key, ad]) => ({ key, ad }));
    const ka = ayarlar[`kat:${k.key}`] || {};
    return { key: k.key, ad: k.ad, altlar, foto: ka.foto || null, altBaslik: ka.altBaslik || KAT_ALT_BASLIK[k.key] || '' };
  }).filter((k) => k.altlar.some((a) => a.key === 'yap') || urunler.some((u) => u.kat === k.key));

  // Alt kategorisi olmayan kategorilerde ürünün alt'ı boş kalır
  urunler.forEach((u) => {
    const k = kategoriler.find((x) => x.key === u.kat);
    if (k && k.altlar.length === 0) u.alt = null;
  });
  (tabak?.malzemeler || []).forEach((m) => { const t = tkTarih(String(m.key).replace(/^t:/, '')); if (t) m.tukendi = t; });
  // Kendi Sandviçini Yap malzemeleri: Büyük ya da Küçük taraftaki ürün tükendiyse malzeme tükendi
  (byo?.malzemeler || []).forEach((m) => { const t = tkTarih(...Object.values(m.id || {})); if (t) m.tukendi = t; });
  // Kendi Salatanı Yap listesi: fiyat, tükendi ve hızlı stok bağlı Hippos ürününden
  const salataUrun = (x) => {
    const p = x.urunId != null ? byIdTum.get(String(x.urunId)) : null;
    const pb = x.urunIdBuyuk != null ? byIdTum.get(String(x.urunIdBuyuk)) : null;
    const k = kalanOf(p);
    const kb = pb ? kalanOf(pb) : undefined;
    return {
      ...(p ? { urunId: p.id, fiyat: Number(p.fiyat) || 0 } : {}),
      ...(pb ? { urunIdBuyuk: pb.id, fiyatBuyuk: Number(pb.fiyat) || 0 } : {}),
      ...(tkTarih(p?.id, pb?.id) ? { tukendi: tkTarih(p?.id, pb?.id), tukendiBitis: tkBitis(p?.id, pb?.id) } : {}),
      ...(k !== undefined ? { stok: k } : {}),
      ...(kb !== undefined ? { stokBuyuk: kb } : {}),
      urunFoto: (p && ayarlar[`p:${p.id}`]?.foto) || null,
    };
  };
  const salata = {
    ucretsiz: salataAy.ucretsiz.filter((x) => !x.gizli).map(({ gizli, ...x }) => x),
    ucretli: salataAy.ucretli.filter((x) => !x.gizli).map(({ gizli, urunId, urunIdBuyuk, ...x }) => ({ ...x, ...salataUrun({ urunId, urunIdBuyuk }) })),
    soslar: salataAy.soslar.filter((x) => !x.gizli).map(({ gizli, urunId, ...x }) => ({ ...x, ...(urunId != null ? { ucretli: true, ...salataUrun({ urunId }) } : {}) })),
    // Bugünkü sıcak yemeklerden salatada gösterilecekler (tikli olanlar, tiklenmemişse varsayılan kural)
    menuden: urunler.filter((u) => u.kat === 'sicak').map((u) => {
      const k0 = salataAy.menuden[String(u.key).replace(/^p:/, '')] || {};
      const v = menudenVarsayilan(u.ad, u.alt, u.azFiyat);
      const goster = k0.goster ?? v.goster;
      if (!goster) return null;
      const adetli = k0.adetli ?? v.adetli;
      const k = eskiYigin({ ...k0, adetli }) ? { ...k0, kenar: null, kenarBoy: null } : k0;
      const g = (a) => k[a] || v[a];
      return { urunKey: u.key, adetli, ...(g('secim') ? { secim: g('secim') } : {}), ...(g('kat') ? { kat: g('kat') } : {}), ...(g('kenar') ? { kenar: g('kenar'), kenarBoy: k.kenar ? (k.kenarBoy || v.kenarBoy || (adetli ? 34 : 46)) : v.kenarBoy } : {}) };
    }).filter(Boolean),
  };
  return { surum: MENU_SURUMU, kategoriler, urunler, byo, ekmekKartlari: ekmekKartlariOlustur(byo, ayarlar, (id) => kalanOf(byIdTum.get(String(id)))), tabak, site: { ...siteAyari(ayarlar), balik: balikYayini(ayarlar, products), grup: grupAyari(ayarlar) }, mutfakTarihi: ayarlar.mutfak?.tarih || null, yapKartlari: yapKartlari(ayarlar), salata };
}

// ---- Onaylanan web siparişini kasa kalemlerine çevirir (fiyatlar kasadaki güncel fiyattan) ----
function kasaKalemi(p) {
  return {
    id: yeniKalemId(),
    pid: p.id, // hızlı stok düşümü için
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
// Fişte yazan ad = sitedeki ad (sadece sandviç ve kahvaltı ürünleri; kasadaki ad ve raporlar değişmez).
// Ekmek kartının uzun adı tek satıra sığsın diye kısalır: "Domatesli Fesleğenli Tam Tahıllı Baget Ekmeği" → "Domatesli Fesleğenli Ekmek"
export const fisEkmekAdi = (ad) => noktaTemizle(String(ad || '').replace(/tam tahıllı/giu, ' ').replace(/baget\s+ekme(ği|k)/giu, 'Ekmek'));
function siteAdiBulucu(menu) {
  const adlar = new Map();
  (menu?.urunler || []).forEach((u) => { if (String(u.key).startsWith('p:')) adlar.set(String(u.key).slice(2), u.ad); });
  (menu?.tabak?.malzemeler || []).forEach((m) => adlar.set(String(m.id), m.ad));
  (menu?.byo?.malzemeler || []).forEach((m) => Object.values(m.id || {}).forEach((id) => adlar.set(String(id), m.ad)));
  (menu?.byo?.ekmekler || []).forEach((e) => Object.entries(e.id || {}).forEach(([boy, id]) => {
    const kart = (menu.ekmekKartlari || []).find((x) => x.ekmekKey === e.key && x.boy === boy)
      || EKMEK_KARTLARI.find((x) => x.tur === ekmekTuru(e) && x.boy === boy);
    adlar.set(String(id), fisEkmekAdi(kart?.ad || e.ad));
  }));
  return (i) => {
    if (i.note || i.fisAdi || !(/SANDV/.test(i.kategori || '') || i.kategori === 'KAHVALTI' || i.kategori === 'SICAK YUMURTA')) return null;
    return adlar.get(String(i.pid)) || (i.satisAdi ? noktaTemizle(i.satisAdi) : null);
  };
}
const notKalemi = (metin) => ({ id: yeniKalemId(), ad: metin, fiyat: 0, selected: false, note: true });

export function siparisiKalemlereCevir(siparis, products, menu, ctx = {}) {
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const items = [];
  const eksikler = [];
  // Fiş için: her kasa kalemine hangi web kalemine (s: sıra), hangi adede (n) ait olduğu ve başlığı yazılır.
  // k: müşteri sepette grupladıysa bu adet kimin ("1. Kişi (Ayşe)", "Ortaya", "Tek kişilik").
  // Böylece fişte sandviçler ayrı kutuda, yemekler müşterinin girdiği sırayla, notlar ait olduğu ürünün yanında basılır.
  // c: ürünün sitedeki kategorisi (sicak, salata, kahvalti…); fişteki tezgah bölümü buna göre seçilir.
  let isaretli = 0;
  const siteAdi = siteAdiBulucu(menu);
  // Sandviç malzemesinin fişte yazan porsiyonu (i.prs); kasa hesabına girmez
  const prs = porsiyonBulucu(ctx.ol);
  const prsli = (kalem, p) => (p ? { ...kalem, prs: p } : kalem);
  const siteKat = (k) => {
    const key = String(k.key || '');
    if (key.startsWith('p:oli:') || key.startsWith('oli:')) return 'icecek';
    const id = key.replace(/^p:/, '');
    const p = byId.get(id);
    return ctx.ayarlar?.[`p:${id}`]?.kat || (p && varsayilanYer(p)?.[0]) || null;
  };
  const etiketle = (k, s, n) => {
    // Kendi Salatanı Yap: fişte sandviçler gibi kendi başlıklı kutusunda basılır
    const t = k.tip === 'sandvic' || k.tip === 'byo' || k.tip === 'tabak' ? k.tip : k.salata ? 'salata' : 'urun';
    // Ekmek kutunun ilk satırında kendi adıyla yazıyorsa başlıkta tekrarlanmaz
    const ekmekSatiri = items.slice(isaretli).some((i) => !i.note && /ekmek/i.test(i.ad));
    const ekmek = !ekmekSatiri && k.ekmek?.ad && !String(k.ad || '').includes(k.ekmek.ad) ? ` · ${k.ekmek.ad}` : '';
    // Hazır sandviç: "Şaşkın Bakkal (Büyük Beyaz)" → "Şaşkın Bakkal (Büyük)"
    const kAd = t === 'sandvic' && ekmekSatiri && k.ekmek?.ad ? String(k.ad || '').replace(`(${k.ekmek.ad})`, k.boy === 'normal' ? '(Küçük)' : '(Büyük)') : k.ad;
    const b = t === 'tabak' ? (k.ad || 'Kendi Tabağın') : `${kAd || (t === 'byo' ? 'Kendi Sandviçin' : '')}${t === 'urun' ? '' : ekmek}`;
    const kisi = kimeOf(k, n);
    const c = t === 'urun' ? siteKat(k) : null;
    for (; isaretli < items.length; isaretli++) {
      const i = items[isaretli];
      i.web = { s, n, t, b, ...(c ? { c } : {}), ...(kisi ? { k: kisi } : {}) };
      const ad = siteAdi(i);
      if (ad) i.fisAdi = ad;
    }
  };
  (siparis.kalemler || []).forEach((k, sira) => { donustur(k, sira); etiketle(k, sira, 0); });
  return { items, eksikler };

  function donustur(k, sira) {
    const adet = Math.max(1, Math.min(50, Number(k.adet) || 1));
    if (k.tip === 'sandvic') {
      // Online Sipariş sandviçi: dükkanda tuşlar gibi ürün ürün girer
      const boy = k.boy === 'normal' ? 'normal' : 'buyuk';
      const sid = String(k.key || '').replace(/^ol:/, '');
      const s = (ctx.ol?.sandvicler || []).find((x) => String(x.id) === sid);
      if (!s) {
        eksikler.push(k.ad || k.key);
        items.push(notKalemi(`⚠ Bulunamadı: ${adet}× ${k.ad || k.key}`));
        return;
      }
      const ay = ctx.ayarlar?.[`ol:${sid}`] || {};
      const cfg = boyAyari(ay, { ...(s[boy] || {}), __boy: boy });
      const { fiyat } = boyFiyati(cfg, byId);
      // Müşterinin seçtiği ekmek (beyaz / kepekli): listedeki ekmek ürünü seçilen ekmekle değiştirilir
      const ekmekler = menu?.byo?.ekmekler || [];
      const secilenEkmek = k.ekmek?.key ? ekmekler.find((x) => x.key === k.ekmek.key) : null;
      const secilenId = secilenEkmek?.id?.[boy];
      const ekmekIdleri = new Set(ekmekler.map((x) => String(x.id?.[boy])).filter((x) => x !== 'undefined'));
      const urunler = cfg.urunler
        .map((id) => (secilenId != null && ekmekIdleri.has(String(id)) ? secilenId : id))
        .map((id) => byId.get(String(id))).filter(Boolean);
      const sandvicAdi = `${ay.ad || s.ad} (${k.ekmek?.ad || (boy === 'buyuk' ? 'Büyük' : 'Küçük')})`;
      for (let n = 0; n < adet; n++) {
        if (urunler.length) {
          const porsiyonlar = prs.recete(s, boy, urunler);
          const parca = urunler.map((u, j) => prsli(kasaKalemi(u), porsiyonlar[j]));
          // Elle fiyatta toplam ürünlerden farklı olabilir: fark ürünlere oranla dağıtılır, toplam = sitedeki fiyat
          const toplam = parca.reduce((t, i) => t + (Number(i.fiyat) || 0), 0);
          if (fiyat > 0 && toplam > 0 && Math.abs(toplam - fiyat) >= 0.01) {
            let kalan = fiyat;
            parca.forEach((i, j) => {
              if (j === parca.length - 1) i.fiyat = Math.round(kalan * 100) / 100;
              else { i.fiyat = Math.round((i.fiyat * fiyat / toplam) * 100) / 100; kalan -= i.fiyat; }
            });
          }
          items.push(...parca);
          // Listede ekmek ürünü yoksa seçilen ekmek mutfak için not olarak yazılır
          if (k.ekmek?.ad && !cfg.urunler.some((id) => ekmekIdleri.has(String(id)))) items.push(notKalemi(`Ekmek: ${k.ekmek.ad}`));
        } else {
          items.push({ id: yeniKalemId(), ad: sandvicAdi, fiyat, kategori: 'SOĞUK SANDVİÇ', altKategori: 'Web Sandviç', selected: false, note: false });
        }
        (k.ekstralar || []).forEach((e) => {
          const m = (menu?.byo?.malzemeler || []).find((x) => x.key === e.key);
          const u = m && byId.get(String(m.id?.[boy]));
          for (let i = 0; i < Math.max(1, Math.min(5, Number(e.adet) || 1)); i++) {
            if (u) items.push(prsli(kasaKalemi(u), prs.tek(u, boy)));
            else if (n === 0 && i === 0) eksikler.push(`Ekstra ${e.ad || e.key}`);
          }
        });
        (k.secimler || []).forEach((x) => {
          // Müşterinin seçtiği malzeme (Perpa Karışık'ın ezmesi) fiyata dahildir: kasaya 0 ₺'lik kendi ürünüyle düşer,
          // fişte diğer sürmeliler gibi ekmeğin altında miktarıyla yazar. Ürünü bulunamazsa not olarak kalır.
          const tur = urunler.length ? turBul(x.ad)?.[0] : null;
          const m = tur && (menu?.byo?.malzemeler || []).find((y) => turBul(y.ad)?.[0] === tur);
          const u = m && byId.get(String(m.id?.[boy]));
          if (u) items.push(prsli({ ...kasaKalemi(u), fiyat: 0 }, prs.tek(u, boy)));
          else items.push(notKalemi(`${x.soru}: ${x.ad}`));
        });
        if (k.not) items.push(notKalemi(`Not: ${k.not}`));
        etiketle(k, sira, n);
      }
      return;
    }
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
        etiketle(k, sira, n);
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
            if (u) items.push(prsli(kasaKalemi(u), prs.tek(u, boy)));
            else if (n === 0 && i === 0) eksikler.push(m.ad || m.key);
          }
        });
        if (k.not) items.push(notKalemi(`Not: ${k.not}`));
        etiketle(k, sira, n);
      }
      return;
    }
    let id = String(k.key || '').replace(/^p:/, '');
    if (id.startsWith('oli:')) {
      const d = olIcecekleri(ctx.ol, products, ctx.ayarlar || {}).find((x) => x.key === id);
      id = d?.urunId != null ? String(d.urunId) : '';
    }
    const ana = byId.get(id);
    let urun = ana;
    if (ana && k.porsiyon === 'az') urun = products.find((p) => String(p.parentId) === id && p.isAzVariant) || null;
    if (ana && (k.porsiyon === 'kucuk' || k.porsiyon === 'buyuk')) {
      const es = boyCiftleri(products).get(id);
      urun = es ? es[k.porsiyon] : (k.porsiyon === 'buyuk' ? ana : null);
    }
    if (!urun) {
      eksikler.push(k.ad || k.key);
      items.push(notKalemi(`⚠ Bulunamadı: ${adet}× ${k.ad || k.key}`));
      return;
    }
    for (let n = 0; n < adet; n++) {
      items.push(kasaKalemi(urun));
      // Seçenek şablonlarından seçilenler: Hippos ürünü olanlar ayrı satır, ücretsizler not olarak
      (k.ekler || []).forEach((e) => {
        const ea = Math.max(1, Math.min(10, Number(e.adet) || 1));
        let u = e.urunId != null ? byId.get(String(e.urunId)) : null;
        // Kendi Salatanı Yap: menüden eklenen yemek az porsiyonuyla satılır (ana ürünün az varyantı)
        if (u && e.porsiyon === 'az') u = products.find((p) => String(p.parentId) === String(u.id) && p.isAzVariant) || null;
        // Salatada fişte kasa adı yerine müşterinin seçtiği ad yazılır ("10- Beyaz Peyn. B(3 Dlm)" → "Beyaz Peynir")
        if (u) for (let i = 0; i < ea; i++) items.push(k.salata && e.ad ? { ...kasaKalemi(u), fisAdi: e.ad } : kasaKalemi(u));
        else if (e.urunId != null) { if (n === 0) eksikler.push(e.ad || 'seçenek'); }
        else items.push(notKalemi(`${e.grup ? `${e.grup}: ` : ''}${e.ad}${ea > 1 ? ` ×${ea}` : ''}`));
      });
      // Gruplu siparişte her adet kendi kişisine yazılır; ürün notu her kişide bir kez görünür
      if (kimeOf(k, n)) {
        let sonu = true;
        for (let j = n + 1; j < adet; j++) if (kimeOf(k, j) === kimeOf(k, n)) sonu = false;
        if (k.not && sonu) items.push(notKalemi(`Not: ${k.not}`));
        etiketle(k, sira, n);
      }
    }
    if (k.not && !kimeOf(k, 0)) items.push(notKalemi(`Not: ${k.not}`));
  }
}

// ---- Siparişini grupla (müşteri sepette hangi ürünün kime ait olduğunu seçer) ----
// kalem.kime = adet sayısı kadar etiket. Sorulmamış / eski siparişlerde yoktur.
export const TEK_KISILIK = 'Tek kişilik';
export const kimeOf = (k, n) => (Array.isArray(k?.kime) && k.kime.length ? String(k.kime[n] ?? k.kime[0] ?? '').slice(0, 40) : '');
const kisiSira = (e) => parseInt(e, 10) || 999; // "Ortaya" en sonda
export const kisiSirala = (adlar) => [...adlar].sort((a, b) => kisiSira(a) - kisiSira(b));
// Web kalemlerini kişi kişi ayırır: [{ ad, kalemler }]; gruplama yoksa tek grup (ad boş)
export function kisiGruplari(kalemler) {
  const m = new Map();
  (kalemler || []).forEach((k) => {
    const adet = Math.max(1, Math.min(50, Number(k.adet) || 1));
    const say = new Map();
    if (!kimeOf(k, 0)) say.set('', Number(k.adet) || 1);
    else for (let n = 0; n < adet; n++) say.set(kimeOf(k, n), (say.get(kimeOf(k, n)) || 0) + 1);
    say.forEach((a, e) => { if (!m.has(e)) m.set(e, []); m.get(e).push({ ...k, adet: a }); });
  });
  return kisiSirala(m.keys()).map((ad) => ({ ad, kalemler: m.get(ad) }));
}

// Paketçi: kasa kalemlerinden kişi başı tutarlar [{ ad, tutar }]; gruplanmamış / tek kişilik siparişte null
export function kisiTutarlari(items) {
  const m = new Map();
  let ek = 0;
  (items || []).forEach((i) => {
    const t = i.note ? 0 : Number(i.fiyat) || 0;
    const k = i.web?.k;
    if (k) m.set(k, (m.get(k) || 0) + t);
    else ek += t;
  });
  if (!m.size || [...m.keys()].every((k) => k === TEK_KISILIK)) return null;
  const l = kisiSirala(m.keys()).map((ad) => ({ ad, tutar: m.get(ad) }));
  if (ek) l.push({ ad: 'Kasada eklenen', tutar: ek });
  return l;
}

export function siparisNotu(s) {
  const m = s.musteri || {};
  return [`WEB #${s.kod}`, m.ad, kisaAdres(m), m.telefon, odemeAdi(s.odeme), s.not_metni].filter(Boolean).join(' · ');
}

// Adres formatımız: "A5 497" = A Blok, 5. kat, No 497
// Perpa dışı adres: "PERPA DIŞI: Tabela adı, açık adres" (ayırıcı · ve | adreste kullanılmaz)
export const DIS_ON = 'PERPA DIŞI: ';
const disMi = (x) => String(x || '').startsWith(DIS_ON);
const adresParca = (s) => String(s || '').replace(/[·|\s]+/g, ' ').trim();
export const kisaAdres = (m) => (m?.dis ? `${DIS_ON}${[adresParca(m.tabela), adresParca(m.adres)].filter(Boolean).join(', ')}` : `${m?.blok || ''}${m?.kat ?? ''} ${m?.daire || ''}`.trim());
// Eski uzun adres yazımını ("A Blok 5. Kat No 497") kısa formata çevirir
export const adresKisalt = (metin) => String(metin || '').replace(/\b([AB]) Blok,? (\d{1,2})\. Kat,? No ?(\S*)/g, (_, b, k, d) => `${b}${k} ${d}`.trim());
// Numaranın son 10 hanesi: 0532…, +90 532…, 532… aynı kişi sayılır
export const telAnahtar = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
export const telGoster = (t) => { const k = telAnahtar(t); return k ? `0${k.slice(0, 3)} ${k.slice(3, 6)} ${k.slice(6, 8)} ${k.slice(8)}` : String(t || ''); };
// Müşteri adı: her kelimenin ilk harfi büyük, gerisi küçük (Türkçe i/İ, ı/I doğru)
export const adDuzelt = (ad) => String(ad || '').trim().split(/\s+/).filter(Boolean).map((k) => k.charAt(0).toLocaleUpperCase('tr-TR') + k.slice(1).toLocaleLowerCase('tr-TR')).join(' ');
// Paket notundan ("WEB #.. · ad · adres · telefon · ödeme · not") müşteri bilgisi
export function webMusteriBilgisi(not) {
  const p = String(not || '').split(' · ').map((x) => x.trim());
  if (!/^WEB #/.test(p[0] || '')) return null;
  const odemeler = Object.values(ODEME_AD);
  const telMi = (x) => /^[\d\s()+-]{10,}$/.test(x) && telAnahtar(x).length === 10;
  const adresMi = (x) => /^[AB]\d{1,2}( \S+)?$/.test(adresKisalt(x));
  const sonu = p.findIndex((x, i) => i > 0 && odemeler.includes(x));
  const bas = sonu >= 0 ? p.slice(1, sonu) : p.slice(1);
  const tel = bas.find(telMi) || '';
  const dis = bas.find(disMi) || '';
  const adres = dis || bas.find(adresMi) || '';
  const ad = bas.find((x) => x !== tel && x !== adres) || '';
  return { kod: p[0].replace(/^WEB #/, ''), ad: adDuzelt(ad), adres: dis ? dis.slice(DIS_ON.length) : adres ? adresKisalt(adres) : '', telefon: tel, odeme: sonu >= 0 ? p[sonu] : '' };
}

// Paketin notu: boşalmışsa web siparişinin kalemlerinde saklanan yedek müşteri notu
export const paketNotu = (not, items) => (String(not || '').trim() ? not : (items || []).find((i) => i.web?.m)?.web.m || '');

const ODEME_AD = { nakit: 'Nakit', kart: 'Kredi kartı', pluxee: 'Pluxee', multinet: 'Multinet', edenred: 'Edenred', setcard: 'Setcard', metropol: 'Metropol', tokenflex: 'Tokenflex' };
export const odemeAdi = (id) => ODEME_AD[id] || id || '';
// Paket şablonu (kopyala): "A5 497 | Hasret Cem Arslan | Pos" — adres, isim, ödeme (kredi kartı = Pos)
export const paketOdemeAdi = (o) => (/kredi kart/i.test(String(o || '')) ? 'Pos' : String(o || '').trim());
export const paketSablonu = (b) => (b ? [b.adres, b.ad, paketOdemeAdi(b.odeme)].map((x) => String(x || '').trim()).filter(Boolean).join(' | ') : '');
// Kasadaki "WEB #.. · ad · adres · telefon · ödeme · not" paket notunu fiş için ayırır: üst satır (telefonsuz) ve sipariş notu
export function webNotunuAyir(not) {
  const parcalar = String(not || '').split(' · ');
  if (!/^WEB #/.test(parcalar[0] || '')) return null;
  const odemeler = Object.values(ODEME_AD);
  const oi = parcalar.findIndex((x, i) => i > 0 && odemeler.includes(x));
  const telMi = (x) => /^[\d\s()+-]{10,}$/.test(x.trim());
  const ust = (oi >= 0 ? parcalar.slice(0, oi + 1) : parcalar).filter((x) => !telMi(x));
  return { ust: ust.map((x) => (disMi(x) ? x : adresKisalt(x))).join(' · '), not: oi >= 0 ? parcalar.slice(oi + 1).join(' · ').trim() : '' };
}


// Kahvaltı gruplarını bir kez fiyata göre artan dizer (Web Menü'deki düğmeyle aynı iş).
// Yayınlanan menüden hesaplanır; sonuç siralama.urunler'e yazılır, 'kahvaltiFiyat1' bayrağıyla bir kez çalışır.
// Tek seferlik (30 Aralık, Hasret): hazır sandviçlerin başı Geleneksel, Ton Balıklı, Soya Soslu Tavuklu, Tiftik Tavuklu,
// Perpa Karışık, Bal Kaymak; diğerleri eski sıralarıyla altlarında. Altısı da menüde yoksa null (henüz yazılmaz).
const HAZIR_BAS = [/^geleneksel/i, /ton bal/i, /soya/i, /tiftik/i, /perpa kar/i, /bal.?kaymak/i];
export function hazirSandvicSirasi(menu, siralama = {}) {
  const l = menu.urunler.filter((u) => u.kat === 'sandvic' && u.alt === 'hazir');
  const bas = HAZIR_BAS.map((re) => l.find((u) => re.test(u.ad)));
  if (bas.some((u) => !u)) return null;
  const sira = [...bas, ...l.filter((u) => !bas.includes(u))].map((u) => u.key);
  return { ...siralama, urunler: { ...(siralama.urunler || {}), 'sandvic/hazir': sira }, hazirSira1: true };
}
export function kahvaltiFiyatSirasi(menu, siralama = {}) {
  const urunler = { ...(siralama.urunler || {}) };
  const gruplar = new Map();
  menu.urunler.filter((u) => u.kat === 'kahvalti').forEach((u) => {
    const g = `kahvalti/${u.alt || '_'}`;
    if (!gruplar.has(g)) gruplar.set(g, []);
    gruplar.get(g).push(u);
  });
  gruplar.forEach((l, g) => { urunler[g] = [...l].sort((a, b) => a.fiyat - b.fiyat).map((u) => u.key); });
  urunler['kahvalti/yap'] = [...(menu.tabak?.malzemeler || [])].sort((a, b) => a.fiyat - b.fiyat).map((m) => m.key);
  return { ...siralama, urunler, kahvaltiFiyat1: true };
}

// Siparişteki kalemlerin ekmek kartları
function siparisEkmekleri(siparis, menu) {
  const kartlar = menu?.ekmekKartlari || [];
  return (Array.isArray(siparis?.kalemler) ? siparis.kalemler : []).filter((k) => k?.ekmek).map((k) => ({
    k, e: kartlar.find((x) => (k.ekmek.kod ? x.kod === k.ekmek.kod : x.ekmekKey === k.ekmek.key && x.boy === k.boy)),
  })).filter((x) => x.e);
}
// Siparişte fırından çıkmasını bekleyen (süreli tükendi) ekmekler: [{ ad, dk }] — sipariş ekmek çıkınca gönderilir
export function siparisFirindakiEkmekler(siparis, menu) {
  const m = new Map();
  siparisEkmekleri(siparis, menu).forEach(({ e }) => {
    if (e.tukendiBitis && tkAktif(e.tukendi, e.tukendiBitis)) m.set(e.kod, { ad: e.kisa, dk: Math.max(1, Math.ceil((e.tukendiBitis - Date.now()) / 60000)) });
  });
  return [...m.values()];
}

// Bekleyen bir web siparişinde bugün tükendi işaretlenmiş ürünlerin adları (kasada uyarı için)
export function siparisTukenenler(siparis, menu) {
  if (!menu || !siparis) return [];
  const tk = new Map();
  (menu.urunler || []).forEach((u) => { if (tkAktif(u.tukendi, u.tukendiBitis)) tk.set(u.key, u.ad); });
  (menu.tabak?.malzemeler || []).forEach((m) => { if (tkAktif(m.tukendi, m.tukendiBitis)) tk.set(m.key, m.ad); });
  (menu.byo?.malzemeler || []).forEach((m) => { if (tkAktif(m.tukendi, m.tukendiBitis)) tk.set(m.key, m.ad); });
  // Tükenen ekmek (süresiz): online sandviçte ekmek kodu, kendi sandviçinde ekmek + boy. Süreli olan "fırında" sayılır.
  const adlar = new Set();
  siparisEkmekleri(siparis, menu).forEach(({ e }) => { if (tkAktif(e.tukendi, e.tukendiBitis) && !e.tukendiBitis) adlar.add(`${e.kisa} ekmek`); });
  // Hızlı stoktan fazla istenen ekmek: aynı ekmeği kullanan bütün sandviçler birlikte sayılır (fırındaki ekmekte sayı aranmaz)
  const ekmekIstenen = new Map();
  siparisEkmekleri(siparis, menu).forEach(({ k, e }) => ekmekIstenen.set(e, (ekmekIstenen.get(e) || 0) + Math.max(1, Number(k.adet) || 1)));
  ekmekIstenen.forEach((adet, e) => {
    const kalan = e.stok?.tam;
    if (!tkAktif(e.tukendi, e.tukendiBitis) && Number.isFinite(kalan) && adet > kalan) adlar.add(`${e.kisa} ekmek: ${adet} istendi, ${kalan} kaldı`);
  });
  // Tam porsiyonu tükenen yemek ve hızlı stoktan fazla istenen ürünler
  const urunHarita = new Map((menu.urunler || []).map((u) => [u.key, u]));
  const istenen = new Map();
  (Array.isArray(siparis.kalemler) ? siparis.kalemler : []).forEach((k) => {
    if (!k || k.tip === 'sandvic' || k.tip === 'byo' || k.tip === 'tabak') return;
    const u = urunHarita.get(k.key);
    if (!u) return;
    const por = k.porsiyon || 'tam';
    if (por === 'tam' && u.tamTukendi && tkAktif(u.tamTukendi)) adlar.add(`${u.ad} (tam porsiyon)`);
    const a = `${k.key}|${por}`;
    istenen.set(a, { u, por, adet: (istenen.get(a)?.adet || 0) + Math.max(1, Number(k.adet) || 1) });
  });
  // Kendi Salatanı Yap ekleri: menüden yemek (az/tam porsiyon) ve kahvaltı malzemesi (yumurta) de hızlı stoktan sayılır
  const tabakHarita = new Map((menu.tabak?.malzemeler || []).map((m) => [m.key, m]));
  // Salata Ayarları'ndaki ücretliler (yumurta, yaprak sarma…): stok sayısı Hippos ürününün hızlı stoğu
  const salataHarita = new Map((menu.salata?.ucretli || []).map((x) => [`s:${x.key}`, { key: `s:${x.key}`, ad: x.ad, stok: Number.isFinite(x.stok) ? { tam: x.stok } : {} }]));
  (Array.isArray(siparis.kalemler) ? siparis.kalemler : []).forEach((k) => {
    if (!k || !Array.isArray(k.ekler)) return;
    const ka = Math.max(1, Number(k.adet) || 1);
    k.ekler.forEach((e) => {
      const u = e.menuKey ? urunHarita.get(e.menuKey) : e.tabakKey ? tabakHarita.get(e.tabakKey) : e.salataKey ? salataHarita.get(`s:${e.salataKey}`) : null;
      if (!u) return;
      const por = e.menuKey ? (e.porsiyon || 'tam') : 'tam';
      const a = `${u.key}|${por}`;
      istenen.set(a, { u, por, adet: (istenen.get(a)?.adet || 0) + ka * Math.max(1, Number(e.adet) || 1) });
    });
  });
  istenen.forEach(({ u, por, adet }) => {
    const kalan = u.stok?.[por];
    if (Number.isFinite(kalan) && adet > kalan) adlar.add(`${u.ad}${por === 'az' ? ' (az)' : ''}: ${adet} istendi, ${kalan} kaldı`);
  });
  if (!tk.size) return [...adlar];
  const gez = (x, d = 0) => {
    if (!x || typeof x !== 'object' || d > 5) return;
    if (Array.isArray(x)) { x.forEach((y) => gez(y, d + 1)); return; }
    if (typeof x.key === 'string' && tk.has(x.key)) adlar.add(tk.get(x.key));
    Object.values(x).forEach((v) => { if (v && typeof v === 'object') gez(v, d + 1); });
  };
  gez(siparis.kalemler);
  return [...adlar];
}

// Menü Düzenleme için: bir Hippos ürününün sitedeki durumu (görünür / gizli / sitede yok) ve site ayar anahtarı.
// Salatalarda küçük boy, büyüğün satırında (aynı ayar) gösterilir. Soğuk içecekler Online Sipariş içecekleri açıkken
// sitede platform adıyla çıkar; o yüzden "platform içeceği olarak" denir.
export function urunSiteDurumu(p, ayarlar = {}, kategoriler, esler, ol) {
  const es = esler?.get(String(p.id));
  const ana = es ? es.ana : p;
  const key = `p:${ana.id}`;
  const ay = ayarlar[key] || {};
  const yer = gecerliYer(ay.kat ? [ay.kat, ay.alt || null] : varsayilanYer(ana), kategoriler || siraliKategoriler(ayarlar));
  const ad = ay.ad || (es ? es.ad : noktaTemizle(ana.satisAdi || ana.ad));
  if (!yer) return { key, p: ana, durum: 'yok', ad };
  if (!ay.kat && ol?.icecekler?.length && yer[0] === 'icecek' && yer[1] === 'soguk' && ayarlar['kat:icecek']?.olIcecek !== false) {
    return { key, p: ana, kat: yer[0], alt: yer[1], durum: 'platform', ad };
  }
  const otoKapali = !ay.kat && ayarlar[`kat:${yer[0]}`]?.otomatik === false;
  return { key, p: ana, kat: yer[0], alt: yer[1], durum: ay.gizli || otoKapali ? 'gizli' : 'gorunur', ad, foto: !!ay.foto };
}

// "Kendi … yap" kartlarının videosu (Site Ayarları › Kendi Yap Kartları). bas/bit saniye, olcek 1 = kart genişliği,
// x/y kartın ortasından kayma (% olarak). Video sitede bir kez oynar ve son karede durur.
export const YAP_VIDEO_VARSAYILAN = {
  sandvic: { video: '/video/sandvic-yap.mp4', bas: 1, bit: 7.6, olcek: 1, x: 0, y: 0 },
  tabak: { video: '', bas: 0, bit: 0, olcek: 1, x: 0, y: 0 },
  salata: { video: '', bas: 0, bit: 0, olcek: 1, x: 0, y: 0 },
};
// ---- Kendi Salatanı Yap: malzeme listesi (Web Menü › Salata Ayarları'ndan yönetilir) ----
// Görseller sitenin kendi dosyaları ('/salata/…') ya da Hippos'tan yüklenen fotoğraflar.
// katSira: kasedeki kat sırası (alttan üste); ekrandaki sıra listedeki sıradır.
const SG = (ad) => `/salata/${ad}.webp?v=9`; // seçim görseli
const SK = (ad) => `/salata/${ad}.webp?v=7`; // kase katı
export const SALATA_VARSAYILAN = {
  ucretsiz: [
    { key: 'kivircik', ad: 'Kıvırcık-Göbek', secim: SG('secim-kivircik'), kat: SK('kat-kivircik'), yesillik: true, katSira: 0 },
    { key: 'roka', ad: 'Roka', secim: SG('secim-roka'), kat: SK('kat-roka'), yesillik: true, katSira: 1 },
    { key: 'maydanoz', ad: 'Maydanoz', secim: SG('secim-maydanoz'), kat: SK('kat-maydanoz'), yesillik: true, katSira: 2 },
    { key: 'misir', ad: 'Mısır', secim: SG('secim-misir'), kat: SK('kat-misir'), katSira: 7 },
    { key: 'havuc', ad: 'Havuç', secim: SG('secim-havuc'), kat: SK('kat-havuc'), katSira: 4 },
    { key: 'lahana', ad: 'Kırmızı Lahana', secim: SG('secim-lahana'), kat: SK('kat-lahana'), katSira: 3 },
    { key: 'domates', ad: 'Domates', secim: SG('secim-domates'), kat: SK('kat-domates'), katSira: 5 },
    { key: 'salatalik', ad: 'Salatalık', secim: SG('secim-salatalik'), kat: SK('kat-salatalik'), katSira: 6 },
    { key: 'siyah-zeytin', ad: 'Kesik Siyah Zeytin', secim: SG('secim-siyah-zeytin'), kat: SK('kat-siyah-zeytin'), katSira: 8 },
    { key: 'yesil-zeytin', ad: 'Kesik Yeşil Zeytin', secim: SG('secim-yesil-zeytin'), kat: SK('kat-yesil-zeytin'), katSira: 9 },
    { key: 'kornison', ad: 'Kornişon Turşu', secim: SG('secim-kornison'), kat: SK('kat-kornison'), katSira: 10 },
    { key: 'jalapeno', ad: 'Jalapeno Turşu', secim: SG('secim-jalapeno'), kat: SK('kat-jalapeno'), katSira: 11 },
  ],
  // urunId: küçük kasede (ya da tek) satılan Hippos ürünü; urunIdBuyuk: büyük kasede farklıysa
  ucretli: [
    { key: 'peynir', ad: 'Beyaz Peynir', secim: SG('secim-peynir'), kat: SK('kat-peynir'), urunId: 1181, urunIdBuyuk: 1145, katSira: 12 },
    { key: 'soya', ad: 'Soya Soslu Tavuk', secim: SG('secim-soya-tavuk'), kat: SK('kat-soya-tavuk'), urunId: 1084, katSira: 13 },
    { key: 'tiftik', ad: 'Tiftik Tavuk', secim: SG('secim-tiftik'), kat: SK('kat-tiftik'), urunId: 1084, katSira: 14 },
    { key: 'ton', ad: 'Ton Balığı', secim: SG('secim-ton'), kat: SK('kat-ton'), urunId: 1083, katSira: 15 },
    { key: 'yumurta', ad: 'Yumurta', secim: SG('secim-yumurta'), kenar: SK('yumurta-4-dilim'), adetli: true, urunId: 1038, katSira: 16 },
    { key: 'yaprak-sarma', ad: 'Yaprak Sarma', secim: `/salata/secim-yaprak-sarma.webp?v=1`, kenar: `/salata/yaprak-sarma-1.webp?v=1`, kenarBoy: 36, adetli: true, urunId: 1309, katSira: 16.5 },
  ],
  soslar: [
    { key: 'yag', ad: 'Zeytinyağı', secim: SG('secim-sos-zeytinyagi'), kat: '/salata/sos-zeytinyagi.webp' },
    { key: 'limon', ad: 'Limon Suyu', secim: SG('secim-sos-limon'), kat: '/salata/sos-limon.webp' },
    { key: 'nar', ad: 'Nar Ekşisi', secim: SG('secim-sos-nar'), kat: '/salata/sos-nar.webp' },
    { key: 'sirke', ad: 'Sirke', secim: SG('secim-sos-sirke'), kat: '/salata/sos-sirke.webp' },
    { key: 'hardal', ad: 'Ballı Hardal', secim: SG('secim-sos-hardal'), kat: '/salata/sos-hardal.webp', urunId: 1790067065995 },
    { key: 'binada', ad: 'Bin Ada', secim: SG('secim-sos-binada'), kat: '/salata/sos-binada.webp', urunId: 1790067065995 },
    { key: 'fransiz', ad: 'Fransız Sos', secim: SG('secim-sos-fransiz'), kat: '/salata/sos-fransiz.webp', urunId: 1790067065995 },
  ],
};
// Hazır salataların hazır fotoğrafı (ürün adına göre): Web Menü › Salatalar'da ürüne fotoğraf yüklenmemişse bu görünür
const HAZIR_SALATA_FOTO = [
  [/kar[ıi][şs][ıi]k/i, null],
  [/ka[şs]ar/i, 'kasar-peynirli'],
  [/[şs]i?n[ıi]tzel/i, 'sinitzelli'],
  [/soya/i, 'soya-tavuklu'],
  [/tiftik/i, 'tiftik-tavuklu'],
  [/ton/i, 'ton-balikli'],
  [/beyaz peynir/i, 'beyaz-peynirli'],
  [/sade/i, 'sade'],
];
export function hazirSalataVarsayilanFoto(ad) {
  const e = HAZIR_SALATA_FOTO.find(([re]) => re.test(ad || ''));
  return e && e[1] ? `/salata/hazir/${e[1]}.webp?v=2` : null;
}
// Menüden salataya eklenebilen yemekler (Salata Ayarları'nda tiklenmemiş yemek için varsayılan):
// zeytinyağlılardan az porsiyonu olanlar ile köfte/şinitzel; köfte, şinitzel, kadınbudu ve pilav üstü adetle satılır.
export const menudenVarsayilan = (ad, alt, azVar) => ({
  goster: (alt === 'zeytinyagli' && !!azVar) || /[şs]i?n[ıi]tzel|schn[ıi]tzel|k[öo]fte/i.test(ad || ''),
  adetli: /[şs]i?n[ıi]tzel|schn[ıi]tzel|k[öo]fte|kad[ıi]nbudu|pilav/i.test(ad || ''),
  ...menudenGorsel(ad),
});
// Hazırlanmış görseli olan yemekler: seçim görseli + kasenin önüne adet kadar dizilen tek parça (genişlik kaseye göre %).
// Salata Ayarları'nda yemeğin satırına yeni görsel yüklenirse o geçer.
const MENUDEN_GORSEL = [
  [/enginar/i, { secim: '/salata/secim-menu-enginar.webp?v=1', kenar: '/salata/menu-enginar-1.webp?v=1', kenarBoy: 29 }],
  [/kad[ıi]nbudu/i, { secim: '/salata/secim-menu-kadinbudu.webp?v=1', kenar: '/salata/menu-kadinbudu-1.webp?v=1', kenarBoy: 33 }],
  [/f[ıi]r[ıi]n.*tavuk|pirzola/i, { secim: '/salata/secim-menu-firin-tavuk.webp?v=1', kenar: '/salata/menu-firin-tavuk-1.webp?v=1', kenarBoy: 34 }],
  [/[şs]i?n[ıi]t[sz]el|schn[ıi]tzel/i, { secim: '/salata/secim-menu-sinitsel.webp?v=1', kenar: '/salata/menu-sinitsel-1.webp?v=1', kenarBoy: 42 }],
  [/ev k[öo]fte/i, { secim: '/salata/secim-menu-ev-koftesi.webp?v=1', kenar: '/salata/kofte-6-dilim.webp?v=7', kenarBoy: 38 }],
  // Az porsiyonlu (adetsiz) zeytinyağlı: kasenin ortasına dökülmüş tam kat (ton balığı gibi), sosların altında
  [/pancar/i, { secim: '/salata/secim-menu-pancar.webp?v=1', kat: '/salata/menu-kat-pancar.webp?v=1' }],
  [/br[üu]ksel/i, { kat: '/salata/menu-kat-bruksel.webp?v=1' }],
  [/mercimek/i, { kat: '/salata/menu-kat-mercimek.webp?v=1' }],
];
// Eski sürümün porsiyonlu yemeğe kaydettiği hazır köşe yığını (/salata/menu-…): artık dökülmüş kat geçer
export const eskiYigin = (k) => !k?.adetli && !k?.kat && String(k?.kenar || '').startsWith('/salata/menu-');
const menudenGorsel = (ad) => (MENUDEN_GORSEL.find(([r]) => r.test(ad || '')) || [null, {}])[1];
// Kayıtlı Salata Ayarları (yoksa bugünkü liste)
export function salataAyari(ayarlar = {}) {
  const a = ayarlar.salata || {};
  // Kayıtlı listede görseli boş kalan bilinen malzemeye, sonradan eklenen varsayılan görsel verilir
  const tamamla = (l, v) => l.map((x) => {
    const d = v.find((y) => y.key === x.key);
    if (!d) return x;
    const ek = {};
    ['secim', 'kat', 'kenar', 'kenarBoy'].forEach((k) => { if (!x[k] && d[k]) ek[k] = d[k]; });
    return Object.keys(ek).length ? { ...x, ...ek } : x;
  });
  return {
    ucretsiz: Array.isArray(a.ucretsiz) ? tamamla(a.ucretsiz, SALATA_VARSAYILAN.ucretsiz) : SALATA_VARSAYILAN.ucretsiz,
    ucretli: Array.isArray(a.ucretli) ? tamamla(a.ucretli, SALATA_VARSAYILAN.ucretli) : SALATA_VARSAYILAN.ucretli,
    soslar: Array.isArray(a.soslar) ? tamamla(a.soslar, SALATA_VARSAYILAN.soslar) : SALATA_VARSAYILAN.soslar,
    hazirFoto: a.hazirFoto && typeof a.hazirFoto === 'object' ? a.hazirFoto : {},
    menuden: a.menuden && typeof a.menuden === 'object' ? a.menuden : {},
  };
}

export function yapKartlari(ayarlar = {}) {
  const sonuc = {};
  Object.keys(YAP_VIDEO_VARSAYILAN).forEach((t) => {
    const a = { ...YAP_VIDEO_VARSAYILAN[t], ...(ayarlar[`yap:${t}`] || {}) };
    sonuc[t] = a.video ? a : null;
  });
  return sonuc;
}
