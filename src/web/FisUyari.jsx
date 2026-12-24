// Otomatik fiş, ekrandaki ürünler onaylanan web siparişine ait olmadığı için basılmadıysa çıkan uyarı.
import { useEffect, useState } from 'react';
import { FIS_UYARI_OLAY } from './otoYazdir';
import './web.css';

export default function FisUyari() {
  const [uyarilar, setUyarilar] = useState([]);
  useEffect(() => {
    const ekle = (e) => setUyarilar((l) => [...l.filter((u) => u.kod !== e.detail.kod), e.detail]);
    window.addEventListener(FIS_UYARI_OLAY, ekle);
    return () => window.removeEventListener(FIS_UYARI_OLAY, ekle);
  }, []);
  if (!uyarilar.length) return null;
  return (
    <div className="web-fis-uyari" role="alert">
      {uyarilar.map((u) => (
        <div key={u.kod} className="web-fis-uyari-kart">
          <h3>Web #{u.kod} fişi basılmadı</h3>
          <p>{u.paket} içindeki ürünler bu siparişle eşleşmedi. Sayfayı yenileyin, pakete girip ürünleri kontrol edin ve Yazdır&apos;a basın.</p>
          <button type="button" onClick={() => setUyarilar((l) => l.filter((x) => x.kod !== u.kod))}>Tamam</button>
        </div>
      ))}
    </div>
  );
}
