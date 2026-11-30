import { useCallback, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import '../Muhasebe2/Muhasebe2.css';
import '../Receteler/Receteler.css';
import FaturaEsleme from '../Receteler/FaturaEsleme';

// Ayarlar > Fatura Girişi. Fatura zip'i yüklenir, kalemler sözlükle malzemelere eşlenir; fiyatlar
// Reçeteler ile aynı tabloya (m2_rc_fiyatlar) yazılır ve Raporlar > Ürün Maliyetleri'nde görünür.
export default function FaturaGirisi({ onNavigate }) {
  const [toast, setToast] = useState(null);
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
      <FaturaEsleme bildir={bildir} onYenile={() => {}} />
      {toast && <div className={`m2-toast ${toast.hataMi ? 'hata' : ''}`}>{toast.mesaj}</div>}
    </div>
  );
}
