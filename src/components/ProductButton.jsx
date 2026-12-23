import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Star, Trash2 } from 'lucide-react';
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

// Basılı tutulduysa ardından gelen tık satış yapmaz.
// Aynı basış hem bırakma hem iptal olarak gelebilir: 800 ms içinde ikinci tetik yok sayılır.
// Basılı tutma (tükendi): sol tuş/parmak 1 sn basılı tutulup bırakılınca tetiklenir.
// Süre zamanlayıcıyla değil, olayların kendi zaman damgalarıyla (basma → bırakma) ölçülür:
// PC takılsa bile hızlı bir dokunuş basılı tutma sayılmaz. Sağ tık tükendi yapmaz.
const BASILI_SURE = 1000;
function useBasiliTut(onUzun) {
  const zaman = useRef(null);
  const basmaAni = useRef(null);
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
  const temizle = () => { clearTimeout(zaman.current); zaman.current = null; basmaAni.current = null; setBasili(false); };
  if (!onUzun) return { basili: false, ozellikler: {}, tiklamayiYut: () => false };
  return {
    basili,
    ozellikler: {
      onPointerDown: (e) => {
        if (e.button !== 0) return;
        oldu.current = false;
        basmaAni.current = e.timeStamp;
        setBasili(true);
        // Sadece görsel: süre dolunca dolum bitti, artık bırakılabilir
        clearTimeout(zaman.current);
        zaman.current = setTimeout(() => { zaman.current = null; setBasili(false); }, BASILI_SURE);
      },
      onPointerUp: (e) => {
        const bas = basmaAni.current;
        temizle();
        if (bas != null && e.timeStamp - bas >= BASILI_SURE) tetikle();
      },
      onPointerLeave: temizle,
      // Dokunmatikte uzun basışta tarayıcı dokunuşu iptal edebilir: süre dolmuşsa yine tükendi sayılır
      onPointerCancel: (e) => {
        const bas = basmaAni.current;
        temizle();
        if (bas != null && e.timeStamp - bas >= BASILI_SURE) tetikle();
      },
      onContextMenu: (e) => { e.preventDefault(); },
    },
    tiklamayiYut: () => { if (oldu.current) { oldu.current = false; return true; } return false; },
  };
}

// Süreli tükendi (ekmekler): tükendi rozetinin yanındaki saat → 5/10/15/20 dk; süre dolunca sitede kendiliğinden açılır
const SURELER = [5, 10, 15, 20];
function SurePenceresi({ ad, tukendi, kalanDk, sec, suresiz, ac, kapat }) {
  return createPortal(
    <div className="pb-sure-perde" onClick={kapat}>
      <div className="pb-sure-kutu" onClick={(e) => e.stopPropagation()}>
        <h4>{ad}</h4>
        <p>{tukendi ? (kalanDk != null ? `Fırında · ${kalanDk} dk sonra sitede açılacak.` : 'Sitede tükendi.') : 'Sitede tükendi yap.'} Süre seçersen müşteri bu ekmeği yine seçebilir, sipariş ekmek çıkınca gönderilir; süre dolunca kendiliğinden açılır.</p>
        <div className="pb-sure-secenek">
          {SURELER.map((dk) => <button key={dk} type="button" onClick={() => { sec(dk); kapat(); }}>{dk} dk</button>)}
        </div>
        <div className="pb-sure-alt">
          {(!tukendi || kalanDk != null) && <button type="button" className="ikincil kirmizi" onClick={() => { suresiz(); kapat(); }}>Süresiz tükendi (gün boyu)</button>}
          {tukendi && <button type="button" className="ikincil yesil" onClick={() => { ac(); kapat(); }}>Tükendiyi kaldır</button>}
          <button type="button" className="ikincil" onClick={kapat}>Kapat</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Hızlı stok: tükendi / "N kaldı" rozetine dokununca 1–7 adet ya da çöp kutusu (limiti kaldır)
const STOK_ADETLERI = [1, 2, 3, 4, 5, 6, 7];
function StokPenceresi({ ad, tukendi, kalan, sec, kapat }) {
  return createPortal(
    <div className="pb-sure-perde" onClick={kapat}>
      <div className="pb-sure-kutu" onClick={(e) => e.stopPropagation()}>
        <h4>{ad}</h4>
        <p>{kalan != null ? `Şu an ${kalan} adet kaldı.` : tukendi ? 'Tükendi.' : ''} Kaç adet kaldı? Bu kadar satılınca ürün kasada ve sitede kendiliğinden tükendi olur.</p>
        <div className="pb-sure-secenek pb-stok-secenek">
          {STOK_ADETLERI.map((n) => <button key={n} type="button" className={kalan === n ? 'on' : ''} onClick={() => { sec(n); kapat(); }}>{n}</button>)}
        </div>
        <div className="pb-sure-alt">
          {(kalan != null || tukendi) && (
            <button type="button" className="ikincil kirmizi pb-stok-sil" title="Limiti ve tükendiyi kaldır" aria-label="Limiti ve tükendiyi kaldır" onClick={() => { sec(null); kapat(); }}>
              <Trash2 size={20} />
            </button>
          )}
          <button type="button" className="ikincil" onClick={kapat}>Kapat</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
// Rozete dokunmak satış yapmaz, basılı tutmayı da başlatmaz
const rozetOlay = (ac) => (ac ? {
  onClick: (e) => { e.stopPropagation(); e.preventDefault(); ac(); },
  onPointerDown: (e) => e.stopPropagation(),
  onPointerUp: (e) => e.stopPropagation(),
  role: 'button',
} : {});

function ProductButton({ product, category, isFav, onAdd, pairPosition, pairColor, tukendi = false, onTukendi = null, onSure = null, kalanDk = null, stokKalan = null, onStokSec = null }) {
  const [sureAcik, setSureAcik] = useState(false);
  const [stokAcik, setStokAcik] = useState(false);
  const stokAc = onStokSec ? () => setStokAcik(true) : null;
  const stokPenceresi = stokAcik && (
    <StokPenceresi ad={getDisplayName(product)} tukendi={tukendi} kalan={stokKalan} sec={(n) => onStokSec(product, n)} kapat={() => setStokAcik(false)} />
  );
  // Ekmeklerde basılı tutunca seçenek penceresi (süre / süresiz / kaldır), diğerlerinde doğrudan tükendi
  const bt = useBasiliTut(onSure ? () => setSureAcik(true) : onTukendi ? () => onTukendi(product) : null);
  const tikla = () => { if (bt.tiklamayiYut()) return; onAdd(product); };
  const ekSinif = `${bt.basili ? 'pb-basili' : ''} ${tukendi ? 'pb-tukendi' : ''} ${tukendi || stokKalan != null ? 'pb-rozetli' : ''}`;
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
        {tukendi && <span className="pb-tk-perde" aria-hidden="true" />}
        {tukendi && <span className={`pb-tk-rozet pb-az-rozet ${stokAc ? 'pb-rozet-tik' : ''}`} {...rozetOlay(stokAc)}>Tükendi</span>}
        {!tukendi && stokKalan != null && <span className={`pb-tk-rozet pb-stok-rozet pb-az-rozet ${stokAc ? 'pb-rozet-tik' : ''}`} {...rozetOlay(stokAc)}>{stokKalan} kaldı</span>}
        {stokPenceresi}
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
      {tukendi && <span className="pb-tk-perde" aria-hidden="true" />}
      {tukendi && <span className={`pb-tk-rozet ${stokAc ? 'pb-rozet-tik' : ''}`} {...rozetOlay(stokAc)}>{kalanDk != null ? `⏱ ${kalanDk} dk` : 'Tükendi'}</span>}
      {!tukendi && stokKalan != null && <span className={`pb-tk-rozet pb-stok-rozet ${stokAc ? 'pb-rozet-tik' : ''}`} {...rozetOlay(stokAc)}>{stokKalan} kaldı</span>}
      {stokPenceresi}
      {sureAcik && (
        <SurePenceresi
          ad={getDisplayName(product)} tukendi={tukendi} kalanDk={kalanDk}
          sec={(dk) => onSure(product, dk)}
          suresiz={() => (tukendi ? onSure(product, 0) : onTukendi?.(product))}
          ac={() => onTukendi?.(product)}
          kapat={() => setSureAcik(false)}
        />
      )}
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