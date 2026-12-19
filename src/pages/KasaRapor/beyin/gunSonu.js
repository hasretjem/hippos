// Akıllı gün sonu tahmini.
// Girdi: bugünkü ciro (şu ana kadar) ve son aynı günlerin (ör. son 8 Cumartesi) [gün, bu saate kadarki ciro, gün toplamı].
// 1) Normal olmayan günler (bayram, yarım gün: toplamı medyanın %40'ından az) atılır.
// 2) "Bu saate kadar günün yüzde kaçı yapılmış" oranlarının ortancası (medyan) alınır → hız tahmini = bugünkü ciro / oran.
// 3) Sabah erken saatlerde hız tahmini güvenilmez; o yüzden normal bir günün ortanca cirosuyla harmanlanır.
//    Günün yarısı geçince (oran ≥ %50) tamamen hıza güvenilir.
// Aralık: her geçmiş günün kendi oranıyla yapılan tahminlerin en düşük ve en yükseği (uçlar atılarak).

const medyan = (l) => {
  if (!l.length) return null;
  const s = [...l].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function gunSonuTahmin(bugunCiro, gunler, enFazla = 8) {
  const hepsi = (gunler || []).map(([g, simdiye, toplam]) => ({ g, simdiye: Number(simdiye) || 0, toplam: Number(toplam) || 0 })).filter((x) => x.toplam > 0);
  const tm = medyan(hepsi.map((x) => x.toplam));
  const normal = hepsi.filter((x) => x.toplam >= tm * 0.4).slice(0, enFazla);
  if (normal.length < 2) return null;
  const toplamMedyan = medyan(normal.map((x) => x.toplam));
  const oranlar = normal.map((x) => x.simdiye / x.toplam);
  const oran = medyan(oranlar);
  const harmanla = (o) => {
    if (o >= 0.985) return Math.max(bugunCiro, bugunCiro); // gün bitmiş sayılır
    const hiz = o > 0.03 ? bugunCiro / o : toplamMedyan;
    const w = Math.max(0, Math.min(1, o / 0.5));
    return Math.max(bugunCiro, w * hiz + (1 - w) * toplamMedyan);
  };
  const tahmin = harmanla(oran);
  // Aralık: geçmiş günlerdeki tipik sapma kadar (sabah ±%15 civarı, öğleden sonra daralır)
  const pay = oran >= 0.985 ? 0 : 0.03 + 0.16 * (1 - Math.min(1, oran));
  return {
    tahmin,
    alt: Math.max(bugunCiro, tahmin * (1 - pay)),
    ust: tahmin * (1 + pay),
    gunSayisi: normal.length,
    yapilanOran: oran, // normalde bu saate kadar günün yüzde kaçı yapılıyor
    bitti: oran >= 0.985,
  };
}

// Eski yöntem (karşılaştırma için): sadece geçen haftanın aynı günü
export function eskiTahmin(bugunCiro, gecenSimdiye, gecenToplam) {
  return gecenSimdiye > 0 ? (bugunCiro / gecenSimdiye) * gecenToplam : null;
}
