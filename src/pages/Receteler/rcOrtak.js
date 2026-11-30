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

// Seçilen XML/ZIP dosyalarını sunucuya gönderir; toplam sonuç döner.
// Zip'ler tarayıcıda açılır, XML'ler küçük gruplar halinde gönderilir (Vercel ≈4,5 MB gövde sınırına takılmaz).
// onIlerleme({ gonderilen, toplam }) her gruptan sonra çağrılır.
export async function xmlDosyalariniYukle(dosyalar, onIlerleme) {
  const sonuc = { okunan: 0, eklenen: 0, mukerrer: 0, satisAtlandi: 0, islenenFiyat: 0, hatalar: [], yeniEttnler: [] };
  const ekle = (j) => {
    sonuc.okunan += j.okunan || 0;
    sonuc.eklenen += j.eklenen || 0;
    sonuc.mukerrer += j.mukerrer || 0;
    sonuc.satisAtlandi += j.satisAtlandi || 0;
    sonuc.islenenFiyat += j.islenenFiyat || 0;
    sonuc.hatalar.push(...(j.hatalar || []));
    sonuc.yeniEttnler.push(...(j.yeniEttnler || []));
  };
  const xmller = [];
  for (const f of dosyalar) {
    const ad = f.name.toLowerCase();
    if (ad.endsWith('.zip')) {
      try {
        const { default: JSZip } = await import('jszip');
        const zip = await JSZip.loadAsync(f);
        const girdiler = Object.values(zip.files).filter((z) => !z.dir && z.name.toLowerCase().endsWith('.xml') && !z.name.startsWith('__MACOSX'));
        for (const z of girdiler) xmller.push({ dosya: z.name, xml: await z.async('string') });
        if (!girdiler.length) sonuc.hatalar.push({ dosya: f.name, hata: 'Zip içinde XML bulunamadı' });
      } catch (e) {
        sonuc.hatalar.push({ dosya: f.name, hata: `Zip açılamadı: ${e.message}` });
      }
    } else if (ad.endsWith('.xml')) {
      xmller.push({ dosya: f.name, xml: await f.text() });
    }
  }
  // Gruplar: en çok 25 XML veya ≈2,5 MB
  let grup = [];
  let boyut = 0;
  let gonderilen = 0;
  const gonder = async () => {
    if (!grup.length) return;
    try {
      ekle(await rcApi('xmlYukle', { method: 'POST', body: { xmlMetinleri: grup } }));
    } catch (e) {
      sonuc.hatalar.push({ dosya: `${grup.length} dosyalık grup`, hata: e.message });
    }
    gonderilen += grup.length;
    if (onIlerleme) onIlerleme({ gonderilen, toplam: xmller.length });
    grup = [];
    boyut = 0;
  };
  if (onIlerleme) onIlerleme({ gonderilen: 0, toplam: xmller.length });
  for (const x of xmller) {
    if (grup.length >= 25 || boyut + x.xml.length > 2_500_000) await gonder();
    grup.push(x);
    boyut += x.xml.length;
  }
  await gonder();
  return sonuc;
}

// ---------- Eşleme önerisi ----------
const BIRIM_KELIME = /\b(\d+([.,]\d+)?)\s*(kg|kgm|gr|grm|g|lt|ltr|l|ml|cl)\b/gi;
const GURULTU = new Set(['kg', 'gr', 'g', 'lt', 'l', 'ml', 'cl', 'adet', 'ad', 'pk', 'paket', 'koli', 'kutu', 'x', 'li', 'lı', 'lu', 'lü', 've', 'ile', 'taze', 'yeni', 'kampanya']);

export function kelimeler(s) {
  return String(s || '')
    .toLocaleLowerCase('tr')
    .normalize('NFC')
    .replace(/[^a-zçğıöşü0-9 ]/gi, ' ')
    .split(/\s+/)
    .filter((k) => k.length >= 2 && !/^\d/.test(k) && !GURULTU.has(k));
}

// Ürün adındaki paket boyutundan (ör. "KAŞAR 2KG", "SÜT 1 LT", "12X1L AYRAN", "500 GR") malzeme birimi başına çarpan.
export function addanCarpan(urunAdi, malzemeBirimi) {
  const ad = String(urunAdi || '').toLocaleLowerCase('tr').replace(/,/g, '.');
  let adetCarpan = 1;
  const koli = ad.match(/(\d+)\s*[x*×]\s*\d/);
  if (koli) adetCarpan = Number(koli[1]) || 1;
  if (malzemeBirimi === 'adet') return koli ? adetCarpan : null;
  const m = [...ad.matchAll(BIRIM_KELIME)].pop();
  if (!m) return null;
  const deger = Number(m[1].replace(',', '.'));
  const b = m[3].toLowerCase();
  if (!(deger > 0)) return null;
  if (malzemeBirimi === 'kg') {
    if (['kg', 'kgm'].includes(b)) return deger * adetCarpan;
    if (['gr', 'grm', 'g'].includes(b)) return (deger / 1000) * adetCarpan;
  }
  if (malzemeBirimi === 'lt') {
    if (['lt', 'ltr', 'l'].includes(b)) return deger * adetCarpan;
    if (b === 'ml') return (deger / 1000) * adetCarpan;
    if (b === 'cl') return (deger / 100) * adetCarpan;
  }
  return null;
}

// Fatura kalemi için malzeme önerisi: önce sözlükte aynı ürün adı (başka tedarikçi), sonra kelime benzerliği.
export function malzemeOner(urunAdi, malzemeler, sozluk) {
  const hedef = kelimeler(urunAdi).join(' ');
  if (!hedef) return null;
  const ayni = (sozluk || []).find((s) => s.malzemeId && !s.yoksay && kelimeler(s.urunAdi).join(' ') === hedef);
  if (ayni && malzemeler.some((m) => m.id === ayni.malzemeId)) return { id: ayni.malzemeId, carpan: ayni.carpan, neden: 'sözlükte aynı ürün' };
  const urunK = new Set(kelimeler(urunAdi));
  let en = null;
  for (const m of malzemeler) {
    const mk = kelimeler(m.ad);
    if (!mk.length) continue;
    const tutar = (k) => urunK.has(k) || [...urunK].some((u) => u.length >= 4 && k.length >= 4 && (u.startsWith(k) || k.startsWith(u)));
    // Malzeme adının ilk (ana) kelimesi mutlaka geçmeli: "Ezine Peynir" → "Kaşar Peyniri" önerilmesin
    if (!tutar(mk[0])) continue;
    const tutan = mk.filter(tutar).length;
    const skor = tutan / mk.length + tutan * 0.01;
    if (!en || skor > en.skor) en = { id: m.id, skor };
  }
  return en && en.skor >= 0.5 ? { id: en.id, carpan: null, neden: 'isim benzerliği' } : null;
}
