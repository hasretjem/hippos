// Web sitesinden gelen siparişler: 8 sn'de bir bekleyenleri sorar, zil çalar, onay/red yapar.
// Ayrıca kasadaki ürünler değişince web menüsünü (birkaç saniye bekleyip) yeniden yayınlar.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { webAktif, webAyarKaydet, webAyarlar, webBekleyenler, webKarar, webMenuOku, webMenuYayinla, webPaketAc, webSustur } from './webApi';
import { bugunTarih, ekmekUrunuMu, hazirSandvicSirasi, kahvaltiFiyatSirasi, siparisFirindakiEkmekler, siparisiKalemlereCevir, siparisNotu, malzemeEsleri, siparisTukenenler, siteMenusu, stokAnahtari, tukendiId, tukendiKalan, tukendiMi, webMenuOlustur } from './webMenu';
import { olYukle } from '../pages/OnlineSiparis/olVeri';
import { supabase } from '../services/supabase';
import { yazdirIste } from './otoYazdir';
import { rowToProduct } from '../hooks/useHipposData';

const SORMA_ARALIGI = 8000;
const ZIL_ARALIGI = 10000;
const SON_YAYIN = 'hippos_web_menu_son_yayin';

// Ses dosyası yok: tarayıcının kendi ses üreticisiyle iki tonlu "ding-dong".
let sesBaglami = null;
function zilCal() {
  try {
    sesBaglami = sesBaglami || new (window.AudioContext || window.webkitAudioContext)();
    if (sesBaglami.state === 'suspended') sesBaglami.resume();
    const t0 = sesBaglami.currentTime;
    [[880, 0], [660, 0.28], [880, 0.7], [660, 0.98]].forEach(([frekans, bas]) => {
      const o = sesBaglami.createOscillator();
      const g = sesBaglami.createGain();
      o.type = 'sine';
      o.frequency.value = frekans;
      g.gain.setValueAtTime(0.0001, t0 + bas);
      g.gain.exponentialRampToValueAtTime(0.5, t0 + bas + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + bas + 0.26);
      o.connect(g).connect(sesBaglami.destination);
      o.start(t0 + bas);
      o.stop(t0 + bas + 0.3);
    });
  } catch { /* ses yoksa sessizce geç */ }
}

function ozet(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return String(h);
}

// sadeceStok (tezgah tableti): tükendi, hızlı stok ve fotoğraflar çalışır; web siparişi sorulmaz, zil çalmaz, site menüsü yayınlanmaz.
export default function useWebSiparis({ etkin, sadeceStok = false, products, packages, openPackage, setOrderItemsRemote }) {
  const calis = etkin && webAktif;
  const [bekleyenler, setBekleyenler] = useState([]);
  const [susturulan, setSusturulan] = useState(() => new Set());
  const [hata, setHata] = useState('');
  const [isleniyor, setIsleniyor] = useState(null);
  const [ayarlar, setAyarlar] = useState(null);
  const menuRef = useRef(null);

  // ---- Bekleyenleri sor ----
  const sor = useCallback(async () => {
    try {
      const liste = await webBekleyenler();
      // Sunucuda "açık paket" sütunu yoksa bu kasanın kendi kaydı kullanılır
      let yerel = {};
      try { yerel = JSON.parse(localStorage.getItem('hippos_web_acik_paket') || '{}'); } catch { /* */ }
      const yeni = Array.isArray(liste) ? liste.map((x) => (x.acik_paket || !yerel[x.id] ? x : { ...x, acik_paket: yerel[x.id] })) : [];
      // Değişiklik yoksa eski liste kalır: 8 sn'de bir bütün ekran boşuna yeniden çizilmesin
      setBekleyenler((eski) => (JSON.stringify(eski) === JSON.stringify(yeni) ? eski : yeni));
      setHata('');
    } catch (e) {
      setHata(e.message || 'Web siparişleri alınamadı');
    }
  }, []);
  useEffect(() => {
    if (!calis || sadeceStok) return undefined;
    sor();
    const t = setInterval(sor, SORMA_ARALIGI);
    return () => clearInterval(t);
  }, [calis, sadeceStok, sor]);

  // ---- Zil: susturulmamış bekleyen varsa 10 sn'de bir ----
  // Bir kasada susturulunca sunucuya yazılır; diğer kasalar bir sonraki sorguda (≤8 sn) susar.
  const calacak = bekleyenler.some((s) => !s.susturuldu && !susturulan.has(s.id));
  useEffect(() => {
    if (!calacak) return undefined;
    zilCal();
    const t = setInterval(zilCal, ZIL_ARALIGI);
    return () => clearInterval(t);
  }, [calacak]);
  const sustur = useCallback(() => {
    setSusturulan((s) => new Set([...s, ...bekleyenler.map((b) => b.id)]));
    webSustur().catch(() => { /* sunucu tarafı yoksa sadece bu kasada susar */ });
  }, [bekleyenler]);

  // ---- Web ürün ayarları + menü yayını ----
  const [ol, setOl] = useState(null);
  const ayarlariYenile = useCallback(async () => {
    try { setOl(await olYukle()); } catch { /* online sipariş verisi yoksa sandviçsiz devam */ }
    try { setAyarlar((await webAyarlar()) || {}); } catch { setAyarlar((a) => a || {}); }
  }, []);
  useEffect(() => { if (calis) ayarlariYenile(); }, [calis, ayarlariYenile]);
  // Diğer kasada değişen site ayarları (sipariş açık/kapalı, saatler, tükendiler, mutfak günü, ürün ayarları…)
  // 15 sn'de bir ve pencereye dönülünce gelir: her PC sayfa yenilemeden aynı ayarı görür.
  const ayarlariEsitle = useCallback(async () => {
    try {
      const y = await webAyarlar();
      if (!y || typeof y !== 'object') return;
      setAyarlar((a) => (a && JSON.stringify(a) === JSON.stringify(y) ? a : y));
    } catch { /* ağ yoksa sonra */ }
  }, []);
  useEffect(() => {
    if (!calis) return undefined;
    const t = setInterval(ayarlariEsitle, 15000);
    const gorunur = () => { if (document.visibilityState === 'visible') ayarlariEsitle(); };
    document.addEventListener('visibilitychange', gorunur);
    window.addEventListener('focus', gorunur);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', gorunur); window.removeEventListener('focus', gorunur); };
  }, [calis, ayarlariEsitle]);

  // Tek ürünün site ayarında sadece verilen alanları değiştirir (ör. { adet: true }); fotoğraf, yazı gibi diğerleri kalır.
  // Önce sunucudan taze okunur: başka kasada az önce yapılan değişiklik ezilmez. Yazmalar sıraya girer.
  const urunAyarSirasi = useRef(Promise.resolve());
  const urunAyarYaz = useCallback((key, patch) => {
    const is = urunAyarSirasi.current.catch(() => {}).then(async () => {
      const taze = await webAyarlar();
      if (!taze || typeof taze !== 'object') throw new Error('Site ayarları okunamadı');
      const yeni = Object.fromEntries(Object.entries({ ...(taze[key] || {}), ...patch }).filter(([, v]) => v !== '' && v != null));
      await webAyarKaydet(key, yeni);
      setAyarlar((a) => ({ ...(a || taze), [key]: yeni }));
    });
    urunAyarSirasi.current = is;
    return is;
  }, []);

  // ---- Tükendi (sadece Perpa Sandviç sitesi; kasada satış serbest). Sabah kendiliğinden açılır. ----
  // dk verilirse süreli tükendi (ekmekler): o kadar dakika sonra sitede kendiliğinden açılır. dk === 0: süreyi kaldır.
  // Soğuk Sandviç malzemesi Büyük/Küçük tarafta ayrı ürün: birinde tükendi yapınca eşi de aynı olur (ekmekler hariç)
  const urunlerRef = useRef(products);
  urunlerRef.current = products;
  const esIdleri = (p) => {
    const id = tukendiId(p);
    // Sandviç malzemesi Büyük ↔ Küçük ve kahvaltı (Kendi Tabağını Yap) malzemesiyle birlikte (ekmekler hariç)
    const liste = urunlerRef.current || [];
    const grup = new Map();
    malzemeEsleri(p, liste).forEach((x) => { grup.set(String(x.id), x); malzemeEsleri(x, liste).forEach((y) => grup.set(String(y.id), y)); });
    grup.delete(String(p.id));
    return [id, ...[...grup.values()].map(tukendiId)];
  };
  const tkKaydet = (a, idler, durum, dk) => {
    if (Array.isArray(idler)) { let s = a; idler.forEach((i) => { s = tkKaydetTek(s, i, durum, dk); }); return s; }
    return tkKaydetTek(a, idler, durum, dk);
  };
  const tkKaydetTek = (a, id, durum, dk) => {
    const bugun = bugunTarih();
    const simdi = Date.now();
    const tk = {};
    const sure = {};
    Object.entries(a?.tukendi || {}).forEach(([k, v]) => { if (v === bugun) tk[k] = v; });
    Object.entries(a?.tukendiSure || {}).forEach(([k, v]) => { if (tk[k] && v > simdi) sure[k] = v; });
    // Süresi dolmuş tükendiler de temizlenir
    Object.keys(tk).forEach((k) => { if ((a?.tukendiSure || {})[k] && !sure[k]) delete tk[k]; });
    if (durum) tk[id] = bugun; else { delete tk[id]; delete sure[id]; }
    if (durum && dk > 0) sure[id] = simdi + dk * 60000;
    if (durum && dk === 0) delete sure[id];
    webAyarKaydet('tukendi', tk).catch((e) => console.error('tükendi kaydedilemedi:', e.message));
    webAyarKaydet('tukendiSure', sure).catch((e) => console.error('tükendi süresi kaydedilemedi:', e.message));
    return { ...(a || {}), tukendi: tk, tukendiSure: sure };
  };
  // Ekmeğe elle tükendi / süre verilince ya da tükendi kaldırılınca eski "N kaldı" sayısı silinir:
  // fırından yeni ekmek çıkınca eski sayı geri gelmesin, 0'da kalan sayı da ekmeği sitede kapalı tutmasın
  const ekmekStokSil = (p) => {
    if (!ekmekUrunuMu(p)) return;
    const k = stokAnahtari(p, urunlerRef.current || []);
    if (!Number.isFinite(stokRef.current[k])) return;
    const y = { ...stokRef.current };
    delete y[k];
    stokYaz(y);
    supabase.from('hizli_stok').delete().eq('urun_id', k).then(({ error }) => { if (error) console.error('ekmek stoku silinemedi:', error.message); });
  };
  const tukendiDegis = useCallback((p) => {
    if (!p) return;
    ekmekStokSil(p);
    setAyarlar((a) => tkKaydet(a, esIdleri(p), !tukendiMi(a, p)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tukendiSureVer = useCallback((p, dk) => {
    if (!p) return;
    ekmekStokSil(p);
    setAyarlar((a) => tkKaydet(a, tukendiId(p), true, dk));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Süreli tükendi varken 15 sn'de bir yeniden hesapla (kalan dk ve süre dolunca açılma)
  const [tik, setTik] = useState(0);
  const sureVar = Object.values(ayarlar?.tukendiSure || {}).some((v) => v > Date.now());
  useEffect(() => {
    if (!sureVar) return undefined;
    const t = setInterval(() => setTik((x) => x + 1), 15000);
    return () => clearInterval(t);
  }, [sureVar]);
  // Az porsiyon tükenince tam porsiyon da tükendi görünür
  const azlar = useMemo(() => new Map((products || []).filter((x) => x.isAzVariant && x.parentId != null).map((x) => [String(x.parentId), x])), [products]);
  const tukendi = useCallback((p) => {
    if (tukendiMi(ayarlar, p)) return true;
    const az = p && !p.isAzVariant ? azlar.get(String(p.id)) : null;
    return !!az && tukendiMi(ayarlar, az);
  }, [ayarlar, tik, azlar]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Hızlı stok: tükendi rozetine dokun → 1–7 adet. Kasada her satışta düşer, adisyondan silinince geri artar,
  // web siparişi onaylanınca düşer. 0 olunca ürün kasada ve sitede tükendi olur. Sadece o gün geçerli (Hippos: hizli_stok).
  const [stok, setStok] = useState({});
  const stokRef = useRef({});
  const stokYaz = (yeni) => { stokRef.current = yeni; setStok(yeni); };
  const stokOku = useCallback(async () => {
    const { data, error } = await supabase.from('hizli_stok').select('urun_id, kalan, tarih').eq('tarih', bugunTarih());
    if (error) throw error;
    const m = {};
    (data || []).forEach((r) => { m[String(r.urun_id)] = Number(r.kalan) || 0; });
    return m;
  }, []);
  useEffect(() => {
    if (!calis) return undefined;
    let iptal = false;
    const yukle = () => stokOku().then((m) => { if (!iptal) stokYaz(m); }).catch((e) => console.error('hızlı stok okunamadı:', e.message));
    yukle();
    const kanal = supabase.channel('hizli_stok_degisim')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hizli_stok' }, (ev) => {
        const y = { ...stokRef.current };
        if (ev.eventType === 'DELETE') delete y[String(ev.old?.urun_id)];
        else if (ev.new?.tarih === bugunTarih()) y[String(ev.new.urun_id)] = Number(ev.new.kalan) || 0;
        else delete y[String(ev.new?.urun_id)];
        stokYaz(y);
      })
      .subscribe();
    const gorunur = () => { if (document.visibilityState === 'visible') yukle(); };
    document.addEventListener('visibilitychange', gorunur);
    return () => { iptal = true; supabase.removeChannel(kanal); document.removeEventListener('visibilitychange', gorunur); };
  }, [calis, stokOku]);
  const anahtarOf = (p) => stokAnahtari(p, urunlerRef.current || []);
  const urunOf = (anahtar) => (urunlerRef.current || []).find((x) => String(x.id) === String(anahtar)) || null;
  // Tükendi durumunu sadece gerekiyorsa değiştirir (ürün ve eşleri)
  const tkAyarla = (p, durum) => {
    if (!p) return;
    setAyarlar((a) => (tukendiMi(a, p) === durum ? a : tkKaydet(a, esIdleri(p), durum)));
  };
  const stokVar = Object.keys(stok).length > 0;
  const stokKalan = useCallback((p) => {
    if (!p || !stokVar) return null; // bugün hızlı stok girilmemişse hesap yok
    const v = stok[anahtarOf(p)];
    return Number.isFinite(v) ? v : null;
  }, [stok]); // eslint-disable-line react-hooks/exhaustive-deps
  // n: adet (ürün yeniden satışa açılır) · null: limiti kaldır (ürün normal satışa döner)
  const stokSec = useCallback(async (p, n) => {
    if (!p) return;
    const k = anahtarOf(p);
    const y = { ...stokRef.current };
    if (n == null) delete y[k]; else y[k] = n;
    stokYaz(y);
    tkAyarla(p, false);
    const sorgu = n == null
      ? supabase.from('hizli_stok').delete().eq('urun_id', k)
      : supabase.from('hizli_stok').upsert({ urun_id: k, kalan: n, tarih: bugunTarih(), guncelleme: new Date().toISOString() });
    const { error } = await sorgu;
    if (error) console.error('hızlı stok kaydedilemedi:', error.message);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Bir adet düşer; düştüyse true (kalan zaten 0 ya da stok yoksa false). 0'a inince tükendi.
  const stokDus = useCallback((anahtar, adet = 1) => {
    const k = anahtar == null ? null : String(anahtar);
    const v = k != null ? stokRef.current[k] : undefined;
    if (!Number.isFinite(v) || v <= 0) return false;
    const yeni = Math.max(0, v - adet);
    stokYaz({ ...stokRef.current, [k]: yeni });
    if (yeni === 0) tkAyarla(urunOf(k), true);
    supabase.rpc('hizli_stok_degis', { p_id: k, p_fark: -adet }).then(({ data, error }) => {
      if (error) { console.error('hızlı stok düşülemedi:', error.message); return; }
      if (Number.isFinite(data) && stokRef.current[k] !== data) {
        stokYaz({ ...stokRef.current, [k]: data });
        if (data === 0) tkAyarla(urunOf(k), true);
      }
    });
    return true;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Adisyondan silinen ürün: stok geri artar; 0'dan çıkınca tükendi kalkar
  const stokArtir = useCallback((anahtar, adet = 1) => {
    const k = anahtar == null ? null : String(anahtar);
    const v = k != null ? stokRef.current[k] : undefined;
    if (!Number.isFinite(v)) return;
    stokYaz({ ...stokRef.current, [k]: v + adet });
    if (v === 0) tkAyarla(urunOf(k), false);
    supabase.rpc('hizli_stok_degis', { p_id: k, p_fark: adet }).then(({ error }) => { if (error) console.error('hızlı stok artırılamadı:', error.message); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Web siparişi kalemleri (pid taşır): stoklu ürünler birer birer düşer; isaretle ise kaleme hs yazılır (silinince geri artsın)
  const stokDusKalemler = (items, isaretle) => {
    (items || []).forEach((i) => {
      if (i.note || i.pid == null) return;
      const p = urunOf(i.pid);
      const k = p ? anahtarOf(p) : String(i.pid);
      if (stokDus(k) && isaretle) i.hs = k;
    });
  };
  const tukendiKalanDk = useCallback((p) => { const ms = tukendiKalan(ayarlar, p); return ms == null ? null : Math.max(1, Math.ceil(ms / 60000)); }, [ayarlar, tik]); // eslint-disable-line react-hooks/exhaustive-deps
  // Mutfak menüyü gönderdi: site o günün sıcak yemeklerini gösterir
  const mutfakGonderildi = useCallback(() => {
    const m = { tarih: bugunTarih() };
    setAyarlar((a) => ({ ...(a || {}), mutfak: m }));
    webAyarKaydet('mutfak', m).catch((e) => console.error('mutfak günü kaydedilemedi:', e.message));
  }, []);

  const menu = useMemo(() => (ayarlar && products?.length ? webMenuOlustur(products, ayarlar, ol, stok) : null), [products, ayarlar, ol, stok]);
  menuRef.current = menu;
  const ayarlarRef = useRef(ayarlar);
  ayarlarRef.current = ayarlar;
  const olRef = useRef(ol);
  olRef.current = ol;
  // Tek seferlik: kahvaltı ürünlerini fiyata göre artan sırala (9 Aralık isteği)
  const kahvaltiSiraYapildi = useRef(false);
  useEffect(() => {
    if (!calis || sadeceStok || !menu || !ayarlar || ayarlar.siralama?.kahvaltiFiyat1 || kahvaltiSiraYapildi.current) return;
    kahvaltiSiraYapildi.current = true;
    webAyarKaydet('siralama', kahvaltiFiyatSirasi(menu, ayarlar.siralama || {}))
      .then(() => ayarlariYenile())
      .catch((e) => console.error('kahvaltı sıralaması kaydedilemedi:', e.message));
  }, [calis, menu, ayarlar, ayarlariYenile]);
  // Tek seferlik: hazır sandviçlerin baştaki sırası (30 Aralık isteği); altı sandviç de menüye girince yazılır
  const hazirSiraYapildi = useRef(false);
  useEffect(() => {
    if (!calis || sadeceStok || !menu || !ayarlar || ayarlar.siralama?.hazirSira1 || hazirSiraYapildi.current) return;
    const yeni = hazirSandvicSirasi(menu, ayarlar.siralama || {});
    if (!yeni) return;
    hazirSiraYapildi.current = true;
    webAyarKaydet('siralama', yeni)
      .then(() => ayarlariYenile())
      .catch((e) => { hazirSiraYapildi.current = false; console.error('hazır sandviç sırası kaydedilemedi:', e.message); });
  }, [calis, menu, ayarlar, ayarlariYenile]);
  useEffect(() => {
    if (!calis || sadeceStok || !menu) return undefined;
    const t = setTimeout(async () => {
      // Ürünler veritabanından taze okunur: bu kasa uzun süre açık kalıp ürün değişikliklerini
      // (ör. mutfağın günün menüsü) kaçırmış olsa bile siteye eski yemekler gitmez.
      // Okunamazsa hiç yayınlanmaz (eski listeyle doğru menünün üstüne yazmamak için).
      // Site ayarları da yayından hemen önce sunucudan taze okunur: bu kasa eski ayarla (ör. "sipariş alımı kapalı")
      // açık kalmış olsa bile başka PC'de/telefonda yapılan değişikliği ezmez. Okunamazsa yayın atlanır.
      let tazeMenu = null;
      try {
        const [{ data, error }, tazeAyar, tazeStok] = await Promise.all([supabase.from('products').select('*'), webAyarlar(), stokOku().catch(() => stokRef.current)]);
        if (error) throw error;
        if (!tazeAyar || typeof tazeAyar !== 'object') throw new Error('site ayarları okunamadı');
        if (JSON.stringify(tazeAyar) !== JSON.stringify(ayarlarRef.current || {})) setAyarlar(tazeAyar);
        if (data?.length) tazeMenu = siteMenusu(webMenuOlustur(data.map(rowToProduct), tazeAyar, olRef.current, tazeStok)); // tablete özel malzemeler sitede yok
      } catch (e) { console.error('web menü: ürünler/ayarlar okunamadı, yayın atlandı:', e.message); }
      if (!tazeMenu) return;
      const metin = JSON.stringify(tazeMenu);
      const iz = ozet(metin);
      let son = null;
      try { son = localStorage.getItem(SON_YAYIN); } catch { /* */ }
      if (son === iz) return;
      try {
        // Sitedeki menü daha yeni bir Hippos sürümünden geldiyse bu sekme eski koddadır: yazma, sayfayı yenile
        const uzak = await webMenuOku().catch(() => null);
        if (Number(uzak?.surum) > Number(tazeMenu.surum)) {
          let yenilendi = 0;
          try { yenilendi = Number(sessionStorage.getItem('hippos_menu_yenile')) || 0; } catch { /* */ }
          if (Date.now() - yenilendi > 10 * 60 * 1000) {
            try { sessionStorage.setItem('hippos_menu_yenile', String(Date.now())); } catch { /* */ }
            window.location.reload();
          }
          return;
        }
        await webMenuYayinla(tazeMenu);
        try { localStorage.setItem(SON_YAYIN, iz); } catch { /* */ }
      } catch (e) { console.error('web menü yayınlanamadı:', e.message); }
    }, 4000);
    return () => clearTimeout(t);
  }, [calis, menu]);

  // ---- Satış ekranında aç / onay / red ----
  // Sipariş onaylanmadan da pakete dökülüp satış ekranında açılabilir; hangi pakette açık olduğu
  // sunucuya yazılır, böylece diğer kasa ikinci bir paket açmaz, aynı pakete girer.
  const paketVarMi = (ad) => !!ad && (packages || []).some((p) => p.name === ad);

  async function pakeDok(siparis, stokDusur = false) {
    const { items, eksikler } = siparisiKalemlereCevir(siparis, products, menuRef.current, { ol, ayarlar });
    if (stokDusur) stokDusKalemler(items, true);
    const ad = openPackage();
    const not = siparisNotu(siparis);
    // Müşteri bilgisi kalemlerde de dursun: paket notu silinse/üstüne yazılsa bile fişte çıkar
    items.forEach((i) => { if (i.web) i.web.m = not; });
    const yazma = await setOrderItemsRemote(ad, items, { note: not, yerel: true });
    if (yazma && !yazma.success) console.error('web siparişi pakete yazılamadı:', yazma.error);
    return { ad, eksikler, items, not };
  }

  async function ac(siparis) {
    if (paketVarMi(siparis.acik_paket)) return { ok: true, paket: siparis.acik_paket };
    if (isleniyor) return { ok: false };
    setIsleniyor(siparis.id);
    try {
      const { ad, eksikler } = await pakeDok(siparis);
      webPaketAc(siparis.id, ad).catch(() => { /* sütun yoksa sadece bu kasada bilinir */ });
      try {
        const yerel = JSON.parse(localStorage.getItem('hippos_web_acik_paket') || '{}');
        yerel[siparis.id] = ad;
        localStorage.setItem('hippos_web_acik_paket', JSON.stringify(yerel));
      } catch { /* */ }
      setBekleyenler((l) => l.map((x) => (x.id === siparis.id ? { ...x, acik_paket: ad } : x)));
      return { ok: true, paket: ad, eksikler };
    } catch (e) {
      return { ok: false, mesaj: e.message || 'Açılamadı' };
    } finally {
      setIsleniyor(null);
    }
  }

  async function onayla(siparis) {
    if (isleniyor) return { ok: false };
    setIsleniyor(siparis.id);
    try {
      const ok = await webKarar(siparis.id, 'onaylandi');
      if (!ok) {
        await sor();
        return { ok: false, mesaj: 'Bu sipariş diğer kasada zaten işlenmiş.' };
      }
      let ad = siparis.acik_paket;
      let eksikler = [];
      let fis = {}; // pakete şimdi döküldüyse fiş siparişin kendi ürünlerinden basılır
      if (!paketVarMi(ad)) {
        const d = await pakeDok(siparis, true);
        ({ ad, eksikler } = d);
        fis = { items: d.items, not: d.not };
      } else stokDusKalemler(siparisiKalemlereCevir(siparis, products, menuRef.current, { ol, ayarlar }).items, false);
      setBekleyenler((l) => l.filter((x) => x.id !== siparis.id));
      yazdirIste(ad, { kod: siparis.kod, ...fis });
      return { ok: true, paket: ad, eksikler };
    } catch (e) {
      return { ok: false, mesaj: e.message || 'Onaylanamadı' };
    } finally {
      setIsleniyor(null);
    }
  }

  async function reddet(siparis, sebep) {
    if (isleniyor) return { ok: false };
    setIsleniyor(siparis.id);
    try {
      await webKarar(siparis.id, 'reddedildi', (sebep || '').trim() || null);
      // Satış ekranında açılmış paketi geri kapat
      if (paketVarMi(siparis.acik_paket)) await setOrderItemsRemote(siparis.acik_paket, [], { note: '', openedAt: null });
      setBekleyenler((l) => l.filter((x) => x.id !== siparis.id));
      return { ok: true, paket: siparis.acik_paket || null };
    } catch (e) {
      return { ok: false, mesaj: e.message || 'Reddedilemedi' };
    } finally {
      setIsleniyor(null);
    }
  }

  const paketinSiparisi = (ad) => bekleyenler.find((s) => s.acik_paket === ad) || null;

  return {
    aktif: calis,
    bekleyenler,
    susturuldu: !calacak,
    sustur,
    hata,
    isleniyor,
    ac,
    onayla,
    reddet,
    paketinSiparisi,
    paketVarMi,
    menu,
    ayarlar: ayarlar || {},
    ayarlariYenile,
    urunAyarYaz,
    tukendi,
    tukendiDegis,
    tukendiSureVer,
    tukendiKalanDk,
    stokKalan,
    stokSec,
    stokDus,
    stokArtir,
    stokAnahtari: anahtarOf,
    tukenenler: (siparis) => siparisTukenenler(siparis, menu),
    firindakiEkmekler: (siparis) => siparisFirindakiEkmekler(siparis, menu),
    mutfakGonderildi,
    ol,
    paketSayisi: packages?.length || 0,
  };
}
