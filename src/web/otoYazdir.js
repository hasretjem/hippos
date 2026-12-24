// Web siparişi onaylanınca satış ekranındaki "Yazdır" fişi kendiliğinden basılsın.
// Onay hangi ekrandan verilirse verilsin, istek burada tutulur; Masalar ya da satış ekranı basar.
// Paket numaraları yeniden kullanıldığı için ekrandaki ürünler bir önceki siparişten kalmış olabilir
// (24 Aralık: #182'nin fişine önceki Paket 1'in yemekleri basıldı). Bu yüzden:
//  - sipariş onayda pakete dökülüyorsa fiş, isteğin içindeki kendi ürünlerinden basılır,
//  - paket önceden açılmışsa ekrandaki ürünler bu WEB numarasına ait olana kadar beklenir; gelmezse basılmaz, uyarı çıkar.
// İstek 1 dakika geçerlidir (paket hiç açılmazsa sonradan beklenmedik fiş çıkmasın).
const istekler = new Map(); // paket → { zaman, kod, items, not }
const SURE = 60000;
export const UYARI_SURESI = 10000;
export const OTO_YAZDIR_OLAY = 'hippos-oto-yazdir';
export const FIS_UYARI_OLAY = 'hippos-fis-uyari';

// Bu ürünler gerçekten o web siparişinin mi? (müşteri notu her web kaleminde durur: "WEB #182 · …")
export const siparisinUrunleriMi = (items, kod) => (items || []).some((i) => String(i.web?.m || '').split(' · ')[0] === `WEB #${kod}`);

export function yazdirIste(paket, { kod, items = null, not = '' }) {
  if (!paket || typeof window === 'undefined') return;
  // Telefonda (fare yoksa) yazdırma penceresi açılmaz
  if (window.matchMedia && !window.matchMedia('(hover: hover)').matches) return;
  const istek = { zaman: Date.now(), kod, items: items?.length ? items : null, not };
  istekler.set(paket, istek);
  window.dispatchEvent(new Event(OTO_YAZDIR_OLAY));
  if (istek.items) return;
  setTimeout(() => {
    if (istekler.get(paket) !== istek) return; // basıldı
    istekler.delete(paket);
    window.dispatchEvent(new CustomEvent(FIS_UYARI_OLAY, { detail: { paket, kod } }));
  }, UYARI_SURESI);
}

function gecerliIstek(paket) {
  const istek = istekler.get(paket);
  if (istek && Date.now() - istek.zaman > SURE) istekler.delete(paket);
  return istekler.get(paket) || null;
}

// Masalar: basılmaya hazır ilk fişi alır → { paket, items, not } (not null ise ekrandaki not kullanılır)
export function yazdirSiradaki(orders) {
  for (const paket of [...istekler.keys()]) {
    const istek = gecerliIstek(paket);
    if (!istek) continue;
    const items = istek.items || (siparisinUrunleriMi(orders?.[paket], istek.kod) ? orders[paket] : null);
    if (!items) continue;
    istekler.delete(paket);
    return { paket, items, not: istek.items ? istek.not : null };
  }
  return null;
}

// Satış ekranı: ekrandaki ürünler bu siparişinse isteği alır (true → bas)
export function yazdirAl(paket, ekrandakiler) {
  const istek = gecerliIstek(paket);
  if (!istek || !siparisinUrunleriMi(ekrandakiler, istek.kod)) return false;
  return istekler.delete(paket);
}
