// Adisyon kalemi numarası (sayı olmak zorunda: remove_order_item / update_order_item numeric bekliyor).
// Eskiden Date.now() + Math.random() kullanılıyordu; bu büyüklükte sayıda sadece ~4096 farklı küsurat kalıyor,
// aynı anda eklenen iki ürün aynı numarayı alabiliyordu. Burada her numara bir öncekinden kesin büyüktür.
let son = 0;
export function yeniKalemId() {
  let id = Date.now() + Math.random();
  if (id <= son) id = son + 1 / 1024;
  son = id;
  return id;
}

// sold_items satır numaraları: aynı satışta iki kalem aynı numarayı taşısa bile satırlar benzersiz olur
// (tek çakışma bütün listenin reddedilmesine yol açıyordu).
export function benzersizSatirIdleri(ts, kalemler) {
  const gorulen = new Set();
  return kalemler.map((k, n) => {
    let id = `${ts}-${k.id}`;
    if (gorulen.has(id)) id = `${id}-t${n}`;
    gorulen.add(id);
    return id;
  });
}
