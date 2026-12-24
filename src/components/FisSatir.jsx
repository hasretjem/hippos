// Fişte tek satıra sığmayan ürün adlarını sığacak kadar küçültür ("02- BÜYÜK ***KEPEKLİ*** Ekmek" ikinci satıra inmesin).
// Yazdırma stilleri ekranda ölçülemediği için genişlik, fişin yazı tipiyle canvas'ta hesaplanır.
// Fiş 72 mm; buradaki ölçüler DirectSale.css'teki yazdırma stilleriyle aynı olmalı.
const FONT = '"SF Mono", monospace';
export const FIS_GENISLIK = 272; // 72 mm
export const KUTU_GENISLIK = 256; // 2 px çerçeve + 6 px iç boşluk (iki yanda)
const EN_KUCUK = 9; // bundan küçüğü okunmaz: sığmıyorsa normal puntoda ikinci satıra iner
const ISARET = 32; // 🔪 / 🥖: 20 px emoji + boşluk

let tuval;
function genislik(metin, punto, kalin) {
  try {
    tuval = tuval || document.createElement('canvas').getContext('2d');
    tuval.font = `${kalin} 100px ${FONT}`;
    return (tuval.measureText(metin).width * punto) / 100;
  } catch {
    return metin.length * punto * 0.62;
  }
}

// → { fontSize, whiteSpace } ya da null (hiçbir puntoda sığmıyor)
export function tekSatir(metin, yer, { punto = 12, kalin = 600 } = {}) {
  const g = genislik(String(metin || ''), punto, kalin) * 1.03; // yazıcı yuvarlaması payı
  if (g <= yer) return { whiteSpace: 'nowrap' };
  const p = Math.floor(((punto * yer) / g) * 10) / 10;
  return p >= EN_KUCUK ? { whiteSpace: 'nowrap', fontSize: `${p}px` } : null;
}

export function FisSatir({ item, ad, tutar, en = FIS_GENISLIK }) {
  const isaretler = (item.bicakGerekli ? ISARET : 0) + (item.ekmekGerekli ? ISARET : 0);
  const yer = en - 8 - genislik(tutar, 12, 600) - isaretler;
  return (
    <div className="print-row">
      <span>
        {item.bicakGerekli && <span className="print-bicak-mark">🔪</span>}
        {item.ekmekGerekli && <span className="print-ekmek-mark">🥖</span>}
        <span style={tekSatir(ad, yer) || undefined}>{ad}</span>
      </span>
      <span>{tutar}</span>
    </div>
  );
}
