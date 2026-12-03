import React, { useMemo, useState } from 'react';
import { X, Check } from 'lucide-react';
import { TL } from '../../hooks/useHipposData';
import { eslestir, seciliToplam, tutarOku, kurus2 } from './platformOdeme';

function tarihSaat(ts) {
  const d = new Date(ts);
  return `${d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
}

// Yemeksepeti / Uber Eats carisi: "Ödeme Geldi" — yatan tutar yazılır, Hippos ödenmemiş siparişleri en eskiden başlayarak eşleştirir.
export default function PlatformOdemeModal({ cari, platform, hareketler, onKapat, onOnay }) {
  const [tutarMetin, setTutarMetin] = useState('');
  const [odemeId, setOdemeId] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [elle, setElle] = useState(null); // kullanıcı seçimi değiştirdiyse Set
  const [busy, setBusy] = useState(false);
  const yatan = tutarOku(tutarMetin);
  const sirali = useMemo(() => [...hareketler].sort((a, b) => a.ts - b.ts || a.id - b.id), [hareketler]);
  const otomatik = useMemo(() => eslestir(sirali, yatan), [sirali, yatan]);
  const secili = elle || otomatik.secili;
  const toplam = seciliToplam(sirali, secili);
  const fark = kurus2(yatan - toplam);
  const farkVar = Math.abs(fark) >= 0.015;
  const renk = platform?.renk || '#E94F37';
  const yazi = platform?.yazi || '#fff';

  function degistir(id) {
    const s = new Set(secili);
    if (s.has(id)) s.delete(id); else s.add(id);
    setElle(s);
  }

  async function onayla() {
    if (busy || !yatan || secili.size === 0) return;
    setBusy(true);
    const ok = await onOnay({ secilenIdler: [...secili], yatan, odemeId, fark, aciklama });
    setBusy(false);
    if (ok) onKapat();
  }

  return (
    <div className="cr-modal-overlay" onClick={onKapat}>
      <div className="cr-modal cr-po-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cr-modal-head">
          <h3 className="cr-po-baslik">{cari.ad} · Ödeme Geldi</h3>
          <button className="cr-modal-x" onClick={onKapat}><X size={16} /></button>
        </div>

        <label className="cr-field-label">Yatan tutar</label>
        <input
          className="cr-modal-input cr-po-tutar"
          inputMode="decimal"
          placeholder="Ör. 1.153,15"
          value={tutarMetin}
          onChange={(e) => { setTutarMetin(e.target.value); setElle(null); }}
          autoFocus
        />
        <label className="cr-field-label">Ödeme ID (isteğe bağlı)</label>
        <input className="cr-modal-input" inputMode="numeric" placeholder="Portaldaki ödeme numarası" value={odemeId} onChange={(e) => setOdemeId(e.target.value)} />

        {sirali.length === 0 && <p className="cr-po-not">Ödemesi bekleyen sipariş yok.</p>}

        {yatan > 0 && sirali.length > 0 && (
          <>
            <div className={`cr-po-durum ${farkVar ? 'fark' : 'tam'}`}>
              {farkVar ? (
                <>
                  Seçilen {secili.size} sipariş <b>{TL(toplam)}</b> — yatan <b>{TL(yatan)}</b><br />
                  <b>{fark > 0 ? `${TL(fark)} fazla yattı` : `${TL(-fark)} eksik yattı`}</b>
                </>
              ) : (
                <><Check size={15} /> {secili.size} sipariş tutarla birebir eşleşti: <b>{TL(toplam)}</b></>
              )}
            </div>
            <div className="cr-po-liste">
              {sirali.map((h) => (
                <label key={h.id} className={`cr-po-satir ${secili.has(h.id) ? 'on' : ''}`}>
                  <input type="checkbox" checked={secili.has(h.id)} onChange={() => degistir(h.id)} />
                  <span className="cr-po-tarih">{tarihSaat(h.ts)}</span>
                  <span className="cr-po-urun">{(h.urunler || []).map((u) => u.ad).join(', ')}</span>
                  <strong>{TL(h.toplam)}</strong>
                </label>
              ))}
            </div>
            {farkVar && (
              <>
                <label className="cr-field-label">Farkın sebebi (isteğe bağlı)</label>
                <input className="cr-modal-input" placeholder="Ör. reklam kesintisi" value={aciklama} onChange={(e) => setAciklama(e.target.value)} />
                <p className="cr-po-not">Kapatırsan seçilen siparişler yatan tutarla ({TL(yatan)}) faturalanır, fark faturaya not olarak yazılır.</p>
              </>
            )}
          </>
        )}

        <div className="cr-modal-footer">
          <button className="cr-secondary" onClick={onKapat}>Vazgeç</button>
          <button
            className="cr-po-onay"
            style={{ background: renk, color: yazi }}
            disabled={busy || !yatan || secili.size === 0}
            onClick={onayla}
          >
            {busy ? 'Kaydediliyor…' : farkVar ? 'Farkla Kapat' : 'Faturala ve Tahsil Et'}
          </button>
        </div>
      </div>
    </div>
  );
}
