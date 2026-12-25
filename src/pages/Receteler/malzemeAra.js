import { trNorm } from '../Muhasebe2/m2Ortak';

// Malzeme arama — saf fonksiyon (Node'da denenebilir). Ad, firma adı ve faturadaki ürün adında arar.
// Kelime sırası önemsiz ("köfte dana"), ekler sorun olmaz ("köftesi" → köfte).
// Hepsi tutmazsa en az bir kelimesi tutanlar "benzer" olarak döner ("ev köftesi" → Dana Köfte).
const kelimeler = (s) => trNorm(s).split(/[^a-z0-9]+/).filter(Boolean);

// 3: aynı kelime, 2: başı aynı, 1: zayıf (ek almış hâli ya da kelimenin ortasında)
function kelimePuani(aranan, metin) {
  let p = 0;
  for (const w of metin) {
    if (w === aranan) return 3;
    if (w.startsWith(aranan)) p = 2;
    else if (!p && ((w.length >= 4 && aranan.startsWith(w)) || (aranan.length >= 3 && w.includes(aranan)))) p = 1;
  }
  return p;
}

// secenekler: [{ id, ad, ara?: string[] }] → { liste, benzer }
export function secenekAra(secenekler, metin) {
  const q = kelimeler(metin);
  if (!q.length) return { liste: secenekler, benzer: false };
  const tam = [];
  const kismi = [];
  secenekler.forEach((s, sira) => {
    const adP = q.map((k) => kelimePuani(k, kelimeler(s.ad)));
    let sonuc = null; // { guclu, puan }
    let benzerlik = 0;
    // Her firma/fatura adı ayrı denenir ki kelimeler farklı faturalardan toplanmasın
    for (const d of [null, ...(s.ara || [])]) {
      const dk = d ? kelimeler(d) : [];
      const dP = q.map((k) => kelimePuani(k, dk));
      const hepsi = q.every((_, i) => adP[i] || dP[i]);
      // Güçlü: kelime malzeme adında geçiyor ya da firma/fatura adında aynen var.
      // ("köfte" yazınca "Köfteci" firmasının kıyması çıkmasın)
      const guclu = q.every((_, i) => adP[i] >= 2 || dP[i] === 3);
      // Ad zaten tutuyorsa faturadaki tekrarı puan getirmez ("domates" → önce Domates, sonra salçası)
      const puan = q.reduce((t, _, i) => t + adP[i] * 5 + (adP[i] ? 0 : dP[i]), 0);
      if (hepsi && (!sonuc || guclu > sonuc.guclu || (guclu === sonuc.guclu && puan > sonuc.puan))) sonuc = { guclu, puan };
      benzerlik = Math.max(benzerlik, q.reduce((t, k, i) => t + (k.length >= 4 ? adP[i] * 5 + dP[i] : 0), 0));
    }
    if (sonuc) tam.push({ s, sira, ...sonuc });
    else if (benzerlik) kismi.push({ s, sira, puan: benzerlik });
  });
  const sirala = (l) => l.sort((a, b) => b.puan - a.puan || a.s.ad.length - b.s.ad.length || a.sira - b.sira).map((x) => x.s);
  if (!tam.length) {
    // Tam tutan yok: önce malzeme adında tutanlar ("ev köftesi" → köfteler), yoksa hepsi
    const adli = kismi.filter((x) => x.puan >= 5);
    return { liste: sirala(adli.length ? adli : kismi), benzer: kismi.length > 0 };
  }
  const gucluler = tam.filter((x) => x.guclu);
  return { liste: sirala(gucluler.length ? gucluler : tam), benzer: false };
}

// "KÖFTECİ YUSUF HZR. YEM. TMZ. ..." → "Köfteci Yusuf"
export function firmaKisa(ad) {
  const t = String(ad || '').trim();
  if (!t) return '';
  return t.split(/\s+/).slice(0, 2).join(' ').replace(/[.,]+$/, '').toLocaleLowerCase('tr').replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('tr'));
}
