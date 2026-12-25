// Ortak maliyet motoru: /api/recete?resource=maliyetSerisi cevabından "şu ürünün şu gündeki birim maliyeti".
// Kural: satışın maliyeti SATIŞ GÜNÜNDEKİ son fatura fiyatıyla hesaplanır (Reçeteler tek kaynak).
// Beyin, Ürün Satışları ve ileride maliyet gösteren her ekran bunu kullanır.

export const BAYRAK = { faturasiz: 1, tahmini: 2 };

// Ad karşılaştırması: Türkçe küçük harf, aksan/birleşik nokta temizliği (ör. "Pi̇ri̇nç" → "pirinc"), tek boşluk.
export function adNorm(s) {
  return String(s || '')
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// seri: [[gun, yerinde, paketEk, bayrak], ...] (gün artan). Verilen günde geçerli olan nokta.
function noktaBul(seri, gun) {
  let sec = null;
  for (const p of seri) {
    if (p[0] <= gun) sec = p;
    else break;
  }
  return sec || seri[0] || null;
}

// taze: reçete az önce değiştiyse tarayıcı önbelleğini atla
export async function maliyetSerisiGetir(taze = false) {
  const r = await fetch('/api/recete?resource=maliyetSerisi', taze ? { cache: 'reload' } : undefined);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Maliyetler yüklenemedi');
  return j;
}

export function maliyetMotoru(json) {
  const seriMap = new Map(); // adNorm → seri
  const urunMap = new Map(); // adNorm → ürün (Hippos menüsü)
  for (const u of (json && json.urunler) || []) {
    const k = adNorm(u.ad);
    if (!urunMap.has(k)) urunMap.set(k, u);
    if (u.seri && u.seri.length && !seriMap.has(k)) seriMap.set(k, u.seri);
  }
  for (const e of (json && json.eslesenler) || []) {
    const k = adNorm(e.ad);
    if (e.seri && e.seri.length && !seriMap.has(k)) seriMap.set(k, e.seri);
  }
  const idMap = new Map(((json && json.urunler) || []).map((u) => [Number(u.id), u]));

  // { birim, paketEk, bayrak } ya da null (maliyeti bilinmiyor)
  function birimAt(ad, gun) {
    const seri = seriMap.get(adNorm(ad));
    if (!seri) return null;
    const p = noktaBul(seri, gun || '9999-12-31');
    if (!p) return null;
    return { birim: Number(p[1]) || 0, paketEk: Number(p[2]) || 0, bayrak: Number(p[3]) || 0 };
  }
  const bugunkuBirim = (ad) => birimAt(ad, '9999-12-31');
  const urun = (ad) => urunMap.get(adNorm(ad)) || null;
  const anaUrun = (ad) => {
    const u = urun(ad);
    if (!u) return null;
    return u.az && u.anaId ? idMap.get(Number(u.anaId)) || u : u;
  };
  return { birimAt, bugunkuBirim, urun, anaUrun, urunler: (json && json.urunler) || [], var: (ad) => seriMap.has(adNorm(ad)) };
}

export function bayrakYazi(b) {
  const l = [];
  if (b & BAYRAK.faturasiz) l.push('faturasız fiyat');
  if (b & BAYRAK.tahmini) l.push('tahmini (o güne ait fatura yok)');
  return l.join(', ');
}
