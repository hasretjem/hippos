// Tezgah tableti (/tezgah), dik tutulur. Sadece tezgahtar kullanır.
// Akış: kategoriler → ürün (kendin yap ya da hazır) → sipariş ekranı (içecek? paket mi, burada mı?) → kasaya gönder → bakarak hazırla → Hazır → Sandviç
// Ürün ekranları Perpa Sandviç sitesinin kendisidir (tezgah/siteKoprusu.js); site değişince tablet de değişir. Üründe 1 sn basılı tutunca tükendi olur.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/figtree/500.css';
import '@fontsource/figtree/600.css';
import '@fontsource/figtree/700.css';
import './Tezgah.css';
import { supabase } from '../../services/supabase';
import { kullaniciDegistir, sifreDegistir } from '../../services/oturum';
import { mesgulAyarla } from '../../services/surum';
import { aktifMi, fotoHaritasi, kalemYap, okunurAd } from '../../tezgah/urunler';
import { SITE_ADRES, SITE_KOK, basilanUrun, ekmekBilgisi, siteKalemleri, siteSatiri, tabletMenusu } from '../../tezgah/siteKoprusu';
import { CAY_TURLERI, buyukMu, cayMi, icecekKartlari, icecekListesi, sicakIcecekMi } from '../../tezgah/icecek';
import { BuyukCay, CAY_RENK, Fincan, KucukCay } from '../../tezgah/ikonlar';
import { SAHNE_G, diziSirasi, ekmekKati, sandvicDiz } from '../../tezgah/sandvic';
import { tezgahAyarOku, tezgahAyarYaz } from '../../tezgah/useTezgah';
import { bildirimYolla } from '../../tezgah/bildirim';
import { ekmekUrunuMu } from '../../web/webMenu';

const TLk = (n) => `${Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ₺`;
const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
// Masalar sayfasındaki salon planı (Tables.jsx › renderSalonGrid): [masa, sütun, satır]; 10-11 ve 4-3 yapışık
const SALON = [[9, 1, 1], [8, 3, 1], [7, 5, 1], [6, 7, 1], [5, 7, 2], [10, 3, 3, 'sol'], [11, 4, 3, 'sag'], [4, 6, 3, 'sol'], [3, 7, 3, 'sag']];
const ALT_KAT = [1, 2, 3, 4, 5, 6];
const masaKisa = (m) => String(m).replace('Alt Masa', 'Alt Kat');
const SEPET = 'hippos_tezgah_sepet';
const NO = 'hippos_tezgah_no';
const FAVORI = 'icecek_favori';
const EN_COK_FAVORI = 17; // "Diğer" ile üç sıra
const ILK_FAVORI = [/^büyük çay$/, /^küçük çay$/, /^su$/, /^coca cola$/, /^cola zero$/, /^niğde gazoz/, /^çamlıca gazoz/, /^[iı]ce tea limon/, /^[iı]ce tea şeftali/, /^[iı]ce tea mango/];
const BOS_SITE = { sepet: [], kalemler: [] };
const oku = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const yaz = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* saklanamazsa bu açılışta geçerli */ } };
const yeniId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const satirTutar = (s) => (s.web ? s.tutar : s.parcalar.reduce((t, x) => t + Number(x.p.fiyat || 0) * x.adet, 0));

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
  const kim = kullanici?.ad || 'Tezgah';
  const kayit = useRef(undefined);
  if (kayit.current === undefined) { const s = oku(SEPET); kayit.current = s?.gun === bugun() && (s.l?.length || s.site?.sepet?.length) ? s : null; }
  const [sepet, setSepet] = useState(() => kayit.current?.l || []); // sipariş ekranından eklenen içecekler
  const [site, setSite] = useState(() => kayit.current?.site || BOS_SITE); // siteden eklenenler (ham) ve kasaya çevrilecek kalemleri
  const [caylar, setCaylar] = useState(() => kayit.current?.caylar || {}); // siteden eklenen çay: { satır: Açık | Normal | Demli }
  const [yer, setYer] = useState(() => (['paket', 'masa'].includes(kayit.current?.yer) ? kayit.current.yer : null)); // sorulmadan gönderilmez
  const [masa, setMasa] = useState(() => kayit.current?.masa || null);
  const [ekran, setEkran] = useState(() => (kayit.current ? 'siparis' : 'site')); // site | siparis | icecek | hazirla
  const [no, setNo] = useState(() => { const n = oku(NO); return n?.gun === bugun() ? n.no : null; });
  const [favori, setFavori] = useState(null);
  const yerRef = useRef(null); // "Paket mi, burada mı?" bölümü: cevaplanmadan alttaki düğme oraya indirir
  const [duzen, setDuzen] = useState(false); // hızlı içecekleri düzenleme: sürükle, çıkar, ekle
  const [tutulan, setTutulan] = useState(null);
  const [gonderiyor, setGonderiyor] = useState(false);
  const [gitti, setGitti] = useState(null);
  const [konan, setKonan] = useState({});
  const [sor, setSor] = useState(null); // alttan açılan seçim
  const [pencere, setPencere] = useState(null); // sifre | masa
  const [toast, setToast] = useState('');
  const toastZaman = useRef(null);
  // Ekrandaki bilgi yazısı kısa süre üstte durur, düğmelerin önüne geçmez
  const soyle = useCallback((m) => { setToast(m); clearTimeout(toastZaman.current); toastZaman.current = setTimeout(() => setToast(''), 2600); }, []);
  const git = (e, duzende = false) => { setEkran(e); setDuzen(duzende); setSor(null); };

  useEffect(() => { document.body.classList.add('tt-govde'); return () => document.body.classList.remove('tt-govde'); }, []);
  const dolu = sepet.length > 0 || site.kalemler.length > 0;
  useEffect(() => { yaz(SEPET, dolu ? { gun: bugun(), l: sepet, site, caylar, yer, masa } : null); }, [dolu, sepet, site, caylar, yer, masa]);
  useEffect(() => { mesgulAyarla('tezgah', dolu || ekran === 'hazirla'); }, [dolu, ekran]);
  const sitede = ekran === 'site';
  useEffect(() => { if (sitede || !favori) tezgahAyarOku(FAVORI).then((d) => { if (Array.isArray(d)) setFavori(d); }).catch(() => { /* ağ yoksa başlangıç seçimi */ }); }, [sitede]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);
  const fotolar = useMemo(() => fotoHaritasi(products, web), [products, web?.ayarlar, web?.ol]); // eslint-disable-line react-hooks/exhaustive-deps
  const bitti = (p) => !!(web?.aktif && web.tukendi(p));

  // ---- Site çerçevesi ----
  const cerceve = useRef(null);
  const [siteHazir, setSiteHazir] = useState(false);
  const siteye = useCallback((tur, veri = {}) => { cerceve.current?.contentWindow?.postMessage({ hippos: 1, t: tur, ...veri }, SITE_KOK); }, []);
  const siteRef = useRef(site);
  siteRef.current = site;
  const siteOlay = useRef(null);
  useEffect(() => {
    const f = (e) => { if (e.origin === SITE_KOK && e.source === cerceve.current?.contentWindow && e.data?.perpa === 1) siteOlay.current(e.data); };
    window.addEventListener('message', f);
    return () => window.removeEventListener('message', f);
  }, []);
  const tabletMenu = useMemo(() => (web?.menu ? tabletMenusu(products, web) : null), [products, web?.menu, web?.tukendi, web?.stokKalan]); // eslint-disable-line react-hooks/exhaustive-deps
  const menuYolla = () => { if (tabletMenu) siteye('menu', { menu: tabletMenu }); };
  useEffect(() => { if (siteHazir) menuYolla(); }, [siteHazir, tabletMenu]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (siteHazir) siteye('kisi', { ad: kim }); }, [siteHazir, siteye, kim]);
  // Bağlantı geç gelir, kopuksa ya da önbellekten eski sayfa geldiyse: açılana kadar yeniden dener (önbelleği atlatarak)
  const [cerceveNo, setCerceveNo] = useState(0);
  useEffect(() => { if (siteHazir) return undefined; const z = setTimeout(() => setCerceveNo(Date.now()), cerceveNo ? 15000 : 7000); return () => clearTimeout(z); }, [siteHazir, cerceveNo]);
  const siteAc = (yol = '/') => { siteye('git', { yol }); git('site'); };
  const sonBolum = useRef('/'); // "+ Ürün ekle" en son girilen bölüme döner (sandviç, yemek, kahvaltı…); oradan Geri ana ekrana

  // ---- Adisyon numarası: ilk ürünle birlikte alınır; gönderilmezse sonraki siparişte kullanılır ----
  const noIstegi = useRef(false);
  useEffect(() => {
    if ((yer === 'masa' && masa) || no || !dolu || noIstegi.current) return;
    noIstegi.current = true;
    supabase.rpc('tezgah_no_al').then(({ data: n, error }) => {
      noIstegi.current = false;
      if (error || !n) return; // gönderirken sunucu verir
      yaz(NO, { gun: bugun(), no: n });
      setNo(n);
    });
  }, [dolu, yer, masa, no]);

  // ---- Sipariş satırları ----
  const icecekSatiri = (p, cay) => ({ key: `p:${p.id}:${cay || ''}`, ad: cay ? okunurAd(p).replace(/^Çay (.+)$/, '$1 Çay') : okunurAd(p), cay, cayli: !!cay, parcalar: [{ p, adet: 1 }] });
  const satirEkle = (s, n = 1) => setSepet((l) => (l.some((x) => x.key === s.key) ? l.map((x) => (x.key === s.key ? { ...x, adet: x.adet + n } : x)) : [...l, { ...s, adet: n }]));
  const adetDegis = (key, d) => { if (key.startsWith('w:')) siteye('adet', { uid: key.slice(2), fark: d }); else setSepet((l) => l.map((x) => (x.key === key ? { ...x, adet: x.adet + d } : x)).filter((x) => x.adet > 0)); };
  const cayDegis = (s, c) => {
    if (s.uid) { setCaylar((o) => ({ ...o, [s.uid]: c })); return; }
    if (s.cay === c) return;
    const y = icecekSatiri(s.parcalar[0].p, c);
    setSepet((l) => { const var_ = l.find((x) => x.key === y.key); return var_ ? l.filter((x) => x.key !== s.key).map((x) => (x.key === y.key ? { ...x, adet: x.adet + s.adet } : x)) : l.map((x) => (x.key === s.key ? { ...y, adet: s.adet } : x)); });
  };
  // Fiyat kasada değiştiyse siparişteki de güncel fiyattan hesaplanır
  const siteSatirlari = useMemo(() => site.kalemler.map((k, i) => { const uid = site.sepet[i]?.uid; return siteSatiri(uid, k, caylar[uid], products, web); }),
    [site, caylar, products, web?.menu, web?.ol, web?.ayarlar]); // eslint-disable-line react-hooks/exhaustive-deps
  const satirlar = [...siteSatirlari, ...sepet.map((s) => ({ ...s, parcalar: s.parcalar.map((x) => ({ ...x, p: byId.get(String(x.p.id)) || x.p })) }))];
  const toplam = satirlar.reduce((n, s) => n + satirTutar(s) * s.adet, 0);
  const bosalt = () => { setSepet([]); setSite(BOS_SITE); setCaylar({}); setMasa(null); setYer(null); siteye('temizle'); };
  // Son ürün de çıkarıldıysa kategorilere dön
  useEffect(() => { if (!dolu && ekran === 'siparis') { setYer(null); setMasa(null); siteAc(); } }, [dolu, ekran]); // eslint-disable-line react-hooks/exhaustive-deps
  const ekAdet = sepet.reduce((n, s) => n + s.adet, 0);
  const ekTutar = satirlar.reduce((n, s) => n + (s.web ? 0 : satirTutar(s) * s.adet), 0);
  useEffect(() => { if (siteHazir) siteye('ek', { adet: ekAdet, tutar: ekTutar }); }, [siteHazir, siteye, ekAdet, ekTutar]);

  // ---- Gönder ----
  const denemeId = useRef(null);
  async function gonder() {
    if (gonderiyor || !satirlar.length || !yer) return;
    const oturan = yer === 'masa' && !!masa; // o masanın hesabına yazılır; paket ve henüz oturmayan numarayla kasaya düşer
    const burada = yer === 'masa' && !masa; // masa sonra hazırlama ekranından seçilir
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
    // Paket olduğu kasadaki kartta tezgahtarın adının önünde yazar
    const istek = supabase.rpc('tezgah_gonder', { p: { id, kim: oturan ? kim : `${burada ? 'Burada' : 'Paket'} · ${kim}`, no: oturan ? null : no, masa: oturan ? masa : null, toplam, kalemler, icecekler } });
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
    masaGorulen.current = false;
    setGitti({ id, no: sonuc.data?.no, masa: oturan ? masa : null, tezgahMasa: oturan ? null : sonuc.data?.masa || null, burada, icecekler, toplam, satirlar, idler: kalemler.map((k) => String(k.id)) });
    setKonan({});
    bosalt();
    git('hazirla');
  }
  // Sepet değiştiyse yeni gönderim sayılır (önceki denemenin kaydı varsa onunla karışmasın)
  const imza = JSON.stringify(satirlar.map((s) => [s.key, s.adet, s.cay])) + (yer || '') + (masa || '');
  const sonImza = useRef(imza);
  useEffect(() => { if (sonImza.current !== imza) { sonImza.current = imza; denemeId.current = null; } }, [imza]);

  // ---- Ödeme durumu: kasa ödemeyi alınca hazırlama ekranında görünür ----
  const masaGorulen = useRef(false);
  const gorulen = useRef({});
  const tasiniyor = useRef(false);
  const odemeDurumu = () => {
    if (!gitti) return null;
    if (gitti.masa) { // masanın hesabındaki bu siparişin ürünleri kasada kapanınca ödenmiştir
      if (tasiniyor.current) return 'bekliyor';
      const duruyor = (orders[gitti.masa] || []).some((i) => gitti.idler.includes(String(i.id)));
      if (duruyor) masaGorulen.current = true;
      return !duruyor && masaGorulen.current ? 'odendi' : 'bekliyor';
    }
    const h = tezgah.haberler.find((x) => x.id === gitti.id);
    const e = gorulen.current[gitti.id];
    // Ödenen kart kasada kapatılınca listeden düşer: bir kez görüldüyse ödenmiş sayılır
    const d = h ? (h.durum === 'odendi' || h.durum === 'tamam' ? 'odendi' : h.durum === 'kapandi' ? 'kapandi' : 'bekliyor') : e ? (e === 'bekliyor' ? 'odendi' : e) : 'bekliyor';
    if (h) gorulen.current[gitti.id] = d;
    return d;
  };
  const odeme = odemeDurumu();
  const hazir = () => { setGitti(null); setKonan({}); sonBolum.current = '/menu/sandvic'; siteAc('/menu/sandvic'); };

  // Kasaya yazılmış sipariş başka masaya geçer: önce yeni masaya eklenir, sonra eskisinden silinir (yarıda kalırsa ürün kaybolmaz).
  // Henüz oturmamış müşterinin numaralı siparişi de böyle masasına geçer (kasadaki numaralı kart masa haberine döner).
  async function masaTasi(yeni) {
    const eski = gitti?.masa || gitti?.tezgahMasa;
    setPencere(null);
    if (!eski || yeni === eski || tasiniyor.current) return;
    tasiniyor.current = true;
    try {
      const { data: durum, error: okuHata } = await supabase.from('table_state').select('items').eq('table_name', eski).maybeSingle();
      if (okuHata) throw okuHata;
      const kalemler = (durum?.items || orders[eski] || []).filter((i) => gitti.idler.includes(String(i.id)));
      if (!kalemler.length) { soyle(gitti.masa ? 'Bu hesap kasada kapanmış, masa değişmedi' : 'Bu sipariş kasada kapanmış, masa seçilemedi'); return; }
      for (const k of kalemler) { const { error } = await supabase.rpc('append_order_item', { p_table_name: yeni, p_item: k }); if (error) throw error; }
      for (const k of kalemler) { const { error } = await supabase.rpc('remove_order_item', { p_table_name: eski, p_item_id: k.id }); if (error) throw error; }
      if (gitti.masa) await supabase.from('tezgah_haber').update({ masa: yeni }).eq('id', gitti.id);
      else {
        const h = tezgah.haberler.find((x) => x.id === gitti.id);
        const icecek = h?.icecekler || gitti.icecekler || [];
        await supabase.from('tezgah_haber').update({ tip: 'masa', masa: yeni, durum: icecek.some((x) => !x.bitti) ? 'acik' : 'tamam' }).eq('id', gitti.id);
      }
      masaGorulen.current = false;
      setGitti((x) => (x ? { ...x, masa: yeni, tezgahMasa: null, burada: false } : x));
      soyle(`${masaKisa(yeni)} hesabına geçti`);
    } catch (e) {
      console.error('masa değiştirilemedi:', e.message);
      soyle('Masa değişmedi. Kasaya söyle, iki masaya da baksın');
    } finally { tasiniyor.current = false; }
  }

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
  const cikis = () => { kullaniciDegistir(); };
  siteOlay.current = (d) => {
    if (d.t === 'hazir') { setSiteHazir(true); menuYolla(); siteye('kisi', { ad: kim }); siteye('ek', { adet: ekAdet, tutar: ekTutar }); siteye('baslat', { sepet: siteRef.current.sepet }); }
    else if (d.t === 'sepet' && Array.isArray(d.sepet) && Array.isArray(d.kalemler)) setSite({ sepet: d.sepet, kalemler: d.kalemler });
    else if (d.t === 'sepeteGit') { if (typeof d.yol === 'string' && d.yol.startsWith('/menu/')) sonBolum.current = d.yol; if (ekran === 'site') git('siparis'); }
    else if (d.t === 'kisi') setSor({ baslik: kim, secenekler: [...(kullanici?.id ? [{ ad: 'Şifre değiştir', is: () => setPencere('sifre') }] : []), { ad: 'Kullanıcı değiştir', is: cikis }, { ad: 'Oturumu kapat', koyu: true, is: cikis }] });
    else if (d.t === 'tukendi' && web?.aktif) {
      const p = basilanUrun(d, products, web);
      if (p) tukendiYap(p); else soyle('Hazır sandviçte biten malzemeyi ya da ekmeği işaretle');
    }
  };

  // ---- İçecekler: sipariş ekranında hızlı seçim, artıda hepsi ----
  const { sicak, soguk } = useMemo(() => icecekKartlari(products.filter((p) => p.kategori === 'İÇECEKLER' && aktifMi(p)), okunurAd), [products]);
  const icecekler = [...sicak, ...soguk];
  const kartUrunleri = (c) => (c.secenekler || [c]).map((x) => String(x.p.id));
  const varsayilan = ILK_FAVORI.map((re) => icecekler.find((c) => re.test(c.ad.toLocaleLowerCase('tr-TR')))).filter(Boolean).map((c) => c.key);
  const favKeyler = (favori || varsayilan).filter((k) => icecekler.some((c) => c.key === k));
  const favYaz = (yeni) => { setFavori(yeni); tezgahAyarYaz(FAVORI, yeni).catch(() => soyle('Kaydedilemedi')); };
  // Tutulan kutu parmağın altındaki kutunun yerine geçer. Kutular DOM'da yer değiştirmez (CSS order), yoksa dokunma kopar.
  const surukle = (e, k) => {
    if (e.button) return;
    e.preventDefault();
    let l = favKeyler;
    setTutulan(k);
    const oynat = (h) => {
      const hedef = document.elementFromPoint(h.clientX, h.clientY)?.closest('[data-fav]')?.dataset.fav;
      if (!hedef || hedef === k) return;
      const i = l.indexOf(hedef);
      l = l.filter((x) => x !== k);
      l.splice(i, 0, k);
      setFavori(l);
    };
    const birak = () => {
      window.removeEventListener('pointermove', oynat); window.removeEventListener('pointerup', birak); window.removeEventListener('pointercancel', birak);
      setTutulan(null);
      if (l !== favKeyler) favYaz(l);
    };
    window.addEventListener('pointermove', oynat); window.addEventListener('pointerup', birak); window.addEventListener('pointercancel', birak);
  };
  const icecekEkle = (c) => {
    const urunler = (c.secenekler || [c]).map((x) => x.p);
    if (urunler.every(bitti)) { soyle(`${c.ad} tükendi`); return; }
    if (c.ikon === 'b' || c.ikon === 'k') satirEkle(icecekSatiri(urunler[0], 'Normal')); // açık/demli satırında seçilir
    else if (c.secenekler) setSor({ baslik: c.ad, secenekler: c.secenekler.map((x) => ({ ad: x.ad, bitti: bitti(x.p), is: () => satirEkle(icecekSatiri(x.p)) })) });
    else satirEkle(icecekSatiri(c.p));
  };
  const kutuIci = (c, tk) => {
    const foto = c.p && fotolar.get(String(c.p.id));
    return <><i>{c.ikon ? <Bardak ikon={c.ikon} en={0.8} /> : foto ? <img src={foto} alt="" loading="lazy" draggable={false} onError={gizle} /> : null}</i><b>{c.ad}</b><small>{tk ? 'Tükendi' : TLk((c.secenekler || [c])[0].p.fiyat)}</small></>;
  };
  // Düzenlerken kutular: tutup sürükle, çarpıyla çıkar
  const duzenKutusu = (k) => {
    const c = icecekler.find((x) => x.key === k);
    return (
      <div key={k} data-fav={k} className={`tt-d tt-ic tasinir ${tutulan === k ? 'tutulan' : ''}`} style={{ order: favKeyler.indexOf(k) }} onPointerDown={(e) => surukle(e, k)}>
        {kutuIci(c)}
        <button type="button" className="tt-cikar" aria-label={`${c.ad} çıkar`} onPointerDown={(e) => e.stopPropagation()} onClick={() => favYaz(favKeyler.filter((x) => x !== k))}>×</button>
      </div>
    );
  };
  const icecekKutusu = (c, ekleme) => {
    const ids = kartUrunleri(c);
    const n = satirlar.reduce((t, s) => t + (s.parcalar.length === 1 && ids.includes(String(s.parcalar[0].p.id)) ? s.adet : 0), 0);
    const tk = (c.secenekler || [c]).every((x) => bitti(x.p));
    return (
      <Dugme key={c.key} className={`tt-ic ${n && !ekleme ? 'secili' : ''} ${tk ? 'bitti' : ''}`} aria-pressed={n > 0} onClick={() => { if (ekleme) { favYaz([...favKeyler, c.key]); git('siparis', true); } else icecekEkle(c); }}>
        {kutuIci(c, tk)}
        {!ekleme && n > 0 && <em>{n}</em>}
      </Dugme>
    );
  };

  // ---- Ekranlar ----
  const satirResmi = (s) => {
    if (s.sandvic) return <SandvicResmi satir={s} g={190} h={110} />;
    const p = s.parcalar.length === 1 ? s.parcalar[0].p : null;
    if (p && sicakIcecekMi(p)) return <Bardak p={p} cay={s.cay} en={0.8} />;
    const foto = p && fotolar.get(String(p.id));
    return foto ? <img src={foto} alt="" onError={gizle} /> : null;
  };
  // Kendin yap sandviçe dokununca o sandviç seçimleriyle açılır; kaydedince aynı satır güncellenir
  const duzenYolu = (s) => (s.uid && s.web?.tip === 'byo' ? `/yap/${s.web.boy === 'buyuk' ? 'buyuk' : 'kucuk'}/${encodeURIComponent(s.uid)}` : null);
  const satirCiz = (s) => {
    const yol = duzenYolu(s);
    return (
    <div key={s.key} className="tt-satir">
      <div className={yol ? 'tt-duzenlenir' : ''} onClick={yol ? () => siteAc(yol) : undefined} role={yol ? 'button' : undefined} aria-label={yol ? `${s.ad}, düzenle` : undefined}>
        <i className="tt-s-resim">{satirResmi(s)}</i>
        <div><b>{s.ad}</b>{s.not && <span>{s.not}</span>}{s.musteriNotu && <span>Not: {s.musteriNotu}</span>}{s.eksik && <span className="tt-eksik">Bir ürünü kasada bulunamadı, kasaya söyle</span>}<strong>{TLk(satirTutar(s) * s.adet)}</strong>{yol && <em className="tt-duzen-ipucu">Dokun, malzeme ekle/çıkar</em>}</div>
        <span onClick={(e) => e.stopPropagation()}><Sayac n={s.adet} ad={s.ad} eksi={() => adetDegis(s.key, -1)} arti={() => adetDegis(s.key, 1)} /></span>
      </div>
      {s.cayli && <div className="tt-secim">{CAY_TURLERI.map((c) => <Dugme key={c} aria-pressed={s.cay === c} className={s.cay === c ? 'on' : ''} onClick={() => cayDegis(s, c)}>{c}</Dugme>)}</div>}
    </div>
    );
  };
  const masaDolu = (ad) => (orders[ad] || []).some((i) => !i.note);
  let icerik = null;
  if (!dataLoaded) icerik = <p className="tt-bos">Açılıyor…</p>;
  else if (ekran === 'site') icerik = siteHazir ? null : <p className="tt-bos">Menü açılıyor…</p>;
  else if (ekran === 'siparis') {
    icerik = (
      <>
        <div className="tt-bas"><Dugme className="tt-cizgili" onClick={() => git('site')}>Geri</Dugme><h1>Sipariş</h1><Dugme className="tt-acik" onClick={() => siteAc(sonBolum.current)}>+ Ürün ekle</Dugme></div>
        <div className="tt-kaydir tt-siparis">
          <div className="tt-satirlar">{satirlar.map(satirCiz)}</div>
          <section>
            <div className="tt-h2-satir"><h2>İçecek ister misiniz?</h2><Dugme className={duzen ? 'tt-koyu' : 'tt-acik'} onClick={() => setDuzen(!duzen)}>{duzen ? 'Bitti' : 'Düzenle'}</Dugme></div>
            {duzen && <p className="tt-ipucu">Yerini değiştirmek için tutup sürükle, çıkarmak için çarpıya bas.</p>}
            {duzen
              ? <div className="tt-icler kucuk">{[...favKeyler].sort().map(duzenKutusu)}{favKeyler.length < EN_COK_FAVORI && <Dugme className="tt-ic arti" style={{ order: 99 }} onClick={() => git('icecekSec', true)}><i>+</i><b>Ekle</b></Dugme>}</div>
              : <div className="tt-icler kucuk">{favKeyler.map((k) => icecekKutusu(icecekler.find((c) => c.key === k)))}<Dugme className="tt-ic arti" aria-label="Bütün içecekler" onClick={() => git('icecek')}><i>+</i><b>Diğer</b></Dugme></div>}
          </section>
          <section ref={yerRef}>
            <h2>Paket mi, burada mı?</h2>
            <div className="tt-yer">{[['paket', 'Paket'], ['masa', 'Burada']].map(([k, ad]) => <Dugme key={k} aria-pressed={yer === k} className={yer === k ? 'on' : ''} onClick={() => { setYer(k); if (k === 'paket') setMasa(null); else setTimeout(() => yerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 60); }}>{ad}</Dugme>)}</div>
            {yer === 'masa' && <MasaSec secili={masa} dolu={masaDolu} sec={setMasa} />}
          </section>
        </div>
        <div className="tt-alt">
          <div className="tt-toplam"><span>Toplam</span><b>{TLk(toplam)}</b></div>
          <Dugme className="tt-kirmizi tt-ana" disabled={!dolu || gonderiyor} data-eksik={!yer} onClick={() => { if (!yer) yerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); else gonder(); }}>{gonderiyor ? 'Gönderiliyor…' : !yer ? 'Paket mi, burada mı?' : yer === 'masa' && !masa ? 'Henüz oturmadı, kasaya gönder' : 'Kasaya gönder'}</Dugme>
        </div>
      </>
    );
  } else if (ekran === 'icecek') {
    icerik = (
      <>
        <div className="tt-bas"><Dugme className="tt-cizgili" onClick={() => git('siparis')}>Geri</Dugme><h1>İçecekler</h1><span /></div>
        <div className="tt-kaydir"><div className="tt-icler buyuk">{icecekler.map((c) => icecekKutusu(c))}</div></div>
        <div className="tt-alt"><Dugme className="tt-kirmizi tt-ana" onClick={() => git('siparis')}>Tamam</Dugme></div>
      </>
    );
  } else if (ekran === 'icecekSec') {
    icerik = (
      <>
        <div className="tt-bas"><Dugme className="tt-cizgili" onClick={() => git('siparis', true)}>Geri</Dugme><h1>Hangisi eklensin?</h1><span /></div>
        <div className="tt-kaydir"><div className="tt-icler buyuk">{icecekler.filter((c) => !favKeyler.includes(c.key)).map((c) => icecekKutusu(c, true))}</div></div>
      </>
    );
  } else if (ekran === 'hazirla' && gitti) {
    icerik = <Hazirla gitti={gitti} odeme={odeme} konan={konan} setKonan={setKonan} masaAc={() => setPencere('masa')} hazir={hazir} />;
  }

  // Kasanın tezgaha yazdığı not ("43 çatal istiyor"): "Tamam" denene kadar en üstte durur
  const kasaNotu = tezgah.haberler.find((h) => h.tip === 'not' && h.durum === 'acik');
  const siteUst = (kasaNotu ? 84 : 0) * olcek.o;
  return (
    <>
    <iframe key={cerceveNo} ref={cerceve} className="tt-site" title="Perpa Sandviç menüsü" src={cerceveNo ? `${SITE_ADRES}&y=${cerceveNo}` : SITE_ADRES} style={{ top: siteUst, height: `calc(100% - ${siteUst}px)`, visibility: ekran === 'site' && siteHazir ? 'visible' : 'hidden' }} />
    <div className={`tt-kok ${ekran === 'site' ? 'sitede' : ''}`} style={{ width: olcek.w, height: olcek.h, zoom: olcek.o }} onContextMenu={(e) => e.preventDefault()}>
      {kasaNotu && <div className="tt-serit"><Dugme className="tt-haber" onClick={() => tezgah.kapat(kasaNotu)}><span>Kasa: {(kasaNotu.maddeler || []).join(', ')}</span><em>Tamam</em></Dugme></div>}
      {icerik}
      {sor && (
        <div className="tt-perde" onClick={() => setSor(null)}>
          <div className="tt-sor" role="dialog" aria-modal="true" aria-label={sor.baslik} onClick={(e) => e.stopPropagation()}>
            <h2>{sor.baslik}</h2>
            <div style={{ gridTemplateColumns: `repeat(${sor.secenekler.length}, minmax(0, 1fr))` }}>
              {sor.secenekler.map((x) => <Dugme key={x.ad} disabled={x.bitti} className={`${x.koyu ? 'tt-kirmizi' : 'tt-acik'} ${x.bitti ? 'bitti' : ''}`} onClick={() => { setSor(null); x.is?.(); }}><b>{x.ad}</b>{(x.bitti || x.alt) && <small>{x.bitti ? 'Tükendi' : x.alt}</small>}</Dugme>)}
            </div>
          </div>
        </div>
      )}
      {pencere === 'masa' && gitti && (
        <div className="tt-perde" onClick={() => setPencere(null)}>
          <div className="tt-sor" role="dialog" aria-modal="true" aria-label={gitti.masa ? 'Masa değiştir' : 'Masa seç'} onClick={(e) => e.stopPropagation()}><h2>Hangi masa?</h2><MasaSec secili={gitti.masa} dolu={masaDolu} sec={masaTasi} /></div>
        </div>
      )}
      {pencere === 'sifre' && <SifreDegistir kim={kim} kapat={() => setPencere(null)} soyle={soyle} />}
      {olcek.yan && <p className="tt-yan">Tableti dik çevir</p>}
      {toast && <div className="tt-toast" role="status">{toast}</div>}
    </div>
    </>
  );
}

function MasaSec({ secili, dolu, sec }) {
  const kare = (ad, n, yer, cift = '') => <Dugme key={ad} style={yer} aria-pressed={secili === ad} className={`tt-masa ${cift} ${secili === ad ? 'secili' : ''} ${dolu(ad) ? 'dolu' : ''}`} onClick={() => sec(ad)}><b>{n}</b>{dolu(ad) ? 'Dolu' : 'Boş'}</Dugme>;
  return (
    <div className="tt-masalar">
      <h3>Salon</h3><div className="tt-salon">{SALON.map(([n, s, r, cift]) => kare(`Masa ${n}`, n, { gridColumn: s, gridRow: r }, cift))}</div>
      <h3>Alt kat</h3><div>{ALT_KAT.map((n) => kare(`Alt Masa ${n}`, n))}</div>
    </div>
  );
}

// Tezgahtar kendi Hippos şifresini değiştirir. Pencere üstte durur ki klavye kapatmasın.
function SifreDegistir({ kim, kapat, soyle }) {
  const [eski, setEski] = useState('');
  const [yeni, setYeni] = useState('');
  const [tekrar, setTekrar] = useState('');
  const [hata, setHata] = useState('');
  const [bekle, setBekle] = useState(false);
  async function kaydet(e) {
    e.preventDefault();
    if (bekle) return;
    if (yeni !== tekrar) { setHata('Yeni şifreler aynı değil'); return; }
    setBekle(true); setHata('');
    try { await sifreDegistir(eski, yeni); soyle('Şifren değişti'); kapat(); } catch (er) { setHata(er.message); setBekle(false); }
  }
  const alan = (ad, deger, degis, tur) => <label><span>{ad}</span><input type="password" value={deger} onChange={(e) => degis(e.target.value)} autoComplete={tur} autoCapitalize="none" spellCheck="false" /></label>;
  return (
    <div className="tt-perde ust">
      <form className="tt-sor tt-sifre" role="dialog" aria-modal="true" aria-label="Şifre değiştir" onSubmit={kaydet}>
        <h2>{kim}: şifre değiştir</h2>
        {alan('Şimdiki şifren', eski, setEski, 'current-password')}
        {alan('Yeni şifre (en az 6)', yeni, setYeni, 'new-password')}
        {alan('Yeni şifre tekrar', tekrar, setTekrar, 'new-password')}
        <p role="alert">{hata}</p>
        <div><Dugme className="tt-acik" onClick={kapat}><b>Vazgeç</b></Dugme><button type="submit" className="tt-d tt-kirmizi" disabled={bekle || !eski || !yeni || !tekrar}><b>{bekle ? 'Kaydediliyor…' : 'Kaydet'}</b></button></div>
      </form>
    </div>
  );
}

// Sandviçin bitmiş hâli: bütün malzemeleri yerinde, tek resim
function SandvicResmi({ satir, g, h }) {
  const kat = ekmekKati(ekmekBilgisi(satir.parcalar[0].p));
  const secim = satir.parcalar.slice(1).map((x) => ({ key: String(x.p.id), ad: okunurAd(x.p), adet: x.adet }));
  const { katlar, yukseklik } = sandvicDiz(kat, secim, 'siki');
  if (!katlar.length) return null;
  const o = Math.min(g / (kat.kucuk ? 760 : 960), h / yukseklik);
  return (
    <div className="tt-sahne" aria-hidden="true" style={{ height: h }}><div style={{ width: g, height: yukseklik * o }}>
      {katlar.map((k) => <img key={k.key} src={k.src} alt="" style={{ left: g / 2 + (k.x - SAHNE_G / 2) * o, bottom: k.alt * o, width: k.w * o, height: k.h * o, zIndex: k.z, transform: k.ayna ? 'scaleX(-1)' : undefined }} />)}
    </div></div>
  );
}

// Kasaya gitti, tezgahtar buradan bakarak hazırlar: üstte sandviçin bitmiş hâli, altında fiş gibi liste.
// İki ve daha çok sandviçte fiş ortadan ikiye bölünür: biri solda biri sağda, iki tezgahtar aynı anda yapar. Satıra dokununca üstü çizilir (zorunlu değil).
function Hazirla({ gitti, odeme, konan, setKonan, masaAc, hazir }) {
  const degis = (k) => setKonan((o) => ({ ...o, [k]: !o[k] }));
  // En büyük boyla başlar, ekrana sığmadıkça küçülür (4: resim de kalkar); kaydırma ancak ona da sığmazsa
  const kutu = useRef(null);
  const [sik, setSik] = useState(0);
  useLayoutEffect(() => { const k = kutu.current; if (k && sik < 4 && k.scrollHeight > k.clientHeight + 2) setSik(sik + 1); }, [sik, gitti]);
  const { masa } = gitti;
  const od = odeme === 'odendi' ? ['iyi', 'Ödendi'] : odeme === 'kapandi' ? ['', 'Kasada kapatıldı'] : ['bekle', 'Ödenmedi'];
  const satir = (k, ad, n) => <button type="button" key={k} aria-pressed={!!konan[k]} className={`tt-f-satir ${konan[k] ? 'kondu' : ''}`} onClick={() => degis(k)}><span>{ad}</span>{n > 1 && <b>×{n}</b>}</button>;
  const sandvicler = gitti.satirlar.filter((s) => s.sandvic);
  const iki = sandvicler.length > 1;
  const icecekMi = (s) => s.parcalar.length > 0 && s.parcalar.every((x) => x.p.kategori === 'İÇECEKLER');
  const icecekler = gitti.satirlar.filter((s) => !s.sandvic && icecekMi(s));
  const diger = gitti.satirlar.filter((s) => !s.sandvic && !icecekMi(s));
  // Ekmek en üstte, malzemeler ekmeğe konma sırasıyla (sürülenler ekmeğin hemen altında). Kendin yapta ekmek zaten başlıkta yazar
  const malzemeler = (s) => [...(s.web?.tip === 'byo' ? [] : [s.parcalar[0]]), ...s.parcalar.slice(1).map((x) => [x, diziSirasi(okunurAd(x.p))]).sort((a, b) => a[1] - b[1]).map(([x]) => x)];
  return (
    <div className={`tt-hazirla ${sik > 2 ? 'dar' : ''}`}>
      <header>
        {/* Müşteri kasada bunu söyler: pakette sipariş numarası, burada yiyende masası (kasadaki kartta da aynısı yazar) */}
        <div className="tt-numara"><b>Müşteriye söyle:</b><strong className={masa ? 'uzun' : ''}>{masa ? masaKisa(masa) : gitti.no}</strong><span>{masa ? '' : gitti.burada ? 'Burada · ' : 'Paket · '}{TLk(gitti.toplam)}</span></div>
        {(masa || gitti.tezgahMasa) && <Dugme className="tt-cizgili" onClick={masaAc}>Masa değiştir</Dugme>}{/* her siparişte: paket ya da henüz oturmayan da masaya geçebilir */}
        <em className={od[0]} role="status">{od[1]}</em>
      </header>
      <div className="tt-h-kaydir" ref={kutu}>
        <div className={`tt-fis sik${sik}`}>
          <div className={iki ? 'tt-f-iki' : ''}>{sandvicler.map((s) => (
            <section key={s.key}>
              {sik < 4 && <SandvicResmi satir={s} g={iki ? 322 : 676} h={(iki ? [190, 150, 118, 96] : [330, 270, 210, 150])[sik]} />}
              <h2><span>{s.ad.split(', ').map((x) => <i key={x}>{x}</i>)}</span>{s.adet > 1 && <b>×{s.adet}</b>}</h2>
              {malzemeler(s).map((x) => satir(`${s.key}:${x.p.id}`, x === s.parcalar[0] ? `${okunurAd(x.p)} Ekmek`.replace(/ekmek ekmek$/i, 'Ekmek') : okunurAd(x.p), x.adet))}
              {s.musteriNotu && <p>Not: {s.musteriNotu}</p>}
            </section>
          ))}</div>
          {diger.length > 0 && <section>{diger.map((s) => <div key={s.key}>{satir(s.key, s.ad, s.adet)}{s.not && <small>{s.not}</small>}{s.musteriNotu && <p>Not: {s.musteriNotu}</p>}</div>)}</section>}
          {icecekler.length > 0 && <section><h2>İçecek</h2>{icecekler.map((s) => <div key={s.key}>{satir(s.key, `${s.ad}${s.cayli ? ` (${s.cay})` : ''}`, s.adet)}{s.musteriNotu && <p>Not: {s.musteriNotu}</p>}</div>)}</section>}
        </div>
      </div>
      <footer><Dugme className="tt-yesil tt-ana" onClick={hazir}>Hazır</Dugme></footer>
    </div>
  );
}
