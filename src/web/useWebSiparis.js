// Web sitesinden gelen siparişler: 8 sn'de bir bekleyenleri sorar, zil çalar, onay/red yapar.
// Ayrıca kasadaki ürünler değişince web menüsünü (birkaç saniye bekleyip) yeniden yayınlar.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { webAktif, webAyarlar, webBekleyenler, webKarar, webMenuYayinla, webSustur } from './webApi';
import { siparisiKalemlereCevir, siparisNotu, webMenuOlustur } from './webMenu';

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

export default function useWebSiparis({ etkin, products, packages, openPackage, setOrderItemsRemote }) {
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
      setBekleyenler(Array.isArray(liste) ? liste : []);
      setHata('');
    } catch (e) {
      setHata(e.message || 'Web siparişleri alınamadı');
    }
  }, []);
  useEffect(() => {
    if (!calis) return undefined;
    sor();
    const t = setInterval(sor, SORMA_ARALIGI);
    return () => clearInterval(t);
  }, [calis, sor]);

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
  const ayarlariYenile = useCallback(async () => {
    try { setAyarlar((await webAyarlar()) || {}); } catch { setAyarlar((a) => a || {}); }
  }, []);
  useEffect(() => { if (calis) ayarlariYenile(); }, [calis, ayarlariYenile]);

  const menu = useMemo(() => (ayarlar && products?.length ? webMenuOlustur(products, ayarlar) : null), [products, ayarlar]);
  menuRef.current = menu;
  useEffect(() => {
    if (!calis || !menu) return undefined;
    const t = setTimeout(async () => {
      const metin = JSON.stringify(menu);
      const iz = ozet(metin);
      let son = null;
      try { son = localStorage.getItem(SON_YAYIN); } catch { /* */ }
      if (son === iz) return;
      try {
        await webMenuYayinla(menu);
        try { localStorage.setItem(SON_YAYIN, iz); } catch { /* */ }
      } catch (e) { console.error('web menü yayınlanamadı:', e.message); }
    }, 4000);
    return () => clearTimeout(t);
  }, [calis, menu]);

  // ---- Onay / red ----
  async function onayla(siparis) {
    if (isleniyor) return { ok: false };
    setIsleniyor(siparis.id);
    try {
      const ok = await webKarar(siparis.id, 'onaylandi');
      if (!ok) {
        await sor();
        return { ok: false, mesaj: 'Bu sipariş diğer kasada zaten işlenmiş.' };
      }
      const { items, eksikler } = siparisiKalemlereCevir(siparis, products, menuRef.current);
      const ad = openPackage();
      await setOrderItemsRemote(ad, items, { note: siparisNotu(siparis) });
      setBekleyenler((l) => l.filter((x) => x.id !== siparis.id));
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
      setBekleyenler((l) => l.filter((x) => x.id !== siparis.id));
      return { ok: true };
    } catch (e) {
      return { ok: false, mesaj: e.message || 'Reddedilemedi' };
    } finally {
      setIsleniyor(null);
    }
  }

  return {
    aktif: calis,
    bekleyenler,
    susturuldu: !calacak,
    sustur,
    hata,
    isleniyor,
    onayla,
    reddet,
    menu,
    ayarlar: ayarlar || {},
    ayarlariYenile,
    paketSayisi: packages?.length || 0,
  };
}
