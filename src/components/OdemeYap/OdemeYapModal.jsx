// Ödeme Yap: alacaklı görünen cariye (platform komisyonu, müşteri avansı…) BİZİM yaptığımız ödeme.
// Cariler ve Masalar'daki platform şeridi aynı pencereyi kullanır. Kartta hangi kart, havalede hangi banka sorulur.
import { useEffect, useRef, useState } from 'react';
import { Banknote, CreditCard, Landmark, X } from 'lucide-react';
import { TL, bakiyeYazi } from '../../hooks/useHipposData';
import { m2Cagri } from '../../services/muhasebe2Koprusu';
import { tutarOku } from '../../pages/Cariler/platformOdeme';
import './OdemeYapModal.css';

const yaz = (n) => (n > 0 ? n.toFixed(2).replace('.', ',') : '');
const TURLER = [
  { key: 'KREDİ KARTI', Icon: CreditCard, soru: 'Hangi kartla ödedin?' },
  { key: 'HAVALE', Icon: Landmark, soru: 'Hangi bankadan gönderdin?' },
  { key: 'NAKİT', Icon: Banknote, soru: 'Hangi kasadan çıktı?' },
];
const KASALAR = [
  { ad: 'Günlük kasa (çekmece)', yontemTuru: 'Nakit', hesapAdi: 'TL Kasa', kasaGrubu: 'gunluk', kisa: 'Günlük kasa' },
  { ad: 'Ana kasa', yontemTuru: 'Nakit', hesapAdi: 'TL Kasa', kasaGrubu: 'ana', kisa: 'Ana kasa' },
];

// onerilen: bugün ödenmesi beklenen borç (platformda dün ve bugünün siparişleri hariç)
export default function OdemeYapModal({ data, cari, onerilen = 0, onKapat, onBitti }) {
  const bakiye = data.getCariBakiye(cari.id);
  const borc = Math.max(0, -bakiye);
  const [tutarYazi, setTutarYazi] = useState(yaz(onerilen > 0 ? onerilen : borc));
  const [tur, setTur] = useState('');
  const [hesap, setHesap] = useState(null);
  const [yontemler, setYontemler] = useState(null);
  const [hata, setHata] = useState('');
  const [busy, setBusy] = useState(false);
  const [kilit, setKilit] = useState(false); // muhasebeye yazıldı, cariye yazılamadı: bilgiler değişmeden tekrar denenir
  const odemeId = useRef(Date.now() + Math.floor(Math.random() * 1000));

  async function yontemleriAl() {
    setHata('');
    try {
      setYontemler(await m2Cagri('odemeYapYontemler', { method: 'GET' }));
    } catch (e) {
      setHata(`Kart ve banka listesi alınamadı: ${e.message}`);
    }
  }
  useEffect(() => { yontemleriAl(); }, []);

  const tutar = tutarOku(tutarYazi);
  const kalan = Math.round((bakiye + tutar) * 100) / 100;
  const secenekler = tur === 'NAKİT' ? KASALAR
    : tur === 'KREDİ KARTI' ? (yontemler?.kartlar || []).map((ad) => ({ ad, kisa: ad, yontemTuru: 'Kredi Kartı', hesapAdi: ad }))
      : tur === 'HAVALE' ? [
        ...(yontemler?.bankalar || []).map((ad) => ({ ad, kisa: ad, yontemTuru: 'Banka Havalesi', hesapAdi: ad })),
        ...(yontemler?.ortaklar || []).map((ad) => ({ ad, kisa: ad, yontemTuru: 'Ortaklar', hesapAdi: ad })),
      ] : [];
  const hazir = tutar > 0 && hesap && !busy;

  async function onayla() {
    if (!hazir) return;
    setBusy(true);
    setHata('');
    const s = await data.cariOdemeYap({ odemeId: odemeId.current, cariId: cari.id, tutar, tur, ...hesap });
    if (!s.ok) {
      setBusy(false);
      if (s.muhasebeYazildi) setKilit(true);
      setHata(s.mesaj || 'Kaydedilemedi');
      return;
    }
    onBitti?.(`${cari.ad}: ${TL(tutar)} ödeme yapıldı`);
    onKapat();
  }

  return (
    <div className="oy-arka" onClick={() => !busy && onKapat()}>
      <div className="oy-modal" onClick={(e) => e.stopPropagation()}>
        <div className="oy-bas">
          <h3>Ödeme Yap — {cari.ad}</h3>
          <button type="button" className="oy-x" disabled={busy} onClick={onKapat} aria-label="Kapat"><X size={18} /></button>
        </div>
        <div className="oy-satir"><span>Toplam borcumuz</span><strong>{TL(borc)}</strong></div>

        <label className="oy-etiket" htmlFor="oy-tutar">Ödenen tutar</label>
        <input id="oy-tutar" className="oy-tutar" inputMode="decimal" placeholder="0" value={tutarYazi} disabled={busy || kilit}
          onChange={(e) => setTutarYazi(e.target.value.replace(/[^0-9.,]/g, ''))} />
        {onerilen > 0 && Math.abs(onerilen - borc) > 0.005 && (
          <div className="oy-cipler">
            <button type="button" disabled={busy || kilit} className={tutar === onerilen ? 'secili' : ''} onClick={() => setTutarYazi(yaz(onerilen))}>{TL(onerilen)}<small>dün ve bugün hariç</small></button>
            <button type="button" disabled={busy || kilit} className={tutar === borc ? 'secili' : ''} onClick={() => setTutarYazi(yaz(borc))}>{TL(borc)}<small>hepsi</small></button>
          </div>
        )}

        <div className="oy-etiket">Neyle ödedin?</div>
        <div className="oy-turler">
          {TURLER.map(({ key, Icon }) => (
            <button type="button" key={key} disabled={busy || kilit} className={tur === key ? 'secili' : ''} onClick={() => { setTur(key); setHesap(null); }}><Icon size={16} /> {key}</button>
          ))}
        </div>

        {tur && (
          <>
            <div className="oy-etiket">{TURLER.find((t) => t.key === tur).soru}</div>
            {tur !== 'NAKİT' && !yontemler && !hata && <p className="oy-not">Liste yükleniyor…</p>}
            {tur !== 'NAKİT' && !yontemler && hata && <button type="button" className="oy-vazgec" onClick={yontemleriAl}>Listeyi tekrar al</button>}
            <div className="oy-hesaplar">
              {secenekler.map((s) => (
                <button type="button" key={s.ad} disabled={busy || kilit} className={hesap?.kisa === s.kisa ? 'secili' : ''}
                  onClick={() => setHesap({ yontemTuru: s.yontemTuru, hesapAdi: s.hesapAdi, kasaGrubu: s.kasaGrubu, kisa: s.kisa })}>{s.ad}</button>
              ))}
            </div>
          </>
        )}

        <div className="oy-satir"><span>Ödemeden sonra bakiye</span><strong>{bakiyeYazi(kalan)}</strong></div>
        {tutar > 0 && kalan > 0 && <p className="oy-not">Borçtan {TL(kalan)} fazla: cari bize borçlu görünecek.</p>}
        {hata && <p className="oy-hata">{hata}</p>}
        <div className="oy-dugmeler">
          <button type="button" className="oy-vazgec" disabled={busy} onClick={onKapat}>Vazgeç</button>
          <button type="button" className="oy-onay" disabled={!hazir} onClick={onayla}>{busy ? 'Kaydediliyor…' : kilit ? 'Tekrar dene' : 'Ödeme Yap'}</button>
        </div>
      </div>
    </div>
  );
}
