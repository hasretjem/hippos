// Web siparişi onaylanınca satış ekranındaki "Yazdır" fişi kendiliğinden basılsın.
// Onay hangi ekrandan verilirse verilsin, paket adı burada işaretlenir; satış ekranı o paket açıkken basar.
// İstek 1 dakika geçerlidir (paket hiç açılmazsa sonradan beklenmedik fiş çıkmasın).
const istekler = new Map(); // paket → zaman
const SURE = 60000;
export const OTO_YAZDIR_OLAY = 'hippos-oto-yazdir';
export function yazdirIste(paket) {
  if (!paket || typeof window === 'undefined') return;
  // Telefonda (fare yoksa) yazdırma penceresi açılmaz
  if (window.matchMedia && !window.matchMedia('(hover: hover)').matches) return;
  istekler.set(paket, Date.now());
  window.dispatchEvent(new Event(OTO_YAZDIR_OLAY));
}
export function yazdirBekliyor(paket) {
  const t = istekler.get(paket);
  if (t && Date.now() - t > SURE) istekler.delete(paket);
  return istekler.has(paket);
}
export const yazdirAl = (paket) => istekler.delete(paket);
