// Mutfak › Fiş Görünüm'ün en altındaki mor "Tatlılar" bölümü: listeden seç, listede yoksa adı + 2 fotoğrafla ekle.
import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import './TatliBolumu.css';
import { trNormalize } from './FisMenu';
import { fotoYukle } from '../../web/webApi';

const sade = (s) => trNormalize(s).trim().replace(/\s+/g, ' ');
// "fıstıklı revani" → "Fıstıklı Revani"
const adDuzelt = (s) => s.trim().replace(/\s+/g, ' ').split(' ').map((k) => k.charAt(0).toLocaleUpperCase('tr-TR') + k.slice(1)).join(' ');
const ACILAR = ['Yandan çek', 'Üstten çek'];

function YeniTatli({ ilkAd, tatlilar, kapat, eklendi, yeniTatliEkle }) {
  const [ad, setAd] = useState(ilkAd);
  const [fotolar, setFotolar] = useState([null, null]); // { dosya, url }
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState('');
  // Yarıda kalırsa tekrar denemede aynı ürün ve yüklenmiş fotoğraflar kullanılır
  const id = useRef(Date.now() + Math.floor(Math.random() * 1000));
  const yuklenen = useRef([null, null]);
  const urller = useRef([]);
  useEffect(() => () => urller.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const varOlan = tatlilar.find((p) => p.id !== id.current && sade(p.ad) === sade(ad));
  const hazir = sade(ad).length >= 2 && fotolar.every(Boolean) && !varOlan;

  function fotoSec(i, dosya) {
    if (!dosya) return;
    const url = URL.createObjectURL(dosya);
    urller.current.push(url);
    yuklenen.current[i] = null;
    setFotolar((l) => l.map((x, j) => (j === i ? { dosya, url } : x)));
  }
  async function gonder() {
    if (!hazir || mesgul) return;
    setMesgul(true); setHata('');
    try {
      for (const i of [0, 1]) if (!yuklenen.current[i]) yuklenen.current[i] = await fotoYukle(fotolar[i].dosya, 1600);
      const urun = await yeniTatliEkle({ id: id.current, ad: adDuzelt(ad), fotolar: yuklenen.current });
      eklendi(urun);
    } catch (e) {
      setHata(e?.message && !/fetch/i.test(e.message) ? e.message : 'Gönderilemedi. İnterneti kontrol edip tekrar dene.');
      setMesgul(false);
    }
  }

  return (
    <div className="tb-yeni-perde">
      <div className="tb-yeni" role="dialog" aria-modal="true" aria-label="Yeni tatlı ekle">
        <h4>Yeni tatlı ekle</h4>
        <div className="tb-yeni-ic">
          <label htmlFor="tb-yeni-ad">Tatlının adı</label>
          <input id="tb-yeni-ad" value={ad} maxLength={40} disabled={mesgul} autoComplete="off" onChange={(e) => setAd(e.target.value)} />
          {varOlan && <p className="tb-yeni-hata">{varOlan.ad} zaten listede. Vazgeç deyip listeden seç.</p>}
          <b>2 fotoğraf çek</b>
          <div className="tb-yeni-fotolar">
            {ACILAR.map((yazi, i) => (
              <label key={yazi} className={fotolar[i] ? 'dolu' : ''}>
                <input type="file" accept="image/*" capture="environment" disabled={mesgul} onChange={(e) => { fotoSec(i, e.target.files?.[0]); e.target.value = ''; }} />
                {fotolar[i] ? <img src={fotolar[i].url} alt={yazi} /> : <><Camera size={38} /><span>{yazi}</span></>}
              </label>
            ))}
          </div>
          {hata && <p className="tb-yeni-hata" role="alert">{hata}</p>}
          <div className="tb-yeni-dugmeler">
            <button type="button" disabled={mesgul} onClick={kapat}>Vazgeç</button>
            <button type="button" className="ana" disabled={!hazir || mesgul} onClick={gonder}>{mesgul ? 'Gönderiliyor…' : 'Gönder'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TatliSatiri({ slot, tatlilar, secili, sec, yeniAc, odak }) {
  const [q, setQ] = useState('');
  const [acik, setAcik] = useState(false);
  const kok = useRef(null);
  const aranan = sade(q);
  const liste = tatlilar.filter((p) => !secili.has(p.id) && (!aranan || sade(p.ad).includes(aranan)));
  const aynisiVar = tatlilar.some((p) => sade(p.ad) === aranan);

  if (slot.sel) {
    return (
      <div className="tb-satir"><em>—</em>
        <div className="tb-secili"><span>{slot.sel.name}<button type="button" aria-label={`${slot.sel.name} çıkar`} onClick={() => sec(null)}>×</button></span>
          {slot.sel.yeni && <small>Eklendi, kasaya haber verildi</small>}
        </div>
      </div>
    );
  }
  return (
    <div ref={kok} className="tb-satir-kok">
      <div className="tb-satir"><em>—</em>
        <input value={q} placeholder="Tatlı ara veya seç..." autoComplete="off" aria-label="Tatlı ara veya seç"
          onChange={(e) => { setQ(e.target.value); setAcik(true); }}
          onFocus={() => { setAcik(true); odak(true); setTimeout(() => kok.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250); }}
          onBlur={() => setTimeout(() => { setAcik(false); odak(false); }, 160)} />
      </div>
      {acik && (
        <div className="tb-liste">
          {liste.map((p) => <div key={p.id} onMouseDown={(e) => { e.preventDefault(); odak(false); sec({ id: p.id, name: p.ad }); }}>{p.ad}</div>)}
          {aranan.length >= 2 && !aynisiVar && <div className="yeni" onMouseDown={(e) => { e.preventDefault(); setAcik(false); odak(false); yeniAc(adDuzelt(q)); }}>+ Yeni tatlı ekle: “{adDuzelt(q)}”</div>}
          {!liste.length && aranan.length < 2 && <p>Listede yoksa tatlının adını yaz.</p>}
        </div>
      )}
    </div>
  );
}

export default function TatliBolumu({ slots, tatlilar, sec, satirEkle, yeniTatliEkle, bildir }) {
  const [yeni, setYeni] = useState(null); // { key, ad }
  const [odakta, setOdakta] = useState(false);
  const sirali = [...tatlilar].sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
  const secili = new Set(slots.map((s) => s.sel?.id).filter(Boolean));
  return (
    <div className={`tb-bolum ${odakta ? 'odakta' : ''}`}>
      <div className="tb-baslik">TATLILAR</div>
      {slots.map((s) => (
        <TatliSatiri key={s.key} slot={s} tatlilar={sirali} secili={secili} sec={(sel) => sec(s.key, sel)} yeniAc={(ad) => setYeni({ key: s.key, ad })} odak={setOdakta} />
      ))}
      <div className="tb-ekle"><small>Dünden kalan tatlı varsa:</small><button type="button" onClick={satirEkle}>+ Satır ekle</button></div>
      {yeni && (
        <YeniTatli ilkAd={yeni.ad} tatlilar={tatlilar} yeniTatliEkle={yeniTatliEkle} kapat={() => setYeni(null)}
          eklendi={(u) => { sec(yeni.key, { id: u.id, name: u.ad, yeni: true }); setYeni(null); bildir('Tatlı eklendi. Şimdi menüyü gönder'); }} />
      )}
    </div>
  );
}
