// Masalar › Gelenler: mutfağın eklediği yeni tatlının haberi. Tatlı onay beklemez; buradan fotoğrafları görülür/indirilir,
// fiyatı değiştirilir, yanlış eklendiyse menüden kaldırılır. Tamam deyince kart kapanır.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { fotoYolu } from './urunler';

function Pencere({ h, data, kapat }) {
  const { ad, urunId, fotolar = [] } = h.maddeler?.[0] || {};
  const urun = data.products.find((p) => String(p.id) === String(urunId)) || null;
  const [fiyat, setFiyat] = useState(null); // null: henüz elle değişmedi, kasadaki fiyat görünür
  const [silSor, setSilSor] = useState(false);
  const [iniyor, setIniyor] = useState(false);
  const [hata, setHata] = useState('');
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') kapat(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [kapat]);

  async function indir() {
    setIniyor(true); setHata('');
    try {
      for (const [i, f] of fotolar.entries()) {
        const r = await fetch(fotoYolu(f));
        if (!r.ok) throw new Error();
        const b = await r.blob();
        const url = URL.createObjectURL(b);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${ad} ${i === 0 ? 'yandan' : 'üstten'}.${(b.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg')}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
    } catch { setHata('Fotoğraflar indirilemedi, tekrar dene'); }
    setIniyor(false);
  }
  function tamam() {
    if (urun && fiyat != null) {
      const n = Number(String(fiyat).replace(',', '.'));
      if (!(n > 0)) { setHata('Fiyatı yaz'); return; }
      if (n !== Number(urun.fiyat)) data.updateProduct(urun.id, { fiyat: n });
    }
    data.tezgah.kapat(h);
    kapat();
  }
  function kaldir() {
    if (urun) data.deleteProduct(urun.id);
    data.tezgah.kapat(h);
    kapat();
  }

  return createPortal(
    <div className="yt-perde" onPointerDown={(e) => { if (e.target === e.currentTarget) kapat(); }}>
      <div className="yt-pencere" role="dialog" aria-modal="true" aria-label={ad}>
        <h3>{ad}</h3>
        <p>{!urun ? 'Bu tatlı menüde bulunamadı.' : urun.durum === 'AKTIF' ? 'Şu an satışta. Fotoğrafı eklenene kadar sitede adıyla görünür.' : 'Mutfak menüyü gönderince satışa açılır.'}</p>
        <div className="yt-fotolar">
          {fotolar.map((f, i) => <a key={f} href={fotoYolu(f)} target="_blank" rel="noreferrer"><img src={fotoYolu(f)} alt={`${ad}, ${i === 0 ? 'yandan' : 'üstten'}`} /></a>)}
        </div>
        <div className="yt-dugmeler"><button type="button" disabled={iniyor} onClick={indir}>{iniyor ? 'İniyor…' : 'Fotoğrafları indir'}</button></div>
        {urun && (
          <label className="yt-fiyat"><span>Fiyat</span>
            <input inputMode="decimal" value={fiyat ?? String(urun.fiyat)} onChange={(e) => setFiyat(e.target.value.replace(/[^\d.,]/g, ''))} /><span>₺</span>
          </label>
        )}
        {hata && <p className="yt-hata" role="alert">{hata}</p>}
        {silSor ? (
          <>
            <p className="yt-hata">{ad} menüden ve mutfak listesinden silinsin mi?</p>
            <div className="yt-dugmeler">
              <button type="button" onClick={() => setSilSor(false)}>Vazgeç</button>
              <button type="button" className="yt-sil" onClick={kaldir}>Evet, kaldır</button>
            </div>
          </>
        ) : (
          <>
            <div className="yt-dugmeler">
              {urun && <button type="button" className="yt-sil" onClick={() => setSilSor(true)}>Menüden kaldır</button>}
              <button type="button" className="yt-ana" onClick={tamam}>Tamam</button>
            </div>
            <p style={{ margin: '10px 0 0' }}>Tamam deyince kart kapanır, fotoğrafları önce indir.</p>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

export default function YeniTatliKarti({ h, data, sure }) {
  const [acik, setAcik] = useState(false);
  return (
    <article className="tz-kart">
      <div className="tz-ust">
        <span className="tz-yeni">Yeni</span>
        <span className="tz-bilgi"><b className="yazi">Mutfaktan yeni tatlı</b><small>{sure}</small></span>
      </div>
      <div className="tz-maddeler">{h.maddeler?.[0]?.ad}</div>
      <div className="tz-alt"><button type="button" className="tz-koyu" onClick={() => setAcik(true)}>Gör</button></div>
      {acik && <Pencere h={h} data={data} kapat={() => setAcik(false)} />}
    </article>
  );
}
