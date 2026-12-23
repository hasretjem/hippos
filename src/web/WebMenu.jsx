import { useEffect, useMemo, useRef, useState } from 'react';
import YapVideoDuzenle from './YapVideoDuzenle';
import SalataAyarlari from './SalataAyarlari';
import EkmekKartlari from './EkmekKartlari';
import BalikGunu, { GrupBannerAyari } from './BalikGunu';
import { AlertTriangle, ArrowLeft, ArrowUpNarrowWide, ListTree, Eye, EyeOff, Image as ImageIcon, Plus, Settings2, Upload, X } from 'lucide-react';
import '../pages/Muhasebe2/Muhasebe2.css';
import './webMenu.css';
import { dekupeYukle, fotoYukle, webAktif, webAyarKaydet } from './webApi';
import Surukle from './Surukle';
import {
  AD_YERI_ADLARI, AD_YERLERI, KAT_ALT_BASLIK, MALZEME_GRUPLARI, SITE_VARSAYILAN, WEB_KATEGORILER, boyAdi, gecerliYer, katAltlari, boyAyari, boyCiftleri, boyFiyati, byoOlustur, guncelOlmayanlar,
  grupRengi, grupTahmin, malzemeFotoAnahtari, noktaTemizle, urunTekrarlari, olIcecekleri, siraliKategoriler, siteAyari, tabakOlustur, urunToplami, varsayilanYer, yuvarla5,
  hazirSalataVarsayilanFoto, salataAyari,
} from './webMenu';

// Malzeme fotoğrafı önizlemesi: arka planı silinmişse grup renginde daire (sitedeki gibi)
function MalzemeFoto({ ay, ad, adas, buyuk }) {
  const kaynak = ay.foto ? ay : adas;
  const dekupe = !!(kaynak?.foto && kaynak.dekupe);
  const g = kaynak?.grup || ay.grup || grupTahmin(ad);
  const stil = dekupe && g !== 'yok' ? { background: grupRengi(g) } : undefined;
  const sinif = buyuk ? 'wm-onizleme-kap yuvarlak' : 'wm-foto yuvarlak';
  return (
    <span className={`${sinif} ${dekupe ? 'dekupe' : ''} ${!ay.foto && adas ? 'adas' : ''}`} style={stil} title={!ay.foto && adas ? 'Aynı adlı malzemenin fotoğrafı kullanılıyor' : undefined}>
      {kaynak?.foto ? <img src={fotoAdres(kaynak.foto)} alt="" /> : <ImageIcon size={buyuk ? 28 : 18} />}
    </span>
  );
}
const malzAd = (x) => malzemeFotoAnahtari(x);

// Sıralama için satırın fiyatı (Hippos ürünü / platform içeceği / online sandviçin küçük ekmek fiyatı)
const satirFiyati = (x) => Number(x.es ? x.es.kucuk.fiyat : x.ol ? (x.fiyatlar?.[0]?.fiyat || x.fiyatlar?.[1]?.fiyat) : x.p?.fiyat) || 0;
const TL = (n) => `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(Number(n) || 0)} ₺`;
// Sitede ad yeri: aynı kategorideki (sitedeki kategori) diğer ürünlerin ayarlarına da yazar
function adYeriHedefleri(web, key, tur) {
  const urunler = web?.menu?.urunler || [];
  const kat = urunler.find((u) => u.key === key)?.kat || (tur === 'sandvic' ? 'sandvic' : null);
  if (!kat) return { kat: null, liste: [] };
  return { kat, liste: urunler.filter((u) => u.kat === kat && u.key !== key) };
}
async function adYeriKategoriyeUygula(web, liste, adYeri) {
  const ayarlar = web?.ayarlar || {};
  for (const u of liste) {
    await webAyarKaydet(u.key, { ...(ayarlar[u.key] || {}), adYeri });
  }
  await web.ayarlariYenile();
}
const ODEME_ADLARI = { nakit: 'Nakit', kart: 'Kredi kartı', pluxee: 'Pluxee (Sodexo)', multinet: 'Multinet', edenred: 'Edenred (Ticket)', setcard: 'Setcard', metropol: 'Metropol', tokenflex: 'Tokenflex' };

// Fotoğraflar sipariş sitesinin /foto klasöründen gelir; tam adres de yazılabilir.
const SITE = 'https://perpasandvic.com';
// (yüklenen fotoğraflar '/f/…' yoluyla bu siteden sunulur)
export const fotoAdres = (f) => (/^https?:\/\//.test(f) ? f : `${SITE}${f.startsWith('/') ? '' : '/foto/'}${f}`);

// Ayarlar › Web Menü: müşteri sipariş sitesindeki her şey buradan yönetilir.
export default function WebMenu({ data, onNavigate }) {
  const web = data.web;
  const ayarlar = web?.ayarlar || {};
  const ol = web?.ol;
  const products = data.products || [];
  const byId = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);
  const [secili, setSecili] = useState(null);
  const [filtre, setFiltre] = useState('');
  const [ekleKat, setEkleKat] = useState(null);
  const [siteAcik, setSiteAcik] = useState(false);
  // Menü Düzenleme'den bir bölüme yönlendirildiyse: geri düğmesi oraya döner, sayfa o bölüme kayar
  const [geriSayfa] = useState(() => {
    try { const g = sessionStorage.getItem('wm_geri'); sessionStorage.removeItem('wm_geri'); return g || 'settings'; } catch { return 'settings'; }
  });
  useEffect(() => {
    let hedef = null;
    try { hedef = sessionStorage.getItem('wm_git'); sessionStorage.removeItem('wm_git'); } catch { /* */ }
    if (!hedef) return undefined;
    let n = 0;
    const t = setInterval(() => {
      const el = document.getElementById(hedef);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); clearInterval(t); }
      if (++n > 20) clearInterval(t);
    }, 150);
    return () => clearInterval(t);
  }, []);
  const geriAdi = geriSayfa === 'products' ? 'Menü Düzenleme' : 'Ayarlar';

  const aktifUrunler = useMemo(() => products.filter((p) => !p.isAzVariant && String(p.durum).toUpperCase() === 'AKTIF' && Number(p.fiyat) > 0), [products]);
  const [tumYemekler, setTumYemekler] = useState(false);
  // Bugün mutfakta olmayan (PASIF) sıcak yemekler — "Bugün mutfakta olmayanları da göster" açıkken listelenir
  const pasifYemekler = useMemo(() => (tumYemekler
    ? products.filter((p) => p.kategori === 'YEMEKLER' && !p.isAzVariant && String(p.durum).toUpperCase() !== 'AKTIF' && Number(p.fiyat) > 0)
    : []), [products, tumYemekler]);
  const kategoriListesi = useMemo(() => siraliKategoriler(ayarlar), [ayarlar]);
  const satirlar = useMemo(() => {
    const liste = [];
    const esler = boyCiftleri(products);
    [...aktifUrunler, ...pasifYemekler].forEach((p) => {
      const bugunYok = String(p.durum).toUpperCase() !== 'AKTIF';
      const es = esler.get(String(p.id));
      if (es && es.ana.id !== p.id) return; // küçük boy, büyüğün satırında
      const key = `p:${p.id}`;
      const ay = ayarlar[key] || {};
      const yer = gecerliYer(ay.kat ? [ay.kat, ay.alt || null] : varsayilanYer(p), kategoriListesi);
      if (!yer) return;
      const otomatikKapali = !ay.kat && ayarlar[`kat:${yer[0]}`]?.otomatik === false;
      liste.push({ key, p, es, ay, kat: yer[0], alt: yer[1], ad: ay.ad || (es ? es.ad : noktaTemizle(p.satisAdi || p.ad)), elle: !!ay.kat, otomatikKapali, bugunYok, sira: Number((es ? es.kucuk : p).menuSirasi) || 0, gm: p.kategori === 'YEMEKLER' && p.gununMenusuSira != null ? Number(p.gununMenusuSira) : null });
    });
    return liste;
  }, [aktifUrunler, pasifYemekler, ayarlar, products, kategoriListesi]);
  const sablonlar = ayarlar.secenekler?.sablonlar || [];
  const [sablonSecili, setSablonSecili] = useState(null);
  const [altDuzen, setAltDuzen] = useState(null);

  const byoHam = useMemo(() => byoOlustur(products, {}), [products]);
  const malzemeler = [...byoHam.ekmekler, ...byoHam.malzemeler];
  const tabakHam = useMemo(() => tabakOlustur(products, { siralama: ayarlar.siralama }), [products, ayarlar.siralama]);
  // Aynı adlı malzemeler (sandviç ↔ tabak) fotoğrafı paylaşır: ad → fotoğraflı ayar
  const malzemeAdas = useMemo(() => {
    const m = new Map();
    [...malzemeler, ...tabakHam.malzemeler].forEach((x) => {
      const ay = ayarlar[x.key] || {};
      const ad = malzAd(ay.ad || x.ad);
      if (ay.foto && !m.has(ad)) m.set(ad, ay);
    });
    return m;
  }, [malzemeler, tabakHam, ayarlar]);
  const siralama = ayarlar.siralama || {};
  const olSatirlari = useMemo(() => (ol?.sandvicler || []).map((s, i) => {
    const ay = ayarlar[`ol:${s.id}`] || {};
    const fiyatlar = ['normal', 'buyuk'].map((b) => {
      const cfg = boyAyari(ay, { ...(s[b] || {}), __boy: b });
      return { b, ...boyFiyati(cfg, byId), cfg };
    });
    return { key: `ol:${s.id}`, ol: s, ay, ad: ay.ad || s.ad, fiyatlar, sira: -1000 + i };
  }), [ol, ayarlar, byId]);
  const icecekSatirlari = useMemo(() => olIcecekleri(ol, products, ayarlar).map((d) => ({ ...d, icecek: true })), [ol, products, ayarlar]);
  const eslesmeyenIcecek = icecekSatirlari.filter((d) => !d.p && !d.ay.gizli);
  const eskiFiyatlar = useMemo(() => guncelOlmayanlar(ol, products, ayarlar), [ol, products, ayarlar]);

  if (!webAktif) {
    return (
      <div className="m2-shell wm-shell">
        <button className="m2-back" onClick={() => onNavigate(geriSayfa)}><ArrowLeft size={16} /> {geriAdi}</button>
        <h1 className="m2-title">Site Ayarları</h1>
        <p className="wm-uyari">Web sipariş bağlantısı kurulmamış (VITE_WEB_KASA_ANAHTARI eksik).</p>
      </div>
    );
  }

  const ara = filtre.trim().toLocaleLowerCase('tr-TR');
  const uyar = (ad) => !ara || String(ad).toLocaleLowerCase('tr-TR').includes(ara);
  async function kaydet(key, ayar) {
    await webAyarKaydet(key, ayar);
    await web.ayarlariYenile();
  }
  // Ürünün sitede görünen fotoğrafı: yüklenen fotoğraf; hazır salatalarda yoksa sitedeki hazır kase fotoğrafı
  const urunFotosu = (x) => x.ay?.foto || (x.kat === 'salata' ? (salataAyari(ayarlar).hazirFoto[x.key] || hazirSalataVarsayilanFoto(x.p?.ad || x.ad)) : null);
  async function siraKaydet(degisiklik) {
    await kaydet('siralama', { ...siralama, ...degisiklik });
  }
  // Sıcak yemeklerin sırası = Günün Menüsü sırası (Hippos ürünündeki tür numarası: 1 etli, 3 köfte, 4 tavuk… gibi)
  // + aynı numaralılar kendi aralarında Web Menü'de sürüklenen sırayla.
  // Sürükleyince: sitedeki ince sıra kaydedilir; bir yemek başka numaralı yemeklerin arasına taşındıysa
  // numarası komşusununkine çevrilir (Ürünler sayfası ve Günün Menüsü görseli de buna göre değişir).
  // Yerinde kalan yemeklerin numaralarına dokunulmaz.
  function gmSiraKaydet(grupKey, yeniKeys) {
    siraKaydet({ urunler: { ...(siralama.urunler || {}), [grupKey]: yeniKeys } });
    const hedef = yeniKeys.map((key) => satirlar.find((x) => x.key === key)?.p).filter((p) => p && p.kategori === 'YEMEKLER');
    if (hedef.length < 2) return;
    const SON = 1e9;
    const vals = hedef.map((p) => (p.gununMenusuSira == null ? SON : Number(p.gununMenusuSira)));
    // En uzun azalmayan alt dizi: bu yemekler numaralarını korur
    const n = vals.length;
    const uz = Array(n).fill(1);
    const once = Array(n).fill(-1);
    for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) if (vals[b] <= vals[a] && uz[b] + 1 > uz[a]) { uz[a] = uz[b] + 1; once[a] = b; }
    let son = 0;
    for (let a = 1; a < n; a++) if (uz[a] >= uz[son]) son = a;
    const koru = new Set();
    for (let a = son; a >= 0; a = once[a]) koru.add(a);
    const yeni = [];
    for (let a = 0; a < n; a++) {
      if (koru.has(a)) { yeni[a] = vals[a]; continue; }
      if (a > 0) { yeni[a] = yeni[a - 1]; continue; }
      let b = a + 1;
      while (b < n && !koru.has(b)) b++;
      yeni[a] = b < n ? vals[b] : vals[a];
    }
    hedef.forEach((p, a) => {
      if (yeni[a] !== vals[a]) data.updateProduct(p.id, { gununMenusuSira: yeni[a] === SON ? null : yeni[a] });
    });
  }
  async function katAyar(katKey, alan, deger) {
    const mevcut = ayarlar[`kat:${katKey}`] || {};
    await kaydet(`kat:${katKey}`, { ...mevcut, [alan]: deger });
  }
  // Zam sonrası: elle fiyatı ürünlerle aynı oranda güncelle
  async function fiyatiGuncelle(u) {
    const ay = ayarlar[u.key] || {};
    const s = ol.sandvicler.find((x) => `ol:${x.id}` === u.key);
    const cfg = boyAyari(ay, { ...(s?.[u.boy] || {}), __boy: u.boy });
    await kaydet(u.key, { ...ay, fiyat: { ...(ay.fiyat || {}), [u.boy]: { ...cfg, tutar: u.oneri, taban: u.toplam } } });
  }
  const site = siteAyari(ayarlar);

  return (
    <div className="m2-shell wm-shell">
      <button className="m2-back" onClick={() => onNavigate(geriSayfa)}><ArrowLeft size={16} /> {geriAdi}</button>
      <h1 className="m2-title">
        Site Ayarları
        <small>Perpa Sandviç sitesinin görünümü · değişiklikler birkaç saniyede siteye geçer</small>
      </h1>

      <details className="wm-yardim">
        <summary>Bu sayfa ne işe yarar?</summary>
        <ul>
          <li><span className="etk etk-site">Sadece site</span> Buradaki her şey sadece Perpa Sandviç sitesini değiştirir. Kasadaki ad, fiyat ve satış etkilenmez.</li>
          <li><b>Ürünün adı, fiyatı, açık/kapalı:</b> <button type="button" className="pr-link" onClick={() => onNavigate('products')}>Menü Düzenleme</button> sayfasında (kasa + site). Bir ürünün sitedeki ayarlarını orada her ürünün altındaki “Sitede…” düğmesinden de açabilirsin.</li>
          <li><b>Site ayarları (dişli düğme):</b> sipariş alımı açık/kapalı, saatler, ödeme yolları, ana sayfada saate göre öne çıkan kategori, banner ve duyuru.</li>
          <li><b>Grup Siparişi Banner'ı:</b> ana sayfadaki grup siparişi fotoğrafı ve yazısı.</li>
          <li><b>Balık Günü:</b> sitedeki banner ve ayırtma formu. O hafta balık yoksa “Bu hafta balık yok”a bas, haftaya kendiliğinden açılır.</li>
          <li><b>Kategori kutuları:</b> dokununca ana sayfa kartının fotoğrafı ve alt başlığı; ⋮⋮ tutamaktan sürükleyince sitedeki kategori sırası.</li>
          <li><b>Hippos'tan otomatik al:</b> açıkken o Hippos kategorisindeki ürünler siteye kendiliğinden gelir; kapalıysa sadece “Hippos'tan ürün ekle” ile seçtiklerin görünür.</li>
          <li><b>Alt kategoriler:</b> sitedeki alt başlıkları ekle, adlandır, sil. Ürünün alt kategorisini satırındaki açılır listeden seçersin.</li>
          <li><b>Ürün satırı:</b> dokun → fotoğraf, açıklama, seçenekler; 👁 → sitede gizle/göster; ⋮⋮ → sitedeki sırası; “Fiyata göre sırala” → grubu ucuzdan pahalıya dizer.</li>
          <li><b>Seçenek şablonları:</b> salata ekstraları gibi seçim grupları; ürüne bağlamak için ürüne dokunup “Seçenekler”den işaretle.</li>
        </ul>
      </details>

      {eskiFiyatlar.length > 0 && (
        <section className="wm-bolum wm-zam">
          <h2><AlertTriangle size={20} /> Zam sonrası güncellenmemiş fiyatlar</h2>
          <p className="wm-aciklama">Bu sandviçlerde fiyatı elle yazmıştın; içindeki ürünlerin fiyatı o günden beri değişti.</p>
          {eskiFiyatlar.map((u) => (
            <div key={`${u.key}-${u.boy}`} className="wm-zam-satir">
              <span className="wm-ad">{u.ad} · {boyAdi(u.boy)}</span>
              <span className="wm-fiyat">Ürünler {TL(u.taban)} → {TL(u.toplam)}</span>
              <button className="wm-kucuk-btn" onClick={() => fiyatiGuncelle(u)}>Aynı oranda güncelle: {TL(u.oneri)}</button>
            </div>
          ))}
        </section>
      )}

      {eslesmeyenIcecek.length > 0 && (
        <section className="wm-bolum wm-zam">
          <h2><AlertTriangle size={20} /> Hippos karşılığı seçilmemiş içecekler</h2>
          <p className="wm-aciklama">Bunlar sitede görünmüyor: {eslesmeyenIcecek.map((d) => d.ad).join(', ')}. İçecekler bölümünden tıklayıp karşılığını seç.</p>
        </section>
      )}

      <div className="wm-ust-satir">
        <input className="wm-ara" placeholder="Ürün ara…" value={filtre} onChange={(e) => setFiltre(e.target.value)} />
        <button className="wm-kucuk-btn" onClick={async () => { await web.ayarlariYenile(); setSiteAcik(true); }}><Settings2 size={16} /> Site ayarları</button>
        {!site.siparisAcik && <span className="wm-rozet-kirmizi">Sipariş alımı KAPALI</span>}
      </div>

      <BalikGunu ayarlar={ayarlar} products={products} fotoAdres={fotoAdres} kaydet={(v) => kaydet('balik', v)} />
      <GrupBannerAyari ayarlar={ayarlar} acik={site.bannerGrup !== false} fotoAdres={fotoAdres} kaydet={(v) => kaydet('grupBanner', v)} />

      <section className="wm-bolum">
        <h2>Kategoriler</h2>
        <p className="wm-aciklama">⋮⋮ tutamaktan tutup sürükleyerek sırala. Bu sıra sitedeki ana sayfa kutularına ve kategori şeridine uygulanır. Fotoğraf için kutuya tıkla.</p>
        <Surukle
          className="wm-kat-satir"
          ogeler={kategoriListesi}
          anahtar={(k) => k.key}
          onDegis={(yeni) => siraKaydet({ kategoriler: yeni })}
          ciz={(k, tutamak) => (
            <div className="wm-kat-kap">
              {tutamak}
              <button className="wm-kat" onClick={() => setSecili({ key: `kat:${k.key}`, ad: k.ad, tur: 'kat' })}>
                {ayarlar[`kat:${k.key}`]?.foto ? <img src={fotoAdres(ayarlar[`kat:${k.key}`].foto)} alt="" /> : <ImageIcon size={20} />}
                <span>{k.ad}</span>
              </button>
            </div>
          )}
        />
      </section>

      {kategoriListesi.map((k) => {
        const otomatik = ayarlar[`kat:${k.key}`]?.otomatik !== false;
        const olAcik = ayarlar['kat:sandvic']?.olSandvic !== false;
        const altlar = k.altlar.length ? k.altlar.filter(([a]) => a !== 'yap') : [[null, '']];
        return (
          <section key={k.key} className="wm-bolum">
            <div className="wm-bolum-ust">
              <h2>{k.ad}</h2>
              <label className="wm-anahtar" title="Kapatırsan bu kategoride sadece elle eklediğin ürünler görünür">
                <input type="checkbox" checked={otomatik} onChange={(e) => katAyar(k.key, 'otomatik', e.target.checked)} /> Hippos'tan otomatik al
              </label>
              {k.key === 'icecek' && (
                <label className="wm-anahtar">
                  <input type="checkbox" checked={ayarlar['kat:icecek']?.olIcecek !== false} onChange={(e) => katAyar('icecek', 'olIcecek', e.target.checked)} /> Online Sipariş içecekleri
                </label>
              )}
              {k.key === 'sandvic' && (
                <label className="wm-anahtar">
                  <input type="checkbox" checked={olAcik} onChange={(e) => katAyar('sandvic', 'olSandvic', e.target.checked)} /> Online Sipariş sandviçleri
                </label>
              )}
              <button className="wm-kucuk-btn" onClick={() => setEkleKat(k.key)}><Plus size={16} /> Hippos'tan ürün ekle</button>
              <button className="wm-kucuk-btn" onClick={() => setAltDuzen(k)}><ListTree size={16} /> Alt kategoriler</button>
            </div>

            {k.key === 'sicak' && (
              <label className="wm-anahtar wm-tum-yemek">
                <input type="checkbox" checked={tumYemekler} onChange={(e) => setTumYemekler(e.target.checked)} /> Bugün mutfakta olmayanları da göster ({products.filter((p) => p.kategori === 'YEMEKLER' && !p.isAzVariant && String(p.durum).toUpperCase() !== 'AKTIF').length} yemek)
              </label>
            )}
            {k.key === 'sicak' && <p className="wm-aciklama">Sıcak yemekler Günün Menüsü sırasıyla dizilir (Ürünler sayfasındaki "günün menüsü sırası"). Bir yemeği farklı sıradaki yemeklerin arasına sürüklersen onun günün menüsü sırası da değişir, görsel de öyle çıkar. Aynı sıradakiler arasındaki dizilişin de hatırlanır; yarın mutfak hangi yemekleri gönderirse göndersin bu düzenle gelir.</p>}
            {k.altlar.length > 1 && (
              <div className="wm-alt-sira">
                <span className="wm-aciklama">Alt kategori sırası:</span>
                <Surukle
                  className="wm-alt-haplar"
                  ogeler={k.altlar}
                  anahtar={(a) => a[0]}
                  onDegis={(yeni) => siraKaydet({ altlar: { ...(siralama.altlar || {}), [k.key]: yeni } })}
                  ciz={(a, tutamak) => <span className="wm-alt-hap">{tutamak}{a[1]}</span>}
                />
              </div>
            )}

            {altlar.map(([a, ad]) => {
              const grupKey = `${k.key}/${k.altlar.length ? a : '_'}`;
              const satirlarGrup = [
                ...(k.key === 'sandvic' && a === 'hazir' ? olSatirlari : []),
                ...(k.key === 'icecek' && a === 'soguk' && ayarlar['kat:icecek']?.olIcecek !== false ? icecekSatirlari : []),
                ...satirlar.filter((s) => s.kat === k.key && (k.altlar.length ? s.alt === a : true)),
              ].filter((s) => uyar(s.ad));
              const kayitli = siralama.urunler?.[grupKey] || [];
              const gmGrup = k.key === 'sicak';
              const sirali = [...satirlarGrup].sort((x, y) => {
                const ix = kayitli.indexOf(x.key);
                const iy = kayitli.indexOf(y.key);
                const ince = (ix >= 0 ? ix : 10000 + x.sira) - (iy >= 0 ? iy : 10000 + y.sira);
                return gmGrup ? ((x.gm ?? 999) - (y.gm ?? 999)) || ince : ince;
              });
              if (!sirali.length) return null;
              const siraDegis = (yeni) => (gmGrup ? gmSiraKaydet(grupKey, yeni) : siraKaydet({ urunler: { ...(siralama.urunler || {}), [grupKey]: yeni } }));
              const fiyatSirala = () => siraDegis([...sirali].sort((x, y) => satirFiyati(x) - satirFiyati(y)).map((x) => x.key));
              return (
                <div key={a || '_'}>
                  <div className="wm-grup-ust">
                    {ad ? <h3>{ad}</h3> : <span />}
                    <button className="wm-kucuk-btn" onClick={fiyatSirala}><ArrowUpNarrowWide size={15} /> Fiyata göre sırala</button>
                  </div>
                  <Surukle
                    ogeler={sirali}
                    anahtar={(x) => x.key}
                    onDegis={siraDegis}
                    ciz={(x, tutamak) => (x.icecek ? (
                      <div className={`wm-satir ${x.ay.gizli || !x.p ? 'gizli' : ''}`}>
                        {tutamak}
                        <button className="wm-satir-ic" onClick={() => setSecili({ key: x.key, ad: x.ad, tur: 'icecek', varsayilanAd: x.x.ad, urunId: x.urunId })}>
                          <span className="wm-foto">{x.ay.foto ? <img src={fotoAdres(x.ay.foto)} alt="" /> : <ImageIcon size={18} />}</span>
                          <span className="wm-ad">{x.ad}<em> · {x.p ? `kasada: ${noktaTemizle(x.p.ad)}` : 'Hippos karşılığı seçilmedi — sitede görünmez'}</em></span>
                          <span className="wm-fiyat">{x.p ? TL(x.p.fiyat) : '—'}</span>
                          {x.ay.gizli ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    ) : x.ol ? (
                      <div className={`wm-satir ${x.ay.gizli || !olAcik ? 'gizli' : ''}`}>
                        {tutamak}
                        <button className="wm-satir-ic" onClick={() => setSecili({ key: x.key, ad: x.ad, tur: 'sandvic', varsayilanAd: x.ol.ad, ol: x.ol })}>
                          <span className="wm-foto">{x.ay.foto ? <img src={fotoAdres(x.ay.foto)} alt="" /> : <ImageIcon size={18} />}</span>
                          <span className="wm-ad">{x.ad}<em> · online sandviç</em></span>
                          <span className="wm-fiyat">
                            {x.fiyatlar.map((f) => (
                              <span key={f.b} className={f.uyari ? 'wm-eski' : ''}>
                                {f.b === 'normal' ? 'Küçük' : 'Büyük'} {f.fiyat > 0 ? TL(f.fiyat) : '—'}{f.cfg.mod === 'manuel' ? (f.cfg.oto ? ' (elle·oto)' : ' (elle)') : ''}{f.uyari ? ' ⚠' : ''}
                                {f.b === 'normal' ? ' · ' : ''}
                              </span>
                            ))}
                          </span>
                          {x.ay.gizli ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    ) : (
                      <div className={`wm-satir ${x.ay.gizli || x.otomatikKapali ? 'gizli' : ''} ${x.bugunYok ? 'bugun-yok' : ''}`}>
                        {tutamak}
                        <button className="wm-satir-ic" onClick={() => setSecili({ key: x.key, ad: x.ad, tur: 'urun', p: x.p, kat: x.kat, alt: x.alt })}>
                          <span className="wm-foto">{urunFotosu(x) ? <img src={fotoAdres(urunFotosu(x))} alt="" /> : <ImageIcon size={18} />}</span>
                          <span className="wm-ad">{x.ad}{x.bugunYok ? <em className="wm-bugun-yok"> · bugün yok</em> : ''}{x.elle ? <em> · elle eklendi</em> : ''}{x.otomatikKapali ? <em> · otomatik kapalı</em> : ''}{!x.ay.icerik ? <em> · içerik yok</em> : ''}{x.ay.secenekler?.length ? <em> · {x.ay.secenekler.map((id) => sablonlar.find((t) => t.id === id)?.ad).filter(Boolean).join(', ')}</em> : ''}</span>
                          <span className="wm-fiyat">{x.es ? `Küçük ${TL(x.es.kucuk.fiyat)} · Büyük ${TL(x.es.buyuk.fiyat)}` : <>{TL(x.p.fiyat)}{x.p.azPorsiyon && x.p.azFiyat ? ` / az ${TL(x.p.azFiyat)}` : ''}</>}</span>
                          {x.ay.gizli ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                        {altlar.length > 1 && (
                          <select className="wm-alt-sec" value={x.alt || ''} title="Alt kategori" onChange={(e) => kaydet(x.key, { ...x.ay, kat: k.key, alt: e.target.value })}>
                            {altlar.map(([ak, aad]) => <option key={ak} value={ak}>{aad}</option>)}
                          </select>
                        )}
                      </div>
                    ))}
                  />
                </div>
              );
            })}
            {k.key === 'sandvic' && !ol && <p className="wm-aciklama">Online Sipariş verisi yükleniyor…</p>}
          </section>
        );
      })}

      <section className="wm-bolum">
        <h2>Kendi Yap Kartları</h2>
        <p className="wm-aciklama">Sandviç, Kahvaltı ve Salatalar menüsündeki "Kendi … yap" kartlarının üstündeki kısa video. Yükle, baştan ve sondan kısalt, çerçevenin içinde sürükleyip büyüt/küçült. Video değişmez; sadece ayar kaydedilir, istediğin zaman geri alırsın.</p>
        <div className="yv-izgara">
          {['sandvic', 'tabak', 'salata'].map((t) => (
            <YapVideoDuzenle key={t} tur={t} ayar={ayarlar[`yap:${t}`]} adres={fotoAdres} kaydet={kaydet} />
          ))}
        </div>
      </section>

      <section className="wm-bolum" id="wm-salata">
        <h2>Kendi Salatanı Yap</h2>
        <p className="wm-aciklama">Sitedeki salata ekranının malzemeleri, fiyat bağlantıları ve fotoğrafları. Sıra okları ekrandaki sırayı değiştirir; göz düğmesi malzemeyi silmeden gizler. Değişiklikler <b>Kaydet</b>'e basınca siteye geçer.</p>
        <SalataAyarlari ayarlar={ayarlar} products={products} menu={web.menu} adres={fotoAdres} kaydet={kaydet} />
      </section>

      <section className="wm-bolum" id="wm-ekmek-kartlari">
        <h2>Ekmek Kartları</h2>
        <p className="wm-aciklama">Sandviç sayfasında ve Kendi Sandviçini Yap'ta yan yana duran 4 ekmek. Müşteri birini seçer, fiyat o ekmeğin boyundan gelir. Fotoğraf: kare, düz beyaz zemin, 4'ü aynı açıdan; <b>"Arka planı silerek yükle"</b> ile yüklersen iki sayfada da kesilmeden görünür. Kartta kısa ad, seçilince tam ad yazar.</p>
        <EkmekKartlari web={web} adres={fotoAdres} />
      </section>

      <section className="wm-bolum">
        <div className="wm-grup-ust">
          <h2>Seçenek Şablonları</h2>
          <button className="wm-kucuk-btn" onClick={() => setSablonSecili({ id: `s${Date.now().toString(36)}`, ad: '', zorunlu: false, min: 0, max: 0, tekrar: false, secenekler: [], yeni: true })}><Plus size={16} /> Yeni şablon</button>
        </div>
        <p className="wm-aciklama">Ekstralar, sos seçimi gibi seçenek grupları. Bir şablonu ürüne bağlamak için ürüne tıklayıp "Seçenekler" kısmından işaretle. Hippos ürünü olan seçenekler kasaya ayrı satır girer, fiyatı Hippos'tan gelir.</p>
        {!sablonlar.length && <p className="wm-aciklama">Henüz şablon yok.</p>}
        {sablonlar.map((t) => {
          const kullanan = satirlar.filter((x) => x.ay.secenekler?.includes(t.id)).length;
          return (
            <button key={t.id} className="wm-satir" onClick={() => setSablonSecili(t)}>
              <span className="wm-ad">{t.ad || 'Adsız şablon'}<em> · {(t.secenekler || []).length} seçenek · {t.zorunlu ? `zorunlu, en az ${Math.max(1, Number(t.min) || 1)}` : 'isteğe bağlı'}{Number(t.max) > 0 ? `, en çok ${t.max}` : ''} · {kullanan} üründe</em></span>
            </button>
          );
        })}
      </section>

      <section className="wm-bolum">
        <h2>Kendi Sandviçini Yap — ekmek ve malzemeler</h2>
        <p className="wm-aciklama">Online sandviçlerde "ekstra malzeme" olarak da bu liste çıkar. Aynı adlı malzemeye (ör. Domates) bir kez fotoğraf yüklemek yeter; Kendi Tabağını Yap'ta da görünür.</p>
        {malzemeler.filter((m) => uyar(m.ad)).map((m) => {
          const ay = ayarlar[m.key] || {};
          return (
            <button key={m.key} className={`wm-satir ${ay.gizli ? 'gizli' : ''}`} onClick={() => setSecili({ key: m.key, ad: ay.ad || m.ad, tur: 'malzeme', varsayilanAd: m.ad })}>
              <MalzemeFoto ay={ay} ad={ay.ad || m.ad} adas={malzemeAdas.get(malzAd(ay.ad || m.ad))} />
              <span className="wm-ad">{ay.ad || m.ad}</span>
              <span className="wm-fiyat">K {m.fiyat.normal != null ? TL(m.fiyat.normal) : '—'} · B {m.fiyat.buyuk != null ? TL(m.fiyat.buyuk) : '—'}</span>
              {ay.gizli ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          );
        })}
      </section>

      <section className="wm-bolum">
        <div className="wm-grup-ust">
          <h2>Kendi Tabağını Yap — kahvaltı çeşitleri</h2>
          <button className="wm-kucuk-btn" onClick={() => siraKaydet({ urunler: { ...(siralama.urunler || {}), 'kahvalti/yap': [...tabakHam.malzemeler].sort((x, y) => x.fiyat - y.fiyat).map((m) => m.key) } })}><ArrowUpNarrowWide size={15} /> Fiyata göre sırala</button>
        </div>
        <p className="wm-aciklama">⋮⋮ tutamaktan sürükleyerek sitedeki sırayı değiştirebilirsin; kasadaki sıra değişmez.</p>
        <Surukle
          ogeler={tabakHam.malzemeler.filter((m) => uyar(m.ad))}
          anahtar={(m) => m.key}
          onDegis={(yeni) => siraKaydet({ urunler: { ...(siralama.urunler || {}), 'kahvalti/yap': yeni } })}
          ciz={(m, tutamak) => {
            const ay = ayarlar[m.key] || {};
            return (
              <div className={`wm-satir ${ay.gizli ? 'gizli' : ''}`}>
                {tutamak}
                <button className="wm-satir-ic" onClick={() => setSecili({ key: m.key, ad: ay.ad || m.ad, tur: 'malzeme', varsayilanAd: m.ad })}>
                  <MalzemeFoto ay={ay} ad={ay.ad || m.ad} adas={malzemeAdas.get(malzAd(ay.ad || m.ad))} />
                  <span className="wm-ad">{ay.ad || m.ad}</span>
                  <span className="wm-fiyat">{TL(m.fiyat)}</span>
                  {ay.gizli ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            );
          }}
        />
      </section>

      {secili && (
        <Duzenle
          key={secili.key}
          secili={secili}
          ayar={ayarlar[secili.key] || {}}
          tumUrunler={[...satirlar, ...(ol?.sandvicler || []).map((s) => ({ key: `ol:${s.id}`, ad: ayarlar[`ol:${s.id}`]?.ad || s.ad }))]}
          products={aktifUrunler}
          byId={byId}
          sablonlar={sablonlar}
          kategoriler={kategoriListesi}
          kapat={() => setSecili(null)}
          kaydet={kaydet}
          web={web}
        />
      )}
      {altDuzen && (
        <AltDuzenle
          kat={altDuzen}
          altlar={katAltlari(WEB_KATEGORILER.find((x) => x.key === altDuzen.key), ayarlar).filter((a) => a[0] !== 'yap')}
          kapat={() => setAltDuzen(null)}
          kaydet={(liste) => kaydet('altlar', { ...(ayarlar.altlar || {}), [altDuzen.key]: liste })}
          varsayilana={() => { const y = { ...(ayarlar.altlar || {}) }; delete y[altDuzen.key]; return kaydet('altlar', y); }}
        />
      )}
      {sablonSecili && (
        <SablonDuzenle
          key={sablonSecili.id}
          sablon={sablonSecili}
          products={aktifUrunler}
          byId={byId}
          kapat={() => setSablonSecili(null)}
          kaydet={async (t) => {
            const yeni = { ...t };
            delete yeni.yeni;
            const liste = sablonlar.some((x) => x.id === t.id) ? sablonlar.map((x) => (x.id === t.id ? yeni : x)) : [...sablonlar, yeni];
            await kaydet('secenekler', { ...(ayarlar.secenekler || {}), sablonlar: liste });
          }}
          sil={async () => {
            await kaydet('secenekler', { ...(ayarlar.secenekler || {}), sablonlar: sablonlar.filter((x) => x.id !== sablonSecili.id) });
          }}
        />
      )}
      {ekleKat && (
        <UrunSec
          urunler={aktifUrunler}
          kat={ekleKat}
          kapat={() => setEkleKat(null)}
          sec={(p) => { setEkleKat(null); setSecili({ key: `p:${p.id}`, ad: noktaTemizle(p.satisAdi || p.ad), tur: 'urun', p, kat: ekleKat, yeniKat: ekleKat }); }}
        />
      )}
      {siteAcik && <SiteAyarlari site={site} kapat={() => setSiteAcik(false)} kaydet={(v) => kaydet('site', v)} />}
    </div>
  );
}

// Hippos'taki herhangi bir ürünü bir kategoriye eklemek için arama
function UrunSec({ urunler, kat, baslik, kapat, sec }) {
  const [ara, setAra] = useState('');
  const q = ara.trim().toLocaleLowerCase('tr-TR');
  const liste = urunler.filter((p) => !q || `${p.ad} ${p.kategori} ${p.altKategori}`.toLocaleLowerCase('tr-TR').includes(q)).slice(0, 80);
  return (
    <div className="wm-ort" onClick={kapat}>
      <div className="wm-pencere" onClick={(e) => e.stopPropagation()}>
        <h3>{baslik || `${WEB_KATEGORILER.find((k) => k.key === kat)?.ad} · Hippos'tan ürün ekle`}</h3>
        <input autoFocus placeholder="Ürün ara…" value={ara} onChange={(e) => setAra(e.target.value)} />
        <div className="wm-sec-liste">
          {liste.map((p) => (
            <button key={p.id} className="wm-satir" onClick={() => sec(p)}>
              <span className="wm-ad">{noktaTemizle(p.ad)}<em> · {p.kategori} / {p.altKategori}</em></span>
              <span className="wm-fiyat">{TL(p.fiyat)}</span>
            </button>
          ))}
        </div>
        <div className="wm-alt"><button onClick={kapat}>Kapat</button></div>
      </div>
    </div>
  );
}

const GUN_ADLARI = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const KAPANIS_EMOJILERI = ['🙏', '😊', '🙂', '😔', '❤️', '👋', '⏰', '🕒', '🛵', '🚶', '🥪', '🍲', '☕', '🌙', '🎉', '✨'];
// Kayıtlı gün listesi yoksa her gün eski tek açılış–kapanış saatiyle başlar
function gunListesi(a) {
  return GUN_ADLARI.map((_, i) => {
    const g = Array.isArray(a.gunler) ? a.gunler[i] : null;
    return { acik: g ? g.acik !== false : true, acilis: g?.acilis || a.acilis || '08:00', kapanis: g?.kapanis || a.kapanis || '17:00' };
  });
}

function SiteAyarlari({ site, kapat, kaydet }) {
  const [a, setA] = useState(() => { const b = { ...SITE_VARSAYILAN, ...site }; return { ...b, gunler: gunListesi(b) }; });
  const [kayitta, setKayitta] = useState(false);
  const mesajRef = useRef(null);
  const set = (k, v) => setA((x) => ({ ...x, [k]: v }));
  const gunSet = (i, k, v) => setA((x) => ({ ...x, gunler: x.gunler.map((g, j) => (j === i ? { ...g, [k]: v } : g)) }));
  const herGuneUygula = (i) => setA((x) => ({ ...x, gunler: x.gunler.map((g) => ({ ...g, acilis: x.gunler[i].acilis, kapanis: x.gunler[i].kapanis })) }));
  const emojiEkle = (em) => {
    const el = mesajRef.current;
    const metin = a.kapaliMesaj || '';
    const bas = el && typeof el.selectionStart === 'number' ? el.selectionStart : metin.length;
    const son = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : metin.length;
    set('kapaliMesaj', metin.slice(0, bas) + em + metin.slice(son));
    requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(bas + em.length, bas + em.length); } });
  };
  // Eski site sürümleri gün listesini bilmez: tek saat olarak ilk açık günün saatleri gider
  const kayitHali = () => { const ilk = a.gunler.find((g) => g.acik) || a.gunler[0]; return { ...a, acilis: ilk.acilis, kapanis: ilk.kapanis }; };
  const odemeDegis = (id, acik) => set('odemeler', acik ? [...new Set([...a.odemeler, id])] : a.odemeler.filter((x) => x !== id));
  return (
    <div className="wm-ort" onClick={kapat}>
      <div className="wm-pencere" onClick={(e) => e.stopPropagation()}>
        <h3>Site ayarları</h3>
        <label className="wm-onay"><input type="checkbox" checked={a.siparisAcik} onChange={(e) => set('siparisAcik', e.target.checked)} /> Sipariş alımı açık</label>
        <small className="wm-aciklama">Açıkken site, aşağıdaki gün ve saatler dışında (İstanbul saatiyle) siparişi kendiliğinden kapatır. Bu kutuyu sadece gün içinde elle kapatmak için kaldır.</small>
        <span className="wm-etiket">Sipariş saatleri</span>
        <div className="wm-gunler">
          {a.gunler.map((g, i) => (
            <div key={i} className={`wm-gun ${g.acik ? '' : 'kapali'}`}>
              <label className="wm-onay wm-gun-ad"><input type="checkbox" checked={g.acik} onChange={(e) => gunSet(i, 'acik', e.target.checked)} /> {GUN_ADLARI[i]}</label>
              {g.acik ? (
                <>
                  <input type="time" value={g.acilis} onChange={(e) => gunSet(i, 'acilis', e.target.value)} aria-label={`${GUN_ADLARI[i]} açılış`} />
                  <span>–</span>
                  <input type="time" value={g.kapanis} onChange={(e) => gunSet(i, 'kapanis', e.target.value)} aria-label={`${GUN_ADLARI[i]} kapanış`} />
                  <button type="button" className="wm-gun-hepsi" title="Bu saatleri bütün günlere uygula" onClick={() => herGuneUygula(i)}>Hepsine</button>
                </>
              ) : <em>Kapalı · sipariş alınmaz</em>}
            </div>
          ))}
        </div>
        <label>Kapanış saatinden sonra ya da elle kapatınca müşteriye gösterilecek yazı<input ref={mesajRef} value={a.kapaliMesaj} onChange={(e) => set('kapaliMesaj', e.target.value)} placeholder="Bugünlük siparişlerimiz kapandı, yarın bekleriz 🙏" /></label>
        <div className="wm-emojiler">
          {KAPANIS_EMOJILERI.map((em) => <button key={em} type="button" onClick={() => emojiEkle(em)}>{em}</button>)}
        </div>
        <small className="wm-aciklama">Emojiye basınca yazının imlecin olduğu yerine eklenir. Bilgisayarda Windows tuşu + nokta ile bütün emojiler açılır. Boş bırakırsan site “Bugünlük siparişlerimiz kapandı, yarın 08:00'de bekleriz 🙏” gibi bir yazı gösterir. Kapalı günlerde site “Bugün sipariş almıyoruz” yazar.</small>
        <label>Sıcak yemekler kaçta hazır olur? (mutfak menüyü gönderene kadar sitede “saat … gibi tekrar bakın” yazar)<input type="time" value={a.yemekSaati || '10:00'} onChange={(e) => set('yemekSaati', e.target.value)} /></label>
        <span className="wm-etiket">Ana sayfada saate göre öne çıkan kategori (büyük kart)</span>
        {(a.oneCikan || []).map((d, i) => (
          <div key={i} className="wm-one-satir">
            <input type="time" value={d.bas} onChange={(e) => set('oneCikan', a.oneCikan.map((x, j) => (j === i ? { ...x, bas: e.target.value } : x)))} />
            <span>itibaren</span>
            <select value={d.kat} onChange={(e) => set('oneCikan', a.oneCikan.map((x, j) => (j === i ? { ...x, kat: e.target.value, yedek: e.target.value === 'sicak' ? (x.yedek || 'sandvic') : undefined } : x)))}>
              {WEB_KATEGORILER.map((k) => <option key={k.key} value={k.key}>{k.ad}</option>)}
            </select>
            <button className="wm-kucuk-btn" title="Sil" onClick={() => set('oneCikan', a.oneCikan.filter((_, j) => j !== i))}><X size={14} /></button>
          </div>
        ))}
        <button className="wm-kucuk-btn" onClick={() => set('oneCikan', [...(a.oneCikan || []), { bas: '17:00', kat: 'sandvic' }].sort((x, y) => x.bas.localeCompare(y.bas)))}><Plus size={14} /> Saat dilimi ekle</button>
        <small className="wm-aciklama">Sıcak Yemekler seçili dilimde mutfak o gün menüyü göndermediyse Sandviç öne çıkar.</small>
        <label>En alttaki ince şerit kartı
          <select value={a.serit || 'icecek'} onChange={(e) => set('serit', e.target.value)}>
            {WEB_KATEGORILER.map((k) => <option key={k.key} value={k.key}>{k.ad}</option>)}
          </select>
        </label>
        <label>WhatsApp numarası (90 ile)<input inputMode="numeric" value={a.whatsapp} onChange={(e) => set('whatsapp', e.target.value.replace(/\D/g, ''))} /></label>
        <label>Ödeme yöntemleri
          <div className="wm-odemeler">
            {Object.entries(ODEME_ADLARI).map(([id, ad]) => (
              <label key={id} className="wm-onay"><input type="checkbox" checked={a.odemeler.includes(id)} onChange={(e) => odemeDegis(id, e.target.checked)} /> {ad}</label>
            ))}
          </div>
        </label>
        <label>Ana sayfa bannerları
          <div className="wm-odemeler">
            <label className="wm-onay"><input type="checkbox" checked={a.bannerGrup !== false} onChange={(e) => set('bannerGrup', e.target.checked)} /> Grup siparişi tanıtımı</label>
            <label className="wm-onay"><input type="checkbox" checked={a.bannerGunun} onChange={(e) => set('bannerGunun', e.target.checked)} /> Günün Menüsü</label>
            <label className="wm-onay"><input type="checkbox" checked={a.bannerYap} onChange={(e) => set('bannerYap', e.target.checked)} /> Kendi sandviçini yap</label>
            <label className="wm-onay"><input type="checkbox" checked={a.bannerTabak} onChange={(e) => set('bannerTabak', e.target.checked)} /> Kendi tabağını yap</label>
          </div>
        </label>
        <label>Duyuru bannerı (boş bırakırsan görünmez)<input value={a.bannerMetin} onChange={(e) => set('bannerMetin', e.target.value)} placeholder="Bugün tatlı ikramımızdır 🎁" /></label>
        <div className="wm-alt">
          <button onClick={kapat}>Vazgeç</button>
          <button className="wm-kaydet" disabled={kayitta || !a.odemeler.length} onClick={async () => { setKayitta(true); try { await kaydet(kayitHali()); kapat(); } finally { setKayitta(false); } }}>{kayitta ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </div>
    </div>
  );
}

// Bir sandviç boyunun fiyat düzenleyicisi: ürün seçerek (otomatik) ya da elle
function BoyFiyat({ boy, deger, olBoy, products, byId, degis }) {
  const cfg = deger || boyAyari({}, { ...(olBoy || {}), __boy: boy });
  const toplam = urunToplami(cfg.urunler, byId);
  const { fiyat, uyari } = boyFiyati(cfg, byId);
  const altKat = boy === 'buyuk' ? /büyük/i : /küçük/i;
  const secenek = products.filter((p) => p.kategori === 'SOĞUK SANDVİÇ' && altKat.test(p.altKategori || ''));
  const yaz = (x) => degis({ ...cfg, ...x });
  return (
    <div className="wm-boy">
      <div className="wm-boy-ust">
        <b>{boyAdi(boy)}</b>
        <span className="wm-boy-fiyat">{fiyat > 0 ? TL(fiyat) : 'Satışta yok'}</span>
      </div>
      <div className="wm-sekme">
        <button className={cfg.mod === 'urun' ? 'on' : ''} onClick={() => yaz({ mod: 'urun' })}>Ürünlerin toplamı</button>
        <button className={cfg.mod === 'manuel' ? 'on' : ''} onClick={() => yaz({ mod: 'manuel', tutar: cfg.tutar || yuvarla5(toplam), taban: toplam })}>Elle fiyat</button>
      </div>
      <div className="wm-cipler">
        {cfg.urunler.map((id, i) => (
          <span key={`${id}-${i}`} className="wm-cip">
            {noktaTemizle(byId.get(String(id))?.ad || id)} · {TL(byId.get(String(id))?.fiyat)}
            <button onClick={() => yaz({ urunler: cfg.urunler.filter((_, j) => j !== i) })}><X size={12} /></button>
          </span>
        ))}
        <select value="" onChange={(e) => { if (e.target.value) yaz({ urunler: [...cfg.urunler, Number(e.target.value)] }); }}>
          <option value="">+ Ürün ekle</option>
          {secenek.map((p) => <option key={p.id} value={p.id}>{noktaTemizle(p.ad)} · {TL(p.fiyat)}</option>)}
        </select>
      </div>
      <p className="wm-aciklama">Ürünlerin toplamı: <b>{TL(toplam)}</b> · onaylanınca kasaya bu ürünler tek tek girer.</p>
      {urunTekrarlari(cfg.urunler, byId).length > 0 && (
        <p className="wm-tekrar">
          {urunTekrarlari(cfg.urunler, byId).map((t) => <b key={t.ad}>{t.adet}× {t.ad}</b>)}
          <span>Sitede bu malzemeler “{urunTekrarlari(cfg.urunler, byId).map((t) => `${t.adet}×`).join(', ')}” çerçevesiyle görünür. Bir ürünü iki kez eklersen 2× olur.</span>
        </p>
      )}
      {cfg.mod === 'manuel' && (
        <>
          <div className="wm-iki">
            <label>Fiyat (₺)<input inputMode="decimal" value={cfg.tutar || ''} onChange={(e) => yaz({ tutar: Number(e.target.value.replace(',', '.')) || 0, taban: toplam })} /></label>
            <label className="wm-onay" style={{ alignSelf: 'end' }}><input type="checkbox" checked={cfg.oto} onChange={(e) => yaz({ oto: e.target.checked, taban: toplam })} /> Zamda ürünlerle aynı oranda otomatik artsın</label>
          </div>
          {uyari && (
            <p className="wm-uyari">
              ⚠ Ürünler {TL(uyari.taban)} iken bu fiyatı girmiştin, şimdi {TL(uyari.toplam)}.{' '}
              <button className="wm-kucuk-btn" onClick={() => yaz({ tutar: uyari.oneri, taban: uyari.toplam })}>Aynı oranda güncelle: {TL(uyari.oneri)}</button>
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Duzenle({ secili, ayar, tumUrunler, products, byId, sablonlar = [], kategoriler = WEB_KATEGORILER, kapat, kaydet, web }) {
  // Hazır salatalarda fotoğraf yüklenmemişse sitede görünen hazır kase fotoğrafı (yüklenen fotoğraf onun yerine geçer)
  const hazirFoto = secili.kat === 'salata' ? (salataAyari(web?.ayarlar || {}).hazirFoto[secili.key] || hazirSalataVarsayilanFoto(secili.p?.ad || secili.ad)) : null;
  const [yukleniyor, setYukleniyor] = useState(false);
  const [durum, setDurum] = useState('');
  const malzeme = secili.tur === 'malzeme';
  const katKart = secili.tur === 'kat';
  const dekupeOlur = malzeme || katKart;
  const [dekupeIste, setDekupeIste] = useState(() => !dekupeOlur || ayar.dekupe !== false);
  const [a, setA] = useState(() => ({ ...ayar, ...(secili.yeniKat && !ayar.kat ? { kat: secili.yeniKat } : {}) }));
  const [kayitta, setKayitta] = useState(false);
  const [hata, setHata] = useState('');
  const set = (k, v) => setA((x) => ({ ...x, [k]: v }));
  const kat = kategoriler.find((k) => k.key === (a.kat || secili.kat));
  const adYeriOlur = secili.tur === 'urun' || secili.tur === 'sandvic' || secili.tur === 'icecek';
  const hedef = useMemo(() => (adYeriOlur ? adYeriHedefleri(web, secili.key, secili.tur) : { kat: null, liste: [] }), [adYeriOlur, web, secili.key, secili.tur]);
  const hedefKatAd = kategoriler.find((k) => k.key === hedef.kat)?.ad || WEB_KATEGORILER.find((k) => k.key === hedef.kat)?.ad || '';
  const [topluSor, setTopluSor] = useState(false);
  const [topluDurum, setTopluDurum] = useState('');
  async function topluUygula() {
    const yer = a.adYeri || 'alt';
    setTopluDurum('Uygulanıyor…');
    setHata('');
    try {
      await adYeriKategoriyeUygula(web, hedef.liste, yer);
      setTopluDurum(`${hedef.liste.length} ürüne uygulandı. Bu ürün için de Kaydet'e bas.`);
    } catch (e) {
      setTopluDurum('');
      setHata(e.message || 'Uygulanamadı');
    } finally {
      setTopluSor(false);
    }
  }

  async function tamam() {
    setKayitta(true);
    setHata('');
    try {
      const temiz = Object.fromEntries(Object.entries(a).filter(([k, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length) && !(k === 'gizli' && v === false)));
      await kaydet(secili.key, temiz);
      kapat();
    } catch (e) {
      setHata(e.message || 'Kaydedilemedi');
    } finally {
      setKayitta(false);
    }
  }

  return (
    <div className="wm-ort" onClick={kapat}>
      <div className="wm-pencere" onClick={(e) => e.stopPropagation()}>
        <h3>{secili.ad}</h3>
        <p className="wm-pencere-not">
          <span className="etk etk-site">Sadece site</span>
          {secili.tur === 'sandvic'
            ? ' Fotoğraf, yazılar ve görünürlük sadece Perpa Sandviç sitesini değiştirir. Ekmek boyu ürün listesi ise sitedeki fiyatı, 2× işaretlerini ve onaylanınca kasaya hangi ürünlerin gireceğini belirler.'
            : secili.tur === 'kat' ? ' Sitedeki ana sayfa kartı ve kategori görünümü. Kasa etkilenmez.'
              : ' Buradaki ayarlar sadece Perpa Sandviç sitesini değiştirir; kasadaki ad, fiyat ve satış etkilenmez.'}
        </p>
        {secili.tur !== 'kat' && (
          <label className="wm-onay">
            <input type="checkbox" checked={!a.gizli} onChange={(e) => set('gizli', !e.target.checked)} /> Sitede görünsün
          </label>
        )}
        {secili.tur !== 'kat' && (
          <label className="wm-onay" title="Sitede fiyatın üstünde 'Porsiyon' yerine 'Adet' yazar">
            <input type="checkbox" checked={a.adet != null ? !!a.adet : /\sADET$/i.test(String(secili.p?.satisAdi || secili.p?.ad || '').trim())} onChange={(e) => set('adet', e.target.checked)} /> Adet olarak satılır <span className="etk etk-site">Sadece site</span>
          </label>
        )}
        {secili.tur !== 'kat' && (
          <label>Sitedeki adı<input value={a.ad || ''} placeholder={secili.varsayilanAd || secili.ad} onChange={(e) => set('ad', e.target.value)} /></label>
        )}
        <div className="wm-foto-alan">
          <span className="wm-etiket">Fotoğraf</span>
          <div className="wm-foto-satir">
            {malzeme ? <MalzemeFoto ay={a} ad={a.ad || secili.varsayilanAd || secili.ad} buyuk /> : (
              <span className={`wm-onizleme-kap ${secili.tur === 'kat' ? 'dikey' : ''}`}>
                {(a.foto || hazirFoto) ? <img src={fotoAdres(a.foto || hazirFoto)} alt="" /> : <ImageIcon size={28} />}
              </span>
            )}
            <div className="wm-foto-dugmeler">
              <label className="wm-kucuk-btn wm-yukle">
                <Upload size={16} /> {yukleniyor ? (durum || 'Yükleniyor…') : a.foto ? 'Fotoğrafı değiştir' : 'Fotoğraf yükle'}
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={yukleniyor} onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setYukleniyor(true);
                  setHata('');
                  try {
                    if (dekupeOlur && dekupeIste) {
                      const yol = await dekupeYukle(f, setDurum, katKart ? 900 : 1024);
                      setA((x) => ({ ...x, foto: yol, dekupe: true }));
                    } else {
                      const yol = await fotoYukle(f, malzeme ? 1024 : 1200);
                      setA((x) => ({ ...x, foto: yol, dekupe: dekupeOlur ? false : undefined }));
                    }
                  } catch (er) { setHata(er.message || 'Yüklenemedi'); } finally { setYukleniyor(false); setDurum(''); }
                }} />
              </label>
              {a.foto && <button className="wm-kucuk-btn" onClick={() => setA((x) => ({ ...x, foto: '', dekupe: undefined }))}><X size={16} /> Kaldır</button>}
              {dekupeOlur && a.foto && !a.dekupe && (
                <button className="wm-kucuk-btn" disabled={yukleniyor} onClick={async () => {
                  setYukleniyor(true); setHata('');
                  try {
                    const r = await fetch(fotoAdres(a.foto));
                    if (!r.ok) throw new Error('Mevcut fotoğraf indirilemedi');
                    const yol = await dekupeYukle(await r.blob(), setDurum, katKart ? 900 : 1024);
                    setA((x) => ({ ...x, foto: yol, dekupe: true }));
                    setDekupeIste(true);
                  } catch (er) { setHata(er.message || 'Arka plan silinemedi'); } finally { setYukleniyor(false); setDurum(''); }
                }}>Bu fotoğrafın arka planını sil</button>
              )}
              {dekupeOlur && (
                <label className="wm-onay">
                  <input type="checkbox" checked={dekupeIste} disabled={yukleniyor} onChange={(e) => setDekupeIste(e.target.checked)} /> {katKart ? 'Arka planı sil (dekupe, kartın sağ altına oturur)' : 'Arka planı sil (renkli daire)'}
                </label>
              )}
              <small className="wm-aciklama">{dekupeOlur && dekupeIste ? 'Beyaz ya da sade zeminli fotoğraf seç; arka plan otomatik silinir. İlk seferde ~1 dk sürebilir.' : `JPEG/PNG seç; otomatik küçültülür. ${katKart ? 'Ana sayfa kartının sağ altında durur; arka planı şeffaf (dekupe) olmalı.' : 'İdeal: kare, ürün ortada.'}`}</small>
            </div>
          </div>
        </div>
        {adYeriOlur && (
          <div className="wm-adyeri">
            <span className="wm-etiket">Sitede ürün adının yeri</span>
            {AD_YERLERI.map((y) => (
              <label key={y} className={`wm-adyeri-sec ${(a.adYeri || 'alt') === y ? 'on' : ''}`}>
                <input type="radio" name="adYeri" checked={(a.adYeri || 'alt') === y} onChange={() => set('adYeri', y === 'alt' ? undefined : y)} />
                <span className={`wm-adyeri-ornek ${y}`}><i>Ad</i></span>
                <span className="wm-adyeri-yazi"><b>{AD_YERI_ADLARI[y][0]}</b><small>{AD_YERI_ADLARI[y][1]}</small></span>
              </label>
            ))}
            {web && hedef.liste.length > 0 && (
              topluSor ? (
                <div className="wm-adyeri-toplu">
                  <span>{hedefKatAd ? `${hedefKatAd} kategorisindeki` : 'Bu kategorideki'} {hedef.liste.length} ürüne de “{AD_YERI_ADLARI[a.adYeri || 'alt'][0]}” uygulansın mı?</span>
                  <button type="button" className="wm-kucuk-btn" onClick={topluUygula}>Evet, uygula</button>
                  <button type="button" className="wm-kucuk-btn" onClick={() => setTopluSor(false)}>Vazgeç</button>
                </div>
              ) : (
                <button type="button" className="wm-kucuk-btn" disabled={!!topluDurum && topluDurum.endsWith('…')} onClick={() => { setTopluDurum(''); setTopluSor(true); }}>
                  Bu seçimi {hedefKatAd ? `${hedefKatAd} kategorisindeki` : 'bu kategorideki'} tüm ürünlere uygula
                </button>
              )
            )}
            {topluDurum && <small className="wm-aciklama">{topluDurum}</small>}
            <small className="wm-aciklama">Görselde seçilirse ad en fazla 2 satır olur, uzun adlarda yazı kendiliğinden küçülür. Menüdeki kartta ve ürün sayfasında geçerlidir.</small>
          </div>
        )}
        {katKart && (
          <label>Ana sayfa kartındaki alt başlık
            <input value={a.altBaslik ?? ''} onChange={(e) => set('altBaslik', e.target.value)} placeholder={KAT_ALT_BASLIK[secili.key.replace(/^kat:/, '')] || 'Kısa, bir satır'} maxLength={40} />
          </label>
        )}
        {malzeme && (
          <label>Daire rengi (malzeme grubu)
            <select value={a.grup || ''} onChange={(e) => set('grup', e.target.value || undefined)}>
              <option value="">Otomatik ({MALZEME_GRUPLARI.find((g) => g.key === grupTahmin(a.ad || secili.varsayilanAd || secili.ad))?.ad})</option>
              {MALZEME_GRUPLARI.map((g) => <option key={g.key} value={g.key}>{g.ad}</option>)}
              <option value="yok">Renksiz (zemin yok)</option>
            </select>
            <small className="wm-aciklama">Sadece arka planı silinmiş fotoğrafta uygulanır.</small>
          </label>
        )}
        {secili.tur === 'icecek' && (
          <label>Hippos'taki karşılığı (fiyat bundan gelir, kasaya bu ürün girer)
            <select value={a.urun ?? secili.urunId ?? ''} onChange={(e) => set('urun', e.target.value ? Number(e.target.value) : undefined)}>
              <option value="">Seçin</option>
              {products.filter((p) => p.kategori === 'İÇECEKLER').map((p) => <option key={p.id} value={p.id}>{noktaTemizle(p.ad)} · {TL(p.fiyat)}</option>)}
            </select>
          </label>
        )}
        {secili.tur === 'sandvic' && ['normal', 'buyuk'].map((b) => (
          <BoyFiyat
            key={b}
            boy={b}
            deger={a.fiyat?.[b]}
            olBoy={secili.ol?.[b]}
            products={products}
            byId={byId}
            degis={(v) => setA((x) => ({ ...x, fiyat: { ...(x.fiyat || {}), [b]: v } }))}
          />
        ))}
        {(secili.tur === 'urun' || secili.tur === 'sandvic' || secili.tur === 'icecek') && (
          <>
            {secili.tur === 'sandvic' && <small className="wm-aciklama">Sandviç sayfasında içerik yazısı şimdilik gösterilmiyor (yer kazanmak için); malzeme hapları yeterli.</small>}
            <label>İçerik yazısı{secili.tur === 'sandvic' ? ' (küçük ekmek)' : ''}<textarea rows={3} value={a.icerik || ''} onChange={(e) => set('icerik', e.target.value)} placeholder={secili.tur === 'sandvic' || secili.tur === 'icecek' ? 'Boş bırakırsan Yemeksepeti açıklaması kullanılır' : "Yemeksepeti'ndeki açıklama"} /></label>
            {secili.tur === 'sandvic' && <label>İçerik yazısı (büyük ekmek)<textarea rows={3} value={a.icerikBuyuk || ''} onChange={(e) => set('icerikBuyuk', e.target.value)} placeholder="Boş bırakırsan Yemeksepeti açıklaması kullanılır" /></label>}
            <label>Kart altındaki kısa yazı<input value={a.kisa || ''} onChange={(e) => set('kisa', e.target.value)} placeholder="ör. Sucuk, kaşar, domates" /></label>
            <label>Malzeme hapları (virgülle{secili.tur === 'sandvic' ? '; boşsa Online Sipariş malzemeleri' : ''})<input value={(a.malzemeler || []).join(', ')} onChange={(e) => set('malzemeler', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} placeholder="Kaşar, Domates, Marul" /></label>
          </>
        )}
        {secili.tur === 'urun' && (
          <label>Seçenekler (ürüne tıklayınca müşteriye sorulur)
            {sablonlar.length ? (
              <div className="wm-odemeler">
                {sablonlar.map((t) => (
                  <label key={t.id} className="wm-onay">
                    <input type="checkbox" checked={(a.secenekler || []).includes(t.id)} onChange={(e) => set('secenekler', e.target.checked ? [...(a.secenekler || []), t.id] : (a.secenekler || []).filter((x) => x !== t.id))} /> {t.ad || 'Adsız şablon'}
                  </label>
                ))}
              </div>
            ) : <small className="wm-aciklama">Önce aşağıdaki "Seçenek Şablonları" bölümünden bir şablon oluştur.</small>}
          </label>
        )}
        {secili.tur === 'urun' && (
          <div className="wm-iki">
            <label>Kategori
              <select value={a.kat || ''} onChange={(e) => setA((x) => ({ ...x, kat: e.target.value || undefined, alt: undefined }))}>
                <option value="">Varsayılan ({WEB_KATEGORILER.find((k) => k.key === secili.kat && !secili.yeniKat)?.ad || 'sitede yok'})</option>
                {WEB_KATEGORILER.map((k) => <option key={k.key} value={k.key}>{k.ad}</option>)}
              </select>
            </label>
            {a.kat && kat?.altlar.length > 0 && (
              <label>Alt kategori
                <select value={a.alt || ''} onChange={(e) => set('alt', e.target.value)}>
                  <option value="">Seçin</option>
                  {kat.altlar.filter(([k]) => k !== 'yap').map(([k, ad]) => <option key={k} value={k}>{ad}</option>)}
                </select>
              </label>
            )}
          </div>
        )}
        {(secili.tur === 'urun' || secili.tur === 'sandvic' || secili.tur === 'icecek') && (
          <label>Yanına iyi gider (en çok 2)
            <div className="wm-iyi">
              {[0, 1].map((i) => (
                <select key={i} value={(a.iyiGider || [])[i] || ''} onChange={(e) => {
                  const l = [...(a.iyiGider || [])];
                  l[i] = e.target.value;
                  set('iyiGider', l.filter(Boolean));
                }}>
                  <option value="">—</option>
                  {tumUrunler.filter((u) => u.key !== secili.key).map((u) => <option key={u.key} value={u.key}>{u.ad}</option>)}
                </select>
              ))}
            </div>
          </label>
        )}
        {hata && <p className="wm-uyari">{hata}</p>}
        <div className="wm-alt">
          <button onClick={kapat}>Vazgeç</button>
          <button className="wm-kaydet" disabled={kayitta || yukleniyor} onClick={tamam}>{kayitta ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </div>
    </div>
  );
}


// Seçenek şablonu düzenleyici: ad, kurallar, seçenekler (Hippos ürünü ya da ücretsiz/elle fiyatlı), fotoğraflar
function SablonDuzenle({ sablon, products, byId, kapat, kaydet, sil }) {
  const [t, setT] = useState(() => ({ ...sablon, secenekler: [...(sablon.secenekler || [])] }));
  const [urunSec, setUrunSec] = useState(false);
  const [yukleniyor, setYukleniyor] = useState(null);
  const [kayitta, setKayitta] = useState(false);
  const [hata, setHata] = useState('');
  const set = (k, v) => setT((x) => ({ ...x, [k]: v }));
  const secDegis = (id, k, v) => setT((x) => ({ ...x, secenekler: x.secenekler.map((o) => (o.id === id ? { ...o, [k]: v } : o)) }));
  const yeniId = () => `o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const sayi = (v) => Math.max(0, Math.min(20, parseInt(String(v).replace(/\D/g, ''), 10) || 0));

  async function tamam() {
    if (!t.ad.trim()) { setHata('Şablona bir ad ver'); return; }
    if (!t.secenekler.length) { setHata('En az bir seçenek ekle'); return; }
    setKayitta(true);
    setHata('');
    try {
      await kaydet({ ...t, ad: t.ad.trim(), min: sayi(t.min), max: sayi(t.max), secenekler: t.secenekler.map((o) => ({ ...o, ad: (o.ad || '').trim() })) });
      kapat();
    } catch (e) { setHata(e.message || 'Kaydedilemedi'); } finally { setKayitta(false); }
  }

  return (
    <div className="wm-ort" onClick={kapat}>
      <div className="wm-pencere" onClick={(e) => e.stopPropagation()}>
        <h3>{sablon.yeni ? 'Yeni seçenek şablonu' : t.ad || 'Seçenek şablonu'}</h3>
        <label>Şablon adı (müşteri bunu başlık olarak görür)<input value={t.ad} onChange={(e) => set('ad', e.target.value)} placeholder="ör. Ekstra eklemek ister misiniz?" /></label>
        <label className="wm-onay"><input type="checkbox" checked={!!t.zorunlu} onChange={(e) => set('zorunlu', e.target.checked)} /> Zorunlu seçim (seçmeden sepete eklenemez)</label>
        <div className="wm-iki">
          <label>En az kaç tane{t.zorunlu ? ' (en az 1)' : ''}<input inputMode="numeric" value={t.min ?? 0} onChange={(e) => set('min', e.target.value.replace(/\D/g, ''))} /></label>
          <label>En çok kaç tane (0 = sınırsız)<input inputMode="numeric" value={t.max ?? 0} onChange={(e) => set('max', e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        <label className="wm-onay"><input type="checkbox" checked={!!t.tekrar} onChange={(e) => set('tekrar', e.target.checked)} /> Aynı seçenekten birden fazla alınabilsin (ör. 2× Ekstra Tavuk)</label>

        <span className="wm-etiket">Seçenekler</span>
        {t.secenekler.map((o) => {
          const p = o.urunId != null ? byId.get(String(o.urunId)) : null;
          return (
            <div key={o.id} className="wm-secenek">
              <label className="wm-secenek-foto" title="Fotoğraf yükle">
                {o.foto ? <img src={fotoAdres(o.foto)} alt="" /> : yukleniyor === o.id ? '…' : <ImageIcon size={18} />}
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setYukleniyor(o.id);
                  try { secDegis(o.id, 'foto', await fotoYukle(f, 600)); } catch (er) { setHata(er.message); } finally { setYukleniyor(null); }
                }} />
              </label>
              <div className="wm-secenek-orta">
                <input value={o.ad || ''} placeholder={p ? noktaTemizle(p.satisAdi || p.ad) : 'Seçenek adı'} onChange={(e) => secDegis(o.id, 'ad', e.target.value)} />
                <small>
                  {o.urunId != null
                    ? (p ? <>Hippos: {noktaTemizle(p.ad)} · <b>{TL(p.fiyat)}</b></> : <span className="wm-eski">Hippos ürünü bulunamadı — sitede görünmez</span>)
                    : <>Hippos'ta karşılığı yok · fiyat <input className="wm-secenek-fiyat" inputMode="decimal" value={o.fiyat ?? 0} onChange={(e) => secDegis(o.id, 'fiyat', Number(e.target.value.replace(',', '.')) || 0)} /> ₺ (kasaya not olarak düşer)</>}
                </small>
              </div>
              {o.foto && <button className="wm-kucuk-btn" title="Fotoğrafı kaldır" onClick={() => secDegis(o.id, 'foto', '')}><ImageIcon size={14} /><X size={12} /></button>}
              <button className="wm-kucuk-btn" title="Seçeneği sil" onClick={() => setT((x) => ({ ...x, secenekler: x.secenekler.filter((y) => y.id !== o.id) }))}><X size={16} /></button>
            </div>
          );
        })}
        <div className="wm-iyi">
          <button className="wm-kucuk-btn" onClick={() => setUrunSec(true)}><Plus size={16} /> Hippos'tan ürün ekle</button>
          <button className="wm-kucuk-btn" onClick={() => setT((x) => ({ ...x, secenekler: [...x.secenekler, { id: yeniId(), ad: '', fiyat: 0 }] }))}><Plus size={16} /> Ücretsiz seçenek ekle</button>
        </div>
        <small className="wm-aciklama">Fotoğraf için seçeneğin solundaki kutuya tıkla (isteğe bağlı, ideal kare).</small>

        {hata && <p className="wm-uyari">{hata}</p>}
        <div className="wm-alt">
          {!sablon.yeni && <button onClick={async () => { if (window.confirm('Bu şablon silinsin mi? Bağlı ürünlerden de kalkar.')) { await sil(); kapat(); } }}>Sil</button>}
          <button onClick={kapat}>Vazgeç</button>
          <button className="wm-kaydet" disabled={kayitta} onClick={tamam}>{kayitta ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </div>
      {urunSec && (
        <div onClick={(e) => e.stopPropagation()}>
        <UrunSec
          urunler={products}
          baslik="Seçenek olarak Hippos ürünü ekle"
          kapat={() => setUrunSec(false)}
          sec={(p) => { setUrunSec(false); setT((x) => ({ ...x, secenekler: [...x.secenekler, { id: yeniId(), urunId: p.id, ad: noktaTemizle(p.satisAdi || p.ad).replace(/^ekstra\s+/i, '') }] })); }}
        />
        </div>
      )}
    </div>
  );
}


// Bir kategorinin alt kategorilerini ekle / yeniden adlandır / sil. Sırası Web Menü'deki haplardan sürüklenir.
// Silinen alt kategorideki ürünler kategorinin ilk alt kategorisine düşer (kaybolmaz).
function AltDuzenle({ kat, altlar, kapat, kaydet, varsayilana }) {
  const [liste, setListe] = useState(() => altlar.map(([key, ad]) => ({ key, ad })));
  const [kayitta, setKayitta] = useState(false);
  const [hata, setHata] = useState('');
  const sabitYap = kat.altlar.some((a) => a[0] === 'yap');
  async function tamam() {
    const temiz = liste.map((a) => ({ ...a, ad: a.ad.trim() })).filter((a) => a.ad);
    setKayitta(true);
    try { await kaydet(temiz.map((a) => [a.key, a.ad])); kapat(); } catch (e) { setHata(e.message || 'Kaydedilemedi'); setKayitta(false); }
  }
  return (
    <div className="wm-ort" onClick={kapat}>
      <div className="wm-pencere" onClick={(e) => e.stopPropagation()}>
        <h3>{kat.ad} · alt kategoriler</h3>
        <p className="wm-aciklama">Adını değiştir, yenisini ekle ya da sil. Silinen alt kategorideki ürünler listedeki ilk alt kategoriye geçer. Sırayı Web Menü'deki haplardan sürükleyerek değiştirirsin. Ürünü başka alt kategoriye almak için satırındaki açılır listeyi kullan.</p>
        {sabitYap && <p className="wm-aciklama">“{kat.altlar.find((a) => a[0] === 'yap')?.[1]}” bölümü sabittir, burada görünmez.</p>}
        {liste.map((a) => (
          <div key={a.key} className="wm-alt-satir">
            <input value={a.ad} onChange={(e) => setListe((l) => l.map((x) => (x.key === a.key ? { ...x, ad: e.target.value } : x)))} placeholder="Alt kategori adı" />
            <button className="wm-kucuk-btn" title="Sil" onClick={() => setListe((l) => l.filter((x) => x.key !== a.key))}><X size={16} /></button>
          </div>
        ))}
        <button className="wm-kucuk-btn" onClick={() => setListe((l) => [...l, { key: `a${Date.now().toString(36)}`, ad: '' }])}><Plus size={16} /> Alt kategori ekle</button>
        {hata && <p className="wm-uyari">{hata}</p>}
        <div className="wm-alt">
          <button onClick={async () => { if (window.confirm('Bu kategorinin alt kategorileri ilk hâline dönsün mü?')) { await varsayilana(); kapat(); } }}>Varsayılana dön</button>
          <button onClick={kapat}>Vazgeç</button>
          <button className="wm-kaydet" disabled={kayitta} onClick={tamam}>{kayitta ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </div>
    </div>
  );
}


// Menü Düzenleme'den bir ürünün site ayarlarını açmak için: Web Menü'deki düzenleme penceresinin aynısı
export function SiteDuzenle({ data, secili, kapat }) {
  const web = data.web;
  const ayarlar = web?.ayarlar || {};
  const products = data.products || [];
  const byId = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);
  const aktif = useMemo(() => products.filter((p) => !p.isAzVariant && Number(p.fiyat) > 0), [products]);
  const kategoriler = useMemo(() => siraliKategoriler(ayarlar), [ayarlar]);
  const tumUrunler = (web?.menu?.urunler || []).map((u) => ({ key: u.key, ad: u.ad }));
  if (!webAktif || !web) return null;
  async function kaydet(key, ayar) {
    await webAyarKaydet(key, ayar);
    await web.ayarlariYenile();
  }
  return (
    <Duzenle
      key={secili.key}
      secili={secili}
      ayar={ayarlar[secili.key] || {}}
      tumUrunler={tumUrunler}
      products={aktif}
      byId={byId}
      sablonlar={ayarlar.secenekler?.sablonlar || []}
      kategoriler={kategoriler}
      kapat={kapat}
      kaydet={kaydet}
      web={web}
    />
  );
}
