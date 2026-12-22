import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { simdiYenile, surumAbone } from '../services/surum';
import './SurumSeridi.css';

// Yeni Hippos sürümü canlıya çıkınca üstte çıkan küçük şerit. Kimse dokunmazsa Hippos zaten
// birkaç dakika içinde kendini yeniler; acelesi olan "Yenile"ye basar.
export default function SurumSeridi() {
  const [yeni, setYeni] = useState(false);
  useEffect(() => surumAbone(setYeni), []);
  if (!yeni) return null;
  return (
    <div className="surum-serit" role="status">
      <RefreshCw size={15} />
      <span>Hippos'un yeni sürümü hazır</span>
      <button type="button" onClick={simdiYenile}>Yenile</button>
    </div>
  );
}
