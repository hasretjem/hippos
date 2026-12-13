import { useEffect, useState } from 'react';
import { supabase } from '../../services/supabase';

// Ayarlar'daki "Toplu Fiyat Güncelleme" düğmesinin hatırlatması: ileri tarihli zam ya da platforma girilmemiş fiyatlar.
export default function ZamRozet() {
  const [metin, setMetin] = useState('');
  useEffect(() => {
    let iptal = false;
    supabase
      .from('fiyat_paketleri')
      .select('id, durum, ozet, yurur_zaman')
      .in('durum', ['bekliyor', 'uygulandi'])
      .order('olusturma', { ascending: false })
      .limit(10)
      .then(({ data }) => {
        if (iptal || !data) return;
        const bekleyen = data.filter((p) => p.durum === 'bekliyor').length;
        const platform = new Set();
        data.filter((p) => p.durum === 'uygulandi').forEach((p) => {
          (p.ozet?.platformlar || []).forEach((pl) => { if (pl.satirlar?.length && !p.ozet?.girildi?.[pl.anahtar]) platform.add(pl.ad); });
        });
        const parca = [];
        if (platform.size) parca.push(`${[...platform].join(', ')} fiyatı girilmedi`);
        if (bekleyen) parca.push(`${bekleyen} zam bekliyor`);
        setMetin(parca.join(' · '));
      });
    return () => { iptal = true; };
  }, []);
  return metin ? <span className="tf-rozet">{metin}</span> : null;
}
