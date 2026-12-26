import { useEffect, useState } from 'react';
import { AlertTriangle, CloudOff, RefreshCw } from 'lucide-react';
import { aktarimiTetikle, baglantiAbone, eksikSatisTemizle, gecGelenTemizle } from '../services/baglanti';
import './BaglantiSeridi.css';

// Supabase'e ulaşılamadığında ve gönderilmeyi bekleyen kayıt olduğunda ekranın üstünde çıkan küçük şerit.
export default function BaglantiSeridi() {
  const [d, setD] = useState({ sunucuYok: false, bekleyen: 0, aktariliyor: false, gecGelen: [], eksikSatis: [] });
  useEffect(() => baglantiAbone(setD), []);
  const gecGelen = d.gecGelen || [];
  const eksikSatis = d.eksikSatis || [];
  if (!d.sunucuYok && d.bekleyen === 0) {
    if (eksikSatis.length > 0) {
      return (
        <div className="bs-serit gec" role="alert">
          <AlertTriangle size={16} />
          <span>
            Ürün listesi kaydedilemedi: {eksikSatis.map((s) => `${s.table} ${s.saat} (${s.tutar} ₺)`).join(', ')}. Satış ciroda var, ürün raporlarında görünmeyecek.
          </span>
          <button type="button" onClick={eksikSatisTemizle}>Tamam</button>
        </div>
      );
    }
    if (gecGelen.length === 0) return null;
    const enEski = Math.min(...gecGelen.map((g) => Number(g.kayitTs) || Date.now()));
    const tarih = new Date(enEski).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
    return (
      <div className="bs-serit gec" role="alert">
        <AlertTriangle size={16} />
        <span>
          Bu bilgisayarda bekleyen {gecGelen.length} eski cari kaydı ({tarih} tarihli) şimdi gönderildi. Kapanmış bir cari yeniden açılmış olabilir, Cariler'de bakiyeleri kontrol et.
        </span>
        <button type="button" onClick={gecGelenTemizle}>Tamam</button>
      </div>
    );
  }
  const yok = d.sunucuYok;
  return (
    <div className={`bs-serit ${yok ? 'yok' : 'aktariliyor'}`} role="status">
      {yok ? <CloudOff size={16} /> : <RefreshCw size={16} className="bs-don" />}
      <span>
        {yok ? 'Sunucuya ulaşılamıyor · kayıtlar bu bilgisayarda tutuluyor' : 'Sunucu geri geldi · kayıtlar aktarılıyor'}
        {d.bekleyen > 0 ? ` · ${d.bekleyen} kayıt bekliyor` : ''}
      </span>
      {yok && d.bekleyen > 0 && (
        <button type="button" onClick={() => aktarimiTetikle(0)}>Şimdi dene</button>
      )}
    </div>
  );
}
