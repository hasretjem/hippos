import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban, Search, X } from 'lucide-react';
import './HizliMenu.css';
import { ekmekUrunuMu } from './webMenu';

// Satış ekranından çıkmadan menü: arama (açılır açılmaz yazılır), Aktif/Pasif, Tükendi (sadece site), fiyat.
// Tek sonuç kalınca Enter o ürünü açar/kapatır. Esc kapatır.

const TL = (n) => `${Math.round(Number(n) || 0).toLocaleString('tr-TR')} ₺`;
const norm = (s) => String(s || '')
  .toLocaleLowerCase('tr-TR')
  .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
  .normalize('NFD').replace(/[̀-ͯ]/g, '');
const gorunenAd = (p) => (p.satisAdi && p.satisAdi.trim() ? p.satisAdi : p.ad);
const aktifMi = (p) => String(p.durum).toUpperCase() !== 'PASIF';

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
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    const tus = (e) => { if (e.key === 'Escape') { if (fiyatDuzen) setFiyatDuzen(null); else kapat(); } };
    window.addEventListener('keydown', tus);
    return () => window.removeEventListener('keydown', tus);
  }, [kapat, fiyatDuzen]);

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
    return tumu.filter((p) => {
      if (suzgec === 'aktif' && !aktifMi(p)) return false;
      if (suzgec === 'pasif' && aktifMi(p)) return false;
      if (suzgec === 'tukendi' && !(webAcik && web.tukendi(p))) return false;
      if (!kelimeler.length) return true;
      const h = norm(`${gorunenAd(p)} ${p.ad} ${p.kategori} ${p.altKategori || ''}`);
      return kelimeler.every((k) => h.includes(k));
    });
  }, [tumu, ara, suzgec, webAcik, web]);

  const isaretle = (id) => { setParla(id); setTimeout(() => setParla((x) => (x === id ? null : x)), 900); };
  const aktifDegis = (p) => { toggleProductStatus(p.id); isaretle(p.id); };
  const tukendiDegis = (p) => { web.tukendiDegis(p); isaretle(p.id); };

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
        {webAcik && <p className="hm-not">Tükendi yalnızca Perpa Sandviç sitesinde geçerli, kasada satış serbest. Sabah kendiliğinden kalkar. Satış ekranında ürün düğmesine basılı tutarak (fareyle sağ tık) da tükendi yapabilirsin.</p>}

        <div className="hm-liste">
          {!liste.length && <p className="hm-bos">Sonuç yok.</p>}
          {liste.map((p) => {
            const grup = `${p.kategori} › ${p.altKategori || ''}`;
            const baslik = grup !== sonGrup ? (sonGrup = grup) : null;
            const ak = aktifMi(p);
            const tk = tukendi(p);
            return (
              <div key={p.id}>
                {baslik && <div className="hm-grup">{p.kategori}{p.altKategori ? <span> › {p.altKategori}</span> : null}</div>}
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
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
