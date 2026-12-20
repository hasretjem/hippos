// Siteden gelen siparişin müşteri bilgisi: ad, telefon (kopyala), adres (kopyala), sipariş sayıları.
// genis: satış ekranı · kompakt: Masalar > Paketler kartının altında tek satır
import { useState } from 'react';
import { Copy, Check, Phone, MapPin, User, BookUser } from 'lucide-react';
import { panoyaKopyala } from '../hooks/useIsMobile';
import { telAnahtar, telGoster } from './webMenu';
import './web.css';

function Kopyala({ metin, baslik }) {
  const [tamam, setTamam] = useState(false);
  if (!metin) return null;
  return (
    <button
      type="button"
      className="mk-kopyala"
      title={baslik}
      aria-label={baslik}
      onClick={(e) => {
        e.stopPropagation();
        panoyaKopyala(metin).then((ok) => { if (ok) { setTamam(true); setTimeout(() => setTamam(false), 1500); } });
      }}
    >
      {tamam ? <Check size={15} /> : <Copy size={15} />}
    </button>
  );
}

export function siparisSayisiYazi(o, kompakt) {
  if (!o) return null;
  if ((o.toplam || 0) <= 1) return { ilk: true, yazi: '🆕 İlk sipariş' };
  if (kompakt === 'kutu') return { ilk: false, yazi: `${o.toplam} sipariş · bu ay ${o.buAy} (geçen ay ${o.gecenAy})` };
  return {
    ilk: false,
    yazi: kompakt
      ? `${o.toplam} sipariş (bu ay ${o.buAy} / geçen ay ${o.gecenAy})`
      : `Toplam ${o.toplam} sipariş · Bu ay ${o.buAy} (geçen ay ${o.gecenAy})`,
  };
}

export default function MusteriKarti({ bilgi, ozet, kompakt = false }) {
  if (!bilgi) return null;
  const tel = telAnahtar(bilgi.telefon);
  const sayi = siparisSayisiYazi(ozet, kompakt);
  if (kompakt) {
    return (
      <div className="mk-kompakt">
        {tel && (
          <span className="mk-parca"><Phone size={13} /> {telGoster(tel)}<Kopyala metin={`0${tel}`} baslik="Numarayı kopyala" /></span>
        )}
        {bilgi.adres && (
          <span className="mk-parca"><MapPin size={13} /> {bilgi.adres}<Kopyala metin={bilgi.adres} baslik="Adresi kopyala" /></span>
        )}
        {sayi && <span className={`mk-sayi ${sayi.ilk ? 'ilk' : ''}`}>{sayi.yazi}</span>}
      </div>
    );
  }
  return (
    <div className="mk-kart">
      <div className="mk-baslik">
        <span className="mk-ad">{bilgi.ad || 'Web müşterisi'}</span>
        <span className="mk-kod">WEB #{bilgi.kod}</span>
        {sayi && <span className={`mk-sayi ${sayi.ilk ? 'ilk' : ''}`}>{sayi.yazi}</span>}
      </div>
      <div className="mk-satir">
        {tel && (
          <span className="mk-parca"><Phone size={15} /> {telGoster(tel)}<Kopyala metin={`0${tel}`} baslik="Numarayı kopyala" /></span>
        )}
        {bilgi.adres && (
          <span className="mk-parca"><MapPin size={15} /> {bilgi.adres}<Kopyala metin={bilgi.adres} baslik="Adresi kopyala" /></span>
        )}
        {bilgi.odeme && <span className="mk-odeme">{bilgi.odeme}</span>}
      </div>
    </div>
  );
}

// Satış ekranı üst panelinde, Boş Var'ın solunda: Ödeme Al düğmesi tasarımında müşteri kutusu
export function MusteriKutusu({ bilgi, ozet, cari, cariAc, mobil }) {
  if (!bilgi) return null;
  const tel = telAnahtar(bilgi.telefon);
  const sayi = siparisSayisiYazi(ozet, 'kutu');
  return (
    <div className={`mk-kutu ${mobil ? 'mobil' : ''}`}>
      <span className="mk-kutu-ikon"><User size={20} /></span>
      <div className="mk-kutu-govde">
        <div className="mk-kutu-ust">
          <span className="mk-kutu-ad">{bilgi.ad || 'Web müşterisi'}</span>
          {sayi && <span className={`mk-kutu-sayi ${sayi.ilk ? 'ilk' : ''}`}>{sayi.yazi}</span>}
        </div>
        <div className="mk-kutu-alt">
          {tel && <span className="mk-parca"><Phone size={14} /> {telGoster(tel)}<Kopyala metin={`0${tel}`} baslik="Numarayı kopyala" /></span>}
          {bilgi.adres && <span className="mk-parca"><MapPin size={14} /> {bilgi.adres}<Kopyala metin={bilgi.adres} baslik="Adresi kopyala" /></span>}
          {cari && (
            <button type="button" className="mk-kutu-cari" onClick={cariAc} title={`${cari.ad} carisini aç`}>
              <BookUser size={15} /> Cari
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
