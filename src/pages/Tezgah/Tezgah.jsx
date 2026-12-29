// Tezgah tableti (/tezgah), dik tutulur. Tek ekran, iki kişi kullanır:
//  - Müşteri: karşılama (paket / masada) → site → siparişi → "tableti tezgahtara uzat"
//  - Tezgahtar: "Perpa Sandviç" yazısına basılı tutup şifresini girer; doğrudan kategorilerle başlar, üründe basılı tutunca tükendi olur.
// Ürün seçme ekranları Perpa Sandviç sitesinin kendisidir (tezgah/siteKoprusu.js); sipariş sitesi değişince tablet de değişir.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/figtree/500.css';
import '@fontsource/figtree/600.css';
import '@fontsource/figtree/700.css';
import './Tezgah.css';
import { supabase } from '../../services/supabase';
import { kullaniciDegistir } from '../../services/oturum';
import { mesgulAyarla } from '../../services/surum';
import { KATEGORILER, aktifMi, azHaritasi, fotoHaritasi, kalemYap, kartGruplari, kartYap, okunurAd, sandvicVerisi } from '../../tezgah/urunler';
import { SITE_ADRES, SITE_KOK, basilanUrun, ekmekBilgisi, hipposSira, siteKalemleri, siteSatiri } from '../../tezgah/siteKoprusu';
import { CAY_TURLERI, buyukMu, cayMi, icecekKartlari, icecekListesi, sicakIcecekMi } from '../../tezgah/icecek';
import { BuyukCay, CAY_RENK, Fincan, KucukCay } from '../../tezgah/ikonlar';
import { SAHNE_G, diziSirasi, ekmekKati, malzemeGorseli, sandvicDiz } from '../../tezgah/sandvic';
import { tezgahAyarOku, tezgahAyarYaz } from '../../tezgah/useTezgah';
import { bildirimYolla } from '../../tezgah/bildirim';
import { ekmekUrunuMu } from '../../web/webMenu';

const TLk = (n) => `${Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ₺`;
const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const SALON = [3, 4, 5, 6, 7, 8, 9, 10, 11];
const ALT_KAT = [1, 2, 3, 4, 5, 6];
const masaKisa = (m) => String(m).replace('Alt Masa', 'Alt Kat');
const SEPET = 'hippos_tezgah_sepet';
const NO = 'hippos_tezgah_no';
const VAKITLER = [['sabah', 'Sabah'], ['ogle', 'Öğle'], ['ikindi', 'İkindi']];
const simdikiVakit = () => { const s = new Date().getHours(); return s < 11 ? 'sabah' : s < 15 ? 'ogle' : 'ikindi'; };
const oku = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const yaz = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* saklanamazsa bu açılışta geçerli */ } };
const yeniId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const satirTutar = (s) => (s.web ? s.tutar : 0) || s.parcalar.reduce((t, x) => t + Number(x.p.fiyat || 0) * x.adet, 0);
const enCok = 12;
const KIP = 'hippos_tezgah_kip';
const MUSTERI = 'musteri';
const kipYaz = (ad) => yaz(KIP, ad || MUSTERI);
// Tezgahtarın adı; tablet müşteriye verildiyse null. Tablet hiç müşteriye verilmediyse tezgahtarındır (kapanıp açılınca da kategorilerle başlar).
const kipOku = (kullanici) => { const k = oku(KIP); return k === MUSTERI ? null : k || kullanici?.ad || 'Tezgah'; };

const BOSTA = 75; // sn: müşteri bu kadar dokunmazsa "Devam ediyor musun?" sorulur
const SAYIM = 20;

// Tasarım 800 px genişliğe göre; tabletin ekranı kaç piksel olursa olsun orantılı büyür/küçülür.
function useOlcek() {
  const hesapla = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const o = Math.min(w / 800, h / 1180);
    return { o, w: w / o, h: h / o, yan: w > h };
  };
  const [d, setD] = useState(hesapla);
  useEffect(() => {
    const f = () => {
      if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return; // klavye açılınca küçülmesin
      setD(hesapla());
    };
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return d;
}

// İki yakın gün başlangıç favorileri: tezgahtarlar "Favorileri düzenle" ile değiştirince bunlar kullanılmaz
function varsayilanFavori(products, vakit) {
  const satilan = products.filter((p) => p.durum !== 'PASIF' && Number(p.fiyat) > 0 && !p.isAzVariant);
  const bul = (liste) => liste.map((re) => satilan.find((p) => re.test(`${p.ad} ${p.satisAdi || ''}`.toLocaleLowerCase('tr-TR').replace(/\u0307/g, '')))).filter(Boolean);
  const yemek = [...satilan.filter((p) => p.kategori === 'YEMEKLER')].sort((a, b) => (a.gununMenusuSira ?? 999) - (b.gununMenusuSira ?? 999) || (a.menuSirasi || 0) - (b.menuSirasi || 0));
  const l = vakit === 'sabah'
    ? bul([/çay küçük/, /çay büyük/, /peynirli börek/, /patatesli sigara/, /ıspanaklı/, /peynirli poğaça/, /sade poğaça/, /mini kahvaltı/, /standart kahvaltı/, /sade menemen/, /karışık menemen/, /sade omlet/])
    : vakit === 'ogle'
      ? [...bul([/pirinç pilavı/, /ev köftesi/, /şinitsel/, /kadınbudu köfte/, /fırın tavuk/]), ...yemek]
      : bul([/çay küçük/, /çay büyük/, /türk kahvesi.*sade/, /nescafe sütlü/, /peynirli poğaça/, /peynirli börek/, /patatesli sigara/, /k.sandviç ton/, /k. sandviç tavuk/, /k. sandviç karışık/, /ayran/, /^su\s/]);
  return [...new Set(l.map((p) => p.id))].slice(0, enCok);
}

function Dugme({ className = '', ...p }) { return <button type="button" className={`tt-d ${className}`} {...p} />; }
function Sayac({ n, ad, eksi, arti }) {
  return <div className="tt-sayac"><Dugme aria-label={`${ad} azalt`} onClick={eksi}>−</Dugme><b>{n}</b><Dugme aria-label={`${ad} artır`} onClick={arti}>+</Dugme></div>;
}
const gizle = (e) => { e.currentTarget.style.display = 'none'; };
function Bardak({ p, cay, ikon, en = 1 }) {
  const t = ikon || (cayMi(p) ? (buyukMu(p) ? 'b' : 'k') : 'h');
  if (t === 'b') return <BuyukCay renk={CAY_RENK[cay || 'Normal']} en={104 * en} />;
  if (t === 'k') return <KucukCay renk={CAY_RENK[cay || 'Normal']} en={66 * en} />;
  return <Fincan en={100 * en} />;
}

export default function Tezgah({ data, kullanici }) {
  const { products, orders, web, tezgah, dataLoaded } = data;
  const olcek = useOlcek();
  const [kisi, setKisi] = useState(() => kipOku(kullanici)); // tezgahtarın adı; boşsa müşteri kullanıyor
  const t = !!kisi;
  const kayit = useRef(undefined);
  if (kayit.current === undefined) { const s = oku(SEPET); kayit.current = s?.gun === bugun() && ((Array.isArray(s.l) && s.l.length) || s.site?.sepet?.length) ? { ...s, yer: s.yer === 'ayakta' ? 'paket' : s.yer } : null; }
  const [sepet, setSepet] = useState(() => kayit.current?.l || []);
  const [yer, setYer] = useState(() => kayit.current?.yer || 'paket'); // paket | masa (masa numarasını tezgahtar isterse seçer)
  const [masa, setMasa] = useState(() => kayit.current?.masa || null);
  const [site, setSite] = useState(() => kayit.current?.site || { sepet: [], kalemler: [] }); // sitenin sepeti (ham) ve kasaya çevrilecek kalemleri
  const [caylar, setCaylar] = useState(() => kayit.current?.caylar || {}); // siteden eklenen çay: { satır: Açık | Normal | Demli }
  // hosgeldin | site | masa | liste | icecek | sepet | ver | sifre | kontrol | hazirla | lazim
  const [ekran, setEkran] = useState(() => (kayit.current ? (t ? 'kontrol' : 'sepet') : t ? 'site' : 'hosgeldin'));
  const [kategori, setKategori] = useState(null); // null: sık satılanlar
  const [grup, setGrup] = useState(0);
  const [no, setNo] = useState(() => { const n = oku(NO); return n?.gun === bugun() ? n.no : null; });
  const [mod, setMod] = useState(false); // tükendi işaretleme
  const [duzen, setDuzen] = useState(false); // sık satılanları düzenleme
  const [vakit, setVakit] = useState(simdikiVakit);
  const [favori, setFavori] = useState(null);
  const [gonderiyor, setGonderiyor] = useState(false);
  const [gitti, setGitti] = useState(null);
  const [konan, setKonan] = useState({});
  const [izlenen, setIzlenen] = useState([]); // tamamlandı ama ödemesi beklenen adisyonlar
  const [icecekSoruldu, setIcecekSoruldu] = useState(false);
  const [soru, setSoru] = useState(false); // içecek ekranı "yanına ister misin" için mi açıldı
  const [sor, setSor] = useState(null); // alttan açılan seçim
  const [donus, setDonus] = useState('hosgeldin');
  const [toast, setToast] = useState('');
  const toastZaman = useRef(null);
  // Ekrandaki bilgi yazısı kısa süre üstte durur, düğmelerin önüne geçmez
  const soyle = useCallback((m) => { setToast(m); clearTimeout(toastZaman.current); toastZaman.current = setTimeout(() => setToast(''), 2600); }, []);
  const kim = kisi || kullanici?.ad || 'Tezgah';

  useEffect(() => { document.body.classList.add('tt-govde'); return () => document.body.classList.remove('tt-govde'); }, []);
  const dolu = sepet.length > 0 || site.kalemler.length > 0;
  useEffect(() => { yaz(SEPET, dolu ? { gun: bugun(), l: sepet, site, caylar, yer, masa } : null); }, [dolu, sepet, site, caylar, yer, masa]);
  useEffect(() => { mesgulAyarla('tezgah', dolu || ekran === 'hazirla' || (ekran === 'site' && !t)); }, [dolu, ekran, t]);
  useEffect(() => { tezgahAyarOku('favori').then((d) => { if (d) setFavori(d); }).catch(() => { /* ağ yoksa başlangıç favorileri */ }); }, []);
  // Saat ilerleyince sık satılanlar kendiliğinden Sabah → Öğle → İkindi olur
  useEffect(() => {
    let son = simdikiVakit();
    const z = setInterval(() => { const v = simdikiVakit(); if (v !== son) { son = v; setVakit(v); } }, 60000);
    return () => clearInterval(z);
  }, []);

  const byId = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);
  const azlar = useMemo(() => azHaritasi(products), [products]);
  const fotolar = useMemo(() => fotoHaritasi(products, web), [products, web?.ayarlar, web?.ol]); // eslint-disable-line react-hooks/exhaustive-deps
  const bitti = (p) => !!(web?.aktif && web.tukendi(p));
  const kalan = (p) => (web?.aktif && web.stokKalan ? web.stokKalan(p) : null);

  // ---- Site çerçevesi ----
  const cerceve = useRef(null);
  const [siteHazir, setSiteHazir] = useState(false);
  const siteye = useCallback((tur, veri = {}) => { cerceve.current?.contentWindow?.postMessage({ hippos: 1, t: tur, ...veri }, SITE_KOK); }, []);
  const tRef = useRef(t);
  tRef.current = t;
  const siteRef = useRef(site);
  siteRef.current = site;
  const siteOlay = useRef(null);
  useEffect(() => {
    const f = (e) => { if (e.origin === SITE_KOK && e.source === cerceve.current?.contentWindow && e.data?.perpa === 1) siteOlay.current(e.data); };
    window.addEventListener('message', f);
    return () => window.removeEventListener('message', f);
  }, []);
  const siteMenu = web?.menu;
  const menuYolla = () => { if (siteMenu) siteye('menu', { menu: { ...siteMenu, hipposSira: hipposSira(products) } }); };
  useEffect(() => { if (siteHazir) menuYolla(); }, [siteHazir, siteMenu]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (siteHazir) siteye('kip', { tezgahtar: t }); }, [siteHazir, t, siteye]);
  // Bağlantı geç gelir ya da kopuksa: açılana kadar 15 sn'de bir yeniden dener
  const [cerceveNo, setCerceveNo] = useState(0);
  useEffect(() => { if (siteHazir) return undefined; const z = setTimeout(() => setCerceveNo((n) => n + 1), 15000); return () => clearTimeout(z); }, [siteHazir, cerceveNo]);

  // ---- Adisyon numarası: ilk ürünle birlikte alınır ki müşteriye söylenebilsin; gönderilmezse sonraki müşteride kullanılır ----
  const noIstegi = useRef(false);
  useEffect(() => {
    if (masa || no || !dolu || noIstegi.current) return;
    noIstegi.current = true;
    supabase.rpc('tezgah_no_al').then(({ data: n, error }) => {
      noIstegi.current = false;
      if (error || !n) return; // gönderirken sunucu verir
      yaz(NO, { gun: bugun(), no: n });
      setNo(n);
    });
  }, [dolu, masa, no]);

  // ---- Sepet ----
  const satirEkle = (s) => setSepet((l) => (l.some((x) => x.key === s.key) ? l.map((x) => (x.key === s.key ? { ...x, adet: x.adet + (s.adet || 1) } : x)) : [...l, { adet: 1, ...s }]));
  const urunEkle = (p, cay) => satirEkle({ key: `p:${p.id}:${cay || ''}`, ad: cay ? `${okunurAd(p)} (${cay})` : okunurAd(p), cay, parcalar: [{ p, adet: 1 }] });
  const adetDegis = (key, d) => (key.startsWith('w:') ? siteye('adet', { uid: key.slice(2), fark: d }) : setSepet((l) => l.map((x) => (x.key === key ? { ...x, adet: x.adet + d } : x)).filter((x) => x.adet > 0)));
  const urunSayisi = (ids) => sepet.reduce((n, s) => n + (!s.sandvic && ids.includes(String(s.parcalar[0].p.id)) ? s.adet : 0), 0);
  const urunAzalt = (ids) => { const s = [...sepet].reverse().find((x) => !x.sandvic && ids.includes(String(x.parcalar[0].p.id))); if (s) adetDegis(s.key, -1); };
  // Fiyat kasada değiştiyse sepetteki de güncel fiyattan hesaplanır
  const siteSatirlari = useMemo(() => site.kalemler.map((k, i) => { const uid = site.sepet[i]?.uid; return siteSatiri(uid, k, caylar[uid], products, web); }),
    [site, caylar, products, web?.menu, web?.ol, web?.ayarlar]); // eslint-disable-line react-hooks/exhaustive-deps
  const satirlar = [...siteSatirlari, ...sepet.map((s) => ({ ...s, parcalar: s.parcalar.map((x) => ({ ...x, p: byId.get(String(x.p.id)) || x.p })) }))];
  const toplam = satirlar.reduce((n, s) => n + satirTutar(s) * s.adet, 0);
  const adet = satirlar.reduce((n, s) => n + s.adet, 0);
  const icecekVar = satirlar.some((s) => s.parcalar.some((x) => x.p.kategori === 'İÇECEKLER'));

  // Bir ürüne dokunuldu: tükendi modunda işaretler, tükenmişse uyarır, değilse işi yapar
  const dokun = (p, is) => {
    if (mod && t) { web.tukendiDegis(p); return; }
    if (bitti(p)) { soyle(`${okunurAd(p)} tükendi`); return; }
    is();
  };
  const git = (e) => { setEkran(e); setDuzen(false); setSor(null); };
  // Kategoriler: sitenin ana sayfası. yol verilirse sitenin o sayfası açılır
  const siteAc = (yol = '/') => { setKategori(null); setGrup(0); setMod(false); siteye('git', { yol }); git('site'); };
  const eve = () => siteAc();
  const kategoriAc = (k) => {
    setGrup(0);
    setKategori(k);
    if (k?.key === 'icecek' && !duzen) { setSoru(false); git('icecek'); return; }
    setEkran('liste');
  };
  const bastan = useCallback(() => {
    setSepet([]); setSite({ sepet: [], kalemler: [] }); setCaylar({}); setMasa(null); setYer('paket'); setIcecekSoruldu(false); setKategori(null); setGrup(0); setMod(false); setDuzen(false); setSor(null);
    siteye('temizle'); siteye('git', { yol: '/' });
    setEkran(tRef.current ? 'site' : 'hosgeldin');
  }, [siteye]);
  const bastanSor = () => { if (!dolu) { bastan(); return; } setSor({ baslik: 'Sipariş silinsin mi?', secenekler: [{ ad: 'Vazgeç' }, { ad: 'Evet, sil', koyu: true, is: bastan }] }); };

  // ---- Tezgahtar / müşteri geçişi ----
  const tezgahtarOl = useCallback((ad) => {
    kipYaz(ad); setKisi(ad); setKategori(null); setGrup(0); setVakit(simdikiVakit()); setSor(null);
    setEkran(dolu ? 'kontrol' : 'site');
  }, [dolu]);
  const sifreAc = () => {
    if (t) return;
    setDonus(ekran === 'sifre' ? 'hosgeldin' : ekran);
    git('sifre');
  };
  const musteriyeVer = () => {
    kipYaz(null); setKisi(null); setMod(false); setKategori(null); setGrup(0); setIcecekSoruldu(false);
    if (gitti) { if (!gitti.masa && gittiOdeme === 'bekliyor') setIzlenen((l) => [...l.slice(-4), { id: gitti.id, no: gitti.no }]); setGitti(null); }
    git(gitti || !dolu ? 'hosgeldin' : 'sepet');
  };

  // ---- Müşteri yarıda bırakırsa ekran kendiliğinden başa döner ----
  const [sayim, setSayim] = useState(null);
  const sonDokunus = useRef(0);
  useEffect(() => {
    sonDokunus.current = Date.now();
    setSayim(null);
    if (t || ekran === 'hosgeldin' || ekran === 'ver') return undefined;
    const dokundu = () => { sonDokunus.current = Date.now(); setSayim(null); };
    window.addEventListener('pointerdown', dokundu);
    const z = setInterval(() => {
      const gecen = Math.floor((Date.now() - sonDokunus.current) / 1000);
      if (gecen >= BOSTA + SAYIM) bastan();
      else if (gecen >= BOSTA) setSayim(BOSTA + SAYIM - gecen);
    }, 1000);
    return () => { window.removeEventListener('pointerdown', dokundu); clearInterval(z); };
  }, [t, ekran, bastan]);

  // ---- Gönder ----
  const denemeId = useRef(null);
  async function gonder() {
    if (gonderiyor || !satirlar.length) return;
    const oturan = !!masa; // masa numarası seçildiyse o masanın hesabına yazılır; seçilmediyse numarayla kasaya düşer
    setGonderiyor(true);
    if (!denemeId.current) denemeId.current = yeniId();
    const dusen = [];
    const kalemler = [];
    satirlar.forEach((s) => {
      if (s.web) {
        siteKalemleri(s, products, web, yeniId).forEach((k) => {
          const p = k.note ? null : byId.get(String(k.pid));
          const sk = p && web?.aktif && web.stokAnahtari ? web.stokAnahtari(p) : null;
          if (sk != null && web.stokDus(sk)) { k.hs = sk; dusen.push(sk); }
          kalemler.push(k);
        });
        return;
      }
      for (let i = 0; i < s.adet; i += 1) {
        const g = s.sandvic ? { g: yeniId().slice(0, 8), ad: s.ad } : null;
        s.parcalar.forEach((x) => {
          for (let j = 0; j < x.adet; j += 1) {
            const k = kalemYap(x.p, { cay: s.cay, grup: g });
            const sk = web?.aktif && web.stokAnahtari ? web.stokAnahtari(x.p) : null;
            if (sk != null && web.stokDus(sk)) { k.hs = sk; dusen.push(sk); }
            kalemler.push(k);
          }
        });
      }
    });
    const icecekler = icecekListesi(satirlar.flatMap((s) => s.parcalar.filter((x) => x.p.kategori === 'İÇECEKLER').map((x) => ({ urun: x.p, cay: s.cay, adet: s.adet * x.adet, ad: okunurAd(x.p) }))));
    const id = denemeId.current;
    // Paket mi masada mı olduğu kasadaki kartta tezgahtarın adının önünde yazar
    const istek = supabase.rpc('tezgah_gonder', { p: { id, kim: oturan ? kim : `${yer === 'paket' ? 'Paket' : 'Masada'} · ${kim}`, no: oturan ? null : no, masa: oturan ? masa : null, toplam, kalemler, icecekler } });
    const sonuc = await Promise.race([
      Promise.resolve(istek).catch((e) => ({ error: e })),
      new Promise((coz) => { setTimeout(() => coz({ error: { message: 'zaman aşımı' } }), 12000); }),
    ]);
    setGonderiyor(false);
    if (sonuc.error) {
      console.error('sipariş gönderilemedi:', sonuc.error.message);
      dusen.forEach((k) => web.stokArtir(k));
      soyle('Gönderilemedi. İnterneti kontrol et, tekrar bas');
      return; // aynı numarayla tekrar denenir, sipariş iki kez yazılmaz
    }
    denemeId.current = null;
    setToast('');
    if (oturan && icecekler.some((x) => x.t !== 's') && tezgah.yon.sicak.paketci) bildirimYolla(id);
    if (!oturan) { yaz(NO, null); setNo(null); }
    setGitti({ id, no: sonuc.data?.no, masa: oturan ? masa : null, paket: yer === 'paket', kim, toplam, satirlar });
    setKonan({});
    bastan();
    git('hazirla');
  }
  // Sepet değiştiyse yeni gönderim sayılır (önceki denemenin kaydı varsa onunla karışmasın)
  const imza = JSON.stringify(satirlar.map((s) => [s.key, s.adet, s.cay])) + yer + (masa || '');
  const sonImza = useRef(imza);
  useEffect(() => { if (sonImza.current !== imza) { sonImza.current = imza; denemeId.current = null; } }, [imza]);

  // ---- Ödeme haberi: kasa ödemeyi alınca hazırlama ekranında ve üst şeritte görünür ----
  const gorulen = useRef({});
  const odemeDurumu = (id) => {
    const h = tezgah.haberler.find((x) => x.id === id);
    const e = gorulen.current[id];
    // Ödenen kart kasada kapatılınca listeden düşer: bir kez görüldüyse ödenmiş sayılır
    const d = h ? (h.durum === 'odendi' || h.durum === 'tamam' ? 'odendi' : h.durum === 'kapandi' ? 'kapandi' : 'bekliyor') : e ? (e === 'bekliyor' ? 'odendi' : e) : 'bekliyor';
    if (h) gorulen.current[id] = d;
    return d;
  };
  const gittiOdeme = gitti && !gitti.masa ? odemeDurumu(gitti.id) : null;
  const tamamla = () => {
    if (gitti && !gitti.masa && gittiOdeme === 'bekliyor') setIzlenen((l) => [...l.slice(-4), { id: gitti.id, no: gitti.no }]);
    setGitti(null); setVakit(simdikiVakit()); bastan();
  };
  const odenen = izlenen.find((x) => odemeDurumu(x.id) !== 'bekliyor');
  const bekleyen = izlenen.find((x) => !x.gizli && odemeDurumu(x.id) === 'bekliyor');
  const izlemeyiBirak = (id) => setIzlenen((l) => l.filter((x) => x.id !== id));
  const odenenId = odenen?.id;
  useEffect(() => { if (!odenenId) return undefined; const z = setTimeout(() => izlemeyiBirak(odenenId), 15000); return () => clearTimeout(z); }, [odenenId]);

  // Listeden (sık satılanlar) eklenenler sitenin sepet düğmesindeki sayıya da katılsın
  const ekAdet = sepet.reduce((n, s) => n + s.adet, 0);
  const ekTutar = satirlar.reduce((n, s) => n + (s.web ? 0 : satirTutar(s) * s.adet), 0);
  useEffect(() => { if (siteHazir) siteye('ek', { adet: ekAdet, tutar: ekTutar }); }, [siteHazir, siteye, ekAdet, ekTutar]);

  // ---- Siteden gelenler ----
  const tukendiYap = (p) => {
    const vardi = bitti(p);
    // Ekmekler kasadaki gibi: fırından çıkacaksa süre verilir, süre dolunca kendiliğinden açılır
    if (ekmekUrunuMu(p) && !vardi) {
      setSor({ baslik: `${okunurAd(p)} bitti mi?`, secenekler: [10, 20].map((d) => ({ ad: `${d} dk`, alt: 'sonra çıkacak', is: () => { web.tukendiSureVer(p, d); soyle(`${okunurAd(p)} ${d} dakika sonra açılacak`); } })).concat({ ad: 'Tükendi', koyu: true, is: () => { web.tukendiDegis(p); soyle(`${okunurAd(p)} tükendi oldu`); } }) });
      return;
    }
    web.tukendiDegis(p);
    soyle(`${okunurAd(p)} ${vardi ? 'yeniden satışta' : 'tükendi oldu'}`);
  };
  siteOlay.current = (d) => {
    if (d.t === 'hazir') { setSiteHazir(true); menuYolla(); siteye('kip', { tezgahtar: t }); siteye('ek', { adet: ekAdet, tutar: ekTutar }); siteye('baslat', { sepet: siteRef.current.sepet }); }
    else if (d.t === 'sepet' && Array.isArray(d.sepet) && Array.isArray(d.kalemler)) setSite({ sepet: d.sepet, kalemler: d.kalemler });
    else if (d.t === 'sepeteGit') git(t ? 'kontrol' : 'sepet');
    else if (d.t === 'sifre') sifreAc();
    else if (d.t === 'dokundu') { sonDokunus.current = Date.now(); setSayim(null); }
    else if (d.t === 'tukendi' && t && web?.aktif) {
      const p = basilanUrun(d, products, web);
      if (p) tukendiYap(p); else soyle('Hazır sandviçte biten malzemeyi ya da ekmeği işaretle');
    }
  };

  // ---- Sık satılanlar ----
  const favIdler = (favori?.[vakit] || varsayilanFavori(products, vakit)).filter((id) => { const p = byId.get(String(id)); return p && p.durum !== 'PASIF' && Number(p.fiyat) > 0; }).slice(0, enCok);
  const favDegis = (p, ids) => {
    const var_ = favIdler.some((x) => ids.includes(String(x)));
    if (!var_ && favIdler.length >= enCok) { soyle(`En çok ${enCok} ürün olur, önce birini çıkar`); return; }
    const yeni = { ...(favori || {}), [vakit]: var_ ? favIdler.filter((x) => !ids.includes(String(x))) : [...favIdler, p.id] };
    setFavori(yeni);
    tezgahAyarYaz('favori', yeni).catch(() => soyle('Kaydedilemedi'));
  };

  // ---- Ürün kartı ----
  const caySor = (p) => { const k = icecekKartlari([p], okunurAd).sicak[0]; turSor(k); };
  const turSor = (k) => setSor({ baslik: `${k.ad}: ${k.soru.replace(/^\S+ /, '')}`, secenekler: k.secenekler.map((x) => ({ ad: x.ad, bitti: bitti(x.p), resim: <Bardak ikon={k.ikon} cay={x.cay} en={0.9} />, is: () => urunEkle(x.p, x.cay) })) });
  const kart = (c) => {
    const ids = (c.boylar || c.secenekler || [c]).map((x) => String(x.p.id));
    const hepsi = (c.boylar || c.secenekler || [c]).map((x) => x.p);
    const tk = hepsi.every(bitti);
    if (!t && tk) return null; // müşteri tükeneni görmez
    const foto = c.foto && fotolar.get(String(c.foto.id));
    const resim = c.ikon ? <span className="tt-bardak"><Bardak ikon={c.ikon} /></span> : c.foto && cayMi(c.foto) ? <span className="tt-bardak"><Bardak p={c.foto} /></span> : foto ? <img src={foto} alt="" loading="lazy" onError={gizle} /> : null;
    const n = t && c.p ? kalan(c.p) : null;
    const govde = <>{resim}<span className="tt-k-ad">{c.ad}{!tk && n > 0 ? <small>{n} kaldı</small> : null}</span></>;
    if (duzen) {
      const p = hepsi[hepsi.length - 1];
      const favMi = favIdler.some((x) => ids.includes(String(x)));
      return <div key={c.key} className={`tt-kart ${favMi ? 'secili' : ''} ${resim ? '' : 'resimsiz'}`}>{govde}<Dugme className={favMi ? 'tt-kirmizi' : 'tt-koyu'} onClick={() => favDegis(p, ids)}>{favMi ? 'Çıkar' : 'Sık satılana ekle'}</Dugme></div>;
    }
    if (c.boylar) {
      return (
        <div key={c.key} className={`tt-kart ${tk ? 'bitti' : ''} ${resim ? '' : 'resimsiz'}`}>{govde}
          <div className="tt-boylar">
            {c.boylar.map((b) => {
              const bt = bitti(b.p);
              if (!t && bt) return <Dugme key={b.ad} disabled className="bitti">{b.ad}<b>Tükendi</b></Dugme>;
              const s = urunSayisi([String(b.p.id)]);
              return <Dugme key={b.ad} className={mod ? (bt ? 'bitti' : 'tt-kirmizi') : bt ? 'bitti' : s ? 'var' : 'tt-koyu'} onClick={() => dokun(b.p, () => (cayMi(b.p) ? caySor(b.p) : urunEkle(b.p)))}>{s && !mod ? `${s}× ` : ''}{b.ad}<b>{mod ? (bt ? 'Aç' : 'Bitti') : bt ? 'Bitti' : TLk(b.p.fiyat)}</b></Dugme>;
            })}
          </div>
        </div>
      );
    }
    const s = urunSayisi(ids);
    const ilk = hepsi[0];
    const ekle = c.secenekler ? () => (mod && t ? dokun(ilk) : turSor(c)) : () => dokun(c.p, () => (cayMi(c.p) ? caySor(c.p) : urunEkle(c.p)));
    return (
      <div key={c.key} className={`tt-kart ${tk ? 'bitti' : ''} ${resim ? '' : 'resimsiz'}`}>{govde}
        <span className="tt-k-fiyat">{TLk(ilk.fiyat)}</span>
        {mod && c.secenekler && c.secenekler.length > 1 && c.ikon === 'h'
          ? <Dugme className="tt-kirmizi" onClick={() => setSor({ baslik: `${c.ad}: hangisi bitti?`, secenekler: c.secenekler.map((x) => ({ ad: x.ad, bitti: false, alt: bitti(x.p) ? 'Tekrar aç' : 'Tükendi yap', is: () => web.tukendiDegis(x.p) })) })}>Hangisi bitti?</Dugme>
          : mod ? <Dugme className={tk ? 'bitti' : 'tt-kirmizi'} onClick={() => dokun(ilk)}>{tk ? 'Tekrar aç' : 'Tükendi yap'}</Dugme>
            : tk ? <Dugme className="bitti" onClick={() => soyle(`${c.ad} tükendi`)}>Tükendi</Dugme>
              : s ? <Sayac n={s} ad={c.ad} eksi={() => urunAzalt(ids)} arti={ekle} />
                : <Dugme className="tt-koyu" onClick={ekle}>Ekle</Dugme>}
      </div>
    );
  };
  // Çoğu ürünün fotoğrafı yoksa kartlar kısa olur, ekranda boş kutu durmaz
  const izgara = (kartlar) => {
    const l = kartlar.filter(Boolean);
    const fotolu = l.filter((c) => c.ikon || (c.foto && (fotolar.get(String(c.foto.id)) || cayMi(c.foto)))).length >= l.length / 2;
    const cizilen = l.map(kart).filter(Boolean);
    return cizilen.length ? <div className={`tt-izgara ${t ? 'uc' : ''} ${fotolu ? '' : 'kisa'}`}>{cizilen}</div> : <p className="tt-bos">Bugün bu bölümde ürün yok.</p>;
  };

  // ---- Ortak parçalar ----
  const kasaNotu = tezgah.haberler.find((h) => h.tip === 'not' && h.durum === 'acik');
  const serit = t && (
    <div className="tt-serit">
      <Dugme className="tt-kisi" onClick={() => setSor({ baslik: kisi, secenekler: [{ ad: 'Vazgeç' }, { ad: 'Oturumu kapat', koyu: true, is: () => { yaz(KIP, null); kullaniciDegistir(); } }] })}>{kisi}</Dugme>
      <span>
        {kasaNotu ? <Dugme className="tt-haber" onClick={() => tezgah.kapat(kasaNotu)}><span>Kasa: {(kasaNotu.maddeler || []).join(', ')}</span><em>Tamam</em></Dugme>
          : odenen ? <Dugme className="tt-haber iyi" onClick={() => izlemeyiBirak(odenen.id)}><span>{odenen.no} {odemeDurumu(odenen.id) === 'odendi' ? 'ödemesini yaptı' : 'kasada kapatıldı'}</span><em>Tamam</em></Dugme>
            : bekleyen ? <Dugme className="tt-haber" onClick={() => setIzlenen((l) => l.map((x) => (x.id === bekleyen.id ? { ...x, gizli: true } : x)))}><span>{bekleyen.no} daha ödemedi</span><em>Tamam</em></Dugme> : null}
      </span>
      <Dugme className="tt-ver" onClick={musteriyeVer}>Müşteriye ver</Dugme>
    </div>
  );
  const basKismi = (geri, sagda) => (
    <div className="tt-bas">
      {geri ? <Dugme className="tt-cizgili tt-geri" onClick={geri}>Geri</Dugme> : <span />}
      <AdDugme ac={sifreAc} />
      {sagda || <Dugme className="tt-acik" onClick={bastanSor}>Baştan başla</Dugme>}
    </div>
  );
  const tezgahAraclari = (
    <div className="tt-araclar">
      {!mod && (ekran === 'site'
        ? <Dugme className="tt-acik" onClick={() => { setKategori(null); setGrup(0); setVakit(simdikiVakit()); git('liste'); }}>★ Sık satılanlar</Dugme>
        : <Dugme className="tt-koyu" onClick={eve}>Kategoriler</Dugme>)}
      {ekran !== 'site' && web?.aktif && <Dugme className={mod ? 'tt-kirmizi' : 'tt-acik'} aria-pressed={mod} onClick={() => { setMod(!mod); setDuzen(false); }}>{mod ? 'Bitti, geri dön' : 'Tükendi işaretle'}</Dugme>}
      {!mod && <Dugme className="tt-acik" onClick={() => git('lazim')}>Kasaya yaz</Dugme>}
      {!mod && <Dugme className="tt-acik" onClick={bastanSor}>Baştan başla</Dugme>}
    </div>
  );
  const katSerit = (
    <div className={`tt-katlar ${t ? 'yedi' : ''}`}>
      {t && <Dugme className={!kategori ? 'secili' : ''} aria-pressed={!kategori} onClick={() => { setKategori(null); setGrup(0); setEkran('liste'); }}><i className="tt-yildiz" aria-hidden="true">★</i>Sık</Dugme>}
      {KATEGORILER.map((k) => <Dugme key={k.key} className={kategori?.key === k.key ? 'secili' : ''} aria-pressed={kategori?.key === k.key} onClick={() => kategoriAc(k)}><img src={k.img} alt="" />{k.ad}</Dugme>)}
    </div>
  );
  const sepetCubugu = adet > 0 && !mod && (
    <Dugme className="tt-cubuk" onClick={() => git(t ? 'kontrol' : 'sepet')}><b>{adet}</b><span>{t ? 'Siparişe bak' : 'Siparişime bak'}</span><strong>{TLk(toplam)}</strong></Dugme>
  );
  const modYazi = mod && <p className="tt-mod">Biten ürünü işaretle. Tekrar dokununca satışa açılır.</p>;

  // ---- Ekranlar ----
  let icerik = null;
  if (!dataLoaded) icerik = <p className="tt-bos">Açılıyor…</p>;
  else if (ekran === 'hosgeldin') {
    icerik = (
      <div className="tt-hos">
        <div><AdDugme ac={sifreAc} buyuk /><img src="/tezgah-gorsel/karsilama.webp" alt="" /></div>
        <section>
          <h1>Hoş geldin</h1>
          <p>Siparişini buradan hazırla, ödemeyi kasada yap.</p>
          <div>
            <Dugme className="tt-kirmizi" onClick={() => { setYer('paket'); setMasa(null); eve(); }}>Paket olsun</Dugme>
            <Dugme className="tt-koyu" onClick={() => { setYer('masa'); setMasa(null); eve(); }}>Masada yiyeceğim</Dugme>
          </div>
        </section>
      </div>
    );
  } else if (ekran === 'sifre') {
    icerik = <Sifre kullanici={kullanici} tamam={tezgahtarOl} vazgec={() => git(donus)} soyle={soyle} />;
  } else if (ekran === 'site') {
    icerik = <>{t && tezgahAraclari}{!siteHazir && <p className="tt-bos">Menü açılıyor…</p>}</>;
  } else if (ekran === 'masa') {
    // Masa numarasını tezgahtar seçer: göndermeden önce o masanın hesabına yazar, gittikten sonra sadece kartta masa numarası görünür
    const sec = async (ad) => {
      if (!gitti) { setYer('masa'); setMasa(ad); git('kontrol'); return; }
      git('hazirla');
      const { error } = await supabase.from('tezgah_haber').update({ kim: `${masaKisa(ad)} · ${gitti.kim}` }).eq('id', gitti.id);
      if (error) { soyle('Masa yazılamadı, tekrar dene'); return; }
      setGitti((g) => (g ? { ...g, oturdu: ad } : g));
      soyle(`${masaKisa(ad)} kasada görünüyor`);
    };
    const kare = (ad, n) => {
      const doluMasa = (orders[ad] || []).some((i) => !i.note);
      return <Dugme key={ad} className={`tt-masa ${(gitti ? gitti.oturdu : masa) === ad ? 'secili' : ''} ${doluMasa ? 'dolu' : ''}`} onClick={() => sec(ad)}><b>{n}</b>{doluMasa ? (gitti ? 'Dolu' : 'Dolu, ekle') : 'Boş'}</Dugme>;
    };
    icerik = (
      <>
        {basKismi(() => git(gitti ? 'hazirla' : 'kontrol'), gitti ? <span /> : null)}
        <div className="tt-govde-ic tt-masalar">
          <h1>Hangi masa?</h1>
          <h2>Salon</h2><div>{SALON.map((n) => kare(`Masa ${n}`, n))}</div>
          <h2>Alt kat</h2><div>{ALT_KAT.map((n) => kare(`Alt Masa ${n}`, n))}</div>
        </div>
      </>
    );
  } else if (ekran === 'liste') {
    const gl = !kategori ? [] : kategori.key === 'sandvic' ? sandvicGruplari(products, azlar) : kartGruplari(products, kategori, azlar);
    const g = gl[Math.min(grup, gl.length - 1)];
    const favKart = favIdler.map((id) => byId.get(String(id)));
    icerik = (
      <>
        {tezgahAraclari}
        {katSerit}
        {modYazi}
        <div className="tt-altbas">
          {t && !kategori && <div className="tt-secim">{VAKITLER.map(([k, ad]) => <Dugme key={k} aria-pressed={vakit === k} className={vakit === k ? 'on' : ''} onClick={() => setVakit(k)}>{ad}</Dugme>)}</div>}
          {gl.length > 1 && <div className="tt-secim">{gl.map((x, i) => <Dugme key={x.key} aria-pressed={x === g} className={x === g ? 'on' : ''} onClick={() => setGrup(i)}>{x.ad}</Dugme>)}</div>}
          {t && !mod && (duzen || !kategori) && <Dugme className={duzen ? 'tt-koyu' : 'tt-acik'} onClick={() => { if (duzen) { setKategori(null); setGrup(0); } setDuzen(!duzen); }}>{duzen ? 'Bitti' : 'Düzenle'}</Dugme>}
        </div>
        {duzen && !kategori && <p className="tt-mod sakin">Çıkarmak için dokun. Eklemek için yukarıdan bölüm aç.</p>}
        <div className="tt-kaydir" key={`${kategori?.key || 'sik'}${grup}`}>{kategori ? (g ? izgara(g.kartlar) : <p className="tt-bos">Bugün bu bölümde ürün yok.</p>) : izgara(kartYap(favKart, azlar))}</div>
        {sepetCubugu}
      </>
    );
  } else if (ekran === 'icecek') {
    const k = KATEGORILER.find((x) => x.key === 'icecek');
    const { sicak, soguk } = icecekKartlari(products.filter((p) => k.kat.includes(p.kategori) && aktifMi(p)), okunurAd);
    icerik = (
      <>
        {t ? tezgahAraclari : basKismi(() => (soru ? git('sepet') : eve()))}
        {soru ? <h1 className="tt-soru">Yanına içecek ister misin?</h1> : katSerit}
        {modYazi}
        <div className="tt-kaydir"><div className={`tt-izgara uc icecek ${t ? '' : 'musteri'}`}>{[...sicak, ...soguk.map((x) => ({ ...x, foto: x.p }))].map(kart)}</div></div>
        {soru
          ? <div className="tt-alt"><Dugme className={`tt-ana ${icecekVar ? 'tt-kirmizi' : 'tt-koyu'}`} onClick={() => git('ver')}>{icecekVar ? 'Tamam' : 'İstemiyorum'}</Dugme></div>
          : sepetCubugu}
      </>
    );
  } else if (ekran === 'sepet' || ekran === 'kontrol') {
    const kontrol = ekran === 'kontrol';
    const bitir = () => { if (!dolu) return; if (!icecekVar && !icecekSoruldu) { setIcecekSoruldu(true); setSoru(true); git('icecek'); } else git('ver'); };
    icerik = (
      <>
        {basKismi(eve)}
        <div className="tt-govde-ic">
          {kontrol
            ? (
              <div className="tt-yer">
                <div className="tt-secim uc">{[['paket', 'Paket'], ['masa', 'Masada']].map(([k, ad]) => <Dugme key={k} aria-pressed={yer === k} className={yer === k ? 'on' : ''} onClick={() => { setYer(k); if (k === 'paket') setMasa(null); }}>{ad}</Dugme>)}</div>
                {yer === 'masa' && <Dugme className={masa ? 'tt-koyu' : 'tt-cizgili'} onClick={() => git('masa')}>{masa ? masaKisa(masa) : 'Masa numarası seç'}</Dugme>}
                {masa && <Dugme className="tt-cizgili" aria-label="Masa numarasını kaldır" onClick={() => setMasa(null)}>Kaldır</Dugme>}
              </div>
            )
            : <h1>Siparişin</h1>}
          <div className="tt-satirlar">
            {satirlar.map((s) => (
              <div key={s.key} className="tt-satir">
                <div>
                  <div><b>{s.ad}</b>{(!kontrol || !s.sandvic) && s.not && <span>{s.not}</span>}{s.musteriNotu && <span>Not: {s.musteriNotu}</span>}{s.eksik && <span className="tt-eksik">Bir ürünü kasada bulunamadı, kasaya söyle</span>}<strong>{TLk(satirTutar(s) * s.adet)}</strong></div>
                  <div className="tt-s-sag"><Sayac n={s.adet} ad={s.ad} eksi={() => adetDegis(s.key, -1)} arti={() => adetDegis(s.key, 1)} /></div>
                </div>
                {s.cayli && <div className="tt-secim tt-cay">{CAY_TURLERI.map((c) => <Dugme key={c} aria-pressed={s.cay === c} className={s.cay === c ? 'on' : ''} onClick={() => setCaylar((o) => ({ ...o, [s.uid]: c }))}>{c}</Dugme>)}</div>}
                {s.sandvic && kontrol && <Malzemeler satir={s} />}
              </div>
            ))}
            {!satirlar.length && <p className="tt-bos">{kontrol ? 'Sipariş boş.' : 'Henüz bir şey eklemedin.'}</p>}
            <Dugme className="tt-kesik" onClick={eve}>Başka bir şey ekle</Dugme>
          </div>
          <div className="tt-toplam"><span>Toplam</span><b>{TLk(toplam)}</b></div>
        </div>
        <div className="tt-alt">
          {kontrol
            ? <Dugme className="tt-kirmizi tt-ana" disabled={!dolu || gonderiyor} onClick={gonder}>{gonderiyor ? 'Gönderiliyor…' : masa ? `${masaKisa(masa)} hesabına yaz` : 'Kasaya gönder'}</Dugme>
            : <Dugme className="tt-kirmizi tt-ana" disabled={!dolu} onClick={bitir}>Siparişimi bitir</Dugme>}
        </div>
      </>
    );
  } else if (ekran === 'ver') {
    const sandvicVar = satirlar.some((s) => s.sandvic);
    const numara = no;
    icerik = (
      <div className="tt-uzat">
        <Dugme className="tt-geri" onClick={() => git('sepet')}>Siparişe dön</Dugme>
        <div>
          {numara && <><h2>Sipariş numaran</h2><strong>{numara}</strong></>}
          <h1>Tableti tezgahtara uzatır mısın?</h1>
          <p>{yer === 'masa' ? 'İstediğin masaya geç. Hesabı kalkarken kasada bu numarayla ödersin.' : 'Siparişin hazırlanırken kasada ödemeni yapabilirsin.'}</p>
          {yer !== 'masa' && sandvicVar && <p>İstersen burada kal, sandviçinin hazırlanışını izle.</p>}
          <b>{TLk(toplam)}</b>
        </div>
        <Dugme className="tt-ana" onClick={sifreAc}>Tezgahtar: siparişi al</Dugme>
      </div>
    );
  } else if (ekran === 'hazirla' && gitti) {
    icerik = <Hazirla gitti={gitti} odeme={gittiOdeme} fotolar={fotolar} konan={konan} setKonan={setKonan} yazAc={() => git('lazim')} masaAc={() => git('masa')} tamamla={tamamla} />;
  } else if (ekran === 'lazim') {
    icerik = <Lazim kim={kim} yon={tezgah.yon} geri={() => git(gitti ? 'hazirla' : 'site')} soyle={soyle} />;
  }

  const siteUst = t ? 182 * olcek.o : 0; // tezgahtarda üstte ad şeridi (84) ve araçlar (98) durur
  return (
    <>
    <iframe key={cerceveNo} ref={cerceve} className="tt-site" title="Perpa Sandviç menüsü" src={SITE_ADRES} style={{ top: siteUst, height: `calc(100% - ${siteUst}px)`, visibility: ekran === 'site' && siteHazir ? 'visible' : 'hidden' }} />
    <div className={`tt-kok ${t ? 'tezgah' : ''} ${ekran === 'site' ? 'sitede' : ''}`} style={{ width: olcek.w, height: olcek.h, zoom: olcek.o }} onContextMenu={(e) => e.preventDefault()}>
      {ekran !== 'sifre' && serit}
      {icerik}
      {sor && (
        <div className="tt-perde" onClick={() => setSor(null)}>
          <div className="tt-sor" role="dialog" aria-modal="true" aria-label={sor.baslik} onClick={(e) => e.stopPropagation()}>
            <h2>{sor.baslik}</h2>
            <div style={{ gridTemplateColumns: `repeat(${sor.secenekler.length}, minmax(0, 1fr))` }}>
              {sor.secenekler.map((x) => <Dugme key={x.ad} disabled={x.bitti} className={`${x.koyu ? 'tt-kirmizi' : 'tt-acik'} ${x.bitti ? 'bitti' : ''}`} onClick={() => { setSor(null); x.is?.(); }}>{x.resim}<b>{x.ad}</b>{(x.bitti || x.alt) && <small>{x.bitti ? 'Tükendi' : x.alt}</small>}</Dugme>)}
            </div>
          </div>
        </div>
      )}
      {sayim != null && <div className="tt-perde"><div className="tt-sor"><h2>Devam ediyor musun?</h2><p>{sayim} saniye sonra ekran başa dönecek.</p><div><Dugme className="tt-kirmizi" onClick={() => setSayim(null)}><b>Devam et</b></Dugme></div></div></div>}
      {olcek.yan && <p className="tt-yan">Tableti dik çevir</p>}
      {toast && <div className="tt-toast" role="status">{toast}</div>}
    </div>
    </>
  );
}

// Tezgahtar yazıya basılı tutar; kısa dokunuşta bir şey olmaz, müşteri fark etmez
function AdDugme({ ac, buyuk }) {
  const z = useRef(null);
  const birak = () => clearTimeout(z.current);
  useEffect(() => () => clearTimeout(z.current), []);
  return <div className={`tt-logo ${buyuk ? 'buyuk' : ''}`} onPointerDown={() => { birak(); z.current = setTimeout(ac, 700); }} onPointerUp={birak} onPointerLeave={birak} onPointerCancel={birak}><span>Perpa Sandviç</span></div>;
}

function Sifre({ kullanici, tamam, vazgec, soyle }) {
  const [sifre, setSifre] = useState('');
  const [bakiyor, setBakiyor] = useState(true);
  const [hata, setHata] = useState('');
  const kapat = useRef(vazgec);
  kapat.current = vazgec;
  useEffect(() => {
    let iptal = false;
    // Hiç şifre belirlenmemişse (ya da şifre bölümü henüz kurulmadıysa) doğrudan açılır
    supabase.rpc('tezgah_sifre_liste').then(({ data, error }) => {
      if (iptal) return;
      if ((error && error.code === 'PGRST202') || (!error && !(data || []).length)) { soyle('Şifre henüz belirlenmemiş'); tamam(kullanici?.ad || 'Tezgah'); return; }
      if (error) setHata('İnternete ulaşılamadı');
      setBakiyor(false);
    });
    return () => { iptal = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const z = setTimeout(() => kapat.current(), 30000); return () => clearTimeout(z); }, [sifre]);
  const bas = async (x) => {
    if (bakiyor) return;
    setHata('');
    if (x === 'Sil') { setSifre((s) => s.slice(0, -1)); return; }
    const y = sifre + x;
    setSifre(y);
    if (y.length < 4) return;
    setBakiyor(true);
    const { data, error } = await supabase.rpc('tezgah_sifre_bak', { p_sifre: y });
    setBakiyor(false);
    if (data?.ad) { tamam(data.ad); return; }
    setSifre('');
    setHata(error ? 'İnternete ulaşılamadı' : data?.bekle ? 'Çok denendi, üç dakika bekle' : 'Şifre yanlış');
  };
  return (
    <div className="tt-sifre">
      <h1>Tezgahtar şifresi</h1>
      <div className="tt-noktalar">{[0, 1, 2, 3].map((i) => <i key={i} className={i < sifre.length ? 'dolu' : ''} />)}</div>
      <p role="alert">{hata}</p>
      <div className="tt-tuslar">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((x) => <Dugme key={x} onClick={() => bas(x)}>{x}</Dugme>)}
        <Dugme className="yazi tt-geri" onClick={vazgec}>Vazgeç</Dugme><Dugme onClick={() => bas('0')}>0</Dugme><Dugme className="yazi" onClick={() => bas('Sil')}>Sil</Dugme>
      </div>
    </div>
  );
}

// Karodaki malzeme resmi (sitede çekirdekli yeşil zeytinin kendi resmi yok, siyah görünmesin)
const malzemeResmi = (ad) => (/çekirdekli.*yeşil/i.test(ad) ? '/tezgah-gorsel/kat/k-kesik-yesil-zeytin.webp' : malzemeGorseli(ad, { ad: '', kucuk: true }));
// Ekmeğe konma sırası: alttan üste
const dizili = (satir) => satir.parcalar.slice(1).map((x) => ({ key: String(x.p.id), ad: okunurAd(x.p), adet: x.adet })).sort((a, b) => diziSirasi(a.ad) - diziSirasi(b.ad));

function Malzemeler({ satir }) {
  return <div className="tt-malz">{dizili(satir).map((m) => { const img = malzemeResmi(m.ad); return <figure key={m.key}><i>{img && <img src={img} alt="" />}</i><figcaption>{m.adet > 1 ? `${m.adet}× ` : ''}{m.ad}</figcaption></figure>; })}</div>;
}

const SAHNE = { g: 736, h: 300 };
function SandvicResmi({ ekmek, secim }) {
  const kat = ekmekKati(ekmek);
  const { katlar, yukseklik } = sandvicDiz(kat, secim, secim.length > 7 ? 'siki' : 'acik');
  if (!katlar.length) return null;
  const o = Math.min((SAHNE.g - 60) / 950, (SAHNE.h - 24) / yukseklik, kat.kucuk ? 0.86 : 0.72);
  return (
    <div className="tt-sahne"><div style={{ width: SAHNE.g, height: yukseklik * o }}>
      {katlar.map((k) => <img key={k.key} src={k.src} alt="" style={{ left: SAHNE.g / 2 + (k.x - SAHNE_G / 2) * o, bottom: k.alt * o, width: k.w * o, height: k.h * o, zIndex: k.z, transform: k.ayna ? 'scaleX(-1)' : undefined }} />)}
    </div></div>
  );
}

// Sık satılanlar listesindeki Sandviç bölümü: kasadaki hazır, sıcak ve tatlı sandviçler (kendin yap sitede)
function sandvicGruplari(products, azlar) {
  const { hazir } = sandvicVerisi(products);
  const grup = (kat) => kartGruplari(products, { ad: 'Sandviç', kat: [kat] }, azlar).flatMap((g) => g.kartlar);
  return [
    { key: 'sicak', ad: 'Sıcak', kartlar: grup('SICAK SANDVİÇ') },
    { key: 'tatli', ad: 'Tatlı', kartlar: grup('TATLI SANDVİÇ') },
    { key: 'hazir', ad: 'Hazır', kartlar: kartYap([...hazir.kucuk, ...hazir.buyuk], azlar) },
  ].filter((g) => g.kartlar.length);
}

// Kasaya gitti, tezgahtar buradan bakarak hazırlar. Dokunmak zorunlu değil; dokundukça sandviç resmi büyür, müşteri de izler.
function Hazirla({ gitti, odeme, fotolar, konan, setKonan, yazAc, masaAc, tamamla }) {
  const sandvicler = gitti.satirlar.filter((s) => s.sandvic);
  const diger = gitti.satirlar.filter((s) => !s.sandvic);
  const [secili, setSecili] = useState(0);
  const s = sandvicler[secili];
  const degis = (k, x) => setKonan((o) => { const l = o[k] || []; return { ...o, [k]: l.includes(x) ? l.filter((y) => y !== x) : [...l, x] }; });
  const olan = (s && konan[s.key]) || [];
  const liste = s ? dizili(s) : [];
  const ekmek = s && ekmekBilgisi(s.parcalar[0].p);
  const { masa } = gitti;
  const od = masa ? null : odeme === 'odendi' ? ['iyi', 'Ödendi'] : odeme === 'kapandi' ? ['', 'Kasada kapatıldı'] : ['bekle', 'Ödeme bekliyor'];
  return (
    <div className="tt-hazirla">
      <header>
        <strong>{masa ? masa.split(' ').pop() : gitti.no}</strong>
        <div><b>{masa ? `${masaKisa(masa)} hesabına yazıldı` : 'Kasaya gitti'}</b><span>{masa ? 'Kalkarken ödeyecek' : gitti.paket ? 'Paket' : gitti.oturdu ? masaKisa(gitti.oturdu) : 'Masada'} · {TLk(gitti.toplam)}</span></div>
        {od && <em className={od[0]} role="status">{od[1]}</em>}
      </header>
      <div className="tt-h-kaydir">
        {sandvicler.length > 1 && <div className="tt-h-sekme">{sandvicler.map((x, i) => { const tam = dizili(x).every((m) => (konan[x.key] || []).includes(m.key)); return <Dugme key={x.key} aria-pressed={i === secili} className={`${i === secili ? 'on' : ''} ${tam ? 'tamam' : ''}`} onClick={() => setSecili(i)}>{i + 1}. {x.adet > 1 ? `${x.adet}× ` : ''}{x.ad}</Dugme>; })}</div>}
        {s && (
          <>
            <h1>{s.adet > 1 ? `${s.adet}× ` : ''}{s.ad}</h1>
            {s.musteriNotu && <p className="tt-h-not">Not: {s.musteriNotu}</p>}
            <SandvicResmi ekmek={ekmek} secim={liste.filter((m) => olan.includes(m.key))} />
            <div className="tt-secenekler">
              {liste.map((m) => { const k = olan.includes(m.key); const img = malzemeResmi(m.ad); return <Dugme key={m.key} aria-pressed={k} className={k ? 'kondu' : ''} onClick={() => degis(s.key, m.key)}><i>{img && <img src={img} alt="" />}</i><b>{m.adet > 1 ? `${m.adet}× ` : ''}{m.ad}</b><small>{k ? 'Kondu' : ''}</small></Dugme>; })}
            </div>
          </>
        )}
        <div className={`tt-h-diger ${s ? '' : 'buyuk'}`}>
          {diger.map((x) => {
            const p = x.parcalar[0]?.p;
            const f = p && fotolar.get(String(p.id));
            const k = (konan.diger || []).includes(x.key);
            return <Dugme key={x.key} aria-pressed={k} className={k ? 'kondu' : ''} onClick={() => degis('diger', x.key)}><i>{p && sicakIcecekMi(p) ? <Bardak p={p} cay={x.cay} en={0.62} /> : f && <img src={f} alt="" onError={gizle} />}</i><b>{x.adet > 1 ? `${x.adet}× ` : ''}{x.ad}{x.cayli ? ` (${x.cay})` : ''}{x.not && <span>{x.not}</span>}{x.musteriNotu && <span>Not: {x.musteriNotu}</span>}</b><small>{k ? 'Hazır' : ''}</small></Dugme>;
          })}
        </div>
      </div>
      <footer><Dugme className="tt-cizgili" onClick={yazAc}>Kasaya yaz</Dugme>{!masa && !gitti.paket && <Dugme className="tt-cizgili" onClick={masaAc}>{gitti.oturdu ? masaKisa(gitti.oturdu) : 'Masa seç'}</Dugme>}<Dugme className="tt-kirmizi tt-ana" onClick={tamamla}>Siparişi tamamla</Dugme></footer>
    </div>
  );
}

function Lazim({ kim, yon, geri, soyle }) {
  const [liste, setListe] = useState(null);
  const [secim, setSecim] = useState([]);
  const [yazi, setYazi] = useState('');
  const [gonderiyor, setGonderiyor] = useState(false);
  useEffect(() => {
    let iptal = false;
    supabase.from('tezgah_lazim').select('*').order('sira').order('id').then(({ data, error }) => { if (!iptal) setListe(error ? [] : data || []); });
    return () => { iptal = true; };
  }, []);
  const degis = (ad) => setSecim((l) => (l.includes(ad) ? l.filter((x) => x !== ad) : [...l, ad]));
  async function ekle(e) {
    e.preventDefault();
    const ad = yazi.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!ad) return;
    const kucuk = (s) => s.toLocaleLowerCase('tr-TR');
    const eski = (liste || []).find((x) => kucuk(x.ad) === kucuk(ad));
    const son = eski ? eski.ad : ad.charAt(0).toLocaleUpperCase('tr-TR') + ad.slice(1);
    setYazi('');
    setSecim((l) => (l.includes(son) ? l : [...l, son]));
    if (eski) return;
    const { data } = await supabase.from('tezgah_lazim').insert({ ad: son, ekleyen: kim }).select().maybeSingle();
    setListe((l) => [...(l || []), data || { id: son, ad: son }]);
  }
  async function gonder() {
    if (!secim.length || gonderiyor) return;
    setGonderiyor(true);
    const id = yeniId();
    let hata = null;
    try { ({ error: hata } = await supabase.from('tezgah_haber').insert({ id, tip: 'lazim', kim, maddeler: secim }).select('id').maybeSingle()); } catch (e) { hata = e; }
    setGonderiyor(false);
    if (hata) { soyle('Gönderilemedi. İnterneti kontrol et, tekrar bas'); return; }
    if (yon.lazim.paketci) bildirimYolla(id);
    soyle('Kasaya gitti');
    geri();
  }
  const resimli = (liste || []).filter((x) => x.gorsel);
  const yazili = (liste || []).filter((x) => !x.gorsel);
  const resim = (g) => (/^k-/.test(g) ? `/tezgah-gorsel/kat/${g}.webp` : `/tezgah-gorsel/${g}.webp`);
  return (
    <>
      <div className="tt-bas iki"><Dugme className="tt-cizgili tt-geri" onClick={geri}>Geri</Dugme><h1>Ne lazım?</h1></div>
      <div className="tt-kaydir">
        <div className="tt-l-resimli">{resimli.map((x) => <Dugme key={x.id} aria-pressed={secim.includes(x.ad)} className={secim.includes(x.ad) ? 'secili' : ''} onClick={() => degis(x.ad)}><i><img src={resim(x.gorsel)} alt="" /></i><b>{x.ad}</b></Dugme>)}</div>
        <div className="tt-l-yazili">{yazili.map((x) => <Dugme key={x.id} aria-pressed={secim.includes(x.ad)} className={secim.includes(x.ad) ? 'secili' : ''} onClick={() => degis(x.ad)}>{x.ad}</Dugme>)}</div>
      </div>
      <form className="tt-l-form" onSubmit={ekle}>
        <input aria-label="Listede yoksa yaz" value={yazi} onChange={(e) => setYazi(e.target.value)} placeholder="Listede yoksa yaz, örn. mısır" maxLength={40} autoComplete="off" /><button type="submit" className="tt-d tt-koyu">Ekle</button>
      </form>
      <div className="tt-alt">
        <p className="tt-l-secim">{secim.length ? secim.join(', ') : 'Eksik olanlara dokun.'}</p>
        <Dugme className="tt-kirmizi tt-ana" disabled={!secim.length || gonderiyor} onClick={gonder}>{gonderiyor ? 'Gönderiliyor…' : 'Kasaya gönder'}</Dugme>
      </div>
    </>
  );
}
