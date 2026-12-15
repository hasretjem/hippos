// Siteden gelen siparişin mutfak/paket fişi gövdesi:
// içecek uyarısı → genel sipariş notu (kutu) → müşterinin girdiği sırayla bloklar
// (her sandviç / kendi tabağın ayrı kutu, notu kutunun üstünde; yemekler tek kutuda, ürün notu ürünün altında)
// → içecekler → sonradan kasada eklenenler.
const TLf = (n) => `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0)} ₺`;
const notMetni = (ad) => String(ad || '').replace(/^Not:\s*/, '');
const icecekMi = (i) => !i.note && i.kategori === 'İÇECEKLER';

function Satir({ item }) {
  return (
    <div className="print-row">
      <span>
        {item.bicakGerekli && <span className="print-bicak-mark">🔪</span>}
        {item.ekmekGerekli && <span className="print-ekmek-mark">🥖</span>}
        {item.ad}
      </span>
      <span>{TLf(item.fiyat)}</span>
    </div>
  );
}
const NotSatiri = ({ item }) => <div className="wfis-urun-not">"{notMetni(item.ad)}"</div>;

export function webFisMi(items) {
  return (items || []).some((i) => i.web);
}

export default function WebFis({ items, genelNot }) {
  const bloklar = [];
  const icecekler = [];
  const digerleri = [];
  const gruplar = new Map(); // s → bu web kalemine ait kasa kalemleri
  (items || []).forEach((i) => {
    if (!i.web) { digerleri.push(i); return; }
    const k = `${i.web.s}`;
    if (!gruplar.has(k)) gruplar.set(k, []);
    gruplar.get(k).push(i);
  });
  // Bloklar web kalemlerinin sırasıyla; ardışık yemekler tek "Yemekler" kutusunda
  [...gruplar.values()].sort((a, b) => a[0].web.s - b[0].web.s).forEach((g) => {
    const t = g[0].web.t;
    if (t === 'urun') {
      if (g.some(icecekMi)) { icecekler.push(...g); return; }
      const son = bloklar[bloklar.length - 1];
      if (son && son.tur === 'yemek') son.items.push(...g);
      else bloklar.push({ tur: 'yemek', items: [...g] });
      return;
    }
    // Sandviç / kendi sandviçin / kendi tabağın: her adet ayrı kutu
    const adetler = new Map();
    g.forEach((i) => { const n = i.web.n || 0; if (!adetler.has(n)) adetler.set(n, []); adetler.get(n).push(i); });
    adetler.forEach((liste) => bloklar.push({ tur: 'kutu', baslik: liste[0].web.b, items: liste }));
  });
  const icecekAdet = icecekler.filter((i) => !i.note).length;
  const icecekAdlari = [...icecekler.filter((i) => !i.note).reduce((m, i) => m.set(i.satisAdi || i.ad, (m.get(i.satisAdi || i.ad) || 0) + 1), new Map())]
    .map(([ad, n]) => `${n} ${ad}`).join(', ');

  return (
    <div className="print-items wfis">
      {icecekAdet > 0 && <div className="wfis-icecek">🥤 SİPARİŞTE İÇECEK VAR ({icecekAdlari})</div>}
      {genelNot && (
        <div className="wfis-genel-not"><small>SİPARİŞ NOTU</small>"{genelNot}"</div>
      )}
      {bloklar.map((b, bi) => {
        if (b.tur === 'yemek') {
          return (
            <div className="wfis-kutu" key={bi}>
              <div className="wfis-baslik"><span>Yemekler</span></div>
              {b.items.map((i) => (i.note ? <NotSatiri key={i.id} item={i} /> : <Satir key={i.id} item={i} />))}
            </div>
          );
        }
        // Kutunun notu ("Not: …") en üstte; diğer notlar (seçimler, ekmek) yerinde
        const kutuNotlari = b.items.filter((i) => i.note && /^Not:/.test(i.ad));
        const toplam = b.items.reduce((t, i) => t + (i.note ? 0 : Number(i.fiyat) || 0), 0);
        return (
          <div className="wfis-kutu" key={bi}>
            <div className="wfis-baslik"><span>{b.baslik}</span><span>{TLf(toplam)}</span></div>
            {kutuNotlari.map((i) => <div className="wfis-kutu-not" key={i.id}><small>NOT</small>"{notMetni(i.ad)}"</div>)}
            {b.items.filter((i) => !kutuNotlari.includes(i)).map((i) => (i.note ? <NotSatiri key={i.id} item={i} /> : <Satir key={i.id} item={i} />))}
          </div>
        );
      })}
      {icecekler.length > 0 && (
        <div className="wfis-kutu">
          <div className="wfis-baslik"><span>İçecekler</span></div>
          {icecekler.map((i) => (i.note ? <NotSatiri key={i.id} item={i} /> : <Satir key={i.id} item={i} />))}
        </div>
      )}
      {digerleri.length > 0 && (
        <div className="wfis-kutu">
          <div className="wfis-baslik"><span>Kasada eklenen</span></div>
          {digerleri.map((i) => (i.note ? <NotSatiri key={i.id} item={i} /> : <Satir key={i.id} item={i} />))}
        </div>
      )}
    </div>
  );
}
