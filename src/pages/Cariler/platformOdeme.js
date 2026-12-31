// Platform (Yemeksepeti / Trendyol Go / Migros Yemek) ödemesi eşleştirme — saf fonksiyonlar, ekrandan bağımsız.
// Platform ödemeleri en eski siparişten başlayarak yapılır: yatan tutarı veren en kısa sipariş dizisi aranır.

export const kurus2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const ESIK = 0.015; // kuruş yuvarlama toleransı

// "1.153,15" / "1153,15" / "1153.15" → 1153.15
export function tutarOku(metin) {
  let s = String(metin ?? '').trim().replace(/[₺\s]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? kurus2(n) : 0;
}

// hareketler: o carinin faturalanmamış hareketleri. Dönüş: { siraliIdler, secili:Set, toplam, fark, tam }
// fark = yatan − seçilen siparişlerin toplamı (+ fazla yattı, − eksik yattı)
export function eslestir(hareketler, yatan) {
  const sirali = [...(hareketler || [])].sort((a, b) => a.ts - b.ts || a.id - b.id);
  const siraliIdler = sirali.map((h) => h.id);
  if (!(yatan > 0) || sirali.length === 0) return { siraliIdler, secili: new Set(), toplam: 0, fark: kurus2(yatan), tam: false };
  let toplam = 0;
  let enIyi = { n: 0, toplam: 0, fark: Infinity };
  for (let i = 0; i < sirali.length; i += 1) {
    toplam = kurus2(toplam + Number(sirali[i].toplam));
    const fark = Math.abs(toplam - yatan);
    if (fark < ESIK) {
      return { siraliIdler, secili: new Set(siraliIdler.slice(0, i + 1)), toplam, fark: 0, tam: true };
    }
    if (fark < enIyi.fark) enIyi = { n: i + 1, toplam, fark };
    if (toplam > yatan + ESIK) break; // daha fazla sipariş eklemek farkı büyütür
  }
  return { siraliIdler, secili: new Set(siraliIdler.slice(0, enIyi.n)), toplam: enIyi.toplam, fark: kurus2(yatan - enIyi.toplam), tam: false };
}

export function seciliToplam(hareketler, secili) {
  return kurus2((hareketler || []).filter((h) => secili.has(h.id)).reduce((t, h) => t + Number(h.toplam), 0));
}

// Bekleyen (faturalanmamış) siparişlerin özeti
export function bekleyenOzet(hareketler) {
  const liste = hareketler || [];
  if (liste.length === 0) return null;
  const enEski = Math.min(...liste.map((h) => h.ts));
  return { adet: liste.length, toplam: kurus2(liste.reduce((t, h) => t + Number(h.toplam), 0)), enEski };
}

export const gunStr = (ts) => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });

// Faturanın "fatura no" alanına yazılan açıklama: ödeme ID'si ve (varsa) fark
export function odemeNotu(odemeId, fark, aciklama) {
  const parca = [];
  if ((odemeId || '').trim()) parca.push(`Ödeme ${odemeId.trim()}`);
  if (Math.abs(fark) >= ESIK) {
    const f = `${fark > 0 ? '+' : '−'}${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(fark))} ₺`;
    parca.push(`fark ${f}${(aciklama || '').trim() ? ` (${aciklama.trim()})` : ''}`);
  }
  return parca.join(' · ');
}

// ---- Platform dönemleri ----
// Aynı kural veritabanındaki platform_donem() fonksiyonunda da var (otomatik fatura saat başı orada kesilir).
// 'ys'  (Yemeksepeti): ayın 1–7, 8–14, 15–21, 22–28 ve 29–ay sonu; ödeme dönemden sonraki ilk Perşembe.
// 'haftalik' (Trendyol Go vb.): Pazartesi–Pazar; ödeme ertesi Pazartesi.
const gunEkle = (s, n) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export function bugunStr(simdi = Date.now()) {
  return gunStr(simdi);
}
export function donemTipi(pl) {
  if (!pl) return 'ys';
  return pl.donem || (pl.anahtar === 'yemeksepeti' ? 'ys' : 'haftalik');
}
export function donemAraligi(ts, tip = 'ys') {
  const g = gunStr(ts);
  const [y, m, gun] = g.split('-').map(Number);
  const iki = (n) => String(n).padStart(2, '0');
  if (tip === 'haftalik') {
    const d = new Date(`${g}T00:00:00Z`);
    const haftaGun = (d.getUTCDay() + 6) % 7; // Pazartesi = 0
    const bas = gunEkle(g, -haftaGun);
    return { bas, bit: gunEkle(bas, 6) };
  }
  const aySon = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const basGun = gun <= 7 ? 1 : gun <= 14 ? 8 : gun <= 21 ? 15 : gun <= 28 ? 22 : 29;
  const bitGun = basGun === 29 ? aySon : basGun + 6;
  return { bas: `${y}-${iki(m)}-${iki(basGun)}`, bit: `${y}-${iki(m)}-${iki(bitGun)}` };
}
// Tahmini ödeme günü: 'ys' → dönem bitişinden sonraki ilk Perşembe, 'haftalik' → ertesi gün (Pazartesi)
export function tahminiOdeme(bit, tip = 'ys') {
  if (!bit) return null;
  if (tip === 'haftalik') return gunEkle(bit, 1);
  const d = new Date(`${bit}T00:00:00Z`);
  const fark = ((4 - d.getUTCDay() + 7) % 7) || 7; // 4 = Perşembe
  return gunEkle(bit, fark);
}

// Bitmiş dönemlere göre gruplar: [{ bas, bit, hareketler, toplam }] — bugün içinde olan dönem dahil edilmez.
export function bitmisDonemler(hareketler, simdi = Date.now(), tip = 'ys') {
  const bugun = bugunStr(simdi);
  const m = new Map();
  (hareketler || []).forEach((h) => {
    const { bas, bit } = donemAraligi(h.ts, tip);
    if (bit >= bugun) return;
    const k = `${bas}|${bit}`;
    if (!m.has(k)) m.set(k, { bas, bit, hareketler: [] });
    m.get(k).hareketler.push(h);
  });
  return [...m.values()]
    .map((x) => ({ ...x, hareketler: x.hareketler.sort((a, b) => a.ts - b.ts), toplam: kurus2(x.hareketler.reduce((t, h) => t + Number(h.toplam), 0)) }))
    .sort((a, b) => (a.bas < b.bas ? -1 : 1));
}

// Dönem faturasının sabit kimliği: aynı dönem iki kasada aynı anda faturalanamaz (ikinci kayıt reddedilir).
export function donemFaturaId(cariId, bas, bit) {
  const k = (s) => s.replace(/-/g, '').slice(2);
  return Number(`7${String(cariId).slice(-3)}${k(bas)}${k(bit)}`);
}

// Yatan tutarla eşleşen ya da en yakın açık fatura
export function faturaEslestir(faturalar, yatan) {
  const acik = (faturalar || []).map((f) => ({ f, kalan: kurus2(Math.max(0, f.tutar - (f.tahsilatTutar || 0))) })).filter((x) => x.kalan > 0);
  if (!(yatan > 0) || acik.length === 0) return null;
  const tam = acik.filter((x) => Math.abs(x.kalan - yatan) < ESIK).sort((a, b) => a.f.eklenmeTs - b.f.eklenmeTs)[0];
  if (tam) return { ...tam, tam: true, fark: 0 };
  const yakin = [...acik].sort((a, b) => Math.abs(a.kalan - yatan) - Math.abs(b.kalan - yatan))[0];
  return { ...yakin, tam: false, fark: kurus2(yatan - yakin.kalan) };
}

// ---- Platforma borç ----
// Bugün ödenmesi beklenen borç: platform son siparişlerin komisyonunu 1-2 gün sonra faturaladığı için
// dün ve bugünün siparişleri hariç tutulur. bakiye eksi = platforma borçluyuz. Dönüş: ödenecek tutar (0 = yok).
export function odenecekBorc(bakiye, hareketler, simdi = Date.now()) {
  if (!(bakiye < 0)) return 0;
  const dun = gunEkle(gunStr(simdi), -1);
  const sonIki = (hareketler || []).filter((h) => gunStr(h.ts) >= dun).reduce((t, h) => t + Number(h.toplam), 0);
  return Math.max(0, kurus2(Math.min(-(bakiye - sonIki), -bakiye)));
}
