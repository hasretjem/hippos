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

// Faturanın içindeki görünüm şablonunu (XSLT, base64) çıkarır. Aynı firmanın faturalarında şablon aynı olduğu için
// sunucuda bir kez saklanır; fatura da şablonsuz (inceltilmiş) saklanır → "akıllı saklama".
export async function faturaSablonuCikar(xml) {
  const re = /<cbc:EmbeddedDocumentBinaryObject\b[^>]*>([\s\S]*?)<\/cbc:EmbeddedDocumentBinaryObject>/g;
  let m;
  while ((m = re.exec(String(xml)))) {
    const b64 = m[1].replace(/\s+/g, '');
    if (b64.length < 200) continue;
    try {
      const ikili = atob(b64);
      const bytes = new Uint8Array(ikili.length);
      for (let i = 0; i < ikili.length; i++) bytes[i] = ikili.charCodeAt(i);
      const metin = new TextDecoder('utf-8').decode(bytes);
      if (!/xsl:(stylesheet|transform)/.test(metin.slice(0, 5000))) continue;
      const ozet = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(metin));
      const hash = [...new Uint8Array(ozet)].map((x) => x.toString(16).padStart(2, '0')).join('');
      return { hash, xslt: metin };
    } catch {
      // bozuk base64 → şablon yok sayılır
    }
  }
  return null;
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
  const sablonlar = new Map(); // hash → xslt
  const hazirla = async (dosya, ham) => {
    let sablonHash = null;
    try {
      const sb = await faturaSablonuCikar(ham);
      if (sb) {
        sablonHash = sb.hash;
        if (!sablonlar.has(sb.hash)) sablonlar.set(sb.hash, sb.xslt);
      }
    } catch {
      // şablon çıkarılamazsa fatura şablonsuz saklanır
    }
    xmller.push({ dosya, xml: xmlInceltt(ham), sablonHash });
  };
  for (const f of dosyalar) {
    const ad = f.name.toLowerCase();
    if (ad.endsWith('.zip')) {
      try {
        const { default: JSZip } = await import('jszip');
        const zip = await JSZip.loadAsync(f);
        const girdiler = Object.values(zip.files).filter((z) => !z.dir && z.name.toLowerCase().endsWith('.xml') && !z.name.startsWith('__MACOSX'));
        for (const z of girdiler) await hazirla(z.name, await z.async('string'));
        if (!girdiler.length) sonuc.hatalar.push({ dosya: f.name, hata: 'Zip içinde XML bulunamadı' });
      } catch (e) {
        sonuc.hatalar.push({ dosya: f.name, hata: `Zip açılamadı: ${e.message}` });
      }
    } else if (ad.endsWith('.xml')) {
      await hazirla(f.name, await f.text());
    }
  }
  // Önce sunucuda olmayan görünüm şablonları gönderilir (her biri ayrı istek; hata olursa fatura şablonsuz saklanır)
  if (sablonlar.size) {
    try {
      const { eksik = [] } = await rcApi('sablonEksik', { method: 'POST', body: { hashler: [...sablonlar.keys()] } });
      for (const h of eksik) {
        try {
          await rcApi('sablonKaydet', { method: 'POST', body: { hash: h, xslt: sablonlar.get(h) } });
        } catch {
          // önemli değil
        }
      }
    } catch {
      // önemli değil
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

// ---------- Paket bilgisi ----------
// Ürün adından paket yapısını çıkarır: { adet, boy: { deger, birim: 'kg'|'lt' } | null, sira, belirsiz }
//   "40*160 GR", "25 ADX40 GR", "6*2,5KG", "12X200ML"  → adet önce (sira 'adet-boy')
//   "250GR*48ADET", "5000GRx2'Lİ"                      → boy önce (sira 'boy-adet', belirsiz)
//   "24'LÜ", "8 Lİ"                                     → paket adedi (belirsiz)
//   "500 GR", "1705G", "5 KG"                           → sadece boy
//   "9*9MM" gibi ölçüler paket sayılmaz (ardından ağırlık/hacim birimi gelmeli)
const BIRIM = '(kg|kgm|gr|grm|g|lt|ltr|l|ml|cl)';
const boyOlcu = (deger, b) => {
  const d = Number(String(deger).replace(',', '.'));
  if (!(d > 0)) return null;
  b = b.toLowerCase();
  if (['kg', 'kgm'].includes(b)) return { deger: d, birim: 'kg' };
  if (['gr', 'grm', 'g'].includes(b)) return { deger: d / 1000, birim: 'kg' };
  if (['lt', 'ltr', 'l'].includes(b)) return { deger: d, birim: 'lt' };
  if (b === 'ml') return { deger: d / 1000, birim: 'lt' };
  if (b === 'cl') return { deger: d / 100, birim: 'lt' };
  return null;
};
export function paketCoz(urunAdi) {
  const a = sadelestir(urunAdi).replace(/(\d),(\d)/g, '$1.$2');
  let m = a.match(new RegExp(`(\\d+)\\s*(?:ad|adet)?\\s*[x*×]\\s*(\\d+(?:\\.\\d+)?)\\s*${BIRIM}(?![a-z])`));
  if (m && Number(m[1]) > 1) return { adet: Number(m[1]), boy: boyOlcu(m[2], m[3]), sira: 'adet-boy', belirsiz: false };
  m = a.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${BIRIM}\\s*[x*×]\\s*(\\d+)\\s*(?:adet|ad|'?\\s*li|'?\\s*lu)?(?![a-z0-9])`));
  if (m && Number(m[3]) > 1) return { adet: Number(m[3]), boy: boyOlcu(m[1], m[2]), sira: 'boy-adet', belirsiz: true };
  const boyM = [...a.matchAll(new RegExp(`(?:^|[^a-z0-9.])(\\d+(?:\\.\\d+)?)\\s*${BIRIM}(?![a-z])`, 'g'))].pop();
  const boy = boyM ? boyOlcu(boyM[1], boyM[2]) : null;
  const li = a.match(/(\d+)\s*'?\s*(li|lu)(?![a-z])/);
  if (li && Number(li[1]) > 1) return { adet: Number(li[1]), boy, sira: 'li', belirsiz: true };
  return boy ? { adet: 1, boy, sira: 'boy', belirsiz: false } : null;
}

// Geriye uyumluluk: adından çarpan
export function addanCarpan(urunAdi, malzemeBirimi) {
  const p = paketCoz(urunAdi);
  if (!p) return null;
  if (malzemeBirimi === 'adet') return p.adet > 1 ? p.adet : null;
  return p.boy && p.boy.birim === malzemeBirimi ? yuvarla4(p.adet * p.boy.deger) : null;
}

const yuvarla4 = (n) => Math.round(n * 10000) / 10000;
const OLCU_BIRIMLERI = new Set(['KGM', 'GRM', 'LTR', 'MLT']);
// Fatura birimi zaten ağırlık/hacim ise (kg, lt) fiyat o birim başınadır; koli/tek seçeneği anlamsızdır
export const olcuBirimiMi = (kod) => OLCU_BIRIMLERI.has(String(kod || '').toUpperCase());
// Fatura birimi paketin tamamı (koli/paket/kutu)
const PAKET_BIRIMLERI = new Set(['PK', 'PA', 'BX', 'CT', 'CS', 'XBX', 'XPK', 'XPA', 'XCT', 'XCS', 'KOL', 'KOLI', 'PAK', 'PAKET']);
export const paketBirimiMi = (kod, ad) => PAKET_BIRIMLERI.has(String(kod || '').toUpperCase()) || /koli|paket|kutu/i.test(String(ad || ''));
const boyMetni = (boy) => (boy.deger < 1 ? `${fmt(boy.deger * 1000, 0)} ${boy.birim === 'kg' ? 'gr' : 'ml'}` : `${fmt(boy.deger, boy.deger % 1 ? 2 : 0)} ${boy.birim}`);

// Paket seçenekleri (koli fiyatı / tek ürün fiyatı), malzeme birimine göre
export function paketSecenekleri(urunAdi, mb) {
  const p = paketCoz(urunAdi);
  if (!p || !(p.adet > 1)) return [];
  if (mb === 'adet') return [{ tur: 'koli', carpan: p.adet, etiket: `Koli: ${p.adet} adet` }, { tur: 'tek', carpan: 1, etiket: 'Tek ürün' }];
  if (!p.boy || p.boy.birim !== mb) return [];
  return [
    { tur: 'koli', carpan: yuvarla4(p.adet * p.boy.deger), etiket: `Koli: ${p.adet} × ${boyMetni(p.boy)} = ${fmt(p.adet * p.boy.deger, 3).replace(/,?0+$/, '')} ${mb}` },
    { tur: 'tek', carpan: yuvarla4(p.boy.deger), etiket: `Tek: ${boyMetni(p.boy)}` },
  ];
}

// Çarpan önerisi: { carpan, kaynak, kesin, koli, secenekler }
//   1) Fatura birimi kg/lt (KGM, LTR...) → o birim esas (kesin)
//   2) Adında paket var: fatura birimi koli/paket ise paketin tamamı (kesin); "40*160 GR" gibi adet-önce
//      yazımda adet birimli fatura da koli sayılır (kesin); "250GR*48", "24'LÜ" gibi belirsizlerde
//      bilinen fiyata yakın olan, yoksa tek ürün (tahmin)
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
  const secenekler = paketSecenekleri(g.urunAdi, mb);
  if (secenekler.length) {
    const [koli, tek] = secenekler;
    const p = paketCoz(g.urunAdi);
    const sonuc = (sec, kaynak, kesin) => ({ carpan: sec.carpan, kaynak, kesin, koli: sec.tur === 'koli' && mb === 'adet', secenekler });
    if (paketBirimiMi(g.birimKodu, g.birimAdi)) return sonuc(koli, `fatura birimi koli/paket → ${koli.etiket}`, true);
    if (p.sira === 'adet-boy') return sonuc(koli, `${koli.etiket} (adından)`, true);
    if (bilinenFiyat > 0 && g.ornekFiyat > 0) {
      const sapma = (c) => Math.abs(Math.log(g.ornekFiyat / c / bilinenFiyat));
      const sec = sapma(koli.carpan) < sapma(tek.carpan) ? koli : tek;
      return sonuc(sec, `fiyata göre ${sec.tur === 'koli' ? 'koli' : 'tek ürün'} (≈${fiyatFmt(bilinenFiyat)} ₺/${mb})`, false);
    }
    return sonuc(tek, 'tek ürün mü koli mi? Aşağıdan seçin', false);
  }
  if (mb === 'adet') {
    const c = onerilenCarpan(birim, mb);
    if (c) return { carpan: c, kaynak: 'faturada adet', kesin: true };
  }
  const p = paketCoz(g.urunAdi);
  if (p && p.boy && p.boy.birim === mb && p.adet === 1) return { carpan: yuvarla4(p.boy.deger), kaynak: 'adındaki boy', kesin: true };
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

// Tek başına malzemeyi anlatmayan sıfatlar (sadeleştirilmiş: ı→i, ş→s…)
const SIFATLAR = new Set(['siyah', 'yesil', 'beyaz', 'kirmizi', 'sari', 'mor', 'taze', 'eski', 'yeni', 'buyuk', 'kucuk', 'sade', 'tam', 'yarim', 'yagli', 'yagsiz', 'light', 'dilimli', 'kesik', 'cekirdekli', 'dondurulmus', 'kuru', 'organik']);

// Fatura kalemi için malzeme önerisi: önce sözlükte aynı ürün adı (başka tedarikçi), sonra kelime benzerliği.
// Dönen { id, carpan?, neden, tam } — tam: malzeme adının bütün kelimeleri tuttu.
export function malzemeOner(urunAdi, malzemeler, sozluk) {
  const hedef = kelimeler(urunAdi).join(' ');
  if (!hedef) return null;
  const ayni = (sozluk || []).find((s) => s.malzemeId && !s.yoksay && !s.yenidenEsle && kelimeler(s.urunAdi).join(' ') === hedef);
  if (ayni && malzemeler.some((m) => m.id === ayni.malzemeId)) return { id: ayni.malzemeId, carpan: ayni.carpan, neden: 'sözlükte aynı ürün', tam: true };
  const urunK = kelimeler(urunAdi);
  const tutar = (k) =>
    urunK.includes(k) || (!/\d/.test(k) && urunK.some((u) => !/\d/.test(u) && u.length >= 4 && k.length >= 4 && Math.abs(u.length - k.length) <= 2 && (u.startsWith(k) || k.startsWith(u))));
  let en = null;
  for (const m of malzemeler) {
    const mk = kelimeler(m.ad);
    if (!mk.length) continue;
    // Malzeme adının ilk harfli (ana) kelimesi mutlaka geçmeli: "Ezine Peynir" → "Kaşar Peyniri" önerilmesin.
    // Ana kelime renk/sıfat ise (siyah, yeşil, taze…) arkasındaki isim de geçmeli: "Siyah Eldiven" → "Siyah Zeytin" önerilmesin
    const harfli = mk.filter((k) => !/\d/.test(k));
    const zorunlu = [];
    for (const k of harfli) {
      zorunlu.push(k);
      if (!SIFATLAR.has(k)) break;
    }
    if (zorunlu.length && !zorunlu.every(tutar)) continue;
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
