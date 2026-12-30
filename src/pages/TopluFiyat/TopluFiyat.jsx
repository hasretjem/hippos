import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, Share2, ChevronDown, ChevronRight, Clock, History, Printer, RefreshCw, RotateCcw, Search, Tags, Undo2 } from 'lucide-react';
import '../Muhasebe2/Muhasebe2.css';
import './TopluFiyat.css';
import {
  MODLAR, azKurali, eskiAdHaritasi, gorunenAd, kategoriListesi, platformHesap, satirHesap, siteFarklari, tarihSaat, toplamlar, yeniUrunler,
} from './tfHesap';
import { etkiGetir, gecmisGetir, olFiyatlariYaz, paketGeriAl, paketGetir, paketleriGetir, paketOlustur, paketOzetGuncelle, paketUygula, tfYukle } from './tfVeri';
import { zamPaylas } from './tfPaylas';
import { boyAdi, boyAyari, guncelOlmayanlar, siteMenusu, webMenuOlustur } from '../../web/webMenu.js';
import { webAyarKaydet } from '../../web/webApi';

// Ayarlar › Toplu Fiyat Güncelleme: kategori kategori zam, Perpa sitesi ve platform fiyatları, zam geçmişi.
const TLF = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const TL0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const tl = (n) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? '—' : `${TLF.format(Number(n))} ₺`);
const tl0 = (n) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? '—' : `${TL0.format(Math.round(Number(n)))} ₺`);
const yz = (n, isaret = false) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : `${isaret && n > 0 ? '+' : ''}%${(Math.round(n * 1000) / 10).toLocaleString('tr-TR')}`);
const fark = (a, b) => {
  const d = (Number(b) || 0) - (Number(a) || 0);
  return `${d >= 0 ? '+' : '−'}${TL0.format(Math.abs(Math.round(d)))} ₺`;
};
const VARSAYILAN_AYAR = { mod: 'yok', deger: '', yuvarla: true };
const TASLAK = 'hippos_toplu_fiyat_taslak_v1';
const DURUM = { bekliyor: 'Bekliyor', uygulandi: 'Uygulandı', geri_alindi: 'Geri alındı', iptal: 'İptal edildi' };
const ilkGun = () => {
  const y = Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }).slice(0, 4));
  return `${y + 1}-01-01T00:00`;
};
// datetime-local (İstanbul saati) → ISO
const istanbulIso = (yerel) => {
  if (!yerel) return new Date().toISOString();
  return new Date(`${yerel}:00+03:00`).toISOString();
};

function taslakOku() {
  try {
    const t = JSON.parse(localStorage.getItem(TASLAK) || 'null');
    return t && typeof t === 'object' ? t : null;
  } catch {
    return null;
  }
}

// Perpa sitesinde fiyatı elle yazılmış sandviçleri ürünlerle aynı oranda güncelle (Web Menü'deki düğmeyle aynı iş)
async function webElleGuncelle(web, liste) {
  if (!web?.ol || !liste.length) return 0;
  let ayarlar = { ...(web.ayarlar || {}) };
  for (const u of liste) {
    const ay = ayarlar[u.key] || {};
    const s = web.ol.sandvicler.find((x) => `ol:${x.id}` === u.key);
    const cfg = boyAyari(ay, { ...(s?.[u.boy] || {}), __boy: u.boy });
    const yeni = { ...ay, fiyat: { ...(ay.fiyat || {}), [u.boy]: { ...cfg, tutar: u.oneri, taban: u.toplam } } };
    await webAyarKaydet(u.key, yeni);
    ayarlar = { ...ayarlar, [u.key]: yeni };
  }
  await web.ayarlariYenile?.();
  return liste.length;
}

export default function TopluFiyat({ data, onNavigate }) {
  const products = useMemo(() => data.products || [], [data.products]);
  const [sekme, setSekme] = useState('yeni');
  const [yuk, setYuk] = useState(null);
  const [hata, setHata] = useState('');
  const taslak0 = useMemo(() => taslakOku(), []);
  const [ayarlar, setAyarlar] = useState(() => taslak0?.ayarlar || {});
  const [elle, setElle] = useState(() => taslak0?.elle || {});
  const [haric, setHaric] = useState(() => taslak0?.haric || {});
  const [kayip, setKayip] = useState(0);
  const [kapali, setKapali] = useState({});
  const [genel, setGenel] = useState({ mod: 'yuzde', deger: '', yuvarla: true });
  const [ara, setAra] = useState('');
  const [onizleme, setOnizleme] = useState(false);
  const [secPaket, setSecPaket] = useState(null);
  const [bildirim, setBildirim] = useState(null);

  const bildir = useCallback((metin, kotu = false) => {
    setBildirim({ metin, kotu });
    setTimeout(() => setBildirim((b) => (b && b.metin === metin ? null : b)), 4500);
  }, []);

  const yukle = useCallback(async () => {
    setHata('');
    try {
      setYuk(await tfYukle());
    } catch (e) {
      setHata(e.message);
    }
  }, []);
  useEffect(() => { yukle(); }, [yukle]);

  useEffect(() => {
    try { localStorage.setItem(TASLAK, JSON.stringify({ ayarlar, elle, haric })); } catch { /* yer yoksa önemli değil */ }
  }, [ayarlar, elle, haric]);

  const kategoriler = useMemo(() => kategoriListesi(products, data.categories), [products, data.categories]);
  // Menü Düzenle'de adı değişen ürünlerin eski adla kalan satışları ve maliyet eşleştirmeleri
  const eskiAdlar = useMemo(() => (yuk?.adlar ? eskiAdHaritasi(products, yuk.adlar) : new Map()), [products, yuk]);
  const urunVerisi = useCallback((p) => {
    const adlar = [p.ad, ...(eskiAdlar.get(String(p.id)) || [])];
    // Maliyet önce Reçeteler'den (fatura fiyatları); reçetesi yoksa Online Sipariş malzeme listesinden tahmini
    let maliyet = yuk?.recete?.get(String(p.id)) ?? null;
    const kaynak = maliyet !== null ? 'reçete' : null;
    let tahmini = null;
    let a = 0;
    adlar.forEach((ad) => {
      const m = yuk?.maliyet?.get(ad)?.birim;
      if (tahmini === null && m != null) tahmini = m;
      a += Number(yuk?.satis?.get(ad)?.a) || 0;
    });
    if (maliyet === null && tahmini !== null) maliyet = tahmini;
    return { maliyet, maliyetKaynak: kaynak || (tahmini !== null ? 'tahmini' : null), satis: { a }, eskiAdlar: adlar.slice(1) };
  }, [eskiAdlar, yuk]);
  const bloklar = useMemo(() => kategoriler.map((k) => {
    const ayar = ayarlar[k.kategori] || VARSAYILAN_AYAR;
    const anaSonuc = new Map();
    const satirlar = k.urunler.map((p) => {
      const v = urunVerisi(p);
      const ortak = { elle: elle[p.id], haric: haric[p.id], maliyet: v.maliyet, satis: v.satis, kayip: kayip / 100 };
      let s;
      if (p.isAzVariant) {
        // Az porsiyon: ana ürün değiştiyse yeni fiyatın %65'i, 5'e yukarı; değişmediyse olduğu gibi
        const ana = anaSonuc.get(String(p.parentId));
        const oto = ana && ana.degisti ? Math.max(azKurali(ana.yeni), Number(p.fiyat) || 0) : Number(p.fiyat) || 0;
        s = satirHesap(p, { ...ortak, ayar: { mod: 'tutar', deger: String(oto - (Number(p.fiyat) || 0)), yuvarla: false } });
        s.sicrama = false;
        s.azKural = true;
      } else {
        s = satirHesap(p, { ...ortak, ayar });
        anaSonuc.set(String(p.id), s);
      }
      s.eskiAdlar = v.eskiAdlar;
      s.maliyetKaynak = v.maliyetKaynak;
      return s;
    });
    return { kategori: k.kategori, ayar, satirlar, t: toplamlar(satirlar) };
  }), [kategoriler, ayarlar, elle, haric, urunVerisi, kayip]);
  const tum = useMemo(() => bloklar.flatMap((b) => b.satirlar), [bloklar]);
  const genelT = useMemo(() => toplamlar(tum), [tum]);
  const degisenler = useMemo(() => tum.filter((s) => s.degisti), [tum]);

  function ayarDegis(kat, alan, deger) {
    setAyarlar((a) => ({ ...a, [kat]: { ...(a[kat] || VARSAYILAN_AYAR), [alan]: deger } }));
  }
  function hepsineUygula() {
    const yeni = {};
    kategoriler.forEach((k) => { yeni[k.kategori] = { ...genel }; });
    setAyarlar(yeni);
  }
  function sifirla() {
    if (!window.confirm('Bütün kategori ayarları, elle yazılan fiyatlar ve hariç tutulanlar silinsin mi?')) return;
    setAyarlar({});
    setElle({});
    setHaric({});
  }
  const q = ara.trim().toLocaleLowerCase('tr-TR');
  const uyar = (s) => !q || gorunenAd(s.p).toLocaleLowerCase('tr-TR').includes(q) || String(s.p.ad).toLocaleLowerCase('tr-TR').includes(q);

  return (
    <div className="m2-shell tf-shell">
      <button className="m2-back" onClick={() => (secPaket ? setSecPaket(null) : onNavigate('settings'))}>
        <ArrowLeft size={16} /> {secPaket ? 'Zamlar' : 'Ayarlar'}
      </button>
      <h1 className="m2-title">
        Toplu Fiyat Güncelleme
        <small>Kategori kategori zam · Perpa sitesi · platform fiyatları · fiyat geçmişi</small>
      </h1>

      {!secPaket && (
        <div className="tf-sekmeler">
          <button className={sekme === 'yeni' ? 'on' : ''} onClick={() => setSekme('yeni')}><Tags size={16} /> Yeni zam</button>
          <button className={sekme === 'zamlar' ? 'on' : ''} onClick={() => setSekme('zamlar')}><Clock size={16} /> Zamlar</button>
          <button className={sekme === 'gecmis' ? 'on' : ''} onClick={() => setSekme('gecmis')}><History size={16} /> Tüm fiyat değişiklikleri</button>
        </div>
      )}

      {hata && <div className="tf-hata">{hata} <button onClick={yukle}>Tekrar dene</button></div>}

      {secPaket && <PaketDetay id={secPaket} data={data} ol={yuk?.ol} bildir={bildir} onKapat={() => setSecPaket(null)} />}

      {!secPaket && sekme === 'zamlar' && <Zamlar onSec={setSecPaket} />}
      {!secPaket && sekme === 'gecmis' && <Gecmis />}

      {!secPaket && sekme === 'yeni' && (
        <>
          <section className="tf-kpiler">
            <div className="tf-kpi">
              <span>Değişen ürün</span>
              <b>{genelT.degisen}</b>
              <small>{genelT.n} ürün listede</small>
            </div>
            <div className="tf-kpi">
              <span>Ortalama artış</span>
              <b>{yz(genelT.ortYuzde, true)}</b>
              <small>değişen ürünlerde</small>
            </div>
            <div className="tf-kpi">
              <span>Aylık tahmini ciro</span>
              <b>{fark(genelT.ciro, genelT.yCiro)}</b>
              <small>{tl0(genelT.ciro)} → {tl0(genelT.yCiro)} · son 30 gün satışına göre</small>
            </div>
            <div className="tf-kpi">
              <span>Aylık tahmini brüt kâr</span>
              <b>{fark(genelT.kar, genelT.yKar)}</b>
              <small>{tl0(genelT.kar)} → {tl0(genelT.yKar)} · maliyeti bilinen {genelT.karBilinen} ürün</small>
            </div>
            <div className="tf-kpi tf-kayip">
              <span>Satışlar düşerse</span>
              <b>%{kayip}</b>
              <input type="range" min="0" max="30" step="1" value={kayip} onChange={(e) => setKayip(Number(e.target.value))} />
              <small>zam sonrası adet kaybı varsayımı</small>
            </div>
          </section>

          <section className="tf-kart tf-genel">
            <b>Tüm kategorilere aynı ayar:</b>
            <ModSec ayar={genel} onDegis={(alan, v) => setGenel((g) => ({ ...g, [alan]: v }))} />
            <button className="tf-btn" onClick={hepsineUygula}>Hepsine uygula</button>
            <span className="tf-bosluk" />
            <label className="tf-ara"><Search size={16} /><input value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Ürün ara" /></label>
            <button className="tf-btn sec" onClick={sifirla}><RotateCcw size={15} /> Sıfırla</button>
            <button className="tf-btn sec" onClick={yukle} title="Maliyet ve satışları yeniden yükle"><RefreshCw size={15} /></button>
          </section>
          {!yuk && !hata && <div className="tf-bos">Maliyetler ve son 30 günün satışları yükleniyor… (fiyatları yine de değiştirebilirsin)</div>}

          {bloklar.map((b) => {
            const gorunen = b.satirlar.filter(uyar);
            if (q && !gorunen.length) return null;
            const kap = !q && kapali[b.kategori];
            return (
              <section key={b.kategori} className="tf-kart tf-kat">
                <div className="tf-kat-ust">
                  <button className="tf-kat-ad" onClick={() => setKapali((k) => ({ ...k, [b.kategori]: !k[b.kategori] }))}>
                    {kap ? <ChevronRight size={20} /> : <ChevronDown size={20} />} {b.kategori}
                  </button>
                  <ModSec ayar={b.ayar} onDegis={(alan, v) => ayarDegis(b.kategori, alan, v)} />
                  <span className="tf-kat-ozet">
                    {b.t.degisen}/{b.t.n} ürün · ort. {yz(b.t.ortYuzde, true)}
                    {b.t.karBilinen > 0 && <> · aylık kâr {tl0(b.t.kar)} → <b>{tl0(b.t.yKar)}</b></>}
                  </span>
                </div>
                {!kap && (
                  <div className="tf-tablo-kap">
                    <table className="tf-tablo">
                      <thead>
                        <tr>
                          <th>Ürün</th>
                          <th className="s">Güncel</th>
                          <th className="s">Maliyet</th>
                          <th className="s">Brüt kâr</th>
                          <th className="s">Marj</th>
                          <th className="s">Aylık kâr</th>
                          <th className="s yeni">Yeni fiyat</th>
                          <th className="s">Değişim</th>
                          <th className="s">Yeni kâr</th>
                          <th className="s">Yeni marj</th>
                          <th className="s">Yeni aylık kâr</th>
                          <th className="s" title="İşaretliyse bu ürüne zam yapılmaz">Hariç</th>
                        </tr>
                      </thead>
                      <tbody>
                        {gorunen.map((s) => (
                          <tr key={s.p.id} className={`${s.haric ? 'haric' : ''} ${s.p.isAzVariant ? 'az' : ''} ${s.degisti ? 'degisti' : ''}`}>
                            <td className="tf-urun">
                              <b>{s.p.isAzVariant ? '↳ Az porsiyon' : gorunenAd(s.p)}{s.p.isAzVariant && <em className="tf-az-kural" title="Ana ürünün yeni fiyatı × 0,65, 5'in katına yukarı. Elle yazarsan o geçerli olur.">×0,65</em>}</b>
                              <small>
                                {s.p.altKategori || ''}
                                {String(s.p.durum).toUpperCase() !== 'AKTIF' && <em className="tf-pasif">pasif</em>}
                                {s.adet > 0 && <> · 30 günde {s.adet} adet</>}
                                {s.eskiAdlar?.length > 0 && <span className="tf-eski-ad" title={`Eski adıyla satışlar/maliyet de sayıldı: ${s.eskiAdlar.join(', ')}`}> · eski ad: {s.eskiAdlar.join(', ')}</span>}
                              </small>
                            </td>
                            <td className="s">{tl(s.eski)}</td>
                            <td className="s soluk">
                              {s.maliyet !== null ? tl(s.maliyet) : '—'}
                              {s.maliyetKaynak && (
                                <em className={`tf-mk ${s.maliyetKaynak === 'reçete' ? 'rc' : 'th'}`} title={s.maliyetKaynak === 'reçete' ? 'Reçeteler sayfasındaki reçeteden; malzeme fiyatları son faturalardan' : 'Reçetesi yok: Online Sipariş malzeme listesindeki elle yazılmış kg fiyatı ve gramajdan tahmin. Doğru maliyet için Reçeteler sayfasında reçete yazın.'}>
                                  {s.maliyetKaynak}
                                </em>
                              )}
                            </td>
                            <td className="s">{s.kar !== null ? tl(s.kar) : '—'}</td>
                            <td className="s">{yz(s.marj)}</td>
                            <td className="s">{s.aylikKar !== null ? tl0(s.aylikKar) : '—'}</td>
                            <td className="s yeni">
                              <input
                                className={`tf-fiyat ${s.elle ? 'elle' : ''}`}
                                inputMode="decimal"
                                value={elle[s.p.id] ?? ''}
                                placeholder={TLF.format(s.yeni)}
                                disabled={s.haric}
                                onChange={(e) => setElle((x) => ({ ...x, [s.p.id]: e.target.value }))}
                                title={s.elle ? 'Elle yazıldı — silersen otomatik fiyata döner' : 'Otomatik fiyat; değiştirmek için yaz'}
                              />
                              {s.sicrama && <AlertTriangle size={15} className="tf-sicrama" title="5'e yuvarlama, istenen yüzdenin çok üstünde artış yaptı" />}
                            </td>
                            <td className={`s ${s.degisti ? 'artis' : 'soluk'}`}>{s.degisti ? yz(s.yuzde, true) : '—'}</td>
                            <td className="s">{s.yKar !== null ? tl(s.yKar) : '—'}</td>
                            <td className="s">{yz(s.yMarj)}</td>
                            <td className="s">{s.yAylikKar !== null ? tl0(s.yAylikKar) : '—'}</td>
                            <td className="s"><input type="checkbox" checked={!!haric[s.p.id]} onChange={(e) => setHaric((h) => ({ ...h, [s.p.id]: e.target.checked }))} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}

          <div className="tf-alt-bar">
            <span><b>{degisenler.length}</b> üründe fiyat değişecek {degisenler.some((s) => s.sicrama) && <em className="tf-uyari-k"><AlertTriangle size={14} /> yuvarlamada sıçrayanlar var</em>}</span>
            <button className="tf-btn" disabled={!degisenler.length} onClick={() => setOnizleme(true)}>Önizle ve uygula</button>
          </div>

          {onizleme && (
            <Onizleme
              data={data}
              products={products}
              tum={tum}
              degisenler={degisenler}
              genelT={genelT}
              ol={yuk?.ol}
              ayarlar={ayarlar}
              kayip={kayip}
              onKapat={() => setOnizleme(false)}
              onTamam={(paket) => {
                setOnizleme(false);
                setAyarlar({});
                setElle({});
                setHaric({});
                setSekme('zamlar');
                setSecPaket(paket.id);
                bildir(paket.durum === 'uygulandi' ? 'Zam uygulandı. Platform fiyatlarını aşağıdan takip et.' : 'Zam kaydedildi, zamanı gelince kendiliğinden uygulanacak.');
              }}
            />
          )}
        </>
      )}
      {bildirim && <div className={`tf-bildirim ${bildirim.kotu ? 'kotu' : ''}`}>{bildirim.metin}</div>}
    </div>
  );
}

function ModSec({ ayar, onDegis }) {
  const birim = ayar.mod === 'yuzde' ? '%' : ayar.mod === 'tutar' ? '₺' : ayar.mod === 'marj' ? '% marj' : '';
  return (
    <span className="tf-mod">
      {MODLAR.map(([k, e]) => (
        <button key={k} className={ayar.mod === k ? 'on' : ''} onClick={() => onDegis('mod', k)}>{e}</button>
      ))}
      {ayar.mod !== 'yok' && (
        <>
          <span className="tf-deger">
            <input inputMode="decimal" value={ayar.deger} onChange={(e) => onDegis('deger', e.target.value)} placeholder={ayar.mod === 'marj' ? '60' : '10'} />
            <em>{birim}</em>
          </span>
          <label className="tf-yuvarla"><input type="checkbox" checked={!!ayar.yuvarla} onChange={(e) => onDegis('yuvarla', e.target.checked)} /> 5'in katına yukarı yuvarla</label>
        </>
      )}
    </span>
  );
}

// ---------- Önizleme & uygula ----------
function Onizleme({ data, products, tum, degisenler, genelT, ol, ayarlar, kayip, onKapat, onTamam }) {
  const web = data.web;
  const [zaman, setZaman] = useState('hemen');
  const [tarih, setTarih] = useState(ilkGun);
  const [ad, setAd] = useState(() => `${new Date().toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', month: 'long', year: 'numeric' })} zammı`);
  const [webElle, setWebElle] = useState(true);
  const [calisiyor, setCalisiyor] = useState(false);
  const [hata, setHata] = useState('');

  const yeniP = useMemo(() => yeniUrunler(products, tum), [products, tum]);
  const platform = useMemo(() => platformHesap(ol, products, tum), [ol, products, tum]);
  const site = useMemo(() => {
    if (!web?.ayarlar) return null;
    try {
      return siteFarklari(siteMenusu(webMenuOlustur(products, web.ayarlar, web.ol)), siteMenusu(webMenuOlustur(yeniP, web.ayarlar, web.ol)));
    } catch {
      return null;
    }
  }, [web, products, yeniP]);
  const elleListe = useMemo(() => (web?.ayarlar && web?.ol ? guncelOlmayanlar(web.ol, yeniP, web.ayarlar) : []), [web, yeniP]);
  const katlar = useMemo(() => {
    const m = new Map();
    degisenler.forEach((s) => { if (!m.has(s.p.kategori)) m.set(s.p.kategori, []); m.get(s.p.kategori).push(s); });
    return [...m.entries()];
  }, [degisenler]);
  const sicrayan = degisenler.filter((s) => s.sicrama);
  const ileri = zaman === 'ileri';
  const ileriGecersiz = ileri && new Date(istanbulIso(tarih)).getTime() <= Date.now();

  async function uygula() {
    setCalisiyor(true);
    setHata('');
    try {
      // 1) Platformlara girilene kadar Hippos'taki online sipariş fiyatları değişmesin: bugünkü fiyatlar açıkça yazılır
      if (platform.platformlar.length) await olFiyatlariYaz(platform.platformlar, 'eski');
      // 2) Zam paketi
      const kalemler = degisenler.map((s) => ({ id: s.p.id, ad: s.p.ad, gorunen: s.p.isAzVariant ? `${gorunenAd(products.find((x) => x.id === s.p.parentId) || s.p)} (az)` : gorunenAd(s.p), kategori: s.p.kategori, eski: s.eski, yeni: s.yeni, maliyet: s.maliyet, adet: s.adet }));
      const ayarOzet = {};
      Object.entries(ayarlar).forEach(([k, v]) => { if (v.mod !== 'yok') ayarOzet[k] = v; });
      let paket = await paketOlustur({
        ad: ad.trim() || 'Zam',
        yururZaman: ileri ? istanbulIso(tarih) : new Date().toISOString(),
        kalemler,
        olDukkan: platform.olDukkan,
        ozet: {
          platformlar: platform.platformlar.map((pl) => ({ ...pl, satirlar: pl.satirlar.filter((r) => Math.abs(r.yeni - r.eski) >= 0.005) })),
          site: site || [],
          isaret: {},
          girildi: {},
          ayarlar: ayarOzet,
          kayip,
          toplam: { ciro: genelT.ciro, yCiro: genelT.yCiro, kar: genelT.kar, yKar: genelT.yKar, ortYuzde: genelT.ortYuzde },
          webElle: webElle && !ileri ? elleListe.length : 0,
        },
      });
      // 3) Hemen ise şimdi uygula
      if (!ileri) {
        await paketUygula(paket.id);
        await data.refetchMenuData?.();
        data.broadcastMenuChanged?.();
        if (webElle && elleListe.length) {
          try { await webElleGuncelle(web, elleListe); } catch (e) { console.error('Perpa elle fiyatlar güncellenemedi:', e.message); }
        }
        paket = (await paketGetir(paket.id)) || paket;
      }
      onTamam(paket);
    } catch (e) {
      setHata(e.message);
    }
    setCalisiyor(false);
  }

  return (
    <div className="tf-ort" onClick={(e) => { if (e.target === e.currentTarget && !calisiyor) onKapat(); }}>
      <div className="tf-pencere">
        <h3>Zammı uygula</h3>
        <div className="tf-oz-satir">
          <div><span>Değişen ürün</span><b>{degisenler.length}</b></div>
          <div><span>Ortalama artış</span><b>{yz(genelT.ortYuzde, true)}</b></div>
          <div><span>Aylık ciro</span><b>{fark(genelT.ciro, genelT.yCiro)}</b></div>
          <div><span>Aylık brüt kâr</span><b>{fark(genelT.kar, genelT.yKar)}</b></div>
        </div>

        {sicrayan.length > 0 && (
          <div className="tf-uyari"><AlertTriangle size={16} /> 5'e yuvarlama yüzünden istediğinden çok artan {sicrayan.length} ürün var: {sicrayan.slice(0, 6).map((s) => `${gorunenAd(s.p)} ${tl(s.eski)}→${tl(s.yeni)}`).join(', ')}{sicrayan.length > 6 ? '…' : ''}. İstersen geri dönüp elle düzelt.</div>
        )}

        <label className="tf-alan">Zammın adı <input value={ad} onChange={(e) => setAd(e.target.value)} /></label>
        <div className="tf-zaman">
          <label><input type="radio" checked={zaman === 'hemen'} onChange={() => setZaman('hemen')} /> Hemen uygula</label>
          <label><input type="radio" checked={zaman === 'ileri'} onChange={() => setZaman('ileri')} /> Şu tarihte uygula:</label>
          <input type="datetime-local" value={tarih} disabled={!ileri} onChange={(e) => setTarih(e.target.value)} />
        </div>
        {ileri && <p className="tf-not">O saatte kasalar açık olmasa bile fiyatlar veritabanında kendiliğinden değişir. Açık masalardaki ürünler eski fiyatında kalır, sonradan eklenenler yeni fiyattan yazılır.</p>}
        {!ileri && <p className="tf-not">Açık masalardaki ürünler eski fiyatında kalır, bundan sonra eklenenler yeni fiyattan yazılır.</p>}

        <details open>
          <summary>Hippos'ta değişecek fiyatlar ({degisenler.length})</summary>
          {katlar.map(([k, l]) => (
            <div key={k} className="tf-liste">
              <h4>{k}</h4>
              {l.map((s) => <div key={s.p.id}><span>{s.p.isAzVariant ? '↳ Az porsiyon' : gorunenAd(s.p)}</span><span>{tl(s.eski)} → <b>{tl(s.yeni)}</b> <em>{yz(s.yuzde, true)}</em></span></div>)}
            </div>
          ))}
        </details>

        <details>
          <summary>Perpa Sandviç sitesi ({site ? site.length : '—'})</summary>
          {!site && <p className="tf-not">Web menü ayarları okunamadı; site yine de Hippos fiyatlarından kendiliğinden güncellenir.</p>}
          {site && !site.length && <p className="tf-not">Sitede görünen bir fiyat değişmiyor.</p>}
          {site && site.length > 0 && <p className="tf-not">Site, Hippos fiyatlarından birkaç saniye içinde kendiliğinden güncellenir.</p>}
          <div className="tf-liste">{(site || []).map((r) => <div key={r.key}><span>{r.ad}</span><span>{tl(r.eski)} → <b>{tl(r.yeni)}</b></span></div>)}</div>
          {elleListe.length > 0 && (
            <label className="tf-onay">
              <input type="checkbox" checked={webElle} disabled={ileri} onChange={(e) => setWebElle(e.target.checked)} />
              Sitede fiyatı elle yazılmış {elleListe.length} sandviçi de aynı oranda güncelle ({elleListe.map((u) => `${u.ad} ${boyAdi(u.boy)} → ${tl(u.oneri)}`).join(', ')})
              {ileri && ' — ileri tarihli zamda bunu zam uygulandıktan sonra Zamlar sekmesinden yaparsın'}
            </label>
          )}
        </details>

        <details>
          <summary>Online platformlar ({platform.platformlar.map((p) => p.ad).join(', ') || 'yok'})</summary>
          <p className="tf-not"><b>Platform fiyatlarını Hippos değiştiremez — Yemeksepeti / Uber Eats panelinden senin girmen gerekiyor.</b> Uyguladıktan sonra listeyi Zamlar sekmesinde göreceksin; girdiğin platformu işaretleyince Hippos'un online sipariş hesapları da yeni fiyata geçer. O zamana kadar Hippos eski platform fiyatlarıyla hesaplamaya devam eder.</p>
          {platform.platformlar.map((pl) => {
            const d = pl.satirlar.filter((r) => Math.abs(r.yeni - r.eski) >= 0.005);
            return (
              <div key={pl.anahtar} className="tf-liste">
                <h4 style={{ background: pl.renk, color: pl.yazi }}>{pl.ad} · {d.length} fiyat · {pl.fiyatTuru}</h4>
                {d.slice(0, 12).map((r) => <div key={r.key}><span>{r.ad}</span><span>{tl(r.eski)} → <b>{tl(r.yeni)}</b></span></div>)}
                {d.length > 12 && <div className="soluk">… ve {d.length - 12} fiyat daha</div>}
              </div>
            );
          })}
          {platform.olDukkan.length > 0 && <p className="tf-not">Online Sipariş'te dükkân fiyatı elle yazılmış {platform.olDukkan.length} sandviç boyu da soğuk sandviç ortalamasıyla güncellenecek.</p>}
        </details>

        {hata && <div className="tf-hata">{hata}</div>}
        <div className="tf-pencere-alt">
          <button className="tf-btn sec" disabled={calisiyor} onClick={onKapat}>Geri dön</button>
          <button className="tf-btn" disabled={calisiyor || ileriGecersiz} onClick={uygula}>
            {calisiyor ? 'Uygulanıyor…' : ileri ? 'Zamanla' : 'Şimdi uygula'}
          </button>
        </div>
        {ileriGecersiz && <p className="tf-hata">Seçilen tarih geçmişte.</p>}
      </div>
    </div>
  );
}

// ---------- Zamlar listesi ----------
function Zamlar({ onSec }) {
  const [liste, setListe] = useState(null);
  const [hata, setHata] = useState('');
  useEffect(() => {
    paketleriGetir().then(setListe).catch((e) => setHata(e.message));
  }, []);
  if (hata) return <div className="tf-hata">{hata}</div>;
  if (!liste) return <div className="tf-bos">Yükleniyor…</div>;
  if (!liste.length) return <div className="tf-bos">Henüz zam yapılmadı. "Yeni zam" sekmesinden başlayabilirsin.</div>;
  return (
    <div className="tf-zamlar">
      {liste.map((p) => {
        const pl = p.ozet?.platformlar || [];
        const bekleyen = p.durum === 'uygulandi' ? pl.filter((x) => x.satirlar?.length && !p.ozet?.girildi?.[x.anahtar]) : [];
        return (
          <button key={p.id} className="tf-kart tf-zam" onClick={() => onSec(p.id)}>
            <span className={`tf-durum ${p.durum}`}>{DURUM[p.durum] || p.durum}</span>
            <b>{p.ad || 'Zam'}</b>
            <small>{p.durum === 'bekliyor' ? `Yürürlük: ${tarihSaat(p.yurur_zaman)}` : `Uygulama: ${tarihSaat(p.uygulama || p.yurur_zaman)}`} · {(p.kalemler || []).length} ürün{p.ozet?.toplam?.ortYuzde != null ? ` · ort. ${yz(p.ozet.toplam.ortYuzde, true)}` : ''}</small>
            {bekleyen.length > 0 && <em className="tf-uyari-k"><AlertTriangle size={14} /> {bekleyen.map((x) => x.ad).join(', ')} fiyatları girilmedi</em>}
          </button>
        );
      })}
    </div>
  );
}

// ---------- Zam detayı ----------
function PaketDetay({ id, data, bildir, onKapat }) {
  const [p, setP] = useState(null);
  const [hata, setHata] = useState('');
  const [isleniyor, setIsleniyor] = useState('');
  const [etki, setEtki] = useState(null);
  const yenile = useCallback(async () => {
    try { setP(await paketGetir(id)); } catch (e) { setHata(e.message); }
  }, [id]);
  useEffect(() => { yenile(); }, [yenile]);
  useEffect(() => {
    if (p?.durum === 'uygulandi' && p.uygulama) etkiGetir(p.id).then(setEtki).catch(() => setEtki(null));
  }, [p?.id, p?.durum, p?.uygulama]);

  const web = data.web;
  const elleListe = useMemo(() => (p?.durum === 'uygulandi' && web?.ayarlar && web?.ol ? guncelOlmayanlar(web.ol, data.products || [], web.ayarlar) : []), [p?.durum, web, data.products]);

  if (hata) return <div className="tf-hata">{hata}</div>;
  if (!p) return <div className="tf-bos">Yükleniyor…</div>;

  const ozet = p.ozet || {};
  const katlar = new Map();
  (p.kalemler || []).forEach((k) => { if (!katlar.has(k.kategori)) katlar.set(k.kategori, []); katlar.get(k.kategori).push(k); });

  async function ozetYaz(yeniOzet) {
    const r = await paketOzetGuncelle(p.id, yeniOzet);
    setP(r);
  }
  async function isaretle(anahtar, key, deger) {
    const isaret = { ...(ozet.isaret || {}), [anahtar]: { ...(ozet.isaret?.[anahtar] || {}), [key]: deger } };
    try { await ozetYaz({ ...ozet, isaret }); } catch (e) { bildir(e.message, true); }
  }
  async function platformGirildi(pl) {
    if (!window.confirm(`${pl.ad} panelinde ${pl.satirlar.length} fiyatı girdin mi? Onaylarsan Hippos'taki ${pl.ad} hesapları da yeni fiyatlara geçer.`)) return;
    setIsleniyor(pl.anahtar);
    try {
      await olFiyatlariYaz([pl], 'yeni');
      const isaret = { ...(ozet.isaret || {}), [pl.anahtar]: Object.fromEntries(pl.satirlar.map((r) => [r.key, true])) };
      await ozetYaz({ ...ozet, isaret, girildi: { ...(ozet.girildi || {}), [pl.anahtar]: new Date().toISOString() } });
      bildir(`${pl.ad} fiyatları Hippos'ta da güncellendi.`);
    } catch (e) {
      bildir(e.message, true);
    }
    setIsleniyor('');
  }
  async function geriAl() {
    const bekliyor = p.durum === 'bekliyor';
    if (!window.confirm(bekliyor ? 'Bu zam iptal edilsin mi? Fiyatlar hiç değişmeyecek.' : 'Zam geri alınsın mı? Zamdan sonra elle değiştirdiğin ürünler hariç tüm fiyatlar eskiye döner. (Platformlara girdiğin fiyatları oradan sen düzeltmelisin.)')) return;
    setIsleniyor('geri');
    try {
      const r = await paketGeriAl(p.id);
      await data.refetchMenuData?.();
      data.broadcastMenuChanged?.();
      bildir(bekliyor ? 'Zam iptal edildi.' : `Zam geri alındı (${r?.donen ?? 0} ürün eski fiyatına döndü).`);
      await yenile();
    } catch (e) {
      bildir(e.message, true);
    }
    setIsleniyor('');
  }
  async function simdiUygula() {
    if (!window.confirm('Bu zam tarihini beklemeden şimdi uygulansın mı?')) return;
    setIsleniyor('uygula');
    try {
      await paketUygula(p.id);
      await data.refetchMenuData?.();
      data.broadcastMenuChanged?.();
      await yenile();
      bildir('Zam uygulandı.');
    } catch (e) {
      bildir(e.message, true);
    }
    setIsleniyor('');
  }
  async function elleGuncelle() {
    setIsleniyor('web');
    try {
      const n = await webElleGuncelle(web, elleListe);
      bildir(`Perpa sitesinde ${n} elle fiyat güncellendi.`);
    } catch (e) {
      bildir(e.message, true);
    }
    setIsleniyor('');
  }
  async function paylas() {
    setIsleniyor('png');
    try {
      const r = await zamPaylas(p);
      if (r === 'indirildi') bildir('PNG indirildi.');
    } catch (e) {
      bildir(e.message, true);
    }
    setIsleniyor('');
  }
  function yazdir() {
    const urunler = (data.products || []).filter((x) => !x.isAzVariant && Number(x.fiyat) > 0 && x.kategori !== 'Hazır Notlar');
    const katSira = new Map((data.categories || []).map((c) => [c.name, Number(c.menuSirasi) || 0]));
    const grup = new Map();
    urunler.forEach((x) => { if (!grup.has(x.kategori)) grup.set(x.kategori, []); grup.get(x.kategori).push(x); });
    const degisen = new Set((p.kalemler || []).map((k) => String(k.id)));
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const govde = [...grup.entries()]
      .sort((a, b) => (katSira.get(a[0]) ?? 999) - (katSira.get(b[0]) ?? 999))
      .map(([k, l]) => `<h2>${esc(k)}</h2><table>${l
        .sort((a, b) => (Number(a.menuSirasi) || 0) - (Number(b.menuSirasi) || 0))
        .map((x) => `<tr class="${degisen.has(String(x.id)) ? 'd' : ''}"><td>${esc(gorunenAd(x))}</td><td>${esc(tl(x.fiyat))}${x.azPorsiyon && x.azFiyat ? ` <small>(az ${esc(tl(x.azFiyat))})</small>` : ''}</td></tr>`)
        .join('')}</table>`)
      .join('');
    const w = window.open('', '_blank');
    if (!w) return bildir('Yazdırma penceresi açılamadı (açılır pencere engelli olabilir).', true);
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Perpa Sandviç fiyat listesi</title><style>
      body{font-family:Arial,sans-serif;color:#222;margin:24px;columns:2;column-gap:32px}
      h1{column-span:all;font-size:22px;margin:0 0 4px} .t{column-span:all;color:#666;margin-bottom:12px;font-size:12px}
      h2{font-size:15px;margin:14px 0 4px;color:#E94F37;break-after:avoid} table{width:100%;border-collapse:collapse;font-size:12px;break-inside:auto}
      td{padding:3px 4px;border-bottom:1px solid #eee} td:last-child{text-align:right;white-space:nowrap} tr.d td{font-weight:700}
    </style></head><body><h1>Perpa Sandviç — Fiyat Listesi</h1><div class="t">${esc(tarihSaat(new Date().toISOString()))} · kalın yazılanlar "${esc(p.ad || 'zam')}" ile değişti</div>${govde}</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  const etkiMap = new Map((etki?.urunler || []).map((x) => [x.u, x]));
  const etkiTop = (etki?.urunler || []).reduce((t, x) => ({ oa: t.oa + Number(x.oa), oc: t.oc + Number(x.oc), sa: t.sa + Number(x.sa), sc: t.sc + Number(x.sc) }), { oa: 0, oc: 0, sa: 0, sc: 0 });
  const sonraGun = Number(etki?.sonra_gun) || 0;
  const onceGun = Number(etki?.once_gun) || 30;

  return (
    <div className="tf-detay">
      <section className="tf-kart tf-detay-ust">
        <span className={`tf-durum ${p.durum}`}>{DURUM[p.durum] || p.durum}</span>
        <h2>{p.ad || 'Zam'}</h2>
        <small>
          {p.durum === 'bekliyor' ? `Yürürlük: ${tarihSaat(p.yurur_zaman)}` : `Uygulama: ${tarihSaat(p.uygulama || p.yurur_zaman)}`}
          {p.geri_alma && ` · ${p.durum === 'iptal' ? 'İptal' : 'Geri alma'}: ${tarihSaat(p.geri_alma)}`}
          {' · '}{(p.kalemler || []).length} ürün{ozet.toplam?.ortYuzde != null && ` · ort. ${yz(ozet.toplam.ortYuzde, true)}`}
        </small>
        {ozet.toplam && <small>Tahmini aylık ciro {fark(ozet.toplam.ciro, ozet.toplam.yCiro)} · brüt kâr {fark(ozet.toplam.kar, ozet.toplam.yKar)}</small>}
        <div className="tf-detay-btn">
          <button className="tf-btn" disabled={!!isleniyor} onClick={paylas}><Share2 size={15} /> {isleniyor === 'png' ? 'Hazırlanıyor…' : 'Paylaş (PNG)'}</button>
          <button className="tf-btn sec" onClick={yazdir}><Printer size={15} /> Fiyat listesi yazdır</button>
          {p.durum === 'bekliyor' && <button className="tf-btn sec" disabled={!!isleniyor} onClick={simdiUygula}>Şimdi uygula</button>}
          {(p.durum === 'bekliyor' || p.durum === 'uygulandi') && <button className="tf-btn sec kirmizi" disabled={!!isleniyor} onClick={geriAl}><Undo2 size={15} /> {p.durum === 'bekliyor' ? 'İptal et' : 'Geri al'}</button>}
          <button className="tf-btn sec" onClick={onKapat}>Kapat</button>
        </div>
      </section>

      {(ozet.platformlar || []).filter((pl) => pl.satirlar?.length).map((pl) => {
        const girildi = ozet.girildi?.[pl.anahtar];
        const isaret = ozet.isaret?.[pl.anahtar] || {};
        const n = pl.satirlar.filter((r) => isaret[r.key]).length;
        return (
          <section key={pl.anahtar} className="tf-kart tf-platform">
            <h3 style={{ background: pl.renk, color: pl.yazi }}>{pl.ad} <small>{pl.fiyatTuru}</small></h3>
            {!girildi ? (
              <p className="tf-uyari"><AlertTriangle size={16} /> Bu fiyatları {pl.ad} panelinden <b>senin girmen gerekiyor</b>. Girdikçe işaretle; hepsini girince alttaki düğmeyle Hippos'u da güncelle.</p>
            ) : (
              <p className="tf-tamam"><Check size={16} /> {tarihSaat(girildi)} tarihinde girildi; Hippos'taki {pl.ad} hesapları yeni fiyatlarda.</p>
            )}
            <div className="tf-tablo-kap">
              <table className="tf-tablo tf-pl-tablo">
                <thead><tr><th>Girdim</th><th>Ürün</th><th className="s">Şimdiki</th><th className="s yeni">Yeni</th><th className="s">Değişim</th><th>Dayanak</th></tr></thead>
                <tbody>
                  {pl.satirlar.map((r) => (
                    <tr key={r.key} className={isaret[r.key] ? 'tamam' : ''}>
                      <td className="s"><input type="checkbox" checked={!!isaret[r.key]} disabled={!!girildi} onChange={(e) => isaretle(pl.anahtar, r.key, e.target.checked)} /></td>
                      <td>{r.ad}</td>
                      <td className="s">{tl(r.eski)}</td>
                      <td className="s yeni"><b>{tl(r.yeni)}</b></td>
                      <td className="s artis">{yz(r.eski > 0 ? r.yeni / r.eski - 1 : null, true)}</td>
                      <td className="soluk">{r.kaynak}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!girildi && (
              <div className="tf-pl-alt">
                <span>{n}/{pl.satirlar.length} işaretli</span>
                <button className="tf-btn" disabled={!!isleniyor} onClick={() => platformGirildi(pl)}>
                  {isleniyor === pl.anahtar ? 'Güncelleniyor…' : `Hepsini ${pl.ad}'a girdim — Hippos'ta da güncelle`}
                </button>
              </div>
            )}
          </section>
        );
      })}

      {(ozet.site || []).length > 0 && (
        <section className="tf-kart">
          <h3 className="tf-baslik">Perpa Sandviç sitesi</h3>
          <p className="tf-not">Site, Hippos fiyatlarından kendiliğinden güncellenir — senin bir şey yapmana gerek yok.</p>
          <div className="tf-liste">{ozet.site.map((r) => <div key={r.key}><span>{r.ad}</span><span>{tl(r.eski)} → <b>{tl(r.yeni)}</b></span></div>)}</div>
        </section>
      )}
      {elleListe.length > 0 && (
        <section className="tf-kart">
          <h3 className="tf-baslik">Perpa sitesinde elle yazılmış fiyatlar</h3>
          <p className="tf-uyari"><AlertTriangle size={16} /> Bu sandviçlerde fiyatı elle yazmıştın; içindeki ürünler zamlandı.</p>
          <div className="tf-liste">{elleListe.map((u) => <div key={`${u.key}-${u.boy}`}><span>{u.ad} · {boyAdi(u.boy)}</span><span>{tl(u.taban)} ürünler → {tl(u.toplam)} · öneri <b>{tl(u.oneri)}</b></span></div>)}</div>
          <button className="tf-btn" disabled={!!isleniyor} onClick={elleGuncelle}>{isleniyor === 'web' ? 'Güncelleniyor…' : 'Hepsini aynı oranda güncelle'}</button>
        </section>
      )}

      <section className="tf-kart">
        <h3 className="tf-baslik">Hippos'ta değişen fiyatlar</h3>
        {etki && sonraGun > 0.04 && (
          <p className="tf-not">
            Satışa etkisi (günlük ortalama, zamdan önceki {onceGun} gün ↔ sonraki {TLF.format(sonraGun)} gün):
            {' '}<b>{TLF.format(etkiTop.oa / onceGun)} → {TLF.format(etkiTop.sa / sonraGun)} adet/gün</b>,
            {' '}ciro <b>{tl0(etkiTop.oc / onceGun)} → {tl0(etkiTop.sc / sonraGun)}/gün</b>
            {sonraGun < 7 && ' · ilk günler, yorum için en az bir hafta bekle'}
          </p>
        )}
        {[...katlar.entries()].map(([k, l]) => (
          <div key={k} className="tf-liste">
            <h4>{k}</h4>
            {l.map((x) => {
              const e = etkiMap.get(x.ad);
              return (
                <div key={x.id}>
                  <span>{x.gorunen || x.ad}</span>
                  <span>
                    {tl(x.eski)} → <b>{tl(x.yeni)}</b> <em>{yz(x.eski > 0 ? x.yeni / x.eski - 1 : null, true)}</em>
                    {e && sonraGun > 0.04 && <small className="tf-etki"> · {TLF.format(Number(e.oa) / onceGun)} → {TLF.format(Number(e.sa) / sonraGun)} adet/gün</small>}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </section>
    </div>
  );
}

// ---------- Tüm fiyat değişiklikleri (her ekrandan) ----------
function Gecmis() {
  const [liste, setListe] = useState(null);
  const [hata, setHata] = useState('');
  const [ara, setAra] = useState('');
  const [kaynak, setKaynak] = useState('');
  useEffect(() => {
    gecmisGetir(1000).then(setListe).catch((e) => setHata(e.message));
  }, []);
  const kaynaklar = useMemo(() => [...new Set((liste || []).map((r) => r.kaynak || 'Tek ürün'))], [liste]);
  const q = ara.trim().toLocaleLowerCase('tr-TR');
  const gorunen = (liste || []).filter((r) => (!kaynak || (r.kaynak || 'Tek ürün') === kaynak) && (!q || String(r.urun_ad).toLocaleLowerCase('tr-TR').includes(q) || String(r.kategori || '').toLocaleLowerCase('tr-TR').includes(q)));
  if (hata) return <div className="tf-hata">{hata}</div>;
  if (!liste) return <div className="tf-bos">Yükleniyor…</div>;
  return (
    <section className="tf-kart">
      <div className="tf-gecmis-ust">
        <label className="tf-ara"><Search size={16} /><input value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Ürün ya da kategori ara" /></label>
        <select value={kaynak} onChange={(e) => setKaynak(e.target.value)}>
          <option value="">Hepsi</option>
          {kaynaklar.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <span className="soluk">Menü Düzenle, satış ekranındaki Hızlı Menü ve toplu zamlar — hangi ekrandan olursa olsun her fiyat değişikliği burada.</span>
      </div>
      {!gorunen.length && <div className="tf-bos">Kayıt yok. (Kayıt tutma 13 Aralık 2026'da başladı.)</div>}
      {gorunen.length > 0 && (
        <div className="tf-tablo-kap">
          <table className="tf-tablo">
            <thead><tr><th>Tarih</th><th>Ürün</th><th>Kategori</th><th className="s">Eski</th><th className="s">Yeni</th><th className="s">Değişim</th><th>Nereden</th></tr></thead>
            <tbody>
              {gorunen.map((r) => (
                <tr key={r.id}>
                  <td>{tarihSaat(r.zaman)}</td>
                  <td>{r.urun_ad}</td>
                  <td className="soluk">{r.kategori}</td>
                  <td className="s">{tl(r.eski)}</td>
                  <td className="s"><b>{tl(r.yeni)}</b></td>
                  <td className={`s ${Number(r.yeni) >= Number(r.eski) ? 'artis' : 'dusus'}`}>{yz(Number(r.eski) > 0 ? Number(r.yeni) / Number(r.eski) - 1 : null, true)}</td>
                  <td>{r.kaynak || 'Tek ürün'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

