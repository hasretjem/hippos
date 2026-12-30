// Ürün Satışları — saf hesaplar (ekrandan bağımsız, Node'da test edilebilir).
// Satır biçimi (sunucudan): [gun, ad, kategori, altKategori, kanal, adet, ciro(tahsil edilen), liste(Hippos fiyatıyla)]
// Maliyet: satış günündeki fatura fiyatı (maliyetMotoru.birimAt). Paket/site satışlarında paket malzemesi de eklenir.
import { adNorm } from '../maliyetMotoru';

export const KATEGORI_ADI = {
  KAHVALTI: 'Kahvaltı',
  'SOĞUK SANDVİÇ': 'Soğuk Sandviç',
  'SICAK SANDVİÇ': 'Sıcak Sandviç',
  'TATLI SANDVİÇ': 'Tatlı Sandviç',
  'SICAK YUMURTA': 'Yumurta',
  SALATALAR: 'Salatalar',
  YEMEKLER: 'Yemekler',
  'İÇECEKLER': 'İçecekler',
  'ONLINE SİPARİŞ': 'Site siparişleri',
};
export const katAdi = (k) => KATEGORI_ADI[k] || (k ? k.charAt(0) + k.slice(1).toLocaleLowerCase('tr') : 'Diğer');
export const KANAL_ADI = { salon: 'Dükkân', paket: 'Paket', online: 'Site' };

// ---------- bölümler ----------
// Rapordaki büyük bölümler ve içlerindeki süzgeçler. Kasadaki kategoriler değişmez, sadece burada toplanır.
export const BOLUMLER = [
  { id: 'kahvalti', ad: 'Kahvaltı', simge: '🍳', altlar: [['kahvaltilik', 'Kahvaltılık'], ['yumurta', 'Omlet ve menemen']] },
  { id: 'sandvic', ad: 'Sandviç', simge: '🥪', altlar: [['soguk', 'Soğuk'], ['sicak', 'Sıcak'], ['tatli', 'Tatlı'], ['site', 'Siteden']] },
  { id: 'salata', ad: 'Salatalar', simge: '🥗', altlar: [] },
  { id: 'yemek', ad: 'Sıcak Yemekler', simge: '🍲', altlar: [['sicak', 'Sıcak yemekler'], ['soguk', 'Zeytinyağlı ve soğuklar']] },
  { id: 'icecek', ad: 'İçecekler', simge: '🥤', altlar: [['soguk', 'Soğuk'], ['sicak', 'Sıcak']] },
  { id: 'diger', ad: 'Diğer', simge: '📦', altlar: [] },
];
// Yemek sıcak mı, zeytinyağlı/soğuk mu: önce Günün Menüsü bölümü, seçilmemişse adı.
// (Kasadaki "Yoğurt - Z.Yağlı" kategorisi kullanılmaz: köfte, şinitsel ve çorbalar da onun içinde kayıtlı.)
function yemekAlti(ad, ak, motor) {
  const u = motor ? motor.urun(ad) : null;
  const gm = u && u.gm;
  if (gm === 'zeytinyagli' || gm === 'tatli') return 'soguk';
  if (gm) return 'sicak';
  const n = adNorm(ad);
  if (/tatli|helva|yogurt|cacik|meze|salata|zeytinyagli|tarator|kisir|sarma|saksuka/.test(n)) return 'soguk';
  if (ak === 'Ana Yemekler' || /corba|pilav|sehriye|makarna|eriste|spagetti|kofte|tavuk|sinitsel|pirzola|mucver/.test(n)) return 'sicak';
  return 'soguk';
}
export function bolumBul(ad, k, ak, motor) {
  if (k === 'KAHVALTI') return ['kahvalti', 'kahvaltilik'];
  if (k === 'SICAK YUMURTA') return ['kahvalti', 'yumurta'];
  if (k === 'SOĞUK SANDVİÇ') return ['sandvic', 'soguk'];
  if (k === 'SICAK SANDVİÇ') return ['sandvic', 'sicak'];
  if (k === 'TATLI SANDVİÇ') return ['sandvic', 'tatli'];
  if (k === 'ONLINE SİPARİŞ') return ak === 'İçecekler' ? ['icecek', 'soguk'] : ['sandvic', 'site'];
  if (k === 'SALATALAR') return ['salata', null];
  if (k === 'YEMEKLER') return ['yemek', yemekAlti(ad, ak, motor)];
  if (k === 'İÇECEKLER') return ['icecek', /sıcak/i.test(ak || '') ? 'sicak' : 'soguk'];
  return ['diger', null];
}
// Süzgeç: (ad, k, ak) → bu bölümde mi? alt boşsa bölümün hepsi.
export function bolumSuzgeci(motor, bolum, alt) {
  const bellek = new Map();
  return (ad, k, ak) => {
    const key = `${ad}|${k}|${ak}`;
    let b = bellek.get(key);
    if (!b) bellek.set(key, (b = bolumBul(ad, k, ak, motor)));
    return b[0] === bolum && (!alt || b[1] === alt);
  };
}
// Sandviç bölümünde kalem değil sandviç sayılır: her ekmek ya da hazır sandviç = 1
export function sandvicMi(ad, k, ak) {
  if (k === 'SOĞUK SANDVİÇ') return /ekmek/i.test(ad) || /^Menü Sandviç/.test(ak || '');
  if (k === 'SICAK SANDVİÇ') return ak !== 'Sıcak Tabak';
  if (k === 'TATLI SANDVİÇ') return true;
  return k === 'ONLINE SİPARİŞ' && ak === 'Menüler';
}

// ---------- tarih ----------
export function gunEkle(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export const gunFarki = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);
export const bugunIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export const tarihKisa = (iso) => `${Number(iso.slice(8, 10))} ${AYLAR[Number(iso.slice(5, 7)) - 1]}`;
const GUN_ADI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export const gunAdi = (iso) => GUN_ADI[new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))).getUTCDay()];

// Hazır aralıklar ve kıyas dönemi
export function aralikHesapla(tur, bugun, ozel) {
  let bas = bugun;
  let bit = bugun;
  if (tur === 'dun') bas = bit = gunEkle(bugun, -1);
  else if (tur === 'hafta') {
    const g = new Date(Date.UTC(+bugun.slice(0, 4), +bugun.slice(5, 7) - 1, +bugun.slice(8, 10))).getUTCDay();
    bas = gunEkle(bugun, -((g + 6) % 7));
  } else if (tur === 'ay') bas = `${bugun.slice(0, 8)}01`;
  else if (tur === 'ozel' && ozel) {
    bas = ozel.bas;
    bit = ozel.bit;
  }
  if (bas > bit) [bas, bit] = [bit, bas];
  const uzunluk = gunFarki(bas, bit) + 1;
  let oBas;
  let oBit;
  let oEtiket;
  if (tur === 'ay') {
    const [y, m] = bas.split('-').map(Number);
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    const ayGun = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    oBas = `${py}-${String(pm).padStart(2, '0')}-01`;
    oBit = `${py}-${String(pm).padStart(2, '0')}-${String(Math.min(Number(bit.slice(8, 10)), ayGun)).padStart(2, '0')}`;
    oEtiket = 'geçen ayın aynı günlerine göre';
  } else if (uzunluk <= 7) {
    oBas = gunEkle(bas, -7);
    oBit = gunEkle(bit, -7);
    oEtiket = uzunluk === 1 ? `geçen ${gunAdi(bas)} gününe göre` : 'geçen haftanın aynı günlerine göre';
  } else {
    oBas = gunEkle(bas, -uzunluk);
    oBit = gunEkle(bas, -1);
    oEtiket = `önceki ${uzunluk} güne göre`;
  }
  return { bas, bit, uzunluk, oBas, oBit, oEtiket, bugunDahil: bit >= bugun };
}

// ---------- ürün ailesi ----------
// "Beyaz Peynir": kahvaltıdaki porsiyon + küçük/büyük sandviç içi + eski adlarla satılanlar tek satır.
// Hazır kahvaltı tabakları ayrı ürün olarak kalır. Az porsiyon, ana ürünün ailesine girer.
const ESANLAM = {
  biber: 'tatli biber',
  maydonoz: 'maydanoz',
  'patates kizartma': 'patates kizartmasi',
  'sosisli patat': 'sosisli patates',
  'acili ezme': 'kahvaltilik ezme',
  'taze kasar peyniri': 'kasar',
  'eski kasar peyniri': 'eski kasar',
  'cedar peyniri': 'burger peyniri',
  cokokrem: 'cikolata',
  'haslanmis yumurta': 'yumurta',
  salatalik: 'dilim salatalik',
  'hindi salam': 'salam',
  'dana kavurma': 'kavurma',
  'pilic sosis': 'sosis',
  'tam yagli ezine peyniri': 'beyaz peynir',
  'kesik zeytin': 'karisik kesik zeytin',
};
function sadelestir(s) {
  let x = String(s || '');
  x = x.replace(/^\s*\d+\s*-\s*/, ' '); // "10- Beyaz…"
  x = x.replace(/\([^)]*\)/g, ' '); // (2 DLM), (Kahvaltı Tabağı), (Küçük ekstra)
  x = x.replace(/\.\s*kah\.?/gi, ' ');
  x = x.replace(/(^|[\s.])(ks|bs|kah|kahv|k|b|t|s)\.?(?=\s|$)/gi, ' ');
  x = x.replace(/(^|\s)(büyük|küçük|BÜYÜK|KÜÇÜK|Büyük|Küçük|buyuk|kucuk)(?=\s|$)/g, ' ');
  x = x.replace(/[\s.]+$/, '').replace(/^[\s.-]+/, '').replace(/\s+/g, ' ').trim();
  return x;
}
function guzelAd(s) {
  const t = String(s || '').normalize('NFC').replace(/i\u0307/g, 'i').replace(/I\u0307/g, 'İ').trim();
  if (!t) return t;
  const harf = t.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '');
  if (harf && harf === harf.toLocaleUpperCase('tr')) {
    return t.toLocaleLowerCase('tr').replace(/(^|\s|[-/(])(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('tr'));
  }
  return t.charAt(0).toLocaleUpperCase('tr') + t.slice(1);
}

// Tek tek görünüm: her ürün kasadaki adıyla kendi satırında
export function tekBul(ad, kategori) {
  return { key: `u:${adNorm(ad)}|${kategori || ''}`, ad: String(ad || '').normalize('NFC').replace(/i\u0307/g, 'i').trim(), oncelik: 0 };
}

export function aileBul(ad, kategori, motor) {
  const k = kategori || '';
  if (k === 'SOĞUK SANDVİÇ' && /ekmek/i.test(ad)) {
    const kepek = /kepek/i.test(ad);
    const fes = /fesle/i.test(ad);
    return { key: `sandvic:${fes ? 'feslegen' : kepek ? 'kepek' : 'beyaz'}`, ad: `Soğuk sandviç (${fes ? 'fesleğenli' : kepek ? 'kepekli' : 'beyaz'} ekmek)`, oncelik: 3 };
  }
  const u = motor ? motor.anaUrun(ad) : null;
  const kaynak = u ? u.satisAdi || u.ad : ad;
  const sade = sadelestir(kaynak) || String(kaynak).trim();
  let anahtar = adNorm(sade);
  anahtar = ESANLAM[anahtar] || anahtar;
  return { key: anahtar, ad: guzelAd(sade), oncelik: u ? (u.satisAdi ? 2 : 1) : 0 };
}

const EK_ADLAR = new Set(['sos', 'kopuk tabak', 'porselen tabak', 'ekstra tavuk', 'ekstra ton baligi']);
export const ekMi = (ad, ak) => /ekstra/i.test(ad) || ak === 'Ekstralar' || EK_ADLAR.has(adNorm(ad));

// ---------- ana hesap ----------
// satirlar: sunucu satırları; suz: (ad, kategori, altKategori) → dahil mi (boş = tümü)
export function satisOzeti(satirlar, motor, { bas, bit, suz, gruplu = true }) {
  const aileler = new Map();
  const kanallar = new Map();
  const t = { adet: 0, sandvic: 0, ciro: 0, liste: 0, kar: 0, mc: 0, bayrak: 0 };
  for (const r of satirlar) {
    const [g, ad, k, ak, kanal, aS, cS, lS] = r;
    if (g < bas || g > bit) continue;
    if (suz && !suz(ad, k, ak)) continue;
    const a = Number(aS) || 0;
    const c = Number(cS) || 0;
    const l = Number(lS) || 0;
    const b = motor ? motor.birimAt(ad, g) : null;
    const paket = kanal === 'paket' || kanal === 'online';
    const mal = b ? a * (b.birim + (paket ? b.paketEk : 0)) : null;
    const kar = mal === null ? 0 : c - mal;
    const fa = gruplu ? aileBul(ad, k, motor) : tekBul(ad, k);
    let x = aileler.get(fa.key);
    if (!x) {
      x = { key: fa.key, ad: fa.ad, oncelik: fa.oncelik, adet: 0, ciro: 0, liste: 0, kar: 0, mc: 0, bayrak: 0, uyeler: new Map(), gunluk: new Map(), kanal: new Map(), ek: true, kategoriler: new Set() };
      aileler.set(fa.key, x);
    }
    if (fa.oncelik > x.oncelik || (fa.oncelik === x.oncelik && fa.ad.length < x.ad.length)) {
      x.ad = fa.ad;
      x.oncelik = fa.oncelik;
    }
    x.adet += a;
    x.ciro += c;
    x.liste += l;
    x.kategoriler.add(k);
    if (!ekMi(ad, ak)) x.ek = false;
    if (mal !== null) {
      x.kar += kar;
      x.mc += c;
      x.bayrak |= b.bayrak;
    }
    let uy = x.uyeler.get(ad);
    if (!uy) {
      uy = { ad, k, ak, adet: 0, ciro: 0, liste: 0, kar: 0, mc: 0, bayrak: 0 };
      x.uyeler.set(ad, uy);
    }
    uy.adet += a;
    uy.ciro += c;
    uy.liste += l;
    if (mal !== null) {
      uy.kar += kar;
      uy.mc += c;
      uy.bayrak |= b.bayrak;
    }
    const gx = x.gunluk.get(g) || { a: 0, c: 0 };
    gx.a += a;
    gx.c += c;
    x.gunluk.set(g, gx);
    x.kanal.set(kanal, (x.kanal.get(kanal) || 0) + c);
    const kx = kanallar.get(kanal) || { kanal, adet: 0, ciro: 0, kar: 0, mc: 0 };
    kx.adet += a;
    kx.ciro += c;
    if (mal !== null) {
      kx.kar += kar;
      kx.mc += c;
    }
    kanallar.set(kanal, kx);
    t.adet += a;
    if (sandvicMi(ad, k, ak)) t.sandvic += a;
    t.ciro += c;
    t.liste += l;
    if (mal !== null) {
      t.kar += kar;
      t.mc += c;
      t.bayrak |= b.bayrak;
    }
  }
  const liste = [...aileler.values()].map((x) => ({
    ...x,
    marj: x.mc > 0 ? x.kar / x.mc : null,
    kapsam: x.ciro > 0 ? x.mc / x.ciro : 0,
    uyeler: [...x.uyeler.values()].map((u) => ({ ...u, marj: u.mc > 0 ? u.kar / u.mc : null })).sort((p, q) => q.adet - p.adet),
    kategoriler: [...x.kategoriler],
  }));
  liste.sort((p, q) => q.ciro - p.ciro);
  // Cironun %80'ini getiren ürünler (Pareto) ve çok az satanlar (cironun binde 3'ünden az)
  let birikim = 0;
  const anaToplam = liste.filter((x) => !x.ek).reduce((s, x) => s + x.ciro, 0);
  for (const x of liste) {
    if (x.ek) continue;
    x.cokSatan = birikim < anaToplam * 0.8;
    birikim += x.ciro;
    x.azSatan = anaToplam > 0 && x.ciro < anaToplam * 0.003;
  }
  return {
    toplam: { ...t, marj: t.mc > 0 ? t.kar / t.mc : null, kapsam: t.ciro > 0 ? t.mc / t.ciro : 0, indirim: t.liste - t.ciro },
    aileler: liste,
    kanallar: [...kanallar.values()].map((x) => ({ ...x, marj: x.mc > 0 ? x.kar / x.mc : null })).sort((p, q) => q.ciro - p.ciro),
  };
}

// Listeyi adet, ciro ya da kâra göre sıralar. Kârda reçetesi (maliyeti) olmayanlar en sonda kalır.
export function olcutSirala(liste, olcut) {
  return [...liste].sort((p, q) => (olcut === 'kar' ? (q.mc > 0) - (p.mc > 0) : 0) || q[olcut] - p[olcut] || q.ciro - p.ciro || q.adet - p.adet);
}

// Seçilen dönemde hiç satılmamış, satışta olan menü ürünleri (aile bazında)
export function satilmayanlar(ozet, motor, suz, gruplu = true) {
  if (!motor) return [];
  const satilan = new Set(ozet.aileler.map((x) => x.key));
  const sonuc = new Map();
  for (const u of motor.urunler) {
    if (u.az || u.durum !== 'AKTIF' || !(u.fiyat > 0)) continue;
    if (u.k === 'Hazır Notlar') continue;
    if (suz && !suz(u.ad, u.k, u.ak)) continue;
    if (ekMi(u.ad, u.ak)) continue;
    const fa = gruplu ? aileBul(u.ad, u.k, motor) : tekBul(u.ad, u.k);
    if (satilan.has(fa.key) || sonuc.has(fa.key)) continue;
    sonuc.set(fa.key, { ad: fa.ad, k: u.k });
  }
  return [...sonuc.values()].sort((a, b) => a.k.localeCompare(b.k, 'tr') || a.ad.localeCompare(b.ad, 'tr'));
}

// Tahmini malzeme tüketimi: satılan adet × reçetedeki miktar. Dönüş: [{ ad, birim, miktar }] (kg/lt/adet)
export function malzemeTuketimi(satirlar, kullanim, { bas, bit, suz }) {
  const top = new Map();
  let kapsanan = 0;
  let toplamAdet = 0;
  for (const r of satirlar) {
    const [g, ad, k, ak, , aS] = r;
    if (g < bas || g > bit) continue;
    if (suz && !suz(ad, k, ak)) continue;
    const a = Number(aS) || 0;
    toplamAdet += a;
    const kul = kullanim.get(adNorm(ad));
    if (!kul) continue;
    kapsanan += a;
    for (const [mad, birim, miktar] of kul) {
      const x = top.get(mad) || { ad: mad, birim, miktar: 0 };
      x.miktar += a * Number(miktar);
      top.set(mad, x);
    }
  }
  const liste = [...top.values()].map((x) => (x.birim === 'kg' || x.birim === 'lt' ? { ...x, miktar: x.miktar / 1000 } : x));
  const agirlik = (x) => (x.birim === 'adet' ? x.miktar * 0.05 : x.miktar);
  liste.sort((a, b) => agirlik(b) - agirlik(a));
  return { liste, kapsam: toplamAdet ? kapsanan / toplamAdet : 0 };
}

export function kullanimHaritasi(seriJson) {
  const m = new Map();
  for (const u of (seriJson && seriJson.urunler) || []) if (u.kul && u.kul.length && !m.has(adNorm(u.ad))) m.set(adNorm(u.ad), u.kul);
  for (const e of (seriJson && seriJson.eslesenler) || []) if (e.kul && e.kul.length && !m.has(adNorm(e.ad))) m.set(adNorm(e.ad), e.kul);
  // Az porsiyonlar ana ürünün reçetesini kullanır
  const idMap = new Map(((seriJson && seriJson.urunler) || []).map((u) => [Number(u.id), u]));
  for (const u of (seriJson && seriJson.urunler) || []) {
    if (!u.az || m.has(adNorm(u.ad))) continue;
    const ana = idMap.get(Number(u.anaId));
    if (ana && m.has(adNorm(ana.ad))) m.set(adNorm(u.ad), m.get(adNorm(ana.ad)));
  }
  return m;
}

// Zam geçmişi: ailenin üyelerinin satış fiyatı değişiklikleri + (veri yetiyorsa) zamdan önce/sonra günlük adet
export function zamGecmisi(aile, degisiklikler, satirlar, motor) {
  const adlar = new Set(aile.uyeler.map((u) => adNorm(u.ad)));
  const idler = new Set(aile.uyeler.map((u) => (motor && motor.urun(u.ad) ? Number(motor.urun(u.ad).id) : null)).filter(Boolean));
  const liste = (degisiklikler || []).filter((d) => idler.has(Number(d.urun_id)) || adlar.has(adNorm(d.urun_ad)));
  const gunluk = new Map();
  const gunler = new Set();
  for (const r of satirlar) {
    gunler.add(r[0]);
    if (!adlar.has(adNorm(r[1]))) continue;
    gunluk.set(r[0], (gunluk.get(r[0]) || 0) + Number(r[5]));
  }
  const tumGunler = [...gunler].sort();
  return liste.slice(0, 12).map((d) => {
    const gun = new Date(d.zaman).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
    const once = tumGunler.filter((g) => g < gun && g >= gunEkle(gun, -14));
    const sonra = tumGunler.filter((g) => g > gun && g <= gunEkle(gun, 14));
    const ort = (l) => (l.length ? l.reduce((s, g) => s + (gunluk.get(g) || 0), 0) / l.length : null);
    return {
      ad: d.urun_ad,
      gun,
      eski: Number(d.eski),
      yeni: Number(d.yeni),
      yuzde: Number(d.eski) > 0 ? (Number(d.yeni) - Number(d.eski)) / Number(d.eski) : null,
      onceOrt: once.length >= 3 ? ort(once) : null,
      sonraOrt: sonra.length >= 3 ? ort(sonra) : null,
    };
  });
}

// Excel (CSV, Türkçe Excel için ; ayraçlı, virgüllü ondalık)
export function csvYap(ozet, baslik) {
  const s = (n) => (n === null || n === undefined ? '' : String(Math.round(n * 100) / 100).replace('.', ','));
  const q = (t) => `"${String(t).replace(/"/g, '""')}"`;
  const satir = [[q(baslik)], [], ['Ürün', 'Kategori', 'Adet', 'Ciro (tahsil edilen)', 'Hippos fiyatıyla', 'Kâr', 'Kâr %'].map(q)];
  for (const x of ozet.aileler) {
    satir.push([q(x.ad), q(x.kategoriler.map(katAdi).join(', ')), s(x.adet), s(x.ciro), s(x.liste), x.mc ? s(x.kar) : '', x.marj === null ? '' : s(x.marj * 100)]);
    if (x.uyeler.length > 1) for (const u of x.uyeler) satir.push([q(`   ${u.ad}`), q(katAdi(u.k)), s(u.adet), s(u.ciro), s(u.liste), u.mc ? s(u.kar) : '', u.marj === null ? '' : s(u.marj * 100)]);
  }
  const t = ozet.toplam;
  satir.push([], [q('TOPLAM'), '', s(t.adet), s(t.ciro), s(t.liste), s(t.kar), t.marj === null ? '' : s(t.marj * 100)]);
  return '\ufeff' + satir.map((r) => r.join(';')).join('\r\n');
}
