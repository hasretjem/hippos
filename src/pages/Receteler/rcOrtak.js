// Reçeteler ekranının ortak yardımcıları. Muhasebe2'nin m2Ortak'ındaki formatlar yeniden kullanılır.
export { TL, trNorm, tarihTR, bugunISO, sayi } from '../Muhasebe2/m2Ortak';

export const fmt = (n, k = 2) =>
  new Intl.NumberFormat('tr-TR', { minimumFractionDigits: k, maximumFractionDigits: k }).format(Number(n) || 0);

// Birim fiyatlar küçük olabildiği için (ör. 0,4 TL/g) 4 haneye kadar gösterilir, gereksiz sıfırlar atılır.
export const fiyatFmt = (n) =>
  n == null ? '—' : new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(Number(n));

// Malzeme birimi → reçetede yazılan birim
export const RECETE_BIRIMI = { kg: 'g', lt: 'ml', adet: 'adet' };
export const BIRIM_ETIKET = { kg: 'kg', lt: 'lt', adet: 'adet' };

export async function rcApi(resource, { method = 'GET', body, query } = {}) {
  const qs = new URLSearchParams({ resource, ...(query || {}) }).toString();
  const res = await fetch(`/api/recete?${qs}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify({ resource, ...body }) : undefined,
  });
  let j = {};
  try {
    j = await res.json();
  } catch {
    j = {};
  }
  if (!res.ok) throw new Error(j.error || `Sunucu hatası (${res.status})`);
  return j;
}

// Fatura birimi → malzeme birimi için önerilen çarpan (1 fatura birimi kaç malzeme birimi)
export function onerilenCarpan(birimKodu, malzemeBirimi) {
  const k = String(birimKodu || '').toUpperCase();
  if (malzemeBirimi === 'kg') return k === 'KGM' ? 1 : k === 'GRM' ? 0.001 : null;
  if (malzemeBirimi === 'lt') return k === 'LTR' ? 1 : k === 'MLT' ? 0.001 : null;
  if (malzemeBirimi === 'adet') return k === 'C62' || k === 'NIU' ? 1 : null;
  return null;
}

// Zip dosyasını base64'e çevirir (sunucu zip'i açar).
export async function dosyaBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let ikili = '';
  const parca = 0x8000;
  for (let i = 0; i < bytes.length; i += parca) ikili += String.fromCharCode.apply(null, bytes.subarray(i, i + parca));
  return btoa(ikili);
}

// e-Faturanın içine gömülü PDF/görsel (base64) ve XSLT şablonu fiyat okumak için gereksiz; göndermeden önce atılır
// (fatura başına ~250 KB → birkaç KB). Fatura satırları, tutarlar ve taraflar aynen kalır.
export function xmlInceltt(xml) {
  return String(xml)
    .replace(/(<cbc:EmbeddedDocumentBinaryObject\b[^>]*>)[\s\S]*?(<\/cbc:EmbeddedDocumentBinaryObject>)/g, '$1$2')
    .replace(/<ext:UBLExtensions>[\s\S]*?<\/ext:UBLExtensions>/g, '');
}

// Seçilen XML/ZIP dosyalarını sunucuya gönderir; toplam sonuç döner.
// Zip'ler tarayıcıda açılır, XML'ler küçük gruplar halinde gönderilir (Vercel ≈4,5 MB gövde sınırına takılmaz).
// onIlerleme({ gonderilen, toplam }) her gruptan sonra çağrılır.
export async function xmlDosyalariniYukle(dosyalar, onIlerleme) {
  const sonuc = { okunan: 0, eklenen: 0, mukerrer: 0, duzeltilen: 0, satisAtlandi: 0, islenenFiyat: 0, hatalar: [], yeniEttnler: [], faturaIndirimleri: [] };
  const ekle = (j) => {
    sonuc.okunan += j.okunan || 0;
    sonuc.eklenen += j.eklenen || 0;
    sonuc.mukerrer += j.mukerrer || 0;
    sonuc.duzeltilen += j.duzeltilen || 0;
    sonuc.satisAtlandi += j.satisAtlandi || 0;
    sonuc.islenenFiyat += j.islenenFiyat || 0;
    sonuc.hatalar.push(...(j.hatalar || []));
    sonuc.yeniEttnler.push(...(j.yeniEttnler || []));
    sonuc.faturaIndirimleri.push(...(j.faturaIndirimleri || []));
  };
  const xmller = [];
  for (const f of dosyalar) {
    const ad = f.name.toLowerCase();
    if (ad.endsWith('.zip')) {
      try {
        const { default: JSZip } = await import('jszip');
        const zip = await JSZip.loadAsync(f);
        const girdiler = Object.values(zip.files).filter((z) => !z.dir && z.name.toLowerCase().endsWith('.xml') && !z.name.startsWith('__MACOSX'));
        for (const z of girdiler) xmller.push({ dosya: z.name, xml: xmlInceltt(await z.async('string')) });
        if (!girdiler.length) sonuc.hatalar.push({ dosya: f.name, hata: 'Zip içinde XML bulunamadı' });
      } catch (e) {
        sonuc.hatalar.push({ dosya: f.name, hata: `Zip açılamadı: ${e.message}` });
      }
    } else if (ad.endsWith('.xml')) {
      xmller.push({ dosya: f.name, xml: xmlInceltt(await f.text()) });
    }
  }
  // Gruplar: en çok 25 XML veya ≈1,5 MB. Başarısız grup bir kez yeniden denenir, yine olmazsa dosyalar tek tek gönderilir.
  let gonderilen = 0;
  const gonderGrup = async (grup) => {
    try {
      return await rcApi('xmlYukle', { method: 'POST', body: { xmlMetinleri: grup } });
    } catch (e) {
      await new Promise((r) => setTimeout(r, 1500));
      return rcApi('xmlYukle', { method: 'POST', body: { xmlMetinleri: grup } });
    }
  };
  const gonder = async (grup) => {
    if (!grup.length) return;
    try {
      ekle(await gonderGrup(grup));
    } catch (e) {
      if (grup.length === 1) {
        sonuc.hatalar.push({ dosya: grup[0].dosya, hata: e.message });
      } else {
        for (const x of grup) {
          try {
            ekle(await gonderGrup([x]));
          } catch (e2) {
            sonuc.hatalar.push({ dosya: x.dosya, hata: e2.message });
          }
        }
      }
    }
    gonderilen += grup.length;
    if (onIlerleme) onIlerleme({ gonderilen, toplam: xmller.length });
  };
  if (onIlerleme) onIlerleme({ gonderilen: 0, toplam: xmller.length });
  let grup = [];
  let boyut = 0;
  for (const x of xmller) {
    if (grup.length && (grup.length >= 25 || boyut + x.xml.length > 1_500_000)) {
      await gonder(grup);
      grup = [];
      boyut = 0;
    }
    grup.push(x);
    boyut += x.xml.length;
  }
  await gonder(grup);
  return sonuc;
}

// ---------- Eşleme önerisi ----------
const BIRIM_KELIME = /(?:^|[^a-z0-9])(\d+([.,]\d+)?)\s*(kg|kgm|gr|grm|g|lt|ltr|l|ml|cl)(?![a-zçğıöşü])/gi;
const GURULTU = new Set(['kg', 'gr', 'g', 'lt', 'l', 'ml', 'cl', 'adet', 'ad', 'pk', 'paket', 'koli', 'kutu', 'x', 'li', 'lu', 've', 'ile', 'taze', 'yeni', 'kampanya', 'yp', 'don']);
// Aynı şeyi anlatan farklı kelimeler (karşılaştırmadan önce Türkçe harfler sadeleştirilir)
const ES_ANLAMLI = { pilic: 'tavuk', fileto: 'gogus', cola: 'kola', coca: 'kola' };

const sadelestir = (s) =>
  String(s || '')
    .toLocaleLowerCase('tr')
    .normalize('NFC')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u');

// Karşılaştırma için kelimeler: harfler sadeleşir, "1/2", "1/3" gibi kesirler ve 2+ haneli sayılar (160, 95 gr) korunur.
export function kelimeler(s) {
  return sadelestir(s)
    .replace(/(\d+)\s*\/\s*(\d+)/g, ' $1/$2 ')
    .replace(/[^a-z0-9/ ]/g, ' ')
    .split(/\s+/)
    .filter((k) => {
      if (!k || GURULTU.has(k)) return false;
      if (/^\d+\/\d+$/.test(k)) return true;
      if (/^\d+$/.test(k)) return k.length >= 2;
      if (/^\d/.test(k)) return false; // 500gr, 2kg gibi boy bilgisi
      return k.length >= 2;
    })
    .map((k) => ES_ANLAMLI[k] || k);
}

// Koli/paket adedi:
//  "40*160 GR", "12X200ML", "6x1,5 LT" → kesin (ardından ağırlık/hacim birimi gelmeli; "9*9MM" ölçüdür, koli değil)
//  "24'LÜ", "8 Lİ" → belirsiz: fatura koli başına da adet başına da kesilmiş olabilir (Coca Cola 24'lü, 38,25 ₺/kutu)
const koliBilgisi = (ad) => {
  const a = sadelestir(ad).replace(/,/g, '.');
  const k = a.match(/(\d+)\s*[x*×]\s*\d+(?:\.\d+)?\s*(kg|kgm|gr|grm|g|lt|ltr|l|ml|cl)(?![a-z])/);
  if (k && Number(k[1]) > 1) return { n: Number(k[1]), kesin: true };
  const l = a.match(/(\d+)\s*'?\s*(li|lu)(?![a-z])/);
  if (l && Number(l[1]) > 1) return { n: Number(l[1]), kesin: false };
  return null;
};
const koliAdedi = (ad) => {
  const k = koliBilgisi(ad);
  return k && k.kesin ? k.n : null;
};

// Ürün adındaki boy bilgisi (son "500 GR", "1,5 LT"...) malzeme biriminde; yoksa null
function adBoyu(ad, malzemeBirimi) {
  const a = sadelestir(ad).replace(/,/g, '.');
  const m = [...a.matchAll(BIRIM_KELIME)].pop();
  if (!m) return null;
  const deger = Number(m[1]);
  const b = m[3].toLowerCase();
  if (!(deger > 0)) return null;
  if (malzemeBirimi === 'kg') {
    if (['kg', 'kgm'].includes(b)) return deger;
    if (['gr', 'grm', 'g'].includes(b)) return deger / 1000;
  }
  if (malzemeBirimi === 'lt') {
    if (['lt', 'ltr', 'l'].includes(b)) return deger;
    if (b === 'ml') return deger / 1000;
    if (b === 'cl') return deger / 100;
  }
  return null;
}

// Geriye uyumluluk: adından çarpan (koli adedi × boy)
export function addanCarpan(urunAdi, malzemeBirimi) {
  const koli = koliAdedi(urunAdi) || 1;
  if (malzemeBirimi === 'adet') return koli > 1 ? koli : null;
  const boy = adBoyu(urunAdi, malzemeBirimi);
  return boy ? yuvarla4(boy * koli) : null;
}

const yuvarla4 = (n) => Math.round(n * 10000) / 10000;
const OLCU_BIRIMLERI = new Set(['KGM', 'GRM', 'LTR', 'MLT']);

// Çarpan önerisi: { carpan, kaynak, kesin, koli }
//   1) Fatura birimi zaten kg/lt ise (KGM, LTR...) → o birim esas (kesin)
//   2) Adında paket bilgisi varsa (40*160 GR, 12X200ML, 8'Lİ) → koli içi adet / toplam ağırlık (kesin)
//   3) Fatura birimi adet ve malzeme adet → 1 (kesin)
//   4) Adında boy varsa (500 GR) → (kesin)
//   5) Malzemenin bilinen fiyatından tahmin (kesin değil, onay ister)
export function carpanOner(g, malzeme, bilinenFiyat) {
  if (!malzeme) return null;
  const birim = String(g.birimKodu || '').toUpperCase();
  const mb = malzeme.birim;
  if (OLCU_BIRIMLERI.has(birim)) {
    const c = onerilenCarpan(birim, mb);
    if (c) return { carpan: c, kaynak: `faturada ${birim === 'KGM' || birim === 'GRM' ? 'kg' : 'lt'}`, kesin: true };
  }
  const koli = koliAdedi(g.urunAdi);
  if (koli) {
    if (mb === 'adet') return { carpan: koli, kaynak: `koli içi ${koli} adet (adından)`, kesin: true, koli: true };
    const boy = adBoyu(g.urunAdi, mb);
    if (boy) return { carpan: yuvarla4(koli * boy), kaynak: `${koli} × ${fmt(boy * (mb === 'kg' || mb === 'lt' ? 1000 : 1), 0)} ${mb === 'kg' ? 'gr' : 'ml'} (adından)`, kesin: true };
  }
  // "24'lü" gibi paketler: fatura koli başına mı adet başına mı? Bilinen fiyat varsa ona yakın olan seçilir; yoksa 1 önerilir.
  const kb = koliBilgisi(g.urunAdi);
  if (kb && !kb.kesin && mb === 'adet') {
    if (bilinenFiyat > 0 && g.ornekFiyat > 0) {
      const birli = Math.abs(Math.log(g.ornekFiyat / bilinenFiyat));
      const kolili = Math.abs(Math.log(g.ornekFiyat / kb.n / bilinenFiyat));
      return kolili < birli
        ? { carpan: kb.n, kaynak: `${kb.n}'li koli (fiyata göre)`, kesin: false, koli: true }
        : { carpan: 1, kaynak: `adet başına (fiyata göre; kolide ${kb.n})`, kesin: false };
    }
    return { carpan: 1, kaynak: `fatura adet başına mı? Koli fiyatıysa ${kb.n} yazın`, kesin: false };
  }
  if (mb === 'adet') {
    const c = onerilenCarpan(birim, mb);
    if (c) return { carpan: c, kaynak: 'faturada adet', kesin: true };
  }
  const boy = adBoyu(g.urunAdi, mb);
  if (boy) return { carpan: yuvarla4(boy), kaynak: 'adındaki boy', kesin: true };
  if (bilinenFiyat > 0 && g.ornekFiyat > 0) {
    const oran = g.ornekFiyat / bilinenFiyat;
    const adaylar = mb === 'adet' ? [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24, 25, 30, 40, 48, 50, 60, 70, 80, 100] : [0.1, 0.2, 0.25, 0.4, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30];
    let en = null;
    adaylar.forEach((a) => {
      const sapma = Math.abs(oran / a - 1);
      if (!en || sapma < en.sapma) en = { a, sapma };
    });
    if (en && en.sapma <= 0.2) return { carpan: en.a, kaynak: `fiyattan tahmin (≈${fiyatFmt(bilinenFiyat)} ₺/${mb})`, kesin: false };
  }
  return null;
}

// Fatura kalemi için malzeme önerisi: önce sözlükte aynı ürün adı (başka tedarikçi), sonra kelime benzerliği.
// Dönen { id, carpan?, neden, tam } — tam: malzeme adının bütün kelimeleri tuttu.
export function malzemeOner(urunAdi, malzemeler, sozluk) {
  const hedef = kelimeler(urunAdi).join(' ');
  if (!hedef) return null;
  const ayni = (sozluk || []).find((s) => s.malzemeId && !s.yoksay && kelimeler(s.urunAdi).join(' ') === hedef);
  if (ayni && malzemeler.some((m) => m.id === ayni.malzemeId)) return { id: ayni.malzemeId, carpan: ayni.carpan, neden: 'sözlükte aynı ürün', tam: true };
  const urunK = kelimeler(urunAdi);
  const tutar = (k) =>
    urunK.includes(k) || (!/\d/.test(k) && urunK.some((u) => !/\d/.test(u) && u.length >= 4 && k.length >= 4 && (u.startsWith(k) || k.startsWith(u))));
  let en = null;
  for (const m of malzemeler) {
    const mk = kelimeler(m.ad);
    if (!mk.length) continue;
    // Malzeme adının ilk harfli (ana) kelimesi mutlaka geçmeli: "Ezine Peynir" → "Kaşar Peyniri" önerilmesin
    const ana = mk.find((k) => !/\d/.test(k));
    if (ana && !tutar(ana)) continue;
    // Kesir/gramaj çelişkisi: malzemede "1/1" var, üründe başka bir kesir varsa bu malzeme değil
    const kesirM = mk.filter((k) => k.includes('/'));
    const kesirU = urunK.filter((k) => k.includes('/'));
    if (kesirM.length && kesirU.length && !kesirM.some((k) => kesirU.includes(k))) continue;
    const tutan = mk.filter(tutar).length;
    const skor = tutan / mk.length + tutan * 0.01;
    if (!en || skor > en.skor) en = { id: m.id, skor, tam: tutan === mk.length };
  }
  return en && en.skor >= 0.5 ? { id: en.id, carpan: null, neden: en.tam ? 'isim tutuyor' : 'isim benzerliği', tam: en.tam } : null;
}
