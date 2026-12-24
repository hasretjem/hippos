// Siteden gelen siparişin mutfak/paket fişi gövdesi:
// içecek uyarısı → genel sipariş notu (kutu) → tezgah sırasıyla bölümler (gruplu siparişte önce kişi, içinde bölümler)
// (her sandviç / kendi tabağın ayrı kutu, notu kutunun üstünde; ürün notu ürünün altında)
// → sonradan kasada eklenenler. Kağıt pahalı: fiş kısa kalsın, uzun adlar tek satıra küçülür.
import { Fragment } from 'react';
import '@fontsource/archivo-black/400.css';
import { TEK_KISILIK, kisiSirala } from './webMenu';
import { FIS_GENISLIK, FisSatir, KUTU_GENISLIK, ISARET_GENISLIK, Isaretler, isaretSutunu, tekSatir } from '../components/FisSatir';
import { ayniMalzemeleriBirlestir, fisAdiDuzelt } from '../utils/fisAd';
import { porsiyonYaz } from './porsiyon';

const TLf = (n) => `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0)} ₺`;
const notMetni = (ad) => String(ad || '').replace(/^Not:\s*/, '');
const icecekMi = (i) => !i.note && i.kategori === 'İÇECEKLER';

const Satir = ({ item, en, sutun }) => <FisSatir item={item} ad={`${item.fisAdet > 1 ? `${item.fisAdet}× ` : ''}${fisAdiDuzelt(item.fisAdi || item.ad)}`} ek={item.prs ? `(${porsiyonYaz(item.prs, item.fisAdet > 1)})` : ''} tutar={TLf(item.fiyat)} en={en} sutun={sutun} />;
const NotSatiri = ({ item }) => <div className="wfis-urun-not">"{notMetni(item.ad)}"</div>;

// Kendi salatan kutusu: "Ekstra:" notu altındaki fiyatlı satırları tekrar ettiği için basılmaz; "Sos:" notunda
// fiyatlı satırı olan soslar yazılmaz; aynı ürün art arda geldiyse tek satırda "2× Yumurta" olur.
function salataSatirlari(items) {
  const urunAdlari = new Set(items.filter((i) => !i.note).map((i) => i.fisAdi || i.ad));
  const out = [];
  items.forEach((i) => {
    if (i.note && /^Ekstra:/.test(i.ad)) return;
    if (i.note && /^Sos:/.test(i.ad)) {
      const kalan = i.ad.replace(/^Sos:\s*/, '').split(',').map((x) => x.trim()).filter((x) => x && !urunAdlari.has(x));
      if (kalan.length) out.push({ ...i, ad: `Sos: ${kalan.join(', ')}` });
      return;
    }
    const son = out[out.length - 1];
    if (!i.note && son && !son.note && (son.fisAdi || son.ad) === (i.fisAdi || i.ad) && son.pid === i.pid) {
      son.fisAdet = (son.fisAdet || 1) + 1;
      son.fiyat = (Number(son.fiyat) || 0) + (Number(i.fiyat) || 0);
      return;
    }
    out.push({ ...i });
  });
  return out;
}

// Sandviç kutusu: ekmek → sürmeliler (bıçak gerektirenler; ekmeğe önce onlar sürülür) → diğer malzemeler → notlar
function sandvicSirasi(items) {
  const sira = (i) => {
    if (i.note) return /^Ekmek:/.test(i.ad) ? 0 : 3;
    if (i.ekmekGerekli || /ekmek/i.test(i.ad)) return 0;
    return i.bicakGerekli ? 1 : 2;
  };
  return [...items].sort((a, b) => sira(a) - sira(b));
}

export function webFisMi(items) {
  return (items || []).some((i) => i.web);
}

// Fiş dükkanda elden ele geçer: (menemen/omlet varsa mutfak) → sıcak yemek barı → salata barı → sandviç & kahvaltı barı → paketçi (içecek).
// Bölümler bu sırayla basılır; her tezgah kendi başlığına bakar.
const TEZGAHLAR = [
  { id: 'mutfak', ad: 'MUTFAK', emoji: '👨‍🍳' }, // menemen, sahanda, omlet: pişmesi zaman alır, en üstte
  { id: 'yemek', ad: 'SICAK YEMEK', emoji: '🍲' },
  { id: 'salata', ad: 'SALATA', emoji: '🥗' },
  { id: 'sandvic', ad: 'SANDVİÇ', emoji: '🥪' },
  { id: 'kahvalti', ad: 'KAHVALTI', emoji: '🍳' },
  { id: 'icecek', ad: 'İÇECEK', emoji: '🥤' },
  { id: 'diger', ad: 'DİĞER', emoji: '' },
];
// Fiş ekranda görünmediği için tarayıcı başlık yazı tipini kendiliğinden indirmez: önceden yüklenir
if (typeof document !== 'undefined' && document.fonts?.load) document.fonts.load('400 14px "Archivo Black"', 'MUTFAK SICAK YEMEK SANDVİÇ SİPARİŞTE İÇECEK VAR!').catch(() => { /* yoksa kalın standart yazı */ });
// Sitedeki kategori → tezgah: sitede Sıcak Yemekler'de olan her şey (çoban, patates salatası, cacık dahil) yemek tezgahından çıkar
const SITE_TEZGAH = { sicak: 'yemek', salata: 'salata', sandvic: 'sandvic', kahvalti: 'kahvalti', sahanda: 'mutfak', icecek: 'icecek' };
const TIP_TEZGAH = { sandvic: 'sandvic', byo: 'sandvic', tabak: 'kahvalti', salata: 'salata' };

export function tezgahOf(kalemler) {
  const tip = TIP_TEZGAH[kalemler[0]?.web?.t];
  if (tip) return tip;
  const site = SITE_TEZGAH[kalemler[0]?.web?.c];
  if (site) return site;
  const u = kalemler.find((i) => !i.note);
  if (!u) return 'diger'; // sadece not: menüde bulunamayan ürün
  const kat = String(u.kategori || '');
  if (kat === 'İÇECEKLER') return 'icecek';
  if (kat === 'SICAK YUMURTA') return 'mutfak';
  if (kat === 'KAHVALTI') return 'kahvalti';
  if (/SANDV/.test(kat)) return 'sandvic';
  if (kat === 'SALATALAR') return 'salata';
  if (kat === 'YEMEKLER') return 'yemek';
  return 'diger';
}

// Salataya eklenen günün yemeği (köfte, şinitzel…): salata kutusunda fiyatıyla durur, ama fiş önce yemek tezgahına
// gittiği için orada da fiyatsız "1× Ev Köftesi → salataya" satırı çıkar. Ad kasadaki addır ("Az …" görünsün).
const salatayaMetni = (ad, n) => `${n}× ${fisAdiDuzelt(ad)} → salataya`;

// Bir kişinin (ya da gruplanmamış siparişin tamamının) bölümleri
function Govde({ items }) {
  const gruplar = new Map(); // s → bu web kalemine ait kasa kalemleri
  items.forEach((i) => {
    if (!gruplar.has(i.web.s)) gruplar.set(i.web.s, []);
    gruplar.get(i.web.s).push(i);
  });
  // Bölüm içinde müşterinin sırası korunur; ardışık düz ürünler tek listede, sandviç/tabak/salata her adet ayrı kutuda
  const bolumler = new Map();
  const salataya = new Map(); // yemek adı → adet
  [...gruplar.values()].sort((a, b) => a[0].web.s - b[0].web.s).forEach((g) => {
    const tz = tezgahOf(g);
    if (!bolumler.has(tz)) bolumler.set(tz, []);
    if (tz === 'salata') g.forEach((i) => { if (!i.note && i.kategori === 'YEMEKLER') salataya.set(i.ad, (salataya.get(i.ad) || 0) + 1); });
    const bloklar = bolumler.get(tz);
    const t = g[0].web.t;
    if (t === 'urun') {
      const son = bloklar[bloklar.length - 1];
      if (son && son.tur === 'liste') son.items.push(...g);
      else bloklar.push({ tur: 'liste', items: [...g] });
      return;
    }
    const adetler = new Map();
    g.forEach((i) => { const n = i.web.n || 0; if (!adetler.has(n)) adetler.set(n, []); adetler.get(n).push(i); });
    adetler.forEach((liste) => bloklar.push({ tur: 'kutu', baslik: liste[0].web.b, items: liste, salata: t === 'salata', sandvic: t === 'byo' || t === 'sandvic' }));
  });

  if (salataya.size) {
    if (!bolumler.has('yemek')) bolumler.set('yemek', []);
    bolumler.get('yemek').push({ tur: 'salataya', satirlar: [...salataya].map(([ad, n]) => salatayaMetni(ad, n)) });
  }

  return TEZGAHLAR.filter((tz) => bolumler.has(tz.id)).map((tz) => (
    <div className="wfis-bolum" key={tz.id}>
      <div className="wfis-tezgah">{tz.emoji && <span className="wfis-emoji"><i>{tz.emoji}</i></span>}<b>{tz.ad}</b></div>
      {bolumler.get(tz.id).map((b, bi) => {
        if (b.tur === 'salataya') return b.satirlar.map((m) => <div className="print-row wfis-salataya" key={m}><span className="print-ad"><Isaretler item={{}} sutun={1} /><span style={tekSatir(m, FIS_GENISLIK - ISARET_GENISLIK, { kalin: 800 }) || undefined}>{m}</span></span></div>);
        if (b.tur === 'liste') {
          const satirlar = b.items;
          return (
            <div className="wfis-liste" key={bi}>
              {satirlar.map((i) => (i.note ? <NotSatiri key={i.id} item={i} /> : <Satir key={i.id} item={i} sutun={isaretSutunu(satirlar)} />))}
            </div>
          );
        }
        // Kutunun notu ("Not: …") en üstte; diğer notlar (seçimler, ekmek) yerinde
        const kutuNotlari = b.items.filter((i) => i.note && /^Not:/.test(i.ad));
        const kalan = b.items.filter((i) => !kutuNotlari.includes(i));
        const satirlar = b.salata ? salataSatirlari(kalan) : b.sandvic ? ayniMalzemeleriBirlestir(sandvicSirasi(kalan)) : kalan;
        const toplam = TLf(b.items.reduce((t, i) => t + (i.note ? 0 : Number(i.fiyat) || 0), 0));
        return (
          <div className="wfis-kutu" key={bi}>
            <div className="wfis-baslik"><span>{String(b.baslik || '').replace(/ Kase\)/, ')')}</span><span>{toplam}</span></div>
            {kutuNotlari.map((i) => <div className="wfis-kutu-not" key={i.id}><small>NOT</small>"{notMetni(i.ad)}"</div>)}
            {satirlar.map((i) => (i.note ? <NotSatiri key={i.id} item={i} /> : <Satir key={i.id} item={i} en={KUTU_GENISLIK} sutun={isaretSutunu(satirlar)} />))}
          </div>
        );
      })}
    </div>
  ));
}

export default function WebFis({ items, genelNot }) {
  const digerleri = (items || []).filter((i) => !i.web);
  const tutar = (l) => l.reduce((t, i) => t + (i.note ? 0 : Number(i.fiyat) || 0), 0);
  const kisiler = new Map(); // müşterinin gruplaması: kişi → kalemler ('' = gruplanmamış)
  (items || []).filter((i) => i.web).forEach((i) => {
    const k = i.web.k || '';
    if (!kisiler.has(k)) kisiler.set(k, []);
    kisiler.get(k).push(i);
  });
  const gruplu = [...kisiler.keys()].some((k) => k && k !== TEK_KISILIK);
  const icecekler = (items || []).filter((i) => i.web?.t === 'urun' && icecekMi(i));
  const icecekAdet = icecekler.length;
  const icecekAdlari = [...icecekler.reduce((m, i) => m.set(i.satisAdi || i.ad, (m.get(i.satisAdi || i.ad) || 0) + 1), new Map())]
    .map(([ad, n]) => `${n} ${fisAdiDuzelt(ad)}`).join(', ');

  return (
    <div className="print-items wfis">
      {icecekAdet > 0 && (
        <div className="wfis-icecek">
          <span className="wfis-icecek-emoji">📢</span>
          <span className="wfis-icecek-yazi"><b>SİPARİŞTE İÇECEK VAR!</b><span>({icecekAdlari})</span></span>
        </div>
      )}
      {genelNot && (
        <div className="wfis-genel-not"><small>SİPARİŞ NOTU</small>"{genelNot}"</div>
      )}
      {kisiSirala(kisiler.keys()).map((k) => (
        <Fragment key={k}>
          {k && k !== TEK_KISILIK && <div className="wfis-kisi"><span>{k.toLocaleUpperCase('tr-TR')}</span><span>{TLf(tutar(kisiler.get(k)))}</span></div>}
          <Govde items={kisiler.get(k)} />
        </Fragment>
      ))}
      {digerleri.length > 0 && (
        <div className="wfis-kutu">
          <div className="wfis-baslik"><span>Kasada eklenen</span>{gruplu && <span>{TLf(tutar(digerleri))}</span>}</div>
          {digerleri.map((i) => (i.note ? <NotSatiri key={i.id} item={i} /> : <Satir key={i.id} item={i} en={KUTU_GENISLIK} sutun={isaretSutunu(digerleri)} />))}
        </div>
      )}
    </div>
  );
}
