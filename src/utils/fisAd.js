// Fişte yazan ürün adı: kasadaki adın harf ve yazım hataları düzeltilmiş hali ("Küçük TON Balıklı Salata" → "Küçük Ton Balıklı Salata").
// Sadece fişte kullanılır; Hippos'taki adlar, raporlar ve maliyet eşleştirmeleri değişmez. Hazır notlara uygulanmaz ("EKMEK KOYMA" dikkat çeksin).
const YAZIM = {
  cacik: 'cacık', salatasi: 'salatası', pilavi: 'pilavı', kiymali: 'kıymalı', kirmizi: 'kırmızı', patlican: 'patlıcan', kebabi: 'kebabı',
  çitir: 'çıtır', manti: 'mantı', mantarli: 'mantarlı', kaşarli: 'kaşarlı', kisir: 'kısır', haşlanmiş: 'haşlanmış', lahanasi: 'lahanası',
  zeytinyağli: 'zeytinyağlı', karniyarik: 'karnıyarık', fasülye: 'fasulye', kızartmış: 'kızarmış', kasar: 'kaşar', melemen: 'menemen',
  schnitzel: 'şinitzel', schnıtzel: 'şinitzel', schnitsel: 'şinitzel', şinitsel: 'şinitzel', schwaps: 'schweppes',
};
const KISALTMA = new Set(['BS', 'KS']); // büyük / küçük sandviç
const kucuk = (s) => s.toLocaleLowerCase('tr-TR');
const basHarf = (s) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1);

export function fisAdiDuzelt(ad) {
  return String(ad || '')
    .normalize('NFC').replace(/\u0307/g, '') // "Pi̇lavi" gibi ayrık noktalı harfler
    .replace(/^[FS]\.+\s*(?=YARIM)/i, '') // "F. YARIM", "F.. YARIM", "S.YARIM"
    .replace(/\(\.(\d+)\.adet\.\)/i, '($1 Adet)')
    .replace(/\s+ADET$/, '')
    .replace(/\p{L}+/gu, (w) => {
      const dogru = YAZIM[kucuk(w)];
      if (dogru) return basHarf(dogru);
      if (w.length < 2 || KISALTMA.has(w)) return w;
      const buyuk = w === w.toLocaleUpperCase('tr-TR') || /^\p{Ll}\p{Lu}/u.test(w);
      if (buyuk) return basHarf(kucuk(w));
      return w.length > 2 ? basHarf(w) : w;
    })
    .replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')
    .replace(/\s+/g, ' ').replace(/[\s,]+$/, '').trim();
}
