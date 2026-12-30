import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban, MapPin, Search, X } from 'lucide-react';
import './HizliMenu.css';
import { boyCiftleri, ekmekUrunuMu, gecerliYer, siraliKategoriler, urunAdetMi, urunSiteDurumu, varsayilanYer } from './webMenu';

// Satış ekranından çıkmadan menü: arama (açılır açılmaz yazılır), Aktif/Pasif, Tükendi (sadece site), fiyat,
// Porsiyon | Adet (yemekler) ve "Yeri" (Günün Menüsü bölümü, sitedeki yer, kasadaki kategori).
// Arama boşken sıra: bugün açık yemekler, diğer açık ürünler, kapalılar. Sıra pencere açılırken belirlenir;
// aç/kapat yapınca satır yer değiştirmez. Arama yazılınca bilinen kategori sırası.
// Tek sonuç kalınca Enter o ürünü açar/kapatır. Esc kapatır.

const TL = (n) => `${Math.round(Number(n) || 0).toLocaleString('tr-TR')} ₺`;
const norm = (s) => String(s || '')
  .toLocaleLowerCase('tr-TR')
  .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
  .normalize('NFD').replace(/[̀-ͯ]/g, '');
const gorunenAd = (p) => (p.satisAdi && p.satisAdi.trim() ? p.satisAdi : p.ad);
const aktifMi = (p) => String(p.durum).toUpperCase() !== 'PASIF';

// 0: bugün açık yemek, 1: diğer açık ürün, 2: kapalı
const oncelik = (p) => (!aktifMi(p) ? 2 : p.kategori === 'YEMEKLER' ? 0 : 1);

const GUNUN_MENUSU_BOLUMLERI = [['', '— Günün Menüsü\'nde yok —'], ['corba', 'Günün Çorbası'], ['ana_yemek', 'Ana Yemekler'], ['yardimci_yemek', 'Yardımcı Yemekler'], ['zeytinyagli', 'Zeytinyağlılar'], ['tatli', 'Tatlılar (mutfak listesi)']];

export function HizliMenuDugmesi({ data, className = '', etiket = true }) {
  const [acik, setAcik] = useState(false);
  return (
    <>
      <button type="button" className={`hm-dugme ${className}`} onClick={() => setAcik(true)} title="Menüyü düzenle (aç/kapat, tükendi, fiyat)">
        <Search size={16} />{etiket && <span>Menü</span>}
      </button>
      {acik && createPortal(<HizliMenu data={data} kapat={() => setAcik(false)} />, document.body)}
    </>
  );
}

export default function HizliMenu({ data, kapat }) {
  const { products = [], categories = [], toggleProductStatus, updateProduct, setAzPorsiyon } = data;
  const web = data.web;
  const webAcik = !!web?.aktif;
  const [ara, setAra] = useState('');
  const [suzgec, setSuzgec] = useState('hepsi');
  const [fiyatDuzen, setFiyatDuzen] = useState(null); // { id, alan: 'fiyat'|'az', deger }
  const [parla, setParla] = useState(null);
  const [yerAcik, setYerAcik] = useState(null); // "Yeri" bölümü açık olan ürün
  const [adetBekle, setAdetBekle] = useState({}); // { [id]: seçilen } — kaydedilirken
  const [mesaj, setMesaj] = useState(null); // { metin, hata }
  const [acilis] = useState(() => new Map(products.map((p) => [p.id, oncelik(p)])));
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    const tus = (e) => { if (e.key === 'Escape') { if (fiyatDuzen) setFiyatDuzen(null); else if (yerAcik != null) setYerAcik(null); else kapat(); } };
    window.addEventListener('keydown', tus);
    return () => window.removeEventListener('keydown', tus);
  }, [kapat, fiyatDuzen, yerAcik]);
  useEffect(() => {
    if (!mesaj) return undefined;
    const t = setTimeout(() => setMesaj(null), mesaj.hata ? 7000 : 3000);
    return () => clearTimeout(t);
  }, [mesaj]);

  const katSira = useMemo(() => {
    const m = new Map();
    categories.forEach((c, i) => m.set(typeof c === 'string' ? c : c.name, i));
    return m;
  }, [categories]);

  const tumu = useMemo(() => products
    .filter((p) => !p.isAzVariant && p.kategori && p.kategori !== 'Hazır Notlar')
    .sort((a, b) => ((katSira.get(a.kategori) ?? 999) - (katSira.get(b.kategori) ?? 999))
      || String(a.kategori).localeCompare(String(b.kategori), 'tr')
      || String(a.altKategori || '').localeCompare(String(b.altKategori || ''), 'tr')
      || (Number(a.menuSirasi) || 0) - (Number(b.menuSirasi) || 0)), [products, katSira]);

  const tukendi = (p) => (webAcik ? web.tukendi(p) : false);
  const sayilar = useMemo(() => ({
    hepsi: tumu.length,
    aktif: tumu.filter(aktifMi).length,
    pasif: tumu.filter((p) => !aktifMi(p)).length,
    tukendi: tumu.filter((p) => webAcik && web.tukendi(p)).length,
  }), [tumu, webAcik, web]);

  const liste = useMemo(() => {
    const q = norm(ara.trim());
    const kelimeler = q.split(/\s+/).filter(Boolean);
    const sonuc = tumu.filter((p) => {
      if (suzgec === 'aktif' && !aktifMi(p)) return false;
      if (suzgec === 'pasif' && aktifMi(p)) return false;
      if (suzgec === 'tukendi' && !(webAcik && web.tukendi(p))) return false;
      if (!kelimeler.length) return true;
      const h = norm(`${gorunenAd(p)} ${p.ad} ${p.kategori} ${p.altKategori || ''}`);
      return kelimeler.every((k) => h.includes(k));
    });
    if (kelimeler.length) return sonuc;
    const s = (p) => acilis.get(p.id) ?? oncelik(p);
    return sonuc.sort((a, b) => s(a) - s(b)); // sıralama kararlı: grup içinde kategori sırası korunur
  }, [tumu, ara, suzgec, webAcik, web, acilis]);
  const aramaVar = !!ara.trim();

  const isaretle = (id) => { setParla(id); setTimeout(() => setParla((x) => (x === id ? null : x)), 900); };
  const aktifDegis = (p) => { toggleProductStatus(p.id); isaretle(p.id); };
  const tukendiDegis = (p) => { web.tukendiDegis(p); isaretle(p.id); };

  async function adetSec(p, adet) {
    if (adetBekle[p.id] !== undefined || urunAdetMi(web.ayarlar, p) === adet) return;
    setAdetBekle((x) => ({ ...x, [p.id]: adet }));
    try {
      await web.urunAyarYaz(`p:${p.id}`, { adet });
      isaretle(p.id);
    } catch (e) {
      setMesaj({ hata: true, metin: `${gorunenAd(p)} kaydedilemedi: ${e.message || 'bağlantı yok'}` });
    } finally {
      setAdetBekle((x) => { const y = { ...x }; delete y[p.id]; return y; });
    }
  }

  function fiyatKaydet() {
    if (!fiyatDuzen) return;
    const p = products.find((x) => x.id === fiyatDuzen.id);
    const n = Number(String(fiyatDuzen.deger).replace(',', '.'));
    setFiyatDuzen(null);
    if (!p || !(n > 0)) return;
    if (fiyatDuzen.alan === 'az') { if (n !== Number(p.azFiyat)) setAzPorsiyon(p.id, true, n); } else if (n !== Number(p.fiyat)) updateProduct(p.id, { fiyat: n });
    isaretle(p.id);
    inputRef.current?.focus();
  }

  function aramaTus(e) {
    if (e.key === 'Enter' && liste.length === 1) { e.preventDefault(); aktifDegis(liste[0]); }
    if (e.key === 'ArrowDown') { e.preventDefault(); document.querySelector('.hm-satir button')?.focus(); }
  }

  // Grup başlıkları için
  let sonGrup = null;

  return (
    <div className="hm-ort" onClick={kapat}>
      <div className="hm-pencere" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Menü">
        <div className="hm-ust">
          <h3>Menü</h3>
          <button className="hm-x" onClick={kapat} aria-label="Kapat"><X size={20} /></button>
        </div>
        <div className="hm-ara">
          <Search size={18} />
          <input
            ref={inputRef}
            value={ara}
            onChange={(e) => setAra(e.target.value)}
            onKeyDown={aramaTus}
            placeholder="Ürün ara… (tek sonuç kalınca Enter açar/kapatır)"
            autoComplete="off"
            enterKeyHint="done"
          />
          {ara && <button className="hm-temizle" onClick={() => { setAra(''); inputRef.current?.focus(); }} aria-label="Temizle"><X size={16} /></button>}
        </div>
        <div className="hm-suzgec">
          {[['hepsi', 'Hepsi'], ['aktif', 'Aktif'], ['pasif', 'Pasif'], ...(webAcik ? [['tukendi', 'Tükendi']] : [])].map(([k, ad]) => (
            <button key={k} className={suzgec === k ? 'on' : ''} onClick={() => { setSuzgec(k); inputRef.current?.focus(); }}>{ad} <b>{sayilar[k]}</b></button>
          ))}
        </div>
        {webAcik && <p className="hm-not">Tükendi yalnızca Perpa Sandviç sitesinde geçerli, kasada satış serbest. Sabah kendiliğinden kalkar. Satış ekranında ürün düğmesine 1 saniye basılı tutup bırakarak da tükendi yapabilirsin.</p>}

        {mesaj && <p className={`hm-mesaj ${mesaj.hata ? 'hata' : ''}`} role="status">{mesaj.metin}</p>}

        <div className="hm-liste">
          {!liste.length && <p className="hm-bos">Sonuç yok.</p>}
          {liste.map((p) => {
            const sira = aramaVar ? null : (acilis.get(p.id) ?? oncelik(p));
            const grupAd = sira === 0 ? 'Bugün açık yemekler' : sira === 2 ? `Kapalı · ${p.kategori}` : p.kategori;
            const grup = `${grupAd} › ${p.altKategori || ''}`;
            const baslik = grup !== sonGrup ? (sonGrup = grup) : null;
            const ak = aktifMi(p);
            const tk = tukendi(p);
            const adetSecilir = webAcik && p.kategori === 'YEMEKLER' && !p.azPorsiyon;
            const adetli = adetSecilir && (adetBekle[p.id] ?? urunAdetMi(web.ayarlar, p));
            return (
              <div key={p.id}>
                {baslik && <div className={`hm-grup ${sira === 0 ? 'bugun' : ''}`}>{grupAd}{p.altKategori ? <span> › {p.altKategori}</span> : null}</div>}
                <div className={`hm-satir ${ak ? '' : 'pasif'} ${tk ? 'tukendi' : ''} ${parla === p.id ? 'parla' : ''}`}>
                  <div className="hm-ad">
                    <span>{gorunenAd(p)}</span>
                    {tk && <em className="hm-tk-etiket">Tükendi{web.tukendiKalanDk?.(p) != null ? ` · ${web.tukendiKalanDk(p)} dk` : ''}</em>}
                  </div>
                  <div className="hm-fiyatlar">
                    {fiyatDuzen?.id === p.id && fiyatDuzen.alan === 'fiyat' ? (
                      <input className="hm-fiyat-gir" autoFocus inputMode="decimal" value={fiyatDuzen.deger}
                        onChange={(e) => setFiyatDuzen({ ...fiyatDuzen, deger: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') fiyatKaydet(); }} onBlur={fiyatKaydet} />
                    ) : (
                      <button className="hm-fiyat" title="Fiyatı değiştir" onClick={() => setFiyatDuzen({ id: p.id, alan: 'fiyat', deger: String(Number(p.fiyat) || '') })}>{TL(p.fiyat)}</button>
                    )}
                    {p.azPorsiyon && (fiyatDuzen?.id === p.id && fiyatDuzen.alan === 'az' ? (
                      <input className="hm-fiyat-gir" autoFocus inputMode="decimal" value={fiyatDuzen.deger}
                        onChange={(e) => setFiyatDuzen({ ...fiyatDuzen, deger: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') fiyatKaydet(); }} onBlur={fiyatKaydet} />
                    ) : (
                      <button className="hm-fiyat az" title="Az porsiyon fiyatı" onClick={() => setFiyatDuzen({ id: p.id, alan: 'az', deger: String(Number(p.azFiyat) || '') })}>az {TL(p.azFiyat)}</button>
                    ))}
                  </div>
                  {adetSecilir && (
                    <div className="hm-birim" role="group" aria-label="Porsiyon mu adet mi">
                      <button className={adetli ? '' : 'on'} aria-pressed={!adetli} disabled={adetBekle[p.id] !== undefined} onClick={() => adetSec(p, false)}>Porsiyon</button>
                      <button className={adetli ? 'on' : ''} aria-pressed={adetli} disabled={adetBekle[p.id] !== undefined} onClick={() => adetSec(p, true)}>Adet</button>
                    </div>
                  )}
                  <button className={`hm-yer-dugme ${yerAcik === p.id ? 'on' : ''}`} aria-expanded={yerAcik === p.id} onClick={() => setYerAcik((x) => (x === p.id ? null : p.id))} title="Günün Menüsü'nde, sitede ve kasada nerede dursun?">
                    <MapPin size={15} /><span>Yeri</span>
                  </button>
                  {webAcik && (
                    <button className={`hm-tk ${tk ? 'on' : ''}`} disabled={!ak} onClick={() => tukendiDegis(p)} title={tk ? 'Tükendi kaldır' : 'Sitede tükendi yap'}>
                      <Ban size={15} /><span>{tk ? 'Tükendi' : 'Tükendi?'}</span>
                    </button>
                  )}
                  {webAcik && tk && ekmekUrunuMu(p) && web.tukendiSureVer && (
                    <select className="hm-sure" value="" title="Kaç dakika sonra sitede açılsın?" onChange={(e) => { if (e.target.value !== '') web.tukendiSureVer(p, Number(e.target.value)); }}>
                      <option value="">⏱ Süre</option>
                      {[5, 10, 15, 20].map((dk) => <option key={dk} value={dk}>{dk} dk sonra aç</option>)}
                      {web.tukendiKalanDk?.(p) != null && <option value="0">Süreyi kaldır</option>}
                    </select>
                  )}
                  <button className={`hm-anahtar ${ak ? 'on' : ''}`} onClick={() => aktifDegis(p)} role="switch" aria-checked={ak} title={ak ? 'Pasif yap' : 'Aktif yap'}>
                    <span className="hm-anahtar-top" />
                    <span className="hm-anahtar-yazi">{ak ? 'Aktif' : 'Pasif'}</span>
                  </button>
                </div>
                {yerAcik === p.id && (
                  <YerSecimi p={p} data={data} kapat={() => setYerAcik(null)}
                    bitti={(metin) => { setYerAcik(null); setMesaj({ metin }); isaretle(p.id); }} />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// Ürünün üç yeri: kasadaki kategori, Günün Menüsü görselindeki bölüm, Perpa sitesindeki kategori. Kaydet'e basmadan değişmez.
function YerSecimi({ p, data, kapat, bitti }) {
  const { products = [], categories = [], subcategories = [], updateProduct } = data;
  const web = data.web;
  const webAcik = !!web?.aktif;
  const ayarlar = useMemo(() => web?.ayarlar || {}, [web?.ayarlar]);
  const siteKatlari = useMemo(() => siraliKategoriler(ayarlar), [ayarlar]);
  const site = useMemo(() => (webAcik ? urunSiteDurumu(p, ayarlar, siteKatlari, boyCiftleri(products), web.ol) : null), [webAcik, p, ayarlar, siteKatlari, products, web?.ol]);
  const siteAy = (site && ayarlar[site.key]) || {};
  const siteIlk = siteAy.kat ? (gecerliYer([siteAy.kat, siteAy.alt || null], siteKatlari) || []) : [];

  const [kat, setKat] = useState(p.kategori);
  const [alt, setAlt] = useState(p.altKategori || '');
  const [gm, setGm] = useState(p.gununMenusuKategori || '');
  const [sKat, setSKat] = useState(siteIlk[0] || '');
  const [sAlt, setSAlt] = useState(siteIlk[1] || '');
  const [bekle, setBekle] = useState(false);
  const [hata, setHata] = useState('');

  const altlar = useMemo(() => subcategories.filter((s) => s.kategori === kat)
    .sort((a, b) => (a.menuSirasi || 0) - (b.menuSirasi || 0) || a.name.localeCompare(b.name, 'tr')), [subcategories, kat]);
  const altListede = !altlar.length || altlar.some((s) => s.name === alt);
  const sAltlar = (siteKatlari.find((k) => k.key === sKat)?.altlar || []).filter(([k]) => k !== 'yap');
  const siteAdi = (yer) => {
    if (!yer) return 'sitede yok';
    const k = siteKatlari.find((x) => x.key === yer[0]);
    const a = k?.altlar.find((x) => x[0] === yer[1]);
    return `${k?.ad || yer[0]}${a ? ` › ${a[1]}` : ''}`;
  };
  // Sitedeki yer seçilmediyse kasadaki kategori ve Günün Menüsü bölümünden kendiliğinden bulunur
  const otomatik = gecerliYer(varsayilanYer({ ...p, kategori: kat, altKategori: alt, gununMenusuKategori: gm || null }), siteKatlari);
  const gmGoster = kat === 'YEMEKLER' || !!p.gununMenusuKategori;
  const siteSecilir = !!site && site.durum !== 'platform';

  const kasaDegisti = kat !== p.kategori || (altlar.length ? alt : '') !== (p.altKategori || '');
  const gmDegisti = gm !== (p.gununMenusuKategori || '');
  const siteDegisti = siteSecilir && (sKat !== (siteIlk[0] || '') || sAlt !== (siteIlk[1] || ''));

  function katSec(yeni) {
    setKat(yeni);
    const ilk = subcategories.filter((s) => s.kategori === yeni).sort((a, b) => (a.menuSirasi || 0) - (b.menuSirasi || 0) || a.name.localeCompare(b.name, 'tr'))[0];
    setAlt(yeni === p.kategori ? (p.altKategori || '') : (ilk?.name || ''));
  }
  function siteKatSec(yeni) {
    setSKat(yeni);
    const ilk = (siteKatlari.find((k) => k.key === yeni)?.altlar || []).find(([k]) => k !== 'yap');
    setSAlt(yeni && ilk ? ilk[0] : '');
  }

  async function kaydet() {
    setBekle(true);
    setHata('');
    try {
      // Önce site: internet yoksa hata görünür ve hiçbir şey yarım kalmaz
      if (siteDegisti) await web.urunAyarYaz(site.key, { kat: sKat || null, alt: sAlt || null });
      if (kasaDegisti || gmDegisti) {
        const yer = kasaDegisti ? { kategori: kat, altKategori: altlar.length ? alt : '' } : {};
        updateProduct(p.id, { ...yer, ...(gmDegisti ? { gununMenusuKategori: gm || null } : {}) });
        // Az porsiyon eşi (ayrı satır) kasada birlikte taşınır
        if (kasaDegisti) products.filter((x) => x.parentId === p.id).forEach((x) => updateProduct(x.id, yer));
      }
      bitti(`${gorunenAd(p)}: yeri kaydedildi`);
    } catch (e) {
      setHata(`Kaydedilemedi: ${e.message || 'bağlantı yok'}`);
      setBekle(false);
    }
  }

  return (
    <div className="hm-yer">
      <fieldset>
        <legend>Kasada (Hippos)</legend>
        <select value={kat} onChange={(e) => katSec(e.target.value)} aria-label="Hippos kategorisi">
          {categories.map((c) => (typeof c === 'string' ? c : c.name)).filter((c) => c !== 'Hazır Notlar').map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {altlar.length > 0 && (
          <select value={alt} onChange={(e) => setAlt(e.target.value)} aria-label="Hippos alt kategorisi">
            {!altListede && <option value={alt}>{alt || '— Alt kategori seç —'}</option>}
            {altlar.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
          </select>
        )}
      </fieldset>
      {gmGoster && (
        <fieldset>
          <legend>Günün Menüsü</legend>
          <select value={gm} onChange={(e) => setGm(e.target.value)} aria-label="Günün Menüsü bölümü">
            {GUNUN_MENUSU_BOLUMLERI.map(([k, ad]) => <option key={k} value={k}>{ad}</option>)}
          </select>
        </fieldset>
      )}
      {site && (
        <fieldset>
          <legend>Perpa sitesinde{site.durum === 'gizli' ? ' (şu an gizli)' : ''}</legend>
          {siteSecilir ? (
            <>
              <select value={sKat} onChange={(e) => siteKatSec(e.target.value)} aria-label="Sitedeki kategori">
                <option value="">Otomatik</option>
                {siteKatlari.map((k) => <option key={k.key} value={k.key}>{k.ad}</option>)}
              </select>
              {!sKat && <p>Kendiliğinden: <b>{siteAdi(otomatik)}</b></p>}
              {sKat && sAltlar.length > 0 && (
                <select value={sAlt} onChange={(e) => setSAlt(e.target.value)} aria-label="Sitedeki alt kategori">
                  {sAltlar.map(([k, ad]) => <option key={k} value={k}>{ad}</option>)}
                </select>
              )}
            </>
          ) : <p>İçecekler › Soğuk (platform içecekleriyle gelir, buradan değişmez)</p>}
        </fieldset>
      )}
      <div className="hm-yer-alt">
        {hata && <p className="hm-mesaj hata" role="alert">{hata}</p>}
        <button className="ikincil" onClick={kapat}>Vazgeç</button>
        <button className="ana" disabled={bekle || !altListede || !(kasaDegisti || gmDegisti || siteDegisti)} onClick={kaydet}>{bekle ? 'Kaydediliyor…' : 'Kaydet'}</button>
      </div>
    </div>
  );
}
