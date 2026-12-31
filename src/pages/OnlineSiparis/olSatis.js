// Satış ekranındaki "Online sipariş" kategorisi: sipariş kalemi üretimi, mutfak fişi yapısı ve yatacak tutar hesabı.
// Saf fonksiyonlar — ekrandan bağımsız, test edilebilir.
import { boyHesap, kurus, netOran, oranlar, yatanDetay, yatanTutar } from './olHesap';
import { yeniKalemId } from '../../utils/kalemId';

export { kurus };
export const ONLINE_KATEGORI = 'ONLINE SİPARİŞ';
export const ONLINE_ETIKET = 'Online sipariş';

// Müşterinin seçebildiği ekmekler (platformdaki adlarıyla)
export const EKMEKLER = {
  buyuk: ['Büyük Beyaz Baget Ekmeği', 'Domatesli/Fesleğenli Tam Tahıllı Ekmek'],
  normal: ['Küçük Beyaz Ekmek', 'Küçük Tahıllı Ekmek'],
};
export const boyAd = (boy) => (boy === 'buyuk' ? 'Büyük' : 'Küçük');
export const BUFE_AD = 'Kendi Sandviçini Oluştur';

const yeniId = yeniKalemId;
const indirimli = (liste, p) => kurus(Number(liste) * (1 - Number(p.indirim)));

// Platform (Yemeksepeti / Uber Eats…): oranlar firma carisindeki "platform" alanından gelir.
// Satış hesapları için parametrelerin (p) üstüne platformun indirim/komisyon/stopaj oranları yazılır.
export function platformP(p, pl) {
  if (!p) return p;
  if (!pl) return { ...p, platform: null };
  return {
    ...p,
    indirim: Number(pl.indirim ?? p.indirim),
    kom: Number(pl.kom ?? p.kom_iletim),
    vale: Number(pl.vale ?? p.kom_dagitim),
    kdv: Number(pl.kdv ?? p.kom_kdv),
    stopaj: Number(pl.stopaj) || 0,
    satis_kdv: Number(pl.satis_kdv ?? 0.1),
    platform: { anahtar: pl.anahtar, ad: pl.ad, cariId: pl.cariId, renk: pl.renk, yazi: pl.yazi },
  };
}
// Platforma özel girilmiş müşteri fiyatı (yoksa null): kayıt.platform_fiyat = { uber: { kucuk, buyuk } } ya da { uber: 96 }
function ozelFiyat(kayit, p, boy) {
  const a = p?.platform?.anahtar;
  const x = a ? kayit?.platform_fiyat?.[a] : null;
  const v = Number(boy ? x?.[boy === 'buyuk' ? 'buyuk' : 'kucuk'] : x);
  return v > 0 ? kurus(v) : null;
}
// Müşterinin ödediği tutar: platforma özel fiyat varsa o, yoksa liste × (1 − indirim)
export const musteriFiyat = (liste, p, kayit, boy) => ozelFiyat(kayit, p, boy) ?? indirimli(liste, p);
// Satış ekranında her yerde HESABA YATACAK tutar görünür; müşterinin ödediği (indirimli) tutar yalnızca online.musteri'de saklanır.
export const yatan = (liste, p, kayit, boy) => yatanTutar(musteriFiyat(liste, p, kayit, boy), p);

// Satışa hazır menüler: platform fiyatı ve malzemesi olan sandviç boyları.
export function menuListesi(veri, urunMap, pp = veri.p) {
  const malzMap = new Map(veri.malzemeler.map((m) => [m.id, m]));
  const liste = { buyuk: [], normal: [] };
  veri.sandvicler.forEach((s) => {
    ['buyuk', 'normal'].forEach((boy) => {
      const h = boyHesap(s[boy], malzMap, veri.p, 0, urunMap);
      if (h.satirlar.length === 0 || !h.carpanli) return;
      // Platforma özel müşteri fiyatı (Toplu Fiyat Güncelleme'de platforma girildi diye işaretlenince yazılır)
      const ozel = Number(s[boy]?.pf?.[pp?.platform?.anahtar]);
      const musteri = ozel > 0 ? kurus(ozel) : Number(pp.indirim) === Number(veri.p.indirim) ? kurus(h.carpanli.indirimli) : indirimli(h.carpanli.fiyat, pp);
      liste[boy].push({ sandvic: s, boy, h, liste: h.carpanli.fiyat, musteri, fiyat: yatanTutar(musteri, pp) });
    });
  });
  return liste;
}

// Menüdeki müşteri seçimli sorular: [{ index, soru, secenekler:[{id, ad}] }]
export function menuSorulari(h) {
  return h.satirlar
    .map((s, index) => ({ s, index }))
    .filter(({ s }) => s.secimli && s.secenekler.length > 0)
    .map(({ s, index }) => ({ index, soru: s.soru || 'Seçim', secenekler: s.secenekler.map((m) => ({ id: m.id, ad: m.ad })) }));
}

// Fişe yazılacak malzeme listesi: ambalaj çıkar, ekmek yerine müşterinin seçtiği ekmek yazar, seçimli kalemde seçilen malzeme yazar.
function fisKalemleri(h, secimler) {
  const kalemler = [];
  h.satirlar.forEach((s, index) => {
    if (!s.malzeme) return;
    if (s.malzeme.tur === 'ambalaj' || s.malzeme.tur === 'ekmek') return;
    let m = s.malzeme;
    if (s.secimli && s.secenekler.length) m = s.secenekler.find((x) => x.id === Number(secimler?.[index])) || s.secenekler[0];
    kalemler.push({ ad: m.ad, adet: s.adet, s: m.surulebilir ? 1 : 0 });
  });
  return kalemler;
}

function online(p, alanlar) {
  return { netOran: netOran(p), oran: oranlar(p), ind: Number(p.indirim) || 0, platform: p.platform || null, ...alanlar };
}

export function menuKalemi({ menu, p, ekmek, altEkmek, secimler, not, siparisNo, odeme }) {
  const sorular = menuSorulari(menu.h);
  return {
    id: yeniId(),
    ad: `${menu.sandvic.ad} (${boyAd(menu.boy)})`,
    fiyat: menu.fiyat,
    musteri: menu.musteri,
    kategori: ONLINE_KATEGORI,
    altKategori: 'Menüler',
    selected: false,
    note: false,
    online: online(p, {
      tur: 'menu',
      boy: menu.boy,
      ekmek,
      altEkmek: !!altEkmek,
      not: (not || '').trim(),
      siparisNo: (siparisNo || '').trim(),
      odeme: odeme || null,
      liste: menu.liste,
      secim: sorular.map((q) => (q.secenekler.find((o) => o.id === Number(secimler?.[q.index])) || q.secenekler[0]).ad).join(', '),
      kalemler: fisKalemleri(menu.h, secimler),
    }),
  };
}

// Açık büfe ekmeği: liste fiyatı parametrelerde; platforma özel müşteri fiyatı p.ekmek_platform = { migros: { kucuk, buyuk } } (yoksa liste × (1 − indirim)).
export function bufeFiyat(boy, p) {
  const liste = boy === 'buyuk' ? p.ekmek_fiyat_buyuk : p.ekmek_fiyat_kucuk;
  const kayit = { platform_fiyat: p.ekmek_platform };
  return { liste, musteri: musteriFiyat(liste, p, kayit, boy), fiyat: yatan(liste, p, kayit, boy) };
}

export function bufeKalemi({ boy, p, ekmek, altEkmek, not, siparisNo, odeme }) {
  const { liste, musteri, fiyat } = bufeFiyat(boy, p);
  return {
    id: yeniId(),
    ad: `${BUFE_AD} (${boyAd(boy)})`,
    fiyat,
    musteri,
    kategori: ONLINE_KATEGORI,
    altKategori: 'Menüler',
    selected: false,
    note: false,
    online: online(p, { tur: 'bufe', boy, ekmek, altEkmek: !!altEkmek, not: (not || '').trim(), siparisNo: (siparisNo || '').trim(), odeme: odeme || null, liste: Number(liste), kalemler: [] }),
  };
}

// ustId: bağlı olduğu "Kendi Sandviçini Oluştur" kalemi (yoksa tek başına ekstra).
export function ekstraKalemi({ ekstra, boy, p, ustId, siparisNo }) {
  const liste = boy === 'buyuk' ? ekstra.fiyat_buyuk : ekstra.fiyat_kucuk;
  return {
    id: yeniId(),
    ad: `${ekstra.ad} (${boyAd(boy)} ekstra)`,
    fiyat: yatan(liste, p, ekstra, boy),
    musteri: musteriFiyat(liste, p, ekstra, boy),
    kategori: ONLINE_KATEGORI,
    altKategori: 'Ekstralar',
    selected: false,
    note: false,
    online: online(p, {
      tur: 'ekstra',
      boy,
      ustId: ustId || null,
      malzeme: ekstra.ad,
      adet: Number(boy === 'buyuk' ? ekstra.adet_buyuk : ekstra.adet_kucuk) || 1,
      s: ekstra.surulebilir ? 1 : 0,
      liste: Number(liste),
      siparisNo: (siparisNo || '').trim(),
    }),
  };
}

export function icecekKalemi({ icecek, p, siparisNo }) {
  return {
    id: yeniId(),
    ad: icecek.ad,
    fiyat: yatan(icecek.fiyat, p, icecek),
    musteri: musteriFiyat(icecek.fiyat, p, icecek),
    kategori: ONLINE_KATEGORI,
    altKategori: 'İçecekler',
    selected: false,
    note: false,
    online: online(p, { tur: 'icecek', liste: Number(icecek.fiyat), siparisNo: (siparisNo || '').trim() }),
  };
}

// Bağlı ekstrayı ait olduğu sandviçin (ve önceki ekstralarının) hemen altına yerleştirir; bağsız kalemler sona eklenir.
export function kalemYerlestir(items, yeniler) {
  const liste = [...(items || [])];
  (yeniler || []).forEach((k) => {
    const ust = k.online?.ustId;
    let yer = -1;
    if (ust) liste.forEach((i, n) => { if (i.id === ust || i.online?.ustId === ust) yer = n; });
    if (yer < 0) liste.push(k);
    else liste.splice(yer + 1, 0, k);
  });
  return liste;
}

// Ekstranın bağlanabileceği sandviçler (o boydaki menü ve açık büfeler)
export const sandvicKalemleri = (items, boy) =>
  (items || []).filter((i) => (i.online?.tur === 'menu' || i.online?.tur === 'bufe') && i.online.boy === boy);

// Siparişteki (en son girilen) platform sipariş numarası
export function siparisNoBul(items) {
  for (let i = (items || []).length - 1; i >= 0; i -= 1) {
    const no = items[i]?.online?.siparisNo;
    if (no) return no;
  }
  return '';
}

// Müşterinin platformda nasıl ödediği (en son seçilen): { tur: 'kart' } ya da { tur: 'yemek', marka: 'Edenred' }; sorulmadıysa null
export function odemeBul(items) {
  for (let i = (items || []).length - 1; i >= 0; i -= 1) {
    const o = items[i]?.online?.odeme;
    if (o?.tur) return o;
  }
  return null;
}
// Yemek kartıyla ödendiyse markası, değilse null
export const odemeYemekMarkasi = (items) => {
  const o = odemeBul(items);
  return o?.tur === 'yemek' && o.marka ? o.marka : null;
};

// Masa notuna sipariş no ekler (zaten varsa dokunmaz).
export function notaSiparisNoEkle(not, siparisNo) {
  const no = (siparisNo || '').trim();
  const mevcut = (not || '').trim();
  if (!no) return mevcut;
  if (!mevcut) return no;
  if (mevcut.split(/[\s·|,-]+/).includes(no) || mevcut.includes(no)) return mevcut;
  return `${mevcut} · ${no}`;
}

// Aynı adlı satırları toplar (hazır menüye eklenen ekstra, menünün kendi malzemesiyle karışmaz, ayrı satırda fiyatıyla kalır); sürülebilirler başa gelir (ekmeğin hemen altı), sıra korunur.
function topla(kalemler) {
  const harita = new Map();
  kalemler.forEach((k) => {
    const anahtar = `${k.ekstra ? 'e' : ''}${k.cikar ? 'c' : ''}|${k.ad}`;
    const o = harita.get(anahtar);
    if (o) {
      o.adet += Number(k.adet) || 0;
      if (k.ekstra) o.fiyat = kurus(o.fiyat + k.fiyat);
    } else {
      harita.set(anahtar, { ad: k.ad, adet: Number(k.adet) || 0, s: k.s ? 1 : 0, ...(k.ekstra ? { ekstra: true, fiyat: k.fiyat } : {}), ...(k.cikar ? { cikar: true } : {}) });
    }
  });
  const hepsi = [...harita.values()];
  const kalan = hepsi.filter((k) => !k.cikar);
  return [
    ...kalan.filter((k) => k.s),
    ...kalan.filter((k) => !k.s && !k.ekstra),
    ...kalan.filter((k) => !k.s && k.ekstra),
    ...hepsi.filter((k) => k.cikar),
  ];
}

// Mutfak fişi yapısı: sandviç blokları (menü + açık büfe), tek başına ekstralar, içecekler ve online olmayan kalemler.
export function fisYapisi(items) {
  const liste = items || [];
  const bloklar = [];
  const blokById = new Map();
  liste.forEach((i) => {
    const o = i.online;
    if (!o || (o.tur !== 'menu' && o.tur !== 'bufe')) return;
    const blok = { id: i.id, menu: o.tur === 'menu', baslik: i.ad, fiyat: i.fiyat, ekmek: o.ekmek, altEkmek: !!o.altEkmek, not: o.not || '', ham: [...(o.kalemler || [])] };
    bloklar.push(blok);
    blokById.set(i.id, blok);
  });
  const serbest = { buyuk: [], normal: [] };
  const serbestFiyat = { buyuk: 0, normal: 0 };
  const icecekMap = new Map();
  const digerleri = [];
  liste.forEach((i) => {
    const o = i.online;
    if (!o) {
      digerleri.push(i);
      return;
    }
    if (o.tur === 'ekstra') {
      const blok = o.ustId ? blokById.get(o.ustId) : null;
      const kalem = { ad: o.malzeme, adet: o.adet, s: o.s };
      if (blok) {
        // Hazır menüde ekstra kendi satırında fiyatıyla yazar; açık büfede her malzeme zaten seçimdir, fiyat başlıkta toplanır.
        if (blok.menu) blok.ham.push({ ...kalem, ekstra: true, fiyat: Number(i.fiyat) || 0 });
        else {
          blok.ham.push(kalem);
          blok.fiyat += i.fiyat;
        }
      } else {
        const boy = o.boy === 'buyuk' ? 'buyuk' : 'normal';
        serbest[boy].push(kalem);
        serbestFiyat[boy] += i.fiyat;
      }
    } else if (o.tur === 'icecek') {
      const x = icecekMap.get(i.ad);
      if (x) {
        x.adet += 1;
        x.fiyat += i.fiyat;
      } else icecekMap.set(i.ad, { ad: i.ad, adet: 1, fiyat: i.fiyat });
    }
  });
  return {
    siparisNo: siparisNoBul(liste),
    bloklar: bloklar.map((b) => ({ id: b.id, baslik: b.baslik, fiyat: kurus(b.fiyat), altEkmek: b.altEkmek, not: b.not, satirlar: [{ ad: b.ekmek, adet: 1 }, ...topla(b.ham)] })),
    ekstralar: ['buyuk', 'normal']
      .filter((boy) => serbest[boy].length)
      .map((boy) => ({ boy, baslik: `Ekstra (${boyAd(boy)})`, fiyat: kurus(serbestFiyat[boy]), satirlar: topla(serbest[boy]) })),
    icecekler: [...icecekMap.values()].map((x) => ({ ...x, fiyat: kurus(x.fiyat) })),
    digerleri,
    onlineVar: liste.some((i) => i.online),
  };
}

// Platformun hesabımıza yatıracağı tutar: sipariş toplamı üzerinden, Yemeksepeti'nin yuvarlamasıyla.
const kalemOrani = (online) => online[0]?.online?.oran || oranlar(null);
// Kalemin müşteri tutarı (eski kayıtlarda musteri yoksa fiyat müşteri tutarıdır).
const musteriTutari = (i) => Number(i.musteri ?? i.fiyat) || 0;
// Platform ekranındaki "Ara Toplam" payı (indirimsiz menü fiyatı). Platforma özel fiyat girilmişse indirimsiz karşılığı.
export function araTutar(i) {
  const m = musteriTutari(i);
  // Yemeksepeti dışındaki platformlarda (Uber Eats…) ekranda indirim satırı yok: ara toplam müşterinin ödediği fiyattır.
  const anahtar = i.online?.platform?.anahtar;
  if (anahtar && anahtar !== 'yemeksepeti') return kurus(m);
  const l = Number(i.online?.liste) || 0;
  const kayitli = i.online?.ind;
  const ind = Number.isFinite(Number(kayitli)) && kayitli !== undefined && kayitli !== null ? Number(kayitli) : (l > 0 && Math.abs(kurus(l * 0.8) - m) < 0.011 ? 0.2 : 0);
  if (ind > 0 && l > 0 && Math.abs(kurus(l * (1 - ind)) - m) < 0.011) return l;
  return ind > 0 && ind < 1 ? kurus(m / (1 - ind)) : m;
}
export function onlineOzet(items) {
  const online = (items || []).filter((i) => i.online && !i.note);
  const musteri = kurus(online.reduce((t, i) => t + musteriTutari(i), 0));
  const ara = kurus(online.reduce((t, i) => t + araTutar(i), 0));
  const net = online.length ? yatanTutar(musteri, kalemOrani(online)) : 0;
  const platform = online.find((i) => i.online.platform)?.online.platform || null;
  return { adet: online.length, musteri, ara, net, platform };
}

// Müşteri platformda YEMEK KARTIYLA ödediyse: parayı platform değil yemek kartı şirketi öder (müşteri tutarının tamamı),
// platform ise komisyonunu (iletim + dağıtım + KDV, stopaj yok) bizden alacak yazar.
export function yemekKartiOzet(items) {
  const online = (items || []).filter((i) => i.online && !i.note);
  const musteri = kurus(online.reduce((t, i) => t + musteriTutari(i), 0));
  if (!online.length) return { musteri: 0, borc: 0, net: 0, paylar: new Map() };
  const d = yatanDetay(musteri, kalemOrani(online));
  const borc = kurus(d.komisyon + d.vale + d.kdv);
  const net = kurus(musteri - borc);
  // Satış günlüğü için net tutar kalemlere müşteri tutarı oranında paylaştırılır (kuruş farkı son kaleme)
  const paylar = new Map();
  let kalan = net;
  online.forEach((i, k) => {
    const pay = k === online.length - 1 ? kurus(kalan) : kurus(musteri > 0 ? (musteriTutari(i) / musteri) * net : 0);
    paylar.set(i.id, pay);
    kalan = kurus(kalan - pay);
  });
  return { musteri, borc, net, paylar };
}
export const musteriTutariKalem = musteriTutari;

// Yatacak tutarı kalemlere paylaştırır (cari hareketi / satış günlüğü için); toplamı onlineOzet().net ile birebir aynı.
export function netDagit(items) {
  const online = (items || []).filter((i) => i.online && !i.note);
  const { net } = onlineOzet(online);
  const oran = kalemOrani(online);
  const m = new Map();
  let kalan = net;
  // Her kalem kendi yatacak tutarını alır; sipariş toplamıyla aradaki kuruş farkı son kaleme yazılır.
  online.forEach((i, k) => {
    const pay = k === online.length - 1 ? kurus(kalan) : yatanTutar(musteriTutari(i), oran);
    m.set(i.id, pay);
    kalan = kurus(kalan - pay);
  });
  return m;
}

// Sepetteki online kalemlerin fiyatını (yatacak tutar) sipariş toplamıyla kuruşu kuruşuna eşitler.
export function onlineFiyatla(items) {
  if (!(items || []).some((i) => i.online && !i.note)) return items;
  const paylar = netDagit(items);
  return items.map((i) => (paylar.has(i.id) && paylar.get(i.id) !== i.fiyat ? { ...i, fiyat: paylar.get(i.id) } : i));
}

export const adetYaz = (n) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(Number(n) || 0);
