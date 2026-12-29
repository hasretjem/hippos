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

// Tabletteki içecek kartları: çaylar ve kahveler tek karttır, dokununca türü sorulur
// { key, ad, fiyat, ikon: 'k'|'b'|'h'|null, p | secenekler: [{ ad, p, cay }] }
const ONCE = [/^su$/, /^ayran$/, /^coca cola$/, /^cola zero$/, /^fanta$/, /^sprite$/, /^sarıyer/, /^ice tea limon/, /^ice tea şeftali/, /^ice tea mango/];
export function icecekKartlari(urunler, okunur) {
  const sicak = urunler.filter(sicakIcecekMi);
  const l = sicak.filter(cayMi).sort((a, b) => Number(buyukMu(a)) - Number(buyukMu(b)))
    .map((p) => ({ key: `p${p.id}`, ad: buyukMu(p) ? 'Büyük çay' : 'Küçük çay', soru: 'Çay nasıl olsun?', ikon: buyukMu(p) ? 'b' : 'k', secenekler: CAY_TURLERI.map((c) => ({ ad: c, p, cay: c })) }));
  const turler = new Map();
  sicak.filter((p) => !cayMi(p)).forEach((p) => { const { tur, cins } = kahveAdi(p); const k = tur === 'Sıcak' ? `p${p.id}` : tur; if (!turler.has(k)) turler.set(k, { key: `h${k}`, ad: tur === 'Türk' ? 'Türk kahvesi' : tur === 'Sıcak' ? okunur(p) : tur, soru: 'Kahve nasıl olsun?', ikon: 'h', secenekler: [] }); turler.get(k).secenekler.push({ ad: cins, p }); });
  const C = ['Sade', 'Orta', 'Şekerli', 'Sütlü', 'Sütsüz'];
  turler.forEach((t) => { if (t.secenekler.length === 1) l.push({ key: t.key, ad: okunur(t.secenekler[0].p), ikon: 'h', p: t.secenekler[0].p }); else l.push({ ...t, secenekler: t.secenekler.sort((a, b) => C.indexOf(a.ad) - C.indexOf(b.ad)) }); });
  const s = (ad) => { const i = ONCE.findIndex((re) => re.test(kucult(ad))); return i < 0 ? 99 : i; };
  const soguk = urunler.filter((p) => !sicakIcecekMi(p)).map((p) => ({ key: `p${p.id}`, ad: okunur(p), p })).sort((a, b) => s(a.ad) - s(b.ad) || a.ad.localeCompare(b.ad, 'tr'));
  return { sicak: l, soguk };
}
