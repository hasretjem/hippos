import React, { useEffect, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { resolveButtonStyle } from '../constants/themeDefaults';
import './ProductButton.css';

export function getDisplayName(product) {
  return product?.satisAdi && product.satisAdi.trim() !== '' ? product.satisAdi : product?.ad;
}

// YEMEKLER kategorisi için: İlk harfler büyük, (Adet) silinmiş, küçük harfli
function toTitleCase(str) {
  if (!str) return "";
  let cleaned = str.replace(/\s*\(Adet\)\s*/gi, '').trim();
  return cleaned.toLowerCase().replace(/(^|\s)\S/g, l => l.toUpperCase());
}

const svgCache = new Map();
const pendingFetches = new Map();

export function useSvgIcon(fileName) {
  const [svg, setSvg] = useState(() => (fileName ? svgCache.get(fileName) || null : null));
  const [deneme, setDeneme] = useState(0);

  useEffect(() => {
    if (!fileName) return;
    if (svgCache.has(fileName)) { setSvg(svgCache.get(fileName)); return; }
    let cancelled = false;
    if (!pendingFetches.has(fileName)) {
      const promise = fetch(`/food-icons-color/${fileName}`)
        .then((res) => (res.ok ? res.text() : null))
        .then((text) => { if (text) svgCache.set(fileName, text); pendingFetches.delete(fileName); return text; })
        .catch(() => { pendingFetches.delete(fileName); return null; });
      pendingFetches.set(fileName, promise);
    }
    pendingFetches.get(fileName).then((text) => {
      if (cancelled) return;
      if (text) setSvg(text);
      // Ağ takılırsa (özellikle mobilde) ikon sessizce kaybolmasın: birkaç kez tekrar dene.
      else if (deneme < 3) setTimeout(() => { if (!cancelled) setDeneme((d) => d + 1); }, 1200);
    });
    return () => { cancelled = true; };
  }, [fileName, deneme]);

  return svg;
}

// Basılı tutma (0,6 sn) / sağ tık → onUzun. Basılı tutulduysa ardından gelen tık satış yapmaz.
// Telefonda uzun basış hem zamanlayıcıyı hem contextmenu'yü tetikleyebilir: 800 ms içinde ikinci tetik yok sayılır.
function useBasiliTut(onUzun) {
  const zaman = useRef(null);
  const oldu = useRef(false);
  const son = useRef(0);
  const [basili, setBasili] = useState(false);
  const tetikle = () => {
    const simdi = Date.now();
    oldu.current = true;
    if (simdi - son.current < 800) return;
    son.current = simdi;
    onUzun();
  };
  const birak = () => { clearTimeout(zaman.current); zaman.current = null; setBasili(false); };
  if (!onUzun) return { basili: false, ozellikler: {}, tiklamayiYut: () => false };
  return {
    basili,
    ozellikler: {
      onPointerDown: (e) => {
        if (e.button !== 0) return;
        oldu.current = false;
        setBasili(true);
        zaman.current = setTimeout(() => { zaman.current = null; setBasili(false); tetikle(); }, 600);
      },
      onPointerUp: birak,
      onPointerLeave: birak,
      onPointerCancel: birak,
      onContextMenu: (e) => { e.preventDefault(); birak(); tetikle(); },
    },
    tiklamayiYut: () => { if (oldu.current) { oldu.current = false; return true; } return false; },
  };
}

function ProductButton({ product, category, isFav, onAdd, pairPosition, pairColor, tukendi = false, onTukendi = null }) {
  const bt = useBasiliTut(onTukendi ? () => onTukendi(product) : null);
  const tikla = () => { if (bt.tiklamayiYut()) return; onAdd(product); };
  const ekSinif = `${bt.basili ? 'pb-basili' : ''} ${tukendi ? 'pb-tukendi' : ''}`;
  const style = resolveButtonStyle(product, category);
  const isSvgIcon = typeof style.icon === 'string' && style.icon.endsWith('.svg');
  const svgMarkup = useSvgIcon(isSvgIcon ? style.icon : null);

  const isYemekler = product.kategori === 'YEMEKLER';
  
  // Yemekler sayfasında special kurallar
  const finalDisplayName = isYemekler ? toTitleCase(getDisplayName(product)) : getDisplayName(product);
  const hideSvg = isYemekler; // Yemeklerde SVG iptal

  const pairClass = pairPosition === 'main' ? 'pb-pair-main' : pairPosition === 'az' ? 'pb-pair-az' : '';
  
  // Fiyat gösterimi: Yemekler kategorisinde, Ana üründe ve Tekli üründe gösterilir
  const showPrice = isYemekler && pairPosition !== 'az' && product.fiyat > 0;

  // ==========================================
  // AZ VARYANTI (Sağ %25'lik Koyu Şerit)
  // ==========================================
  if (pairPosition === 'az') {
    // Az kaydının kendi buton_rengi'i genelde boş — komşusundaki ana ürünün rengi
    // (pairColor, DirectSale.jsx'ten geliyor) kullanılır, CSS'teki brightness(0.8)
    // filtresi bu rengi otomatik koyulaştırır.
    const azBg = pairColor || style.backgroundColor;
    return (
      <button
        className={`pb-card pb-pair-az ${ekSinif}`}
        style={{ background: azBg }}
        onClick={tikla}
        {...bt.ozellikler}
      >
        <div className="pb-az-content">
          <span className="pb-az-label">AZ</span>
        </div>
        <span className="pb-az-price">{Math.round(product.fiyat).toLocaleString('tr-TR')}</span>
      </button>
    );
  }

  // ==========================================
  // ANA ÜRÜN VE TEKLİ ÜRÜNLER
  // ==========================================
  return (
    <button
      className={`pb-card ${isFav ? 'fav' : ''} ${pairClass} ${isYemekler ? 'pb-yemekler' : ''} ${ekSinif}`}
      style={{ background: style.backgroundColor }}
      onClick={tikla}
      {...bt.ozellikler}
    >
      {tukendi && <span className="pb-tk-rozet">Tükendi</span>}
      {/* SVG İKONLAR (Yemekler kategorisinde gizlenir) */}
      {isSvgIcon && svgMarkup && !hideSvg && (
        <span
          className="pb-icon-watermark pb-icon-svg"
          style={{ color: style.textColor }}
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      )}
      {!isSvgIcon && style.icon && !hideSvg && (
        <span className="pb-icon-watermark" aria-hidden="true">{style.icon}</span>
      )}
      
      <div className="pb-text-box">
        <span
          className={`pb-name ${isYemekler && finalDisplayName.length > 18 ? 'pb-name-long' : ''}`}
          style={{
            color: style.textColor,
            fontStyle: style.italic ? 'italic' : 'normal',
          }}
        >
          {finalDisplayName}
        </span>
        {isFav && <Star size={11} className="pb-star" fill="currentColor" style={{ color: style.textColor }} />}
      </div>
      
      {/* FİYAT (Pilsiz, düz metin) */}
      {showPrice && (
        <span className="pb-price" style={{ color: style.textColor }}>
          {Math.round(product.fiyat).toLocaleString('tr-TR')} ₺
        </span>
      )}
    </button>
  );
}

export default React.memo(ProductButton);