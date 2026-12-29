// Tablette ürün seçme ekranları Perpa Sandviç sitesinin kendisidir (?tablet=1, çerçeve içinde).
// Site sepeti buraya yollar; burada kasa kalemlerine çevrilir (fiyatlar her zaman kasadaki güncel fiyat).
import { FOTO_SITE } from '../web/webApi';
import { boyCiftleri, ekmekUrunuMu, noktaTemizle, olIcecekleri, siparisiKalemlereCevir } from '../web/webMenu';
import { cayMi } from './icecek';
import { okunurAd } from './urunler';

const YEREL = import.meta.env.DEV && import.meta.env.VITE_TABLET_SITE;
export const SITE_KOK = YEREL || FOTO_SITE;
export const SITE_ADRES = `${SITE_KOK}/?tablet=1`;

// Satış ekranındaki ürün sırası: menü sırası, aynıysa ad (DirectSale ile aynı kural). { ürün no: sıra }
export function hipposSira(products) {
  const l = products.filter((p) => (p.kategori === 'SOĞUK SANDVİÇ' || p.kategori === 'KAHVALTI') && p.durum !== 'PASIF')
    .sort((a, b) => (a.menuSirasi ?? 50) - (b.menuSirasi ?? 50) || String(a.ad).localeCompare(String(b.ad), 'tr'));
  return Object.fromEntries(l.map((p, i) => [p.id, i]));
}

// Sitede basılı tutulan şey → kasadaki ürün. Bulunamazsa null (hazır sandviçler: tek ürün değil).
export function basilanUrun({ key, secim }, products, web) {
  const bul = (id) => (id == null ? null : products.find((p) => String(p.id) === String(id)) || null);
  const k = String(key || '');
  const menu = web?.menu;
  const byo = [...(menu?.byo?.malzemeler || []), ...(menu?.byo?.ekmekler || [])].find((x) => x.key === k);
  if (byo) return bul(byo.id?.[secim] ?? byo.id?.buyuk ?? byo.id?.normal);
  if (k.startsWith('t:')) return bul(k.slice(2));
  const id = k.replace(/^p:/, '');
  if (id.startsWith('oli:')) return bul(olIcecekleri(web?.ol, products, web?.ayarlar || {}).find((x) => x.key === id)?.urunId);
  const ana = bul(id);
  if (!ana) return null;
  if (secim === 'az') return products.find((p) => String(p.parentId) === id && p.isAzVariant) || ana;
  if (secim === 'kucuk' || secim === 'buyuk') return boyCiftleri(products).get(id)?.[secim] || ana;
  return ana;
}

const cevir = (k, adet, products, web) => siparisiKalemlereCevir({ kalemler: [{ ...k, adet }] }, products, web?.menu, { ol: web?.ol, ayarlar: web?.ayarlar });
const kucuk = (s) => noktaTemizle(s).toLocaleLowerCase('tr-TR');

// Sitedeki sepet satırı → tablet satırı (ekranda görünen + hazırlama ekranının kullandığı parçalar)
export function siteSatiri(uid, k, cay, products, web) {
  const { items, eksikler } = cevir(k, 1, products, web);
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const parcalar = [];
  items.filter((i) => !i.note).forEach((i) => {
    const p = byId.get(String(i.pid));
    if (!p) return;
    const e = parcalar.find((x) => x.p.id === p.id);
    if (e) e.adet += 1; else parcalar.push({ p, adet: 1 });
  });
  const ekmek = parcalar.findIndex((x) => ekmekUrunuMu(x.p));
  if (ekmek > 0) parcalar.unshift(...parcalar.splice(ekmek, 1));
  const sandvic = ekmek >= 0 && (k.tip === 'byo' || k.tip === 'sandvic');
  const tek = k.tip === 'urun' && !k.salata && !(k.ekler || []).length;
  const boy = k.porsiyon === 'az' && !/\baz\b/i.test(k.ad) ? ' (Az)' : '';
  // Malzeme adları müşterinin sitede gördüğü gibi; not en sonda
  const icerik = [k.ekmek?.ad && !String(k.ad).includes(k.ekmek.ad) ? k.ekmek.ad : null,
    ...(k.malzemeler || []).map((m) => (m.adet > 1 ? `${m.adet}× ${m.ad}` : m.ad)),
    ...(k.secimler || []).map((x) => x.ad),
    ...(k.ekstralar || []).map((x) => `+${x.adet > 1 ? `${x.adet}× ` : ''}${x.ad}`),
    ...(k.ekler || []).map((x) => (x.adet > 1 ? `${x.adet}× ${x.ad}` : x.ad))].filter(Boolean).join(', ');
  const cayli = tek && parcalar.length === 1 && cayMi(parcalar[0].p);
  return {
    key: `w:${uid}`, uid, web: k, sandvic, adet: Math.max(1, Number(k.adet) || 1), parcalar,
    ad: cayli ? okunurAd(parcalar[0].p) : `${k.ad}${boy}`, not: icerik, musteriNotu: k.not || '', eksik: eksikler.length > 0,
    tutar: items.reduce((t, i) => t + (i.note ? 0 : Number(i.fiyat) || 0), 0),
    ...(cayli ? { cayli, cay: cay || 'Normal' } : {}),
  };
}

// Kasaya yazılacak kalemler: her adet ayrı grup, kasadaki kartta tek başlık altında görünür
export function siteKalemleri(s, products, web, yeniId) {
  const { items } = cevir(s.web, s.adet, products, web);
  const gruplar = new Map();
  const coklu = items.filter((i) => !i.note).length > s.adet || items.some((i) => i.note);
  return items.map((i) => {
    const { web: w, ...kalem } = i;
    delete kalem.fisAdi; // tezgah fişi kasadaki adlarla basılır
    let tz = {};
    if (coklu) {
      const n = w?.n ?? 0;
      if (s.web.tip === 'urun') tz = {}; // salata + ekleri gibi ürünler kasada kendi adlarıyla
      else { if (!gruplar.has(n)) gruplar.set(n, yeniId().slice(0, 8)); tz = { g: gruplar.get(n), ad: s.ad }; }
    }
    const p = s.cayli ? s.parcalar[0].p : null;
    return { ...kalem, ...(p && !i.note ? { satisAdi: `${okunurAd(p)} (${s.cay})` } : {}), tz };
  });
}

// Hazırlama ekranındaki sandviç resmi için ekmek
export const ekmekBilgisi = (p) => ({ boy: /büyük/.test(kucuk(p?.altKategori)) ? 'buyuk' : 'kucuk', tur: /kepek|tahıl|domates/.test(kucuk(`${p?.ad} ${p?.satisAdi || ''}`)) ? 'kepek' : 'beyaz' });
