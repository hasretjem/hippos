// Tablette ürün seçme ekranları Perpa Sandviç sitesinin kendisidir (?tablet=1, çerçeve içinde).
// Site sepeti buraya yollar; burada kasa kalemlerine çevrilir (fiyatlar her zaman kasadaki güncel fiyat).
import { FOTO_SITE } from '../web/webApi';
import { boyCiftleri, ekmekUrunuMu, noktaTemizle, olIcecekleri, siparisiKalemlereCevir } from '../web/webMenu';
import { cayMi } from './icecek';
import { aktifMi, kartYap, okunurAd } from './urunler';

const YEREL = import.meta.env.DEV && import.meta.env.VITE_TABLET_SITE;
export const SITE_KOK = YEREL || FOTO_SITE;
export const SITE_ADRES = `${SITE_KOK}/?tablet=1`;

// Satış ekranındaki yeri: menü sırası, aynıysa ad (DirectSale ile aynı kural). { ürün no: kendi alt kategorisinde kaçıncı kutu }
// Sadece tablete ait malzemeler (Menü Düzenleme › "Sadece tablette") kasadaki dizilişi bozmaz: kasadaki kutulara
// sayılmaz; "ilk" olan tablette görünmeyen ilk kutuya (ekmeklerin yeri), "son" olan en sona gelir.
export function hipposSira(products, byoMalzemeler = []) {
  const l = products.filter((p) => (p.kategori === 'SOĞUK SANDVİÇ' || p.kategori === 'KAHVALTI') && p.durum !== 'PASIF' && !p.tabletYeri)
    .sort((a, b) => (a.menuSirasi ?? 50) - (b.menuSirasi ?? 50) || String(a.ad).localeCompare(String(b.ad), 'tr'));
  const say = {};
  const sira = Object.fromEntries(l.map((p) => { const a = `${p.kategori}|${p.altKategori}`; say[a] = (say[a] ?? -1) + 1; return [p.id, say[a]]; }));
  ['normal', 'buyuk'].forEach((boy) => {
    const dolu = new Set(byoMalzemeler.filter((m) => !m.tablet).map((m) => sira[m.id?.[boy]]).filter((x) => x != null));
    const ozel = byoMalzemeler.filter((m) => m.tablet && m.id?.[boy] != null);
    [...ozel.filter((m) => m.tablet === 'ilk'), ...ozel.filter((m) => m.tablet !== 'ilk')].forEach((m) => {
      let y = 0;
      if (m.tablet === 'ilk') { while (dolu.has(y)) y += 1; } else y = Math.max(-1, ...dolu) + 1;
      dolu.add(y);
      sira[m.id[boy]] = y;
    });
  });
  return sira;
}

// Sitede basılı tutulan şey → kasadaki ürün. Bulunamazsa null (hazır sandviçler: tek ürün değil).
export function basilanUrun({ key, secim }, products, web) {
  const bul = (id) => (id == null ? null : products.find((p) => String(p.id) === String(id)) || null);
  const k = String(key || '');
  const menu = web?.menu;
  const byo = [...(menu?.byo?.malzemeler || []), ...(menu?.byo?.ekmekler || [])].find((x) => x.key === k);
  if (byo) return bul(byo.id?.[secim] ?? byo.id?.buyuk ?? byo.id?.normal);
  if (k.startsWith('t:')) return bul(k.slice(2));
  if (k.startsWith('tz:')) return bul(secim || k.split(':')[1]);
  const id = k.replace(/^p:/, '');
  if (id.startsWith('oli:')) return bul(olIcecekleri(web?.ol, products, web?.ayarlar || {}).find((x) => x.key === id)?.urunId);
  const ana = bul(id);
  if (!ana) return null;
  if (secim === 'az') return products.find((p) => String(p.parentId) === id && p.isAzVariant) || ana;
  if (secim === 'kucuk' || secim === 'buyuk') return boyCiftleri(products).get(id)?.[secim] || ana;
  return ana;
}

// tz: tabletin eklediği ürün; porsiyon anahtarı kasadaki ürün numarasıdır
const asilKalem = (k) => (String(k.key || '').startsWith('tz:') ? { ...k, key: `p:${k.porsiyon}`, porsiyon: 'tam' } : k);
const cevir = (k, adet, products, web) => siparisiKalemlereCevir({ kalemler: [{ ...asilKalem(k), adet }] }, products, web?.menu, { ol: web?.ol, ayarlar: web?.ayarlar });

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
  const icerik = [k.tip !== 'byo' && k.ekmek?.ad && !String(k.ad).includes(k.ekmek.ad) ? k.ekmek.ad : null,
    ...(k.malzemeler || []).map((m) => (m.adet > 1 ? `${m.adet}× ${m.ad}` : m.ad)),
    ...(k.secimler || []).map((x) => x.ad),
    ...(k.ekstralar || []).map((x) => `+${x.adet > 1 ? `${x.adet}× ` : ''}${x.ad}`),
    ...(k.ekler || []).map((x) => (x.adet > 1 ? `${x.adet}× ${x.ad}` : x.ad))].filter(Boolean).join(', ');
  // Sitedeki adlar müşteriye hitap eder ("Kendi sandviçin"); tezgahta ve kasada ne olduğu yazar
  const e = sandvic && k.tip === 'byo' ? ekmekBilgisi(parcalar[0].p) : null;
  const ad = e ? `${e.boy === 'buyuk' ? 'Büyük' : 'Küçük'} Sandviç, ${e.tur === 'kepek' ? 'Kepek' : 'Beyaz'} Ekmek`
    : `${k.ad}${boy}`.replace(/ \((Adet|Porsiyon)\)$/, '').replace(/^Kendi kahvaltı tabağın/i, 'Kahvaltı Tabağı').replace(/^Kendi salatan/i, 'Salata');
  const cayli = tek && parcalar.length === 1 && cayMi(parcalar[0].p);
  return {
    key: `w:${uid}`, uid, web: k, sandvic, adet: Math.max(1, Number(k.adet) || 1), parcalar,
    ad: cayli ? okunurAd(parcalar[0].p).replace(/^Çay (.+)$/, '$1 Çay') : ad, not: icerik, musteriNotu: k.not || '', eksik: eksikler.length > 0,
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
const kucuk = (s) => noktaTemizle(s).toLocaleLowerCase('tr-TR');
export const ekmekBilgisi = (p) => ({ boy: /büyük/.test(kucuk(p?.altKategori)) ? 'buyuk' : 'kucuk', tur: /kepek|tahıl|domates/.test(kucuk(`${p?.ad} ${p?.satisAdi || ''}`)) ? 'kepek' : 'beyaz' });

// ---- Tablet menüsü = sitenin menüsü + dükkânda satılıp sitede olmayanlar ----
// Sıcak/tatlı sandviçler, hazır menü sandviçleri, börek/poğaça ve kalan içecekler. Müşterinin gördüğü site değişmez.
const EKLER = [
  { alt: 'tz-menu', ad: 'Hazır Menüler', kat: 'sandvic', uyar: (p) => p.kategori === 'SOĞUK SANDVİÇ' && /menü/i.test(p.altKategori || '') },
  { alt: 'tz-sicak', ad: 'Sıcak Sandviçler', kat: 'sandvic', uyar: (p) => p.kategori === 'SICAK SANDVİÇ' },
  { alt: 'tz-tatli', ad: 'Tatlı Sandviçler', kat: 'sandvic', uyar: (p) => p.kategori === 'TATLI SANDVİÇ' },
  { alt: 'tz-borek', ad: 'Börek & Poğaça', kat: 'kahvalti', uyar: (p) => p.kategori === 'KAHVALTI' && /pastahane/i.test(p.altKategori || '') },
];
export function tabletMenusu(products, web) {
  const menu = web.menu;
  const bugun = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const satilan = products.filter(aktifMi).sort((a, b) => (a.menuSirasi ?? 50) - (b.menuSirasi ?? 50) || String(a.ad).localeCompare(String(b.ad), 'tr'));
  const olan = new Set(menu.urunler.filter((u) => String(u.key).startsWith('p:')).map((u) => String(u.key).slice(2)));
  olIcecekleri(web.ol, products, web.ayarlar || {}).forEach((d) => { if (d.urunId != null && menu.urunler.some((u) => u.key === d.key)) olan.add(String(d.urunId)); });
  const foto = (id) => web.ayarlar?.[`p:${id}`]?.foto || null;
  const kalan = (p) => (web.tukendi(p) ? 0 : web.stokKalan?.(p));
  const urunler = [];
  const altlar = {};
  EKLER.forEach((e) => {
    const l = kartYap(satilan.filter((p) => e.uyar(p) && !olan.has(String(p.id))), null);
    if (!l.length) return;
    (altlar[e.kat] ||= []).push({ key: e.alt, ad: e.ad });
    l.forEach((c) => {
      const boylar = c.boylar || [{ ad: e.kat === 'kahvalti' ? 'Adet' : 'Porsiyon', p: c.p }];
      const stok = Object.fromEntries(boylar.map((b) => [b.p.id, kalan(b.p)]).filter(([, n]) => Number.isFinite(n)));
      urunler.push({ key: `tz:${boylar.map((b) => b.p.id).join(':')}`, ad: c.ad, kat: e.kat, alt: e.alt, tip: 'yemek', fiyat: Number(boylar[0].p.fiyat), azFiyat: null,
        porsiyonlar: boylar.map((b) => ({ key: String(b.p.id), ad: b.ad, fiyat: Number(b.p.fiyat) })), secenekler: [], malzemeler: [], iyiGider: [], foto: boylar.map((b) => foto(b.p.id)).find(Boolean) || null, adYeri: 'alt', icerik: '', kisa: '',
        ...(boylar.every((b) => web.tukendi(b.p)) ? { tukendi: bugun } : {}), ...(Object.keys(stok).length ? { stok } : {}) });
    });
  });
  satilan.filter((p) => p.kategori === 'İÇECEKLER' && !olan.has(String(p.id))).forEach((p) => {
    const n = web.stokKalan?.(p);
    urunler.push({ key: `p:${p.id}`, ad: okunurAd(p), kat: 'icecek', alt: /sıcak/i.test(p.altKategori || '') ? 'sicak' : 'soguk', tip: 'urun', fiyat: Number(p.fiyat), azFiyat: null, secenekler: [], malzemeler: [], iyiGider: [], foto: foto(p.id), adYeri: 'alt', icerik: '', kisa: '',
      ...(web.tukendi(p) ? { tukendi: bugun } : {}), ...(Number.isFinite(n) ? { stok: { tam: n } } : {}) });
  });
  return {
    ...menu,
    urunler: [...menu.urunler, ...urunler],
    kategoriler: menu.kategoriler.map((k) => (altlar[k.key] ? { ...k, altlar: [...(k.altlar || []), ...altlar[k.key]] } : k)),
    hipposSira: hipposSira(products, menu.byo?.malzemeler || []),
  };
}
