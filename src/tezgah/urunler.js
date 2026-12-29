// Tablette görünen ürünler: kasadaki aynı ürün listesi, okunur adlarla ve sitedeki fotoğraflarla.
import { FOTO_SITE } from '../web/webApi';
import { boyCiftleri, ekmekUrunuMu, hazirSalataVarsayilanFoto, olIcecekleri, sandvicMalzemeAdi } from '../web/webMenu';
import { yeniKalemId } from '../utils/kalemId';

const nokta = (s) => String(s || '').replace(/\u0307/g, '').replace(/\s+/g, ' ').trim();
const kucuk = (s) => nokta(s).toLocaleLowerCase('tr-TR');
const baslik = (s) => s.split(' ').map((w) => w.replace(/^([^\p{L}]*)(\p{L})/u, (_, a, b) => a + b.toLocaleUpperCase('tr-TR'))).join(' ');
const OZEL = [[/^su$/i, 'Su'], [/^coca cola zero$/i, 'Cola Zero'], [/^cappy vi̇?şne$/i, 'Cappy Vişne'], [/^schwaps/i, null]];
export function okunurAd(p) {
  const ad = nokta(p?.satisAdi || p?.ad);
  for (const [re, y] of OZEL) if (re.test(ad)) { if (y) return y; return ad.replace(/schwaps/i, 'Schweppes'); }
  if (/^[iİ]ce tea/i.test(ad)) return `Ice Tea ${baslik(kucuk(ad.replace(/^\S+\s+\S+\s*/, '')))}`;
  // "F. YARIM Kavurma-Kaşar", "KÜÇÜK KAVURMA/KAŞAR" → Yarım / Küçük, tire ve bölüler artı olur
  let a = baslik(kucuk(ad.replace(/\s*\(adet\)\s*/gi, ' ')).replace(/\s*[-+]\s*|(?<=\S)\/(?=\S)/g, ' + '));
  a = a.replace(/^[FS]\.+ ?/, '').replace(/T\. ?/g, 'Tavuk ').replace(/^K\. ?(\p{L})/u, (_, h) => `Küçük ${h.toLocaleUpperCase('tr-TR')}`).replace(/Pors\.$/, 'Porsiyon').replace(/Schn[iı]tzel|Schnitsel/gi, 'Şinitzel').replace(/^Kaş\. /, 'Kaşarlı ');
  a = nokta(a.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+\/\s+(?=Çedar)/g, ' + '));
  return a.charAt(0).toLocaleUpperCase('tr-TR') + a.slice(1);
}
export const aktifMi = (p) => p.durum !== 'PASIF' && Number(p.fiyat) > 0 && !p.isAzVariant;
export const fotoYolu = (f) => (!f ? null : /^(https?:|data:|blob:)/.test(f) ? f : `${FOTO_SITE}${f.startsWith('/') ? '' : '/'}${f}`);

// Ürün no → fotoğraf adresi (Web Menü'de yüklenenler + sitenin hazır salata kaseleri + platform içecekleri)
export function fotoHaritasi(products, web) {
  const ay = web?.ayarlar || {};
  const m = new Map();
  const koy = (id, f) => { if (f && id != null && !m.has(String(id))) m.set(String(id), fotoYolu(f)); };
  const ciftler = boyCiftleri(products);
  products.forEach((p) => {
    const ana = ciftler.get(String(p.id))?.ana || p;
    koy(p.id, ay[`p:${p.id}`]?.foto || ay[`p:${ana.id}`]?.foto || (p.kategori === 'SALATALAR' && /salata/i.test(p.ad) ? hazirSalataVarsayilanFoto(p.satisAdi || p.ad) : null));
  });
  try { olIcecekleri(web?.ol, products, ay).forEach((d) => koy(d.urunId, d.ay?.foto)); } catch { /* platform içecekleri yoksa fotoğrafsız */ }
  products.forEach((p) => { if (p.isAzVariant && p.parentId != null) koy(p.id, m.get(String(p.parentId))); });
  return m;
}

export const KATEGORILER = [
  { key: 'sandvic', ad: 'Sandviç', img: '/tezgah-gorsel/kat-sandvic.webp', kat: ['SOĞUK SANDVİÇ', 'SICAK SANDVİÇ', 'TATLI SANDVİÇ'] },
  { key: 'yemek', ad: 'Yemek', img: '/tezgah-gorsel/kat-sicak.webp', kat: ['YEMEKLER'] },
  { key: 'salata', ad: 'Salata', img: '/tezgah-gorsel/kat-salata.webp', kat: ['SALATALAR'] },
  { key: 'kahvalti', ad: 'Kahvaltı', img: '/tezgah-gorsel/kat-kahvalti.webp', kat: ['KAHVALTI'] },
  { key: 'yumurta', ad: 'Yumurta', img: '/tezgah-gorsel/kat-sahanda.webp', kat: ['SICAK YUMURTA'] },
  { key: 'icecek', ad: 'İçecek', img: '/tezgah-gorsel/kat-icecek.webp', kat: ['İÇECEKLER'] },
];
const GRUP_SIRA = { 'Kahvaltı Tabağı': 0, 'Pastahane Çeşitleri': 1, 'Kahvaltı Çeşitleri': 2, 'Küçük Salata': 0, 'BÜYÜK Salata': 1, 'Küçük Sıcak Sandviç': 0, 'BÜYÜK Sıcak Sandviç': 1, 'Sıcak Tabak': 2, 'Küçük Tatlı Sandviç': 0, 'BÜYÜK Tatlı Sandviç': 1 };
const GRUP_AD = { 'BÜYÜK Salata': 'Büyük', 'Küçük Salata': 'Küçük', 'Pastahane Çeşitleri': 'Börek, Poğaça', 'Kahvaltı Tabağı': 'Tabaklar', 'Kahvaltı Çeşitleri': 'Tek tek', 'Küçük Sıcak Sandviç': 'Küçük', 'BÜYÜK Sıcak Sandviç': 'Yarım', 'Sıcak Tabak': 'Patates', 'Küçük Tatlı Sandviç': 'Küçük', 'BÜYÜK Tatlı Sandviç': 'Büyük', 'Yoğurt - Z.Yağlı': 'Adetli, Zeytinyağlı' };
const sirala = (l) => [...l].sort((a, b) => (a.menuSirasi || 0) - (b.menuSirasi || 0) || String(a.id).localeCompare(String(b.id)));
// [{ key, ad, urunler }] — sadece içinde satılan ürün olan gruplar
export function gruplar(products, hippoKategori) {
  const m = new Map();
  sirala(products.filter((p) => p.kategori === hippoKategori && aktifMi(p))).forEach((p) => { const g = p.altKategori || ''; if (!m.has(g)) m.set(g, []); m.get(g).push(p); });
  return [...m.entries()].map(([key, urunler]) => ({ key, ad: GRUP_AD[key] || baslik(kucuk(key)), urunler })).sort((a, b) => (GRUP_SIRA[a.key] ?? 5) - (GRUP_SIRA[b.key] ?? 5));
}
export const azHaritasi = (products) => new Map(products.filter((x) => x.isAzVariant && x.parentId != null && x.durum !== 'PASIF' && Number(x.fiyat) > 0).map((x) => [String(x.parentId), x]));

// ---- Kendi sandviçi: Küçük ve Büyük taraftaki aynı malzemeler tek karoda ----
const boyu = (p) => (/^BÜYÜK Sandviç$/i.test(p.altKategori || '') ? 'buyuk' : /^Küçük Sandviç$/i.test(p.altKategori || '') ? 'kucuk' : null);
export function sandvicVerisi(products) {
  const l = sirala(products.filter((p) => p.kategori === 'SOĞUK SANDVİÇ' && aktifMi(p)));
  const ekmekler = [];
  const malz = new Map();
  const hazir = { kucuk: [], buyuk: [] };
  l.forEach((p) => {
    const b = boyu(p);
    if (!b) { const h = /küçük/i.test(p.altKategori || '') ? 'kucuk' : 'buyuk'; hazir[h].push(p); return; }
    if (/menü/i.test(`${p.ad} ${p.satisAdi || ''}`)) { hazir[b].push(p); return; }
    if (ekmekUrunuMu(p)) {
      const kepek = /kepek|tahıl|domates/i.test(`${p.ad} ${p.satisAdi || ''}`);
      ekmekler.push({ p, boy: b, tur: kepek ? 'kepek' : 'beyaz', ad: `${b === 'buyuk' ? 'Büyük' : 'Küçük'} ${kepek ? 'Kepek' : 'Beyaz'}`, img: `/tezgah-gorsel/ekmek-${b === 'buyuk' ? 'buyuk' : 'normal'}-${kepek ? 'kepek' : 'beyaz'}.webp` });
      return;
    }
    const k = sandvicMalzemeAdi(p);
    if (!malz.has(k)) malz.set(k, { key: k, ad: malzemeKisa(okunurAd(p)), tam: okunurAd(p) });
    malz.get(k)[b] = p;
  });
  ekmekler.sort((a, b) => (a.boy === b.boy ? (a.tur === 'beyaz' ? -1 : 1) : a.boy === 'kucuk' ? -1 : 1));
  return { ekmekler, malzemeler: [...malz.values()], hazir };
}
const malzemeKisa = (ad) => ({ 'Burger (Çedar) Peyniri': 'Çedar', 'Dilim Salatalık': 'Salatalık', 'Patates Kızartması': 'Patates', 'Karışık Kesik Zeytin': 'Karışık Zeytin', 'Kesik Siyah Zeytin': 'Kesik Siyah', 'Kesik Yeşil Zeytin': 'Kesik Yeşil', 'Çekirdekli Siyah Zeytin': 'Çekirdekli Siyah', 'Çekirdekli Yeşil Zeytin': 'Çekirdekli Yeşil', 'Amerikan Salatası': 'Amerikan Sal.' }[ad] || ad);

// Kasadaki satış ekranının oluşturduğu kalemle aynı alanlar + tz (tezgahtan geldi)
export function kalemYap(p, { cay, grup } = {}) {
  return {
    id: yeniKalemId(), pid: p.id, ad: p.ad,
    satisAdi: cay ? `${okunurAd(p)} (${cay})` : p.satisAdi,
    fiyat: Number(p.fiyat) || 0, kategori: p.kategori, altKategori: p.altKategori, selected: false, note: false,
    bicakGerekli: !!p.bicakGerekli, ekmekGerekli: !!p.ekmekGerekli,
    tz: grup ? { g: grup.g, ad: grup.ad } : {},
  };
}

// ---- Tablet kartları: aynı ürünün Az/Tam, Küçük/Büyük, Küçük/Yarım boyları tek kartta ----
const BOY = /(^|\s)(küçük|büyük|yarım)(?=\s|$)/iu;
const tabanAd = (ad) => kucuk(ad.replace(BOY, ' ')).replace(/[+,.()-]/g, ' ').split(/\s+/).filter(Boolean).map((w) => w.replace(/l[ıiuü]$/, '')).join(' ');
// Hazır soğuk sandviçlerin adı iki boyda farklı yazılmış, tek ada iner
export function hazirSandvicAdi(p) {
  const a = kucuk(`${p.ad} ${p.satisAdi || ''}`);
  return /karışık/.test(a) ? 'Karışık' : /ton/.test(a) ? 'Ton Balıklı' : /tavuk/.test(a) ? 'Tavuklu' : /menü/.test(a) ? 'Beyaz Peynirli' : null;
}
// Dönen: [{ key, ad, p (tek boy) | boylar: [{ ad, p }] }]
export function kartYap(urunler, azlar) {
  const m = new Map();
  urunler.forEach((p) => {
    const az = azlar?.get(String(p.id));
    const ad = okunurAd(p);
    if (az) { m.set(`p${p.id}`, { key: `p${p.id}`, ad, foto: p, boylar: [{ ad: 'Az', p: az }, { ad: 'Tam', p }] }); return; }
    const hazir = p.kategori === 'SOĞUK SANDVİÇ' ? hazirSandvicAdi(p) : null;
    const b = hazir ? (/büyük|yarım/i.test(`${p.altKategori || ''}`) ? 'Büyük' : 'Küçük') : baslik(kucuk((ad.match(BOY) || [])[2] || ''));
    if (!b) { m.set(`p${p.id}`, { key: `p${p.id}`, ad, foto: p, p }); return; }
    const k = `${p.kategori}:${hazir || tabanAd(ad)}`;
    const e = m.get(k);
    const x = { ad: b, p, tam: hazir ? `${b} ${hazir} Sandviç` : nokta(`${b} ${ad.replace(BOY, ' ')}`) }; // "Köfte Küçük" → "Küçük Köfte"
    if (!e) m.set(k, { key: k, ad: hazir ? `${hazir} Sandviç` : nokta(ad.replace(BOY, ' ')), foto: p, boylar: [x] });
    else if (!e.boylar.some((y) => y.ad === b)) e.boylar.push(x);
    else m.set(`p${p.id}`, { key: `p${p.id}`, ad, foto: p, p });
  });
  return [...m.values()].map((c) => {
    if (!c.boylar) return c;
    if (c.boylar.length === 1) return { ...c, p: c.boylar[0].p, ad: c.boylar[0].tam || c.ad, boylar: undefined };
    return { ...c, boylar: c.boylar.sort((a, b) => Number(a.p.fiyat) - Number(b.p.fiyat)) };
  });
}
// Kategorinin sekmeleri: boyu ayrı grupta duranlar (Küçük Salata / BÜYÜK Salata) birleşir
export function kartGruplari(products, k, azlar) {
  const gl = k.kat.flatMap((x) => gruplar(products, x));
  const birlesik = [...new Set(gl.map((g) => (/^(küçük|büyük)/i.test(g.key) ? 'boy' : g.key)))];
  return birlesik.map((b) => {
    const l = gl.filter((g) => (b === 'boy' ? /^(küçük|büyük)/i.test(g.key) : g.key === b));
    return { key: b, ad: b === 'boy' ? k.ad : l[0].ad, kartlar: kartYap(l.flatMap((g) => g.urunler), azlar) };
  });
}
