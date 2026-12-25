import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import '../Muhasebe2/Muhasebe2.css';
import './Receteler.css';
import { ModalKabuk } from '../Muhasebe2/m2Ortak';
import { rcApi } from './rcOrtak';
import ReceteDuzenle from './ReceteDuzenle';

// Reçeteler sayfasındaki reçete penceresini başka sayfaların (raporlar) üstünde açar. Aynı reçeteye kaydeder.
export default function ReceteHizli({ urunId, onKapat, onKaydedildi }) {
  const [v, setV] = useState(null);
  const [hata, setHata] = useState('');

  const malzemeleriYenile = useCallback(async () => {
    const [m, y] = await Promise.all([rcApi('malzemeler'), rcApi('yariMamuller')]);
    setV((o) => ({ ...o, malzemeler: m.malzemeler, yariMamuller: y.yariMamuller }));
  }, []);

  useEffect(() => {
    let iptal = false;
    Promise.all([rcApi('ozet'), rcApi('malzemeler'), rcApi('yariMamuller')])
      .then(([o, m, y]) => {
        if (iptal) return;
        const urun = (o.urunler || []).find((u) => Number(u.id) === Number(urunId));
        if (!urun) setHata('Bu ürün Hippos menüsünde bulunamadı.');
        else setV({ urun, malzemeler: m.malzemeler, yariMamuller: y.yariMamuller });
      })
      .catch((e) => !iptal && setHata(e.message));
    return () => { iptal = true; };
  }, [urunId]);

  return createPortal(
    <div className="rc-ust-katman">
      {v ? (
        <ReceteDuzenle tur="urun" urun={v.urun} malzemeler={v.malzemeler} yariMamuller={v.yariMamuller} onMalzemelerYenile={malzemeleriYenile} onKapat={onKapat} onKaydedildi={onKaydedildi} />
      ) : (
        <ModalKabuk baslik="Reçete" onKapat={onKapat} ekSinif="rc-modal">
          {hata ? <div className="m2-info r">{hata}</div> : <p className="m2-empty">Yükleniyor…</p>}
        </ModalKabuk>
      )}
    </div>,
    document.body,
  );
}
