import { useCallback, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import '../Muhasebe2/Muhasebe2.css';
import '../Receteler/Receteler.css';
import './FaturaGirisi.css';
import FaturaEsleme from '../Receteler/FaturaEsleme';
import { tarihGoster, useSonFatura, zamanGoster } from './SonFaturaBilgisi';

// Ayarlar > Fatura Girişi. Fatura zip'i yüklenir, kalemler sözlükle malzemelere eşlenir; fiyatlar
// Reçeteler ile aynı tabloya (m2_rc_fiyatlar) yazılır ve Raporlar > Ürün Maliyetleri'nde görünür.
export default function FaturaGirisi({ onNavigate }) {
  const [toast, setToast] = useState(null);
  const [yenile, setYenile] = useState(0);
  const son = useSonFatura(yenile);
  const bildir = useCallback((mesaj, hataMi = false) => {
    setToast({ mesaj, hataMi });
    setTimeout(() => setToast(null), hataMi ? 6000 : 3500);
  }, []);

  return (
    <div className="m2-shell rc-shell">
      <button className="m2-back" onClick={() => onNavigate('settings')}>
        <ArrowLeft size={16} /> Ayarlar
      </button>
      <h1 className="m2-title">
        Fatura Girişi
        <small>Alış fiyatları → Raporlar › Ürün Maliyetleri</small>
      </h1>
      {son && son.sonFatura && (
        <div className="fg-son">
          Son fatura: <b>{tarihGoster(son.sonFatura)}</b>
          <span>·</span>
          Son yükleme: <b>{zamanGoster(son.sonYukleme)}</b>
          <small>Uyumsoft'ta bir sonraki indirmeyi bu tarihten başlatabilirsiniz; zaten yüklü faturalar atlanır.</small>
        </div>
      )}
      <FaturaEsleme bildir={bildir} onYenile={() => setYenile((n) => n + 1)} />
      {toast && <div className={`m2-toast ${toast.hataMi ? 'hata' : ''}`}>{toast.mesaj}</div>}
    </div>
  );
}
