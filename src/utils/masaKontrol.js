// Kasalar arası senkron kontrolünün hesap kısmı (ağ/ekran yok, kolay sınanır).

const damga = (r) => (r?.updated_at ? new Date(r.updated_at).getTime() : 0);
export const satirDamgasi = damga;

// Sunucudaki masa/paket listesi ekrandakinden farklı mı? Farklıysa canlı bildirim kaçmış demektir.
// satirlar: table_state (table_name, updated_at), paketler: sunucudaki paket adları
export function ekranEskiMi({ satirlar, paketler, damgalar, ekranPaketleri, ekranSiparisleri }) {
  const sunucu = new Set(satirlar.map((r) => r.table_name));
  if (satirlar.some((r) => damga(r) !== (damgalar[r.table_name] || 0))) return true;
  // Satırı silinmiş ama ekranda hâlâ ürünü duran masa/paket
  if (Object.keys(ekranSiparisleri).some((t) => !sunucu.has(t) && (ekranSiparisleri[t] || []).length > 0)) return true;
  const a = [...paketler].sort().join('|');
  const b = [...ekranPaketleri].sort().join('|');
  return a !== b;
}

// Ödenecek kalemlerden sunucudan geldiği bilinenler (bilinenIdler) sunucuda artık yoksa,
// o kalemler başka kasada kapatılmış/silinmiş demektir. Bu kasada yeni eklenenler sayılmaz.
export function kapanmisKalemler(odenecek, bilinenIdler, sunucuKalemleri) {
  const duran = new Set((sunucuKalemleri || []).map((i) => String(i.id)));
  return odenecek.filter((i) => i.id != null && bilinenIdler.has(String(i.id)) && !duran.has(String(i.id)));
}

// Bildirim listelerinin (paketçi, cari teslimat, boş var) özeti: kayıt eklenince, silinince ya da durumu değişince değişir.
export const bildirimImzasi = (listeler) => listeler
  .map((l) => (l || []).map((r) => `${r.id}:${r.durum || ''}`).sort().join(','))
  .join('|');
