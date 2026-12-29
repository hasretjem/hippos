// Tablette görünen ürünler: kasadaki aynı ürün listesi, okunur adlarla ve sitedeki fotoğraflarla.
import { FOTO_SITE } from '../web/webApi';
import { boyCiftleri, hazirSalataVarsayilanFoto, olIcecekleri } from '../web/webMenu';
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
