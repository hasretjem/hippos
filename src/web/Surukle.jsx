import { useEffect, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';

// Sürükle-bırak sıralama. Fare ve dokunmatik (Pointer Events) çalışır; sadece ⋮⋮ tutamaktan tutulur,
// böylece telefonda sayfayı kaydırırken sıra yanlışlıkla değişmez. Bırakınca onDegis(yeniSira) çağrılır.
export default function Surukle({ ogeler, anahtar, ciz, onDegis, className = '', as: Kap = 'div' }) {
  const [sira, setSira] = useState(() => ogeler.map(anahtar));
  const [tutulan, setTutulan] = useState(null);
  const elemanlar = useRef(new Map());
  const baslangic = useRef(null);
  const siraRef = useRef(sira);
  siraRef.current = sira;

  // Dışarıdan liste değişince (kayıt sonrası, filtre…) sıra tazelenir — sürüklerken dokunulmaz
  const disIz = ogeler.map(anahtar).join('|');
  useEffect(() => {
    if (!tutulan) setSira(ogeler.map(anahtar));
  }, [disIz]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!tutulan) return undefined;
    let otomatikKaydir = 0;
    const hareket = (e) => {
      const x = e.clientX;
      const y = e.clientY;
      // İmlece en yakın öğenin yerine geç
      let enYakin = null;
      let mesafe = Infinity;
      siraRef.current.forEach((k) => {
        const el = elemanlar.current.get(k);
        if (!el) return;
        const r = el.getBoundingClientRect();
        const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
        if (d < mesafe) { mesafe = d; enYakin = k; }
      });
      if (enYakin && enYakin !== tutulan) {
        setSira((s) => {
          const yeni = s.filter((k) => k !== tutulan);
          const i = yeni.indexOf(enYakin);
          const eski = s.indexOf(tutulan);
          const hedef = s.indexOf(enYakin);
          yeni.splice(hedef > eski ? i + 1 : i, 0, tutulan);
          return yeni;
        });
      }
      // Ekranın kenarına gelince sayfa kendiliğinden kayar
      otomatikKaydir = y < 80 ? -14 : y > window.innerHeight - 80 ? 14 : 0;
    };
    const kaydir = setInterval(() => { if (otomatikKaydir) window.scrollBy(0, otomatikKaydir); }, 16);
    const birak = () => {
      const yeni = siraRef.current;
      if (yeni.join('|') !== baslangic.current) onDegis(yeni);
      setTutulan(null);
    };
    window.addEventListener('pointermove', hareket);
    window.addEventListener('pointerup', birak);
    window.addEventListener('pointercancel', birak);
    return () => {
      clearInterval(kaydir);
      window.removeEventListener('pointermove', hareket);
      window.removeEventListener('pointerup', birak);
      window.removeEventListener('pointercancel', birak);
    };
  }, [tutulan]); // eslint-disable-line react-hooks/exhaustive-deps

  const harita = new Map(ogeler.map((o) => [anahtar(o), o]));
  return (
    <Kap className={`srk ${tutulan ? 'srk-aktif' : ''} ${className}`}>
      {sira.filter((k) => harita.has(k)).map((k) => {
        const tutamak = (
          <span
            className="srk-tutamak"
            role="button"
            aria-label="Sürükleyerek sırala"
            title="Sürükleyerek sırala"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              baslangic.current = siraRef.current.join('|');
              setTutulan(k);
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <GripVertical size={18} />
          </span>
        );
        return (
          <div key={k} ref={(el) => { if (el) elemanlar.current.set(k, el); else elemanlar.current.delete(k); }} className={`srk-oge ${tutulan === k ? 'srk-tutulan' : ''}`}>
            {ciz(harita.get(k), tutamak)}
          </div>
        );
      })}
    </Kap>
  );
}
