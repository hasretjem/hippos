import { useEffect, useRef, useState } from 'react';
import { Film, Play, RotateCcw, Trash2, Upload } from 'lucide-react';
import { videoYukle } from './webApi';
import { YAP_VIDEO_VARSAYILAN } from './webMenu';
import './YapVideoDuzenle.css';

// Site Ayarları › Kendi Yap Kartları: kartın üstündeki kısa videoyu yükle, baştan/sondan kısalt,
// kart çerçevesi içinde sürükleyerek konumlandır ve büyüt/küçült. Video yeniden işlenmez; sadece ayar kaydedilir.
const BASLIK = { sandvic: 'Kendi Sandviçini Yap', tabak: 'Kendi Tabağını Yap' };
const sn = (x) => `${(Math.round(x * 10) / 10).toLocaleString('tr-TR', { minimumFractionDigits: 1 })} sn`;

export default function YapVideoDuzenle({ tur, ayar: kayitli, adres, kaydet }) {
  const ilk = { ...YAP_VIDEO_VARSAYILAN[tur], ...(kayitli || {}) };
  const [a, setA] = useState(ilk);
  const [sure, setSure] = useState(0);
  const [an, setAn] = useState(0);
  const [durum, setDurum] = useState('');
  const [yukleniyor, setYukleniyor] = useState(false);
  const [kayitta, setKayitta] = useState(false);
  const v = useRef(null);
  const cerceve = useRef(null);
  const surukle = useRef(null);
  const degisti = JSON.stringify(a) !== JSON.stringify(ilk);

  useEffect(() => { setA({ ...YAP_VIDEO_VARSAYILAN[tur], ...(kayitli || {}) }); }, [kayitli, tur]);

  const set = (k, val) => setA((x) => ({ ...x, [k]: val }));
  const bit = a.bit > a.bas ? a.bit : sure;

  function oynat() {
    const el = v.current;
    if (!el) return;
    el.currentTime = a.bas;
    el.play().catch(() => {});
  }
  function zaman() {
    const el = v.current;
    if (!el) return;
    setAn(el.currentTime);
    if (bit && el.currentTime >= bit - 0.04) { el.pause(); el.currentTime = bit; }
  }
  function sureGeldi() {
    const el = v.current;
    const d = el?.duration || 0;
    setSure(d);
    setA((x) => ({ ...x, bit: x.bit > x.bas && x.bit <= d + 0.05 ? x.bit : Math.round(d * 10) / 10 }));
    if (el) el.currentTime = a.bas;
  }
  // Kesme tutamağını oynatınca o kareyi göster
  function kareGoster(t) {
    const el = v.current;
    if (!el) return;
    el.pause();
    el.currentTime = t;
  }

  // Sürükleyerek konumlandırma (çerçevenin % olarak)
  function basla(e) {
    if (!a.video) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    surukle.current = { x: e.clientX, y: e.clientY, ax: a.x, ay: a.y };
  }
  function hareket(e) {
    const s = surukle.current;
    const c = cerceve.current;
    if (!s || !c) return;
    const r = c.getBoundingClientRect();
    const nx = s.ax + ((e.clientX - s.x) / r.width) * 100;
    const ny = s.ay + ((e.clientY - s.y) / r.height) * 100;
    setA((x) => ({ ...x, x: Math.round(Math.max(-100, Math.min(100, nx)) * 10) / 10, y: Math.round(Math.max(-100, Math.min(100, ny)) * 10) / 10 }));
  }
  function birak() { surukle.current = null; }

  async function dosyaSec(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setYukleniyor(true);
    setDurum('Video yükleniyor…');
    try {
      const yol = await videoYukle(f);
      setA((x) => ({ ...x, video: yol, bas: 0, bit: 0, olcek: 1, x: 0, y: 0 }));
      setDurum('Yüklendi. Kısaltıp konumlandırdıktan sonra Kaydet\'e bas.');
    } catch (er) {
      setDurum(er.message);
    } finally {
      setYukleniyor(false);
    }
  }

  async function tamam() {
    setKayitta(true);
    setDurum('');
    try {
      await kaydet(`yap:${tur}`, { video: a.video || '', bas: Math.round(a.bas * 10) / 10, bit: Math.round((a.bit || 0) * 10) / 10, olcek: a.olcek, x: a.x, y: a.y });
      setDurum('Kaydedildi — birkaç saniyede sitede.');
    } catch (er) {
      setDurum(er.message || 'Kaydedilemedi');
    } finally {
      setKayitta(false);
    }
  }

  const solYuzde = sure ? (a.bas / sure) * 100 : 0;
  const sagYuzde = sure ? (bit / sure) * 100 : 100;

  return (
    <div className="yv-kart">
      <div className="yv-ust">
        <b><Film size={16} /> {BASLIK[tur]}</b>
        <span className="etk etk-site">Sadece site</span>
      </div>

      <div
        ref={cerceve}
        className={`yv-cerceve ${a.video ? 'videolu' : ''}`}
        onPointerDown={basla}
        onPointerMove={hareket}
        onPointerUp={birak}
        onPointerCancel={birak}
        title={a.video ? 'Sürükleyerek konumlandır' : ''}
      >
        {a.video ? (
          <video
            ref={v}
            key={a.video}
            src={adres(a.video)}
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={sureGeldi}
            onTimeUpdate={zaman}
            style={{ width: `${a.olcek * 100}%`, left: `${50 + a.x}%`, top: `${50 + a.y}%` }}
          />
        ) : (
          <span className="yv-bos">Video yok — sitede sade bir görsel durur</span>
        )}
      </div>
      <p className="yv-not">Çerçeve, sitedeki kartın video alanıyla aynı ölçüde. Videoyu içinde sürükleyerek kaydır.</p>

      {a.video && (
        <>
          <div className="yv-satir">
            <span className="yv-etiket">Büyüt / küçült</span>
            <input type="range" min="0.5" max="3" step="0.05" value={a.olcek} onChange={(e) => set('olcek', Number(e.target.value))} />
            <span className="yv-deger">%{Math.round(a.olcek * 100)}</span>
            <button type="button" className="wm-kucuk-btn" title="Ortala ve sığdır" onClick={() => setA((x) => ({ ...x, olcek: 1, x: 0, y: 0 }))}><RotateCcw size={14} /> Sıfırla</button>
          </div>

          <div className="yv-kes">
            <span className="yv-etiket">Kısalt <small>— soldaki tutamak başlangıç, sağdaki bitiş</small></span>
            <div className="yv-zaman">
              <div className="yv-secili" style={{ left: `${solYuzde}%`, width: `${Math.max(0, sagYuzde - solYuzde)}%` }} />
              {sure > 0 && <div className="yv-an" style={{ left: `${(an / sure) * 100}%` }} />}
              <input
                type="range" min="0" max={sure || 0} step="0.1" value={a.bas}
                onChange={(e) => { const t = Math.min(Number(e.target.value), bit - 0.5); set('bas', Math.max(0, t)); kareGoster(Math.max(0, t)); }}
                aria-label="Başlangıç"
              />
              <input
                type="range" min="0" max={sure || 0} step="0.1" value={bit}
                onChange={(e) => { const t = Math.max(Number(e.target.value), a.bas + 0.5); set('bit', Math.min(sure, t)); kareGoster(Math.min(sure, t)); }}
                aria-label="Bitiş"
              />
            </div>
            <div className="yv-sureler">
              <span>Başlangıç <b>{sn(a.bas)}</b></span>
              <span>Süre <b>{sn(Math.max(0, bit - a.bas))}</b></span>
              <span>Bitiş <b>{sn(bit)}</b></span>
            </div>
          </div>
        </>
      )}

      <div className="yv-dugmeler">
        {a.video && <button type="button" className="wm-kucuk-btn" onClick={oynat}><Play size={14} /> Baştan oynat</button>}
        <label className={`wm-kucuk-btn ${yukleniyor ? 'pasif' : ''}`}>
          <Upload size={14} /> {a.video ? 'Videoyu değiştir' : 'Video yükle'}
          <input type="file" accept="video/mp4,video/webm" hidden disabled={yukleniyor} onChange={dosyaSec} />
        </label>
        {a.video && <button type="button" className="wm-kucuk-btn" onClick={() => setA((x) => ({ ...x, video: '' }))}><Trash2 size={14} /> Kaldır</button>}
        <button type="button" className="wm-kaydet yv-kaydet" disabled={!degisti || kayitta || yukleniyor} onClick={tamam}>{kayitta ? 'Kaydediliyor…' : 'Kaydet'}</button>
      </div>
      {durum && <p className="yv-durum">{durum}</p>}
      <p className="yv-not">Sitede: sessiz, bir kez oynar ve son karede durur; karta dokununca ya da sayfaya geri gelince yeniden oynar. MP4 ya da WebM, en çok 25 MB.</p>
    </div>
  );
}
