// Satış ekranındaki "Yazdır" fişinin şablonu. Satış ekranı ve Masalar (web siparişi onayında otomatik fiş) ortak kullanır.
import OnlineFis from '../pages/OnlineSiparis/OnlineFis';
import WebFis, { webFisMi } from '../web/WebFis';
import { webNotunuAyir } from '../web/webMenu';
import { siparisNoBul } from '../pages/OnlineSiparis/olSatis';
import { TL } from '../hooks/useHipposData';
import { FisSatir, Isaretler, isaretSutunu } from './FisSatir';
import { fisAdiDuzelt } from '../utils/fisAd';
import usePlatformLogolari from '../hooks/usePlatformLogolari';

export default function FisSablonu({ masa, items, not = '', indirim = null, fisRef }) {
  const liste = items || [];
  const logolar = usePlatformLogolari();
  const platform = liste.find((i) => i.online?.platform)?.online.platform || null;
  const fisSiparisNo = siparisNoBul(liste);
  const sutun = isaretSutunu(liste);
  const fisOnline = liste.some((i) => i.online);
  const fisWeb = !fisOnline && webFisMi(liste);
  const webNot = fisWeb ? (webNotunuAyir(not) || webNotunuAyir(liste.find((i) => i.web?.m)?.web.m)) : null;
  const subtotal = liste.reduce((s, i) => s + (i.note ? 0 : i.fiyat), 0);
  const discountAmount = indirim && indirim.value > 0
    ? (indirim.type === 'percent' ? (subtotal * indirim.value) / 100 : indirim.value)
    : 0;
  const finalTotal = Math.max(0, subtotal - discountAmount);
  return (
    <div id="print-receipt" ref={fisRef}>
      <h2>{masa}{fisSiparisNo ? ` · ${fisSiparisNo}` : ''}</h2>
      {/* Hangi platformdan geldiği: Cariler › Platform Ayarları'nda logo yüklüyse logo, yoksa siyah şeritte adı */}
      {platform && (logolar[platform.anahtar]
        ? <img className="print-pl-logo" src={logolar[platform.anahtar]} alt={platform.ad} />
        : <div className="print-pl-ad">{platform.ad}</div>)}
      {webNot ? <div className="print-note">{webNot.ust}</div>
        : not && not.trim() !== fisSiparisNo && <div className="print-note">{not}</div>}
      <div className="print-meta">
        <span>{new Date().toLocaleDateString('tr-TR')}</span>
        <span>{new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      {fisOnline ? <OnlineFis items={liste} /> : fisWeb ? <WebFis items={liste} genelNot={webNot?.not} /> : (
        <div className="print-items">
          {liste.map((item) => (item.note ? (
            <div key={item.id} className="print-row note-row">
              <span className="print-ad"><Isaretler item={item} sutun={sutun} /><span>{`"${item.ad}"`}</span></span>
              <span />
            </div>
          ) : <FisSatir key={item.id} item={item} ad={fisAdiDuzelt(item.ad)} tutar={TL(item.fiyat)} sutun={sutun} />))}
        </div>
      )}
      <div className="print-total-box">
        {discountAmount > 0 && (
          <div className="print-row">
            <span>İNDİRİM</span>
            <span>-{TL(discountAmount)}</span>
          </div>
        )}
        <div className="print-row big">
          <span>TOPLAM</span>
          <span>{TL(finalTotal)}</span>
        </div>
      </div>
    </div>
  );
}
