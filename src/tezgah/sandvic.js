// Kendi Sandviçini Yap dizimi: Perpa Sandviç sitesindeki src/sandvic.js ile aynı kurallar.
// Görseller: public/tezgah-gorsel/kat (sitenin public/sandvic/kat klasörünün kopyası).
import { KAT_OLCU, ORTU } from './katOlcu';

// Malzeme adı → kat görseli, dizim sırası (alttan üste) ve sıkı dizimde görünen kalınlık.
// Sıra önemli: ilk eşleşen kazanır (eski kaşar kaşardan, zeytin ezmesi zeytinden, sosis/patates sosisten önce).
const KATLAR = [
  [/krem\s*peynir/, 'krem-peynir', 10, 16],
  [/kahvalt[ıi]l[ıi]k|ac[ıi]l[ıi]\s*ezme/, 'kahvaltilik-ezme', 10, 16],
  [/amerikan/, 'amerikan-salatasi', 10, 18],
  [/zeytin\s*ezme/, 'zeytin-ezmesi', 10, 14],
  [/(^|\s)bal(\s|$)/, 'bal', 11, 14],
  [/[çc]ikolata|nutella|f[ıi]nd[ıi]k\s*krem/, 'cikolata', 11, 16],
  [/kaymak/, 'kaymak', 12, 22],
  [/eski\s*ka[şs]ar/, 'eski-kasar', 38, 30], // Esnaf İşi'ndeki gibi kavurmanın üstünde düz dilimler
  [/[çc]edd?ar|burger/, 'cedar', 21, 20],
  [/ka[şs]ar/, 'kasar', 20, 20],
  [/beyaz\s*peynir/, 'beyaz-peynir', 22, 26],
  [/kavurma/, 'kavurma', 30, 30],
  [/salam/, 'salam', 31, 30],
  [/dana.*jambon|jambon.*dana/, 'dana-jambon', 32, 30],
  [/tavuk.*jambon|jambon/, 'tavuk-jambon', 33, 30],
  [/sosis.*(patates|biber)/, 'sosis-patates-biber', 35, 34],
  [/sosis/, 'sosis', 34, 26],
  [/yumurta/, 'yumurta', 36, 30],
  [/patates/, 'patates', 40, 28],
  [/domates/, 'domates', 50, 26],
  [/salatal[ıi]k/, 'salatalik', 51, 24],
  [/biber/, 'tatli-biber', 52, 26], // tezgahtaki gibi 3-4 bütün sivri biber, boylamasına
  [/havu[çc]/, 'havuc', 53, 26],
  [/lahana/, 'kirmizi-lahana', 54, 26],
  [/[çc]ekirdekli/, 'cekirdekli-siyah-zeytin', 60, 30],
  [/siyah.*zeytin|zeytin.*siyah/, 'kesik-siyah-zeytin', 60, 18],
  [/ye[şs]il.*zeytin|zeytin.*ye[şs]il/, 'kesik-yesil-zeytin', 60, 18],
  [/zeytin/, 'karisik-zeytin', 60, 18],
  [/tur[şs]u/, 'tursu', 61, 22],
  [/k[ıi]v[ıi]rc[ıi]k|marul/, 'kivircik', 70, 34],
  [/roka/, 'roka', 71, 30],
  [/maydanoz/, 'maydanoz', 72, 28],
];
const kucult = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();

// Kat görseli olmayan malzeme null döner: sandviçte görünmez, sadece listede seçilir
export function malzemeKati(ad) {
  const a = kucult(ad);
  const k = KATLAR.find(([re]) => re.test(a));
  return k ? { gorsel: k[1], sira: k[2], kalinlik: k[3] } : null;
}

// Ekmek kartı (boy + tür) → kat görseli takımı
export function ekmekKati(kart) {
  if (!kart) return null;
  const kucuk = kart.boy !== 'buyuk';
  const kepek = kart.tur ? kart.tur === 'kepek' : /kepek|tah[ıi]l|domates/i.test(`${kart.kod} ${kart.ad} ${kart.kisa}`);
  const ad = kucuk ? (kepek ? 'kucuk-kepek' : 'kucuk-beyaz') : (kepek ? 'domatesli' : 'buyuk-beyaz');
  return { ad, kucuk };
}

export const SAHNE_G = 1000; // sahne genişliği (görsel pikseli); görseller ortalanır
const ALT_GORUNEN = 112;
const CARPAN = { acik: 2.1, siki: 1.3 };
const SUREN_SIRA = 20; // bundan küçük sıradakiler sürülür (ezme, krem peynir, bal...): ikinci kat çizilmez
// Alt ekmeğin iç yüzünü (binde) en çok bu kadar açık bırakan malzeme "örtücü" sayılır (domates, salam, kıvırcık, eski kaşar...)
const ORTUCU_SINIR = 13;

// Sarkan dilimler (kaşar, çedar): görselin üstünde ince bir dilim bandı, altında sarkan üçgen uçlar var.
// Bandın alt kenarı (px) altındaki kata (ya da alt ekmeğin kabuğuna) oturur, uçlar alttakinin üstüne sarkar.
const SARKAN = { kasar: 13, cedar: 13 }; // bant ince: ekmeğin içinde kalan düz gövde az görünsün (Hasret, 21 Aralık)

const gorselYolu = (ad) => `/tezgah-gorsel/kat/${ad}.webp`;

// Katların yerini hesaplar. secim: [{ key, ad, adet }]. Dönen: { katlar: [{ key, src, x, alt, w, h, z }], yukseklik }
export function sandvicDiz(ekmek, secim, mod = 'acik') {
  if (!ekmek) return { katlar: [], yukseklik: 0 };
  const on = ekmek.kucuk ? 'k' : 'b';
  const altAd = `ekmek-${ekmek.ad}-alt`;
  // Sarkan dilimler (kaşar, çedar) kabuğa oturur, alttan iç yüz zaten çizilmez: örtücü sayılır, yerinde kalır
  const ortu = (gorsel) => (SARKAN[gorsel] ? [0, 0] : ORTU[`${ekmek.ad}|${gorsel}`] || [0, 999]);
  const ustAd = `ekmek-${ekmek.ad}-ust`;
  const malz = [];
  secim.forEach((s) => {
    const k = malzemeKati(s.ad);
    if (!k || !KAT_OLCU[`${on}-${k.gorsel}`]) return;
    const tekrar = k.sira < SUREN_SIRA ? 1 : Math.min(2, s.adet || 1);
    for (let i = 0; i < tekrar; i += 1) malz.push({ key: i ? `${s.key}#${i}` : s.key, ad: `${on}-${k.gorsel}`, gorsel: k.gorsel, sira: k.sira + i * 0.01, kalinlik: k.kalinlik });
  });
  malz.sort((a, b) => a.sira - b.sira);
  // Alt ekmeğin kesik iç yüzü görünmesin: en alttaki malzeme ekmeği tam örtmüyorsa (kaşar üçgenleri, beyaz peynir kalıpları,
  // zeytin halkaları...) seçilenlerden tam örten ilki en alta iner (adet 2 ise iki katı birlikte)
  // Sürülenler (krem peynir, ezme, bal...) hep ekmeğin üstüne sürülür: en altta kalır, yerinden oynamaz
  const altSuren = malz.length && malz[0].sira < SUREN_SIRA;
  if (malz.length && !altSuren && ortu(malz[0].gorsel)[1] > ORTUCU_SINIR) {
    const ilk = malz.find((m) => ortu(m.gorsel)[1] <= ORTUCU_SINIR);
    if (ilk) {
      const inen = malz.filter((m) => m.gorsel === ilk.gorsel);
      malz.splice(0, malz.length, ...inen, ...malz.filter((m) => m.gorsel !== ilk.gorsel));
    }
  }
  // Malzeme varsa alt ekmeğin iç yüzü silinmiş (yalnız kabuk) hali çizilir: arada boşluk kalsa da iç yüz görünmez
  const altCizim = malz.length && KAT_OLCU[`${altAd}-kabuk`] ? `${altAd}-kabuk` : altAd;
  const liste = [{ key: 'ekmek-alt', ad: altCizim, kalinlik: ALT_GORUNEN }, ...malz];
  const c = CARPAN[mod] || CARPAN.acik;
  const taban = 0; // y değerleri negatif (yukarı doğru); sonda kaydırılır
  const katlar = [];
  let onceki = null;
  liste.forEach((x, i) => {
    const o = KAT_OLCU[x.ad];
    let top;
    const bant = SARKAN[x.gorsel];
    if (bant && i > 0) {
      // bandın altı: ilk katta kabuğun üst kenarı, sonrakilerde alttaki katın yüzeyi
      const cizgi = i === 1
        ? onceki.top + (KAT_OLCU[altAd].ic || onceki.h / 2) + 3
        : onceki.top + onceki.h - Math.min(Math.floor(liste[i - 1].kalinlik * c), Math.floor(onceki.h * 0.85)) + 4;
      top = cizgi - bant;
      katlar.push({ key: x.key, src: gorselYolu(x.ad), x: (SAHNE_G - o.w) / 2, y: top, w: o.w, h: o.h, z: i + 1, ilk: i === 1 });
      onceki = { top, h: bant + 6 }; // üstteki kat banda gömülerek oturur: bant ince bir çizgi kalır, arada zemin görünmez
      return;
    }
    if (i === 0) top = taban - o.h;
    else if (i === 1) top = onceki.top + (KAT_OLCU[altAd].ic || o.h / 2) - 6 - o.h + ortu(x.gorsel)[0]; // ilk kat kabuğa otursun, iç yüzün yerini örtsün
    else {
      // gövde: görselin alttaki akmalar hariç kısmı (sürülenlerde akma alttakinin üstüne sarkar)
      const gv = o.g || o.h;
      const g = Math.min(Math.floor(liste[i - 1].kalinlik * c), Math.floor(onceki.h * 0.85));
      top = onceki.top + onceki.h - g - gv + Math.floor(gv * 0.12);
    }
    katlar.push({ key: x.key, src: gorselYolu(x.ad), x: (SAHNE_G - o.w) / 2, y: top, w: o.w, h: o.h, z: i + 1, ilk: i === 1 });
    onceki = { top, h: o.g || o.h };
  });
  // En alttaki kat hâlâ ekmeği tam örtmüyorsa (yalnız zeytin, yumurta, salatalık seçilmişse) arada zemin görünmesin:
  // aynı katın bir kopyası biraz kaydırılmış olarak arkasına çizilir, boşlukları doldurur
  const ilkKat = katlar.find((k) => k.ilk);
  if (ilkKat && malz.length && !altSuren && ortu(malz[0].gorsel)[1] > ORTUCU_SINIR) {
    const kopya = { ...ilkKat, key: `${ilkKat.key}~arka`, ayna: true, y: ilkKat.y + 3, z: ilkKat.z - 0.5, ilk: false }; // aynalı: ekmeğin dışına taşmaz
    katlar.push(kopya);
  }
  const uo = KAT_OLCU[ustAd];
  const g = Math.min(Math.floor(liste[liste.length - 1].kalinlik * c), Math.floor(onceki.h * 0.85));
  const ustTop = onceki.top + onceki.h - g - uo.h + Math.floor(uo.h * 0.10);
  katlar.push({ key: 'ekmek-ust', src: gorselYolu(ustAd), x: (SAHNE_G - uo.w) / 2, y: ustTop, w: uo.w, h: uo.h, z: liste.length + 1 });
  // alt: katın alt kenarının sahne tabanına uzaklığı (alt ekmek hep 0'da durur, yeni kat gelince alttakiler kıpırdamaz)
  const enUst = Math.min(...katlar.map((k) => k.y));
  return { katlar: katlar.map((k) => ({ ...k, z: Math.round(k.z * 2), alt: -(k.y + k.h) })), yukseklik: -enUst };
}

// Sitede kat görseli olan bütün dosyalar (önceden yüklemek için)
export function ekmekGorselleri(ekmek) {
  return ekmek ? [`ekmek-${ekmek.ad}-alt`, `ekmek-${ekmek.ad}-ust`].map(gorselYolu) : [];
}
export function malzemeGorseli(ad, ekmek) {
  const k = malzemeKati(ad);
  return k && ekmek ? gorselYolu(`${ekmek.kucuk ? 'k' : 'b'}-${k.gorsel}`) : null;
}

// Tabletteki adımlar: malzeme hangi sekmede dursun
export function malzemeAdimi(ad) {
  const a = kucult(ad);
  if (/peynir|ka[şs]ar|[çc]edd?ar/.test(a)) return 'peynir';
  if (/salam|jambon|sosis|kavurma|yumurta|ton\s*bal|tavuk/.test(a)) return 'et';
  if (/domates|salatal[ıi]k|biber|havu[çc]|lahana|tur[şs]u|k[ıi]v[ıi]rc[ıi]k|marul|roka|maydanoz/.test(a)) return 'yesil';
  return 'ekstra';
}
export const diziSirasi = (ad) => malzemeKati(ad)?.sira ?? 90;
