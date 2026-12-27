import { useEffect, useSyncExternalStore } from 'react';
import App from '../../App';
import SurumSeridi from '../../components/SurumSeridi';
import { oturumAbone, oturumBaslat, oturumDurumu } from '../../services/oturum';
import { dogruAdres } from '../../services/yetki';
import Giris from './Giris';

// Hippos'un kapısı: kimin girdiği belli olmadan hiçbir ekran ve hiçbir veri yüklenmez.
export default function Kapi() {
  const o = useSyncExternalStore(oturumAbone, oturumDurumu);
  useEffect(() => { oturumBaslat(); }, []);

  const adres = o.durum === 'acik' ? dogruAdres(o.kullanici, window.location.pathname) : null;
  useEffect(() => { if (adres) window.location.replace(adres); }, [adres]);

  if (o.durum === 'bakiliyor' || adres) return null;
  if (o.durum === 'giris') return <><SurumSeridi /><Giris zorunlu={o.zorunlu} uyari={o.uyari} /></>;
  return <App key={`${o.kullanici?.id || 'sifresiz'}-${o.kullanici?.rol || ''}`} kullanici={o.kullanici} />;
}
