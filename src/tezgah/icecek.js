// Tezgah siparişindeki içecekler: kasadaki kartta görünecek kısa liste.
// t: 'b' büyük çay · 'k' küçük çay · 'h' kahve/süt (mutfaktan gelen sıcaklar) · 's' soğuk (dolaptan)
export const CAY_TURLERI = ['Açık', 'Normal', 'Demli'];
const kucult = (s) => String(s || '').toLocaleLowerCase('tr-TR');
export const sicakIcecekMi = (p) => p?.kategori === 'İÇECEKLER' && /^s[ıi]cak/.test(kucult(p.altKategori));
export const sogukIcecekMi = (p) => p?.kategori === 'İÇECEKLER' && !sicakIcecekMi(p);
export const cayMi = (p) => sicakIcecekMi(p) && /(^|\s)çay(\s|$)/.test(kucult(p.ad));
export const buyukMu = (p) => /büyük/.test(kucult(p?.ad));

// "Türk Kahvesi ( Orta Şekerli )" → { tur: 'Türk', cins: 'Orta' }
export function kahveAdi(p) {
  const a = kucult(p?.ad);
  const tur = /türk/.test(a) ? 'Türk' : /nescafe/.test(a) ? 'Nescafe' : '';
  const cins = /sütsüz/.test(a) ? 'Sütsüz' : /sütlü/.test(a) ? 'Sütlü' : /orta/.test(a) ? 'Orta' : /şekerli/.test(a) ? 'Şekerli' : /sade/.test(a) ? 'Sade' : '';
  if (tur) return { tur, cins };
  return { tur: 'Sıcak', cins: String(p?.satisAdi || p?.ad || '').trim() };
}

// satirlar: [{ urun, cay, adet }]
export function icecekListesi(satirlar) {
  const m = new Map();
  satirlar.forEach(({ urun, cay, adet, ad }) => {
    if (!urun || urun.kategori !== 'İÇECEKLER') return;
    let x;
    if (cayMi(urun)) { const t = buyukMu(urun) ? 'b' : 'k'; x = { k: `${t}:${cay || 'Normal'}`, t, ad: cay || 'Normal' }; }
    else if (sicakIcecekMi(urun)) { const { tur, cins } = kahveAdi(urun); x = { k: `h:${urun.id}`, t: 'h', tur, ad: cins }; }
    else x = { k: `s:${urun.id}`, t: 's', ad };
    const e = m.get(x.k);
    if (e) e.n += adet; else m.set(x.k, { ...x, n: adet });
  });
  const sira = { b: 0, k: 1, h: 2, s: 3 };
  return [...m.values()].sort((a, b) => sira[a.t] - sira[b.t]);
}
