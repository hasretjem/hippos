// Fişte tek satıra sığmayan ürün adlarını sığacak kadar küçültür ("02- BÜYÜK ***KEPEKLİ*** Ekmek" ikinci satıra inmesin).
// Yazdırma stilleri ekranda ölçülemediği için genişlik, fişin yazı tipiyle canvas'ta hesaplanır.
// Fiş 72 mm; buradaki ölçüler DirectSale.css'teki yazdırma stilleriyle aynı olmalı.
const FONT = '"SF Mono", monospace';
export const FIS_GENISLIK = 272; // 72 mm
export const KUTU_GENISLIK = 260; // 2 px çerçeve + 4 px iç boşluk (iki yanda)
const EN_KUCUK = 9; // bundan küçüğü okunmaz: sığmıyorsa normal puntoda ikinci satıra iner
const ISARET = 20; // 🔪 / 🥖: 14 px emoji + boşluk
const EK_ORAN = 0.82; // .print-ek
const ARALIK = 6; // ad ile fiyat arası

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
export function tekSatir(metin, yer, { punto = 12, kalin = 600, ek = '' } = {}) {
  const g = (genislik(String(metin || ''), punto, kalin) + (ek ? genislik(` ${ek}`, punto * EK_ORAN, kalin) : 0)) * 1.03; // yazıcı yuvarlaması payı
  if (g <= yer) return { whiteSpace: 'nowrap' };
  const p = Math.floor(((punto * yer) / g) * 10) / 10;
  return p >= EN_KUCUK ? { whiteSpace: 'nowrap', fontSize: `${p}px` } : null;
}

// Her satırın solunda sabit işaret sütunu durur (listede iki işaretli ürün varsa iki işaretlik);
// işaretsiz ürünlerde küçük bir tire durur (notlarda boş), böylece bütün adlar aynı çizgiden başlar.
export const isaretSutunu = (items) => Math.max(1, ...(items || []).map((i) => (i.bicakGerekli ? 1 : 0) + (i.ekmekGerekli ? 1 : 0)));
export const ISARET_GENISLIK = ISARET;
export const Isaretler = ({ item, sutun }) => (
  <span className="print-isaret" style={{ width: `${sutun * ISARET}px` }}>{item.bicakGerekli ? '🔪' : ''}{item.ekmekGerekli ? '🥖' : ''}{!item.note && !item.bicakGerekli && !item.ekmekGerekli && <b className="print-tire">–</b>}</span>
);

export function FisSatir({ item, ad, tutar, ek = '', en = FIS_GENISLIK, sutun = 1 }) {
  const yer = en - ARALIK - genislik(tutar, 12, 600) - sutun * ISARET;
  return (
    <div className="print-row">
      <span className="print-ad">
        <Isaretler item={item} sutun={sutun} />
        {/* ek: porsiyon, addan biraz küçük; genişlik hesabında o oranda sayılır */}
        <span style={tekSatir(ad, yer, { ek }) || undefined}>{ad}{ek && <small className="print-ek"> {ek}</small>}</span>
      </span>
      <span>{tutar}</span>
    </div>
  );
}
