// Platform (Yemeksepeti / Trendyol Go / Migros Yemek) dönem faturaları: hesap veritabanında (platform_oto_fatura),
// orada saat başı zamanlanmış iş olarak da çalışır. Kasa açıkken uygulama 15 dakikada bir ayrıca tetikler,
// böylece biten dönem hiçbir sayfa açılmadan faturalanır. Oluşan faturalar Muhasebe2'ye de aktarılır.
import { useEffect } from 'react';
import { supabase } from '../services/supabase';
import { m2Cagri, musteriFaturaVeri } from '../services/muhasebe2Koprusu';

const ARALIK_MS = 15 * 60 * 1000;

export default function usePlatformOtoFatura(etkin, cariler, cariFaturalar) {
  useEffect(() => {
    if (!etkin) return undefined;
    const tetikle = () => {
      supabase.rpc('platform_oto_fatura').then(({ error }) => {
        if (error) console.error('platform otomatik faturası:', error.message);
      });
    };
    tetikle();
    const t = setInterval(tetikle, ARALIK_MS);
    return () => clearInterval(t);
  }, [etkin]);

  // Muhasebe2'ye yazılmamış açık faturalar (ör. veritabanının kestiği dönem faturaları) müşteri carisine aktarılır.
  // Cariler sayfasındaki aynı aktarımla ortak işaret kullanılır; sunucu aynı faturayı ikinci kez yazmaz.
  useEffect(() => {
    if (!etkin || !cariFaturalar || cariFaturalar.length === 0 || !cariler || cariler.length === 0) return;
    let yapilan = {};
    try { yapilan = JSON.parse(localStorage.getItem('m2-musteri-aktarilan') || '{}'); } catch { yapilan = {}; }
    const liste = cariFaturalar
      .filter((f) => !yapilan[f.id] && Math.max(0, f.tutar - (f.tahsilatTutar || 0)) > 0)
      .map((f) => ({ f, ad: cariler.find((c) => c.id === f.cariId)?.ad }))
      .filter((x) => x.ad);
    if (liste.length === 0) return;
    m2Cagri('musteriFaturalariAktar', {
      body: { faturalar: liste.map(({ f, ad }) => musteriFaturaVeri(f, ad, Math.max(0, f.tutar - (f.tahsilatTutar || 0)))) },
    }).then((j) => {
      const hataliIdler = new Set((j.hatalar || []).map((h) => String(h.faturaId)));
      liste.forEach(({ f }) => { if (!hataliIdler.has(String(f.id))) yapilan[f.id] = 1; });
      try { localStorage.setItem('m2-musteri-aktarilan', JSON.stringify(yapilan)); } catch { /* yoksay */ }
    }).catch((e) => console.error('Muhasebe2 müşteri faturaları aktarılamadı:', e.message));
  }, [etkin, cariFaturalar?.length, cariler?.length]);
}
