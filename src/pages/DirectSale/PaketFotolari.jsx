// Paketçinin attığı bütün fotoğraflar yan yana + sağda kontrol amaçlı hesap makinesi.
// Hesap makinesi hiçbir yere kayıt yazmaz; onay/red işlemleri üst bileşenden gelir.
import React, { useState, useRef, useEffect } from 'react';
import { X, Check, ZoomIn, ZoomOut, Maximize2, Delete, Package } from 'lucide-react';
import { ekle, kurusYap, sonuc, tlYaz, tusla } from './fotoHesap';
import './PaketFotolari.css';

const DURUM = { bekliyor: 'Onay bekliyor', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi' };
const EN_AZ = 1;
const EN_COK = 6;

function FotoKutusu({ foto, sira, onOnayla, onReddet }) {
  const [gor, setGor] = useState({ s: 1, x: 0, y: 0 });
  const kutuRef = useRef(null);
  const parmaklar = useRef(new Map());

  // Yakınlaştırırken fare/dokunuş noktası yerinde kalır.
  function yakinlas(kat, cx, cy) {
    const r = kutuRef.current?.getBoundingClientRect();
    setGor((g) => {
      const s = Math.min(EN_COK, Math.max(EN_AZ, g.s * kat));
      if (s === EN_AZ) return { s, x: 0, y: 0 };
      const dx = cx == null || !r ? 0 : cx - r.left - r.width / 2;
      const dy = cy == null || !r ? 0 : cy - r.top - r.height / 2;
      const o = s / g.s;
      return { s, x: dx - (dx - g.x) * o, y: dy - (dy - g.y) * o };
    });
  }

  // React'in onWheel'i pasif olduğu için sayfa kaymasını engelleyemiyor; elle bağlanıyor.
  useEffect(() => {
    const el = kutuRef.current;
    const teker = (e) => { e.preventDefault(); yakinlas(e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY); };
    el.addEventListener('wheel', teker, { passive: false });
    return () => el.removeEventListener('wheel', teker);
  }, []);

  function bas(e) {
    parmaklar.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gor.s > 1 || parmaklar.current.size > 1) e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function oynat(e) {
    const p = parmaklar.current;
    const eski = p.get(e.pointerId);
    if (!eski) return;
    const yeni = { x: e.clientX, y: e.clientY };
    if (p.size === 2) {
      const diger = [...p.entries()].find(([id]) => id !== e.pointerId)[1];
      const once = Math.hypot(eski.x - diger.x, eski.y - diger.y);
      const simdi = Math.hypot(yeni.x - diger.x, yeni.y - diger.y);
      if (once > 0) yakinlas(simdi / once, (yeni.x + diger.x) / 2, (yeni.y + diger.y) / 2);
    } else {
      setGor((g) => (g.s > 1 ? { ...g, x: g.x + yeni.x - eski.x, y: g.y + yeni.y - eski.y } : g));
    }
    p.set(e.pointerId, yeni);
  }
  const birak = (e) => parmaklar.current.delete(e.pointerId);

  return (
    <div className="pf-foto">
      <div
        ref={kutuRef}
        className={`pf-resim ${gor.s > 1 ? 'yakin' : ''}`}
        onPointerDown={bas} onPointerMove={oynat} onPointerUp={birak} onPointerCancel={birak} onPointerLeave={birak}
        onDoubleClick={(e) => (gor.s > 1 ? setGor({ s: 1, x: 0, y: 0 }) : yakinlas(2.5, e.clientX, e.clientY))}
      >
        <img src={foto.fotoUrl} alt={`Paketçi fotoğrafı ${sira}`} draggable={false} style={{ transform: `translate(${gor.x}px, ${gor.y}px) scale(${gor.s})` }} />
        <span className="pf-sira">{sira}</span>
      </div>
      <div className="pf-zoom">
        <button onClick={() => yakinlas(0.7)} title="Küçült" aria-label="Küçült"><ZoomOut size={18} /></button>
        <button onClick={() => setGor({ s: 1, x: 0, y: 0 })} title="İlk boyut" aria-label="İlk boyut"><Maximize2 size={16} /></button>
        <button onClick={() => yakinlas(1.4)} title="Büyüt" aria-label="Büyüt"><ZoomIn size={18} /></button>
      </div>
      <div className="pf-bilgi">
        <span className={`ds-courier-tag ${foto.durum}`}>{DURUM[foto.durum] || foto.durum}</span>
        <b>{foto.tip === 'teslim_edildi' ? 'Teslim edildi' : 'Kısmi ödeme'}{foto.odemeYontemi ? ` · ${foto.odemeYontemi}` : ''}{foto.tutar ? ` · ${tlYaz(kurusYap(foto.tutar))}` : ''}</b>
        <span className="pf-kim"><Package size={14} /> {foto.paketciAdi} · {new Date(foto.ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span>
        {foto.notMetni && <span className="pf-kim">"{foto.notMetni}"</span>}
        {foto.onayNotu && <span className="pf-kim">Red sebebi: {foto.onayNotu}</span>}
      </div>
      {foto.durum === 'bekliyor' && (
        <div className="ds-courier-actions">
          <button className="ds-courier-approve" onClick={() => onOnayla(foto.id)}><Check size={16} /> Onayla</button>
          <button className="ds-courier-reject" onClick={() => onReddet(foto.id)}><X size={16} /> Reddet</button>
        </div>
      )}
    </div>
  );
}

function HesapMakinesi({ hedef, klavyeKapali, onKapat }) {
  const [h, setH] = useState({ liste: [], yazi: '' });
  const s = sonuc(h, hedef);

  const bas = (tus) => setH((o) => (tus === '+' ? ekle(o) : { ...o, yazi: tusla(o.yazi, tus) }));

  useEffect(() => {
    if (klavyeKapali) return undefined;
    const tus = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      let t = null;
      if (/^[0-9]$/.test(e.key)) t = e.key;
      else if (e.key === ',' || e.key === '.' || e.key === 'Decimal') t = ',';
      else if (e.key === '+' || e.key === 'Enter') t = '+';
      else if (e.key === 'Backspace') t = 'sil';
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onKapat(); return; }
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      bas(t);
    };
    window.addEventListener('keydown', tus, true);
    return () => window.removeEventListener('keydown', tus, true);
  }, [klavyeKapali, onKapat]);

  return (
    <div className="pf-hesap">
      <div className="pf-hedef"><span>Paket tutarı</span><b>{tlYaz(hedef)}</b></div>
      <div className="pf-liste">
        {h.liste.length === 0 && <div className="pf-bos">Fotodaki tutarı yaz, + ile ekle</div>}
        {h.liste.map((k, i) => (
          <div key={i} className="pf-satir">
            <span>{i + 1}.</span><b>{tlYaz(k)}</b>
            <button onClick={() => setH((o) => ({ ...o, liste: o.liste.filter((_, j) => j !== i) }))} title="Sil" aria-label={`${i + 1}. tutarı sil`}><X size={16} /></button>
          </div>
        ))}
      </div>
      <div className="pf-yazi">{h.yazi || '0'}</div>
      <div className="pf-toplam"><span>Toplam</span><b>{tlYaz(s.toplam)}</b></div>
      <div className={`pf-sonuc ${s.tur}`} role="status">{s.metin}</div>
      <div className="pf-tuslar">
        {['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0'].map((t) => <button key={t} onClick={() => bas(t)}>{t}</button>)}
        <button onClick={() => bas('sil')} aria-label="Son haneyi sil"><Delete size={20} /></button>
        <button className="temizle" onClick={() => setH({ liste: [], yazi: '' })}>Temizle</button>
        <button className="arti" onClick={() => bas('+')}>+ Ekle</button>
      </div>
    </div>
  );
}

export default function PaketFotolari({ paket, fotolar, tutar, klavyeKapali, onOnayla, onReddet, onKapat }) {
  const bekleyenler = fotolar.filter((f) => f.durum === 'bekliyor');
  const icerdeBasildi = useRef(false);
  const kapatRef = useRef(onKapat);
  kapatRef.current = onKapat;
  const [kapat] = useState(() => () => kapatRef.current());

  return (
    <div
      className="ds-modal-overlay pf-zemin"
      onPointerDown={(e) => { icerdeBasildi.current = e.target !== e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && !icerdeBasildi.current) kapat(); }}
    >
      <div className="pf-pencere" role="dialog" aria-label="Paketçi fotoğrafları">
        <div className="pf-bas">
          <h3>{paket} · {fotolar.length} fotoğraf</h3>
          {bekleyenler.length > 0 && (
            <button className="pf-hepsi" onClick={() => bekleyenler.forEach((f) => onOnayla(f.id))}>
              <Check size={18} /> {bekleyenler.length > 1 ? `Hepsini Onayla (${bekleyenler.length})` : 'Onayla'}
            </button>
          )}
          <button className="ds-modal-x" onClick={kapat} aria-label="Kapat"><X size={20} /></button>
        </div>
        <div className="pf-govde">
          <div className="pf-fotolar">
            {fotolar.map((f, i) => <FotoKutusu key={f.id} foto={f} sira={i + 1} onOnayla={onOnayla} onReddet={onReddet} />)}
          </div>
          <HesapMakinesi hedef={kurusYap(tutar)} klavyeKapali={klavyeKapali} onKapat={kapat} />
        </div>
      </div>
    </div>
  );
}
