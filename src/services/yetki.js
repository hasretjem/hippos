// Kim hangi sayfayı görür. Paketçi, mutfak ve tezgahtar kendi adreslerinde (/paketci, /mutfak, /tezgah) çalışır.
export const ROLLER = {
  yonetici: { ad: 'Yönetici', aciklama: 'Her şey: satış, cariler, ciro, muhasebe, raporlar, ayarlar' },
  kasa: { ad: 'Kasa', aciklama: 'Satış, masalar ve cariler. Ciro, muhasebe ve raporlar kapalı' },
  tezgahtar: { ad: 'Tezgahtar', aciklama: 'Sadece tezgah tableti: sipariş alır, kasaya gönderir' },
  paketci: { ad: 'Paketçi', aciklama: 'Sadece paketçi ekranı' },
  mutfak: { ad: 'Mutfak', aciklama: 'Sadece mutfak ekranı' },
};
const SAYFALAR = {
  kasa: ['pos', 'tables', 'cariler'],
  tezgahtar: [],
  paketci: [],
  mutfak: [],
};

// kullanici null: geçiş döneminde şifresiz devam eden ekran, eskisi gibi her şeyi görür.
export function sayfaAcikMi(kullanici, sayfa) {
  if (!kullanici || kullanici.rol === 'yonetici') return true;
  return (SAYFALAR[kullanici.rol] || []).includes(sayfa);
}

// Bu kullanıcı bu adreste durabilir mi? Duramazsa gideceği adresi döner, durabilirse null.
export function dogruAdres(kullanici, yol) {
  const tezgah = yol.startsWith('/tezgah');
  if (!kullanici) return tezgah ? '/' : null; // tablet ekranı girişsiz açılmaz
  if (kullanici.rol === 'yonetici') return null;
  const paketci = yol.startsWith('/paketci');
  const mutfak = yol.startsWith('/mutfak');
  if (kullanici.rol === 'paketci') return paketci ? null : '/paketci';
  if (kullanici.rol === 'mutfak') return mutfak ? null : '/mutfak';
  if (kullanici.rol === 'tezgahtar') return tezgah ? null : '/tezgah';
  return paketci || mutfak || tezgah ? '/' : null;
}
