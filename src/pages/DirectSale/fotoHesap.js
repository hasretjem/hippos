// Foto penceresindeki hesap makinesi — hesap kuruş (tam sayı) üzerinden, yuvarlama hatası olmaz.
export const kurusYap = (tl) => Math.round((Number(tl) || 0) * 100);
export const yaziKurus = (yazi) => kurusYap(String(yazi || '').replace(',', '.'));
export const tlYaz = (k) => (k / 100).toLocaleString('tr-TR', { minimumFractionDigits: k % 100 ? 2 : 0, maximumFractionDigits: 2 }) + ' ₺';

export function tusla(yazi, tus) {
  if (tus === 'sil') return yazi.slice(0, -1);
  if (tus === ',') return yazi.includes(',') ? yazi : `${yazi || '0'},`;
  const [tam, kesir] = yazi.split(',');
  if (kesir !== undefined) return kesir.length >= 2 ? yazi : yazi + tus;
  if (tam.length >= 6) return yazi;
  return tam === '0' ? tus : yazi + tus;
}

export function ekle({ liste, yazi }) {
  const k = yaziKurus(yazi);
  return { liste: k > 0 ? [...liste, k] : liste, yazi: '' };
}

// Henüz + ile eklenmemiş, yazılmakta olan tutar da toplama girer.
export function sonuc({ liste, yazi }, hedef) {
  const toplam = liste.reduce((t, k) => t + k, 0) + yaziKurus(yazi);
  if (toplam === 0) return { toplam, tur: 'bos', metin: 'Tutar bekleniyor' };
  const fark = toplam - hedef;
  if (fark === 0) return { toplam, tur: 'tam', metin: 'Tam ✓' };
  return fark < 0
    ? { toplam, tur: 'eksik', metin: `${tlYaz(-fark)} eksik` }
    : { toplam, tur: 'fazla', metin: `${tlYaz(fark)} fazla` };
}
