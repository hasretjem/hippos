// Raporlar > Ürün Maliyetleri hesapları (saf fonksiyonlar, test edilebilir).
// Girdi: api/recete?resource=maliyetTablosu → { malzemeler, alislar:[{id,m,t,f,q,tt,k,fi,no,e}] }

export const bugunIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });

export function tarihGeriIso(gun, bugun = bugunIso()) {
  const d = new Date(`${bugun}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - gun);
  return d.toISOString().slice(0, 10);
}

const sirala = (a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0);

// kiyas: 'ilk' | 'onceki' | gün sayısı ('30','90','365') | 'tarih' (ozelTarih ile)
export function kiyasAlisi(sirali, kiyas, ozelTarih, bugun) {
  if (!sirali.length) return null;
  if (kiyas === 'ilk') return sirali[0];
  if (kiyas === 'onceki') return sirali.length > 1 ? sirali[sirali.length - 2] : null;
  const sinir = kiyas === 'tarih' ? ozelTarih : tarihGeriIso(Number(kiyas) || 90, bugun);
  if (!sinir) return null;
  let bulunan = null;
  for (const a of sirali) if (a.t <= sinir) bulunan = a;
  return bulunan;
}

export const yuzdeFark = (eski, yeni) => (eski > 0 && yeni != null ? ((yeni - eski) / eski) * 100 : null);

export function maliyetSatirlari(veri, { kiyas = 'ilk', ozelTarih = null, bugun = bugunIso() } = {}) {
  const grup = new Map();
  (veri?.alislar || []).forEach((a) => {
    if (!(a.f > 0)) return;
    if (!grup.has(a.m)) grup.set(a.m, []);
    grup.get(a.m).push(a);
  });
  const sinir90 = tarihGeriIso(90, bugun);
  const satirlar = [];
  const alissiz = [];
  (veri?.malzemeler || []).forEach((m) => {
    const liste = (grup.get(m.id) || []).slice().sort(sirala);
    if (!liste.length) {
      if (m.aktif !== false) alissiz.push(m);
      return;
    }
    const son = liste[liste.length - 1];
    const ilk = liste[0];
    const k = kiyasAlisi(liste, kiyas, ozelTarih, bugun);
    const yuzde = k && k.id !== son.id ? yuzdeFark(k.f, son.f) : null;
    let topMiktar = 0;
    let topTutar = 0;
    liste.forEach((a) => {
      if (a.q > 0 && a.tt > 0) {
        topMiktar += a.q;
        topTutar += a.tt;
      }
    });
    const firmalar = new Map();
    liste.forEach((a) => {
      const ad = a.fi || '(firma yok)';
      if (!firmalar.has(ad)) firmalar.set(ad, []);
      firmalar.get(ad).push(a);
    });
    // Son 90 günün en ucuz alımı
    let enUcuz = null;
    liste.forEach((a) => {
      if (a.t >= sinir90 && (!enUcuz || a.f < enUcuz.f)) enUcuz = a;
    });
    satirlar.push({
      id: m.id,
      ad: m.ad,
      birim: m.birim,
      tur: m.tur,
      kullanan: m.kullanan || [],
      alisSayisi: liste.length,
      firmaSayisi: firmalar.size,
      ilk,
      son,
      kiyas: k,
      yuzde,
      enUcuz,
      ortalama: topMiktar > 0 ? topTutar / topMiktar : null,
      toplamMiktar: topMiktar,
      toplamTutar: topTutar,
      liste,
    });
  });
  return { satirlar, alissiz };
}

// Detay: firma bazında özet + her alımın önceki alıma göre değişimi
export function malzemeDetayi(satir) {
  const liste = satir.liste;
  const alimlar = liste.map((a, i) => ({ ...a, degisim: i > 0 ? yuzdeFark(liste[i - 1].f, a.f) : null }));
  const firmaMap = new Map();
  liste.forEach((a) => {
    const ad = a.fi || '(firma yok)';
    if (!firmaMap.has(ad)) firmaMap.set(ad, { ad, adet: 0, min: Infinity, maks: 0, miktar: 0, tutar: 0, son: null, urunAdlari: new Set() });
    const g = firmaMap.get(ad);
    if (a.ua) g.urunAdlari.add(a.ua);
    g.adet += 1;
    g.min = Math.min(g.min, a.f);
    g.maks = Math.max(g.maks, a.f);
    if (a.q > 0 && a.tt > 0) {
      g.miktar += a.q;
      g.tutar += a.tt;
    }
    g.son = a; // liste tarihe göre sıralı
  });
  // Renk sırası sabit: en çok alım yapılan firma ilk renk
  const firmalar = [...firmaMap.values()]
    .map((g) => ({ ...g, urunAdlari: [...g.urunAdlari], ortalama: g.miktar > 0 ? g.tutar / g.miktar : null }))
    .sort((a, b) => b.adet - a.adet || a.ad.localeCompare(b.ad, 'tr'));
  const fiyatlar = liste.map((a) => a.f);
  return {
    alimlar: alimlar.slice().reverse(),
    firmalar,
    min: Math.min(...fiyatlar),
    maks: Math.max(...fiyatlar),
  };
}

// Uzun firma unvanını kısaltır: "METRO GROSMARKET BAKIRKÖY ALIŞVERİŞ HİZMETLERİ TİC. LTD. ŞTİ." → "METRO GROSMARKET BAKIRKÖY"
const UNVAN = /\s+(TÜK\.?|HZR\.?|SAN\.?|SANAYİ|SANAYI|TİC\.?|TIC\.?|TİCARET|TICARET|LTD\.?|LİMİTED|LIMITED|A\.?Ş\.?|ANONİM|ANONIM|ŞTİ\.?|STI\.?|ALIŞVERİŞ|ALISVERIS|HİZMETLERİ|HIZMETLERI|PAZ\.?|PAZARLAMA|DAĞ\.?|DAĞITIM|İNŞ\.?|İNŞAAT|İTH\.?|İHR\.?|VE|MAĞAZACILIK|GIDA)(\s|$|\.)/i;
export function kisaFirma(ad) {
  const s = String(ad || '').trim().replace(/\.(?=[^\s.])/g, '. ');
  const m = s.match(UNVAN);
  const kisa = m && m.index > 2 ? s.slice(0, m.index).trim() : s;
  return kisa.length > 34 ? `${kisa.slice(0, 32)}…` : kisa;
}
