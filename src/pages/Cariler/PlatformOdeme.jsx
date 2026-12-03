import React, { useMemo, useState } from 'react';
import { X, Check } from 'lucide-react';
import { TL } from '../../hooks/useHipposData';
import { eslestir, faturaEslestir, seciliToplam, tutarOku, kurus2 } from './platformOdeme';
import { faturaDonemYazi } from '../../services/muhasebe2Koprusu';

function tarihSaat(ts) {
  const d = new Date(ts);
  return `${d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
}

// Yemeksepeti / Uber Eats carisi: "Ödeme Geldi" — yatan tutar yazılır.
// Açık dönem faturası varsa önce onunla eşleştirilir; yoksa ödenmemiş siparişler en eskiden başlayarak eşleştirilir.
export default function PlatformOdemeModal({ cari, platform, hareketler, faturalar, onKapat, onOnay, onFaturaTahsil }) {
  const [tutarMetin, setTutarMetin] = useState('');
  const [odemeId, setOdemeId] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [elle, setElle] = useState(null); // kullanıcı seçimi değiştirdiyse Set
  const [seciliFatura, setSeciliFatura] = useState(null); // elle seçilen fatura id
  const acikFaturalar = useMemo(() => (faturalar || []).filter((f) => f.tutar - (f.tahsilatTutar || 0) > 0.005), [faturalar]);
  const [mod, setMod] = useState(acikFaturalar.length > 0 ? 'fatura' : 'siparis');
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState('');
  const yatan = tutarOku(tutarMetin);
  const sirali = useMemo(() => [...hareketler].sort((a, b) => a.ts - b.ts || a.id - b.id), [hareketler]);
  const otomatik = useMemo(() => eslestir(sirali, yatan), [sirali, yatan]);
  const secili = elle || otomatik.secili;
  const toplam = seciliToplam(sirali, secili);
  const fark = kurus2(yatan - toplam);
  const farkVar = Math.abs(fark) >= 0.015;
  const fEs = useMemo(() => faturaEslestir(acikFaturalar, yatan), [acikFaturalar, yatan]);
  const fSecim = seciliFatura ? acikFaturalar.find((f) => f.id === seciliFatura) : fEs?.f;
  const fKalan = fSecim ? kurus2(fSecim.tutar - (fSecim.tahsilatTutar || 0)) : 0;
  const fFark = kurus2(yatan - fKalan);
  const fFarkVar = Math.abs(fFark) >= 0.015;
  const fTahsilatVar = fSecim && ((fSecim.tahsilatTutar || 0) > 0 || (fSecim.odemeLog || []).length > 0);
  const renk = platform?.renk || '#E94F37';
  const yazi = platform?.yazi || '#fff';

  function degistir(id) {
    const s = new Set(secili);
    if (s.has(id)) s.delete(id); else s.add(id);
    setElle(s);
  }

  async function onayla() {
    if (busy || !yatan) return;
    setHata('');
    setBusy(true);
    let sonuc;
    if (mod === 'fatura') {
      if (!fSecim) { setBusy(false); return; }
      sonuc = await onFaturaTahsil({ fatura: fSecim, yatan, fark: fFark, odemeId, aciklama });
    } else {
      if (secili.size === 0) { setBusy(false); return; }
      sonuc = await onOnay({ secilenIdler: [...secili], yatan, odemeId, fark, aciklama });
    }
    setBusy(false);
    if (sonuc === true) onKapat();
    else if (typeof sonuc === 'string') setHata(sonuc);
  }

  const faturaButonu = !fSecim ? 'Fatura seç' : !fFarkVar ? 'Tahsil Et' : fTahsilatVar ? 'Kısmi Tahsil Et' : `Tutarı ${TL(yatan)} yap ve Tahsil Et`;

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
          onChange={(e) => { setTutarMetin(e.target.value); setElle(null); setSeciliFatura(null); }}
          autoFocus
        />
        <label className="cr-field-label">Ödeme ID (isteğe bağlı)</label>
        <input className="cr-modal-input" inputMode="numeric" placeholder="Portaldaki ödeme numarası" value={odemeId} onChange={(e) => setOdemeId(e.target.value)} />

        {acikFaturalar.length > 0 && sirali.length > 0 && (
          <div className="cr-po-mod">
            <button className={mod === 'fatura' ? 'on' : ''} onClick={() => setMod('fatura')}>Dönem faturaları ({acikFaturalar.length})</button>
            <button className={mod === 'siparis' ? 'on' : ''} onClick={() => setMod('siparis')}>Faturalanmamış siparişler ({sirali.length})</button>
          </div>
        )}

        {mod === 'fatura' && acikFaturalar.length === 0 && <p className="cr-po-not">Açık fatura yok.</p>}
        {mod === 'siparis' && sirali.length === 0 && <p className="cr-po-not">Faturalanmamış sipariş yok.</p>}

        {mod === 'fatura' && yatan > 0 && acikFaturalar.length > 0 && (
          <>
            <div className={`cr-po-durum ${fFarkVar ? 'fark' : 'tam'}`}>
              {fSecim && !fFarkVar && <><Check size={15} /> <b>{faturaDonemYazi(fSecim) || fSecim.tarih}</b> faturasıyla birebir eşleşti</>}
              {fSecim && fFarkVar && (
                <>
                  <b>{faturaDonemYazi(fSecim) || fSecim.tarih}</b> faturası {TL(fKalan)} — yatan {TL(yatan)}<br />
                  <b>{fFark > 0 ? `${TL(fFark)} fazla yattı` : `${TL(-fFark)} eksik yattı`}</b>
                </>
              )}
            </div>
            <div className="cr-po-liste">
              {acikFaturalar.map((f) => {
                const kalan = kurus2(f.tutar - (f.tahsilatTutar || 0));
                return (
                  <label key={f.id} className={`cr-po-satir fatura ${fSecim?.id === f.id ? 'on' : ''}`}>
                    <input type="radio" name="po-fatura" checked={fSecim?.id === f.id} onChange={() => setSeciliFatura(f.id)} />
                    <span className="cr-po-urun">{faturaDonemYazi(f) || f.tarih}</span>
                    <strong>{TL(kalan)}</strong>
                  </label>
                );
              })}
            </div>
            {fFarkVar && (
              <>
                <label className="cr-field-label">Farkın sebebi (isteğe bağlı)</label>
                <input className="cr-modal-input" placeholder="Ör. reklam kesintisi" value={aciklama} onChange={(e) => setAciklama(e.target.value)} />
                <p className="cr-po-not">
                  {fTahsilatVar
                    ? 'Bu faturadan daha önce tahsilat alınmış; yatan tutar kısmi ödeme olarak işlenir.'
                    : `Faturanın tutarı yatan tutara (${TL(yatan)}) düzeltilir, fark faturaya not olarak yazılır; ardından ödeme yöntemini seçersin.`}
                </p>
              </>
            )}
          </>
        )}

        {mod === 'siparis' && yatan > 0 && sirali.length > 0 && (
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

        {hata && <p className="cr-havale-hata">{hata}</p>}
        <div className="cr-modal-footer">
          <button className="cr-secondary" onClick={onKapat}>Vazgeç</button>
          <button
            className="cr-po-onay"
            style={{ background: renk, color: yazi }}
            disabled={busy || !yatan || (mod === 'fatura' ? !fSecim : secili.size === 0)}
            onClick={onayla}
          >
            {busy ? 'Kaydediliyor…' : mod === 'fatura' ? faturaButonu : farkVar ? 'Farkla Kapat' : 'Faturala ve Tahsil Et'}
          </button>
        </div>
      </div>
    </div>
  );
}
