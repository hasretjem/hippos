import React, { useState, useEffect, useMemo, useRef } from 'react';
import './GunSonu.css';
import { TL } from '../../hooks/useHipposData';
import HizliGider, { useHizliGider } from '../../components/HizliGider/HizliGider';
import GunSonuPaylas from './GunSonuPaylas';
import { paylasimVerisi } from './gunsonuPaylasVeri';
import { YEMEK_KARTLARI } from '../../constants/yemekKartlari';
import {
  ArrowLeft, Save, Banknote, Calculator, CreditCard, Users, Utensils,
  Plus, Trash2, Check, Lock, Delete, Pencil, Share2, MoreVertical,
} from 'lucide-react';

const DENOMS = [5, 10, 20, 50, 100, 200];
// Yarına bozukluk hedefi (kupür -> gereken adet). Varsayılan; kayıtlı değer sunucudan (ayarlar tablosu) gelir ve PIN'le değiştirilebilir.
const HEDEF_KUPUR_VARSAYILAN = { 5: 20, 10: 40, 20: 30, 50: 10, 100: 4, 200: 0 };


const EKMEK_TURLERI = [
  { key: 'buyukBeyaz', label: 'Büyük Beyaz Ekmeği' },
  { key: 'kucukBeyaz', label: 'Küçük Beyaz Ekmeği' },
  { key: 'domatesli', label: 'Domatesli/Fesleğenli Ekmeği' },
  { key: 'kucukKepek', label: 'Küçük Kepek Ekmeği' },
];

const SABIT_CARILER = ['FG Garanti Sigorta', 'Hukuk Bürosu', 'Murat Bey Marsa No:191', 'Anıl Şahin - Light 212', 'Wow Teknoloji', 'Buhur Mühendislik'];

const KASA_AVANS_PIN = '1234';
const ONLINE_KOLON = 'Online';

function parseNum(v) {
  return parseFloat(String(v ?? '').replace(',', '.')) || 0;
}

// İŞ GÜNÜ: gece 02:00'ye kadar önceki gün sayılır (gün sonu 00:00-02:00 arasında da alınabilsin).
const ISGUNU_KAYMA = 2 * 3600 * 1000;
const isGunuTR = () => new Date(Date.now() - ISGUNU_KAYMA).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
const isGunuAnahtar = (ms) => new Date(ms - ISGUNU_KAYMA).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
function isGunuBaslangicMs() {
  const d = new Date(Date.now() - ISGUNU_KAYMA);
  d.setHours(2, 0, 0, 0);
  return d.getTime();
}

// Taslak / kayıt karşılaştırması: yazılış biçimi (9.600 / 9600) önemsiz, değerler karşılaştırılır.
const yuvarla2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function imzaUret(p) {
  const kupur = Object.entries(p.nakitKupurDetayi || {}).map(([k, v]) => [Number(k), parseInt(v, 10) || 0]).filter(([, v]) => v > 0).sort((a, b) => a[0] - b[0]);
  const pos = (p.posTutarlari || []).map((r) => [String(r.label), yuvarla2(parseNum(r.tutar))]);
  const yemek = Object.entries((p.yemekDetay && p.yemekDetay.tutarlar) || {}).map(([m, satir]) => [m, Object.entries(satir || {}).map(([k, v]) => [k, yuvarla2(parseNum(v))]).filter(([, v]) => v).sort()]).filter(([, l]) => l.length).sort();
  const cd = p.cariDetay || {};
  const sabit = Object.entries(cd.sabitler || {}).map(([k, v]) => [k, yuvarla2(parseNum(v))]).filter(([, v]) => v).sort();
  const liste = (l) => (l || []).filter((x) => x && (x.ad || parseNum(x.tutar))).map((x) => [String(x.ad || ''), yuvarla2(parseNum(x.tutar))]);
  return JSON.stringify({ duz: yuvarla2(p.cariDuzeltme), kupur, avans: yuvarla2(p.kasaAvansi), pos, kolonlar: (p.yemekDetay && p.yemekDetay.kolonlar) || [], yemek, sabit, ekstra: liste(cd.ekstra), bireysel: liste(cd.bireysel) });
}
const kayitImzasi = (k) => imzaUret({ cariDuzeltme: k.ciro && k.ciro.cariDuzeltme, nakitKupurDetayi: k.nakitKupurDetayi, kasaAvansi: k.kasaAvansi, posTutarlari: k.posTutarlari, yemekDetay: k.yemekDetay, cariDetay: k.cariDetay });
const POS_VARSAYILAN = [{ label: 'POS 1', tutar: '' }, { label: 'POS 2', tutar: '' }];
const YEMEK_KOLON_VARSAYILAN = ['Şirket Telefonu', 'Paket'];
const TASLAK_ONEK = 'hippos_gunsonu_taslak_v1:';

export default function GunSonu({ data, onNavigate }) {
  const { salesHistory, cariler, cariHareketler, cariOdemeler, cariGecmis, cariDuzeltmeler } = data;

  const [toast, setToast] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  }

  const bugunTarih = useMemo(() => isGunuTR(), []);
  // Ekrandaki gün adı / tarih, kaydın gideceği iş gününü göstermeli (gece 02:00'ye kadar önceki gün).
  const isGunuTarihiNesne = useMemo(() => {
    const [g, a, y] = bugunTarih.split('.').map(Number);
    return new Date(y, a - 1, g, 12);
  }, [bugunTarih]);

  const todaysSales = useMemo(() => {
    const bugunAnahtar = isGunuAnahtar(Date.now());
    return (salesHistory || []).filter((s) => s.ts && isGunuAnahtar(new Date(s.ts).getTime()) === bugunAnahtar);
  }, [salesHistory]);
  const ciro = useMemo(() => {
    const t = { NAKİT: 0, 'KREDİ KARTI': 0, 'YEMEK KARTI': 0, CARİ: 0 };
    todaysSales.forEach((s) => {
      if (t[s.method] !== undefined) t[s.method] += s.amount;
      else if (typeof s.method === 'string' && s.method.startsWith('CARİ + ')) {
        // Bölünmüş satış: cari kısmı cariye, kalanı diğer ödeme türüne (Ayarlar ile aynı mantık).
        const diger = s.method.slice('CARİ + '.length);
        if (diger === 'CARİ') t['CARİ'] += s.amount;
        else if (s.cariTutar != null && t[diger] !== undefined) {
          const cariKismi = Math.min(Math.max(s.cariTutar, 0), s.amount);
          t['CARİ'] += cariKismi;
          t[diger] += s.amount - cariKismi;
        }
      }
    });
    return { ...t, total: t['NAKİT'] + t['KREDİ KARTI'] + t['YEMEK KARTI'] + t['CARİ'] };
  }, [todaysSales]);

  const [gecmisKayitlar, setGecmisKayitlar] = useState([]);
  const [hedefKupur, setHedefKupur] = useState(HEDEF_KUPUR_VARSAYILAN);
  const hedefToplam = Object.entries(hedefKupur).reduce((t, [k, v]) => t + Number(k) * (Number(v) || 0), 0);
  const [ekmekToplam, setEkmekToplam] = useState({ buyukBeyaz: 0, kucukBeyaz: 0, domatesli: 0, kucukKepek: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadAll() {
      try {
        const [gsRes, ekRes, hdRes] = await Promise.all([fetch('/api/gunsonu'), fetch('/api/ekmek'), fetch('/api/gunsonu?ayar=bozukluk_hedefi').catch(() => null)]);
        const gsJson = await gsRes.json();
        const ekJson = await ekRes.json();
        setGecmisKayitlar(gsJson.records || []);
        try {
          const hd = hdRes && hdRes.ok ? await hdRes.json() : null;
          if (hd && hd.deger) setHedefKupur({ ...HEDEF_KUPUR_VARSAYILAN, ...hd.deger });
        } catch { /* kayıtlı hedef okunamazsa varsayılan kalır */ }
        const toplam = { buyukBeyaz: 0, kucukBeyaz: 0, domatesli: 0, kucukKepek: 0 };
        (ekJson.records || []).forEach((r) => {
          toplam.buyukBeyaz += r.buyukBeyaz || 0;
          toplam.kucukBeyaz += r.kucukBeyaz || 0;
          toplam.domatesli += r.domatesli || 0;
          toplam.kucukKepek += r.kucukKepek || 0;
        });
        setEkmekToplam(toplam);
      } catch {
        showToast('Geçmiş veriler yüklenemedi — bağlantıyı kontrol et');
      } finally {
        setLoading(false);
      }
    }
    loadAll();
  }, []);


  const [nakitAdet, setNakitAdet] = useState({});
  const sayilanNakitToplami = DENOMS.reduce((s, d) => s + d * (parseInt(nakitAdet[d], 10) || 0), 0);

  const [kasaAvansi, setKasaAvansi] = useState(-2000);
  const toplamNakitPara = sayilanNakitToplami + kasaAvansi;

  const [avansPinOpen, setAvansPinOpen] = useState(false);
  const [avansPinValue, setAvansPinValue] = useState('');
  const [avansPinError, setAvansPinError] = useState(false);
  const [avansDraft, setAvansDraft] = useState('');
  const [avansStep, setAvansStep] = useState('pin');
  const [pinAmac, setPinAmac] = useState('avans'); // 'avans' | 'hedef'
  const [hedefDuzenle, setHedefDuzenle] = useState(false);
  const [hedefDraft, setHedefDraft] = useState({});
  const [hedefKaydediliyor, setHedefKaydediliyor] = useState(false);
  function openHedefPin() {
    setPinAmac('hedef');
    setAvansPinValue('');
    setAvansPinError(false);
    setAvansStep('pin');
    setAvansPinOpen(true);
  }
  async function saveHedef() {
    setHedefKaydediliyor(true);
    try {
      const deger = {};
      DENOMS.forEach((d) => { deger[d] = Math.max(0, parseInt(hedefDraft[d], 10) || 0); });
      const r = await fetch('/api/gunsonu', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ayar: 'bozukluk_hedefi', deger }) });
      if (!r.ok) throw new Error('kaydedilemedi');
      setHedefKupur(deger);
      setHedefDuzenle(false);
      showToast('Bozukluk hedefi kaydedildi');
    } catch {
      showToast('Hedef kaydedilemedi — bağlantıyı kontrol et');
    } finally {
      setHedefKaydediliyor(false);
    }
  }
  function openAvansPin() {
    setPinAmac('avans');
    setAvansPinValue('');
    setAvansPinError(false);
    setAvansDraft(String(Math.abs(kasaAvansi)));
    setAvansStep('pin');
    setAvansPinOpen(true);
  }
  function checkAvansPin(digits) {
    if (digits === KASA_AVANS_PIN) {
      if (pinAmac === 'hedef') {
        setAvansPinOpen(false);
        setHedefDraft(Object.fromEntries(DENOMS.map((d) => [d, String(hedefKupur[d] ?? 0)])));
        setHedefDuzenle(true);
        return;
      }
      setAvansStep('edit');
    } else {
      setAvansPinError(true);
      setTimeout(() => { setAvansPinValue(''); setAvansPinError(false); }, 550);
    }
  }
  function pressAvansPinDigit(d) {
    setAvansPinValue((prev) => {
      if (prev.length >= 4) return prev;
      const next = prev + d;
      if (next.length === 4) setTimeout(() => checkAvansPin(next), 100);
      return next;
    });
  }
  function saveAvansDraft() {
    setKasaAvansi(-Math.abs(parseNum(avansDraft)));
    setAvansPinOpen(false);
  }

  const [posTutarlari, setPosTutarlari] = useState([{ label: 'POS 1', tutar: '' }, { label: 'POS 2', tutar: '' }]);
  const posToplam = posTutarlari.reduce((s, r) => s + parseNum(r.tutar), 0);
  function addPosRow() { setPosTutarlari((prev) => [...prev, { label: `POS ${prev.length + 1}`, tutar: '' }]); }
  function updatePosRow(idx, field, value) { setPosTutarlari((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r))); }
  function removePosRow(idx) { setPosTutarlari((prev) => prev.filter((_, i) => i !== idx)); }

  // Harcamalar artık ekranda ayrı bir state'te tutulmuyor — TEK KAYNAK Fatura/Fiş sheet'i.
  // Hem bu ekran hem Yönetim Paneli aynı hook'la aynı veriyi çeker; toplamlar da buradan
  // hesaplanır, böylece iki ekran arasında kopya/çelişki oluşmaz.
  const hg = useHizliGider(); // Muhasebe2 defteri; Ayarlar'daki panelle aynı kayıtlar
  const { anaKasaToplam, gunlukKasaToplam } = hg;

  const [yemekKolonlari, setYemekKolonlari] = useState(['Şirket Telefonu', 'Paket']);
  const [yemekTutarlari, setYemekTutarlari] = useState({});
  function addYemekKolon() { setYemekKolonlari((prev) => [...prev, `Ek ${prev.length - 1}`]); }
  function removeYemekKolon(idx) {
    if (idx < 2) return; // ilk iki kolon (Şirket Telefonu/Paket) sabit, silinemez
    const kolonAdi = yemekKolonlari[idx];
    setYemekKolonlari((prev) => prev.filter((_, i) => i !== idx));
    setYemekTutarlari((prev) => {
      const next = {};
      Object.entries(prev).forEach(([marka, row]) => {
        const { [kolonAdi]: _drop, ...rest } = row;
        next[marka] = rest;
      });
      return next;
    });
  }
  function updateYemekTutar(marka, kolon, value) {
    setYemekTutarlari((prev) => ({ ...prev, [marka]: { ...(prev[marka] || {}), [kolon]: value } }));
  }
  // Online siparişlerde (Yemeksepeti, Trendyol Go…) müşterinin yemek kartıyla ödediği tutarlar: bugünkü platform
  // cari hareketlerinden kendiliğinden gelir, elle girilmez. Kayıtta markanın "Online" sütunu olarak saklanır,
  // böylece yemek kartı fatura kesim toplamlarına da girer.
  const onlineYemek = useMemo(() => {
    const ts0 = new Date(isGunuBaslangicMs()).getTime();
    const m = {};
    (cariHareketler || []).forEach((h) => {
      if (h.ts >= ts0 && h.yemekKarti?.marka) m[h.yemekKarti.marka] = Math.round(((m[h.yemekKarti.marka] || 0) + Number(h.yemekKarti.brut || 0)) * 100) / 100;
    });
    return m;
  }, [cariHareketler]);
  const onlineYemekVar = Object.keys(onlineYemek).length > 0;
  function yemekMarkaToplam(marka) {
    const row = yemekTutarlari[marka] || {};
    return yemekKolonlari.reduce((s, k) => s + parseNum(row[k]), 0) + (onlineYemek[marka] || 0);
  }
  // Kayda giden yemek kartı tablosu: elle girilen sütunlar + hesaplanan "Online" sütunu
  const yemekKayitKolonlari = onlineYemekVar ? [...yemekKolonlari.filter((k) => k !== ONLINE_KOLON), ONLINE_KOLON] : yemekKolonlari;
  const yemekKayitTutarlari = onlineYemekVar
    ? Object.fromEntries([...new Set([...Object.keys(yemekTutarlari), ...Object.keys(onlineYemek)])].map((m) => {
      const satir = { ...(yemekTutarlari[m] || {}) };
      delete satir[ONLINE_KOLON];
      if (onlineYemek[m]) satir[ONLINE_KOLON] = String(onlineYemek[m]);
      return [m, satir];
    }))
    : yemekTutarlari;
  const genelYemekToplami = YEMEK_KARTLARI.reduce((s, m) => s + yemekMarkaToplam(m), 0);

  const bugunFirmaTutarlari = useMemo(() => {
    const gunBaslangic = new Date(isGunuBaslangicMs());
    const ts0 = gunBaslangic.getTime();
    const map = {};
    (cariler || []).filter((c) => c.tip === 'firma').forEach((c) => {
      const tutar = (cariHareketler || []).filter((h) => h.cariId === c.id && h.ts >= ts0).reduce((s, h) => s + h.toplam, 0);
      map[c.ad] = (map[c.ad] || 0) + tutar;
    });
    return map;
  }, [cariler, cariHareketler]);

  const otomatikCariListesi = useMemo(() => {
    // Firma carileri: sabit liste + bugün cari hareketi olan ve bakiyesi > 0 olanlar
    // Platform carisinde günün toplamı eksi olabilir (yalnız yemek kartıyla ödenen sipariş: komisyon borcu) — o da listelenir
    const digerCariler = Object.keys(bugunFirmaTutarlari).filter(
      (ad) => !SABIT_CARILER.includes(ad) && Math.abs(bugunFirmaTutarlari[ad]) > 0.004
    );
    return [...SABIT_CARILER, ...digerCariler];
  }, [bugunFirmaTutarlari]);

  // Bireysel cariler: bugün cari hareketi olan ve bakiyesi > 0 olan tip=bireysel cariler
  const bugunBireyselCariler = useMemo(() => {
    const gunBaslangic = new Date(isGunuBaslangicMs());
    const ts0 = gunBaslangic.getTime();
    const acikOlanlar = (cariler || [])
      .filter((c) => c.tip === 'bireysel')
      .map((c) => {
        const bugunTutar = (cariHareketler || [])
          .filter((h) => h.cariId === c.id && h.ts >= ts0)
          .reduce((s, h) => s + h.toplam, 0);
        return { ...c, bugunTutar };
      })
      .filter((c) => c.bugunTutar > 0);
    const acikCariIdSet = new Set(acikOlanlar.map((c) => c.id));
    const arsivlenenler = (cariGecmis || [])
      .filter((g) => g.ts >= ts0 && !acikCariIdSet.has(g.cariId))
      .map((g) => {
        const bugunTutar = (g.hareketlerDetay || [])
          .filter((h) => h.ts >= ts0)
          .reduce((s, h) => s + h.tutar, 0);
        return { id: g.cariId, ad: cariler.find((c) => c.id === g.cariId)?.ad || '', bugunTutar };
      })
      .filter((c) => c.bugunTutar > 0);
    return [...acikOlanlar, ...arsivlenenler];
  }, [cariler, cariHareketler, cariGecmis]);
  const bireyselCariToplam = bugunBireyselCariler.reduce((s, c) => s + c.bugunTutar, 0);

  // Eksi tutarlar bizim cariye yaptığımız ödemelerdir (Ödeme Yap), tahsilat sayılmaz.
  // Bugün tahsil edilen cari ödemeleri (havale hariç) — bilgi amaçlı, cirodan düşülmez
  const bugunCariOdemeOzeti = useMemo(() => {
    const gunBaslangic = new Date(isGunuBaslangicMs());
    const ts0 = gunBaslangic.getTime();
    const ozet = {};
    (cariOdemeler || [])
      .filter((o) => o.ts >= ts0 && o.tur !== 'HAVALE' && o.tutar > 0)
      .forEach((o) => { ozet[o.tur] = (ozet[o.tur] || 0) + o.tutar; });
    (cariGecmis || [])
      .filter((g) => g.ts >= ts0)
      .forEach((g) => {
        (g.odemelerDetay || [])
          .filter((o) => o.ts >= ts0 && o.tur !== 'HAVALE' && o.tutar > 0)
          .forEach((o) => { ozet[o.tur] = (ozet[o.tur] || 0) + o.tutar; });
      });
    return ozet;
  }, [cariOdemeler, cariGecmis]);
  // Aynı tahsilatların cari bazlı dökümü (Muhasebe → Günsonları → Cari Tahsilat → detay).
  const bugunCariOdemeDetay = useMemo(() => {
    const ts0 = new Date(isGunuBaslangicMs()).getTime();
    const ad = (id) => (cariler || []).find((c) => c.id === id)?.ad || '';
    const liste = [];
    (cariOdemeler || [])
      .filter((o) => o.ts >= ts0 && o.tur !== 'HAVALE' && o.tutar > 0)
      .forEach((o) => liste.push({ ad: ad(o.cariId), tur: o.tur, tutar: o.tutar }));
    (cariGecmis || [])
      .filter((g) => g.ts >= ts0)
      .forEach((g) => {
        (g.odemelerDetay || [])
          .filter((o) => o.ts >= ts0 && o.tur !== 'HAVALE' && o.tutar > 0)
          .forEach((o) => liste.push({ ad: ad(g.cariId), tur: o.tur, tutar: o.tutar }));
      });
    return liste;
  }, [cariOdemeler, cariGecmis, cariler]);
  // Tahsilat mesajı durumu için cari bazlı (cariId'li) döküm — yalnızca ekranda rozet göstermek için.
  const bugunTahsilatCariler = useMemo(() => {
    const ts0 = new Date(isGunuBaslangicMs()).getTime();
    const map = new Map();
    const ekle = (cariId, tutar) => map.set(cariId, (map.get(cariId) || 0) + (Number(tutar) || 0));
    (cariOdemeler || []).filter((o) => o.ts >= ts0 && o.tur !== 'HAVALE' && o.tutar > 0).forEach((o) => ekle(o.cariId, o.tutar));
    (cariGecmis || []).filter((g) => g.ts >= ts0).forEach((g) => {
      (g.odemelerDetay || []).filter((o) => o.ts >= ts0 && o.tur !== 'HAVALE' && o.tutar > 0).forEach((o) => ekle(g.cariId, o.tutar));
    });
    return [...map.entries()].map(([cariId, tutar]) => ({ cariId, tutar }));
  }, [cariOdemeler, cariGecmis]);
  // Cariler sayfasındaki "bugün" ile aynı: takvim günü (YYYY-MM-DD, yerel).
  const takvimBugun = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const cariById = (id) => (cariler || []).find((c) => c.id === id);
  const cariByAd = (ad) => (cariler || []).find((c) => c.ad === ad && c.tip === 'firma');
  // tur: 'bakiye' (ozetTarih) | 'tahsilat' (tahsilatMesajTarih). Telefonu olmayana "—".
  function MesajRozet({ cari, tur }) {
    if (!cari) return null;
    if (!String(cari.telefon || '').trim()) return <span className="gs-msg gs-msg-yok" title="Telefon kayıtlı değil">—</span>;
    const gonderildi = (tur === 'tahsilat' ? cari.tahsilatMesajTarih : cari.ozetTarih) === takvimBugun;
    return <span className={`gs-msg ${gonderildi ? 'gs-msg-ok' : 'gs-msg-bekler'}`}>{gonderildi ? 'Mesaj gönderildi' : 'Mesaj gönderilmedi'}</span>;
  }
  const bugunCariOdemeToplamı = Object.values(bugunCariOdemeOzeti).reduce((s, v) => s + v, 0);

  // Cari Düzeltmeleri: GEÇMİŞ güne ait bir cari kaydı bugün silinir / tutarı değişir / ürün eklenirse,
  // o günün günsonuna dokunulmaz; fark BUGÜNÜN cirosuna ayrı satır olarak yansır (tahsilat gibi).
  const bugunGunAnahtari = isGunuAnahtar(Date.now());
  const bugunCariDuzeltmeleri = useMemo(
    () => (cariDuzeltmeler || []).filter((d) => d.gunAnahtari === bugunGunAnahtari && !d.geriAlindi && d.ciroEtkisi !== 0).sort((a, b) => a.ts - b.ts),
    [cariDuzeltmeler, bugunGunAnahtari]
  );
  const cariDuzeltmeToplam = Math.round(bugunCariDuzeltmeleri.reduce((a, d) => a + d.ciroEtkisi, 0) * 100) / 100;

  const [cariOverrides, setCariOverrides] = useState({});
  const [cariEditingFor, setCariEditingFor] = useState(null);
  const [cariEditDraft, setCariEditDraft] = useState('');
  const [ekstraCariler, setEkstraCariler] = useState([]);

  function cariGosterilenTutar(ad) {
    return cariOverrides[ad] !== undefined ? cariOverrides[ad] : (bugunFirmaTutarlari[ad] || 0);
  }
  function startCariEdit(ad) { setCariEditingFor(ad); setCariEditDraft(String(cariGosterilenTutar(ad))); }
  function saveCariEdit() { setCariOverrides((prev) => ({ ...prev, [cariEditingFor]: parseNum(cariEditDraft) })); setCariEditingFor(null); }
  function addEkstraCari() { setEkstraCariler((prev) => [...prev, { ad: '', tutar: '' }]); }
  function updateEkstraCari(idx, field, value) { setEkstraCariler((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r))); }
  function removeEkstraCari(idx) { setEkstraCariler((prev) => prev.filter((_, i) => i !== idx)); }
  const cariToplam = otomatikCariListesi.reduce((s, ad) => s + cariGosterilenTutar(ad), 0) + ekstraCariler.reduce((s, r) => s + parseNum(r.tutar), 0) + bireyselCariToplam;

  // Cari tahsilatlar (havale hariç) cirodan DÜŞÜLÜR — müşteri cari borcunu ödediğinde
  // bu ayrı bir gelir değil, daha önce cari olarak atılmış satışın tahsilat dönüşümüdür.
  // Bu tutar zaten cariToplam içinde sayılıyor olurdu, çift sayımı önlemek için düşülür.
  const bugunCariTahsilatDusulen = bugunCariOdemeToplamı;

  // TOPLAM CİRO: Nakit + POS + Yemek Kartı + Cari (bugün atılan)
  // + Günlük Kasa Harcamaları
  // − Cari Tahsilatlar (havale hariç) = o günün NET geliri
  //
  // DÜZELTME (16 Eylül): burada eskiden "- gunlukKasaToplam" vardı ve bu YANLIŞTI.
  // Kasiyer "Toplam Nakit" alanına kasada FİİLEN duran parayı sayarak yazıyor; gün içinde
  // nakitten yapılan harcama (örn. 20 TL ekmek) kasadan çıktığı için o para zaten
  // sayıma girmiyor. Yani toplamNakitPara harcama düşülmüş HALDE geliyor.
  // O harcama bir satış kaybı değil, sadece bir gider — cironun bundan etkilenmemesi için
  // harcanan tutar ciroya GERİ EKLENİR. (Giderin kendisi Fatura/Fiş sheet'inden takip edilir.)
  const toplamCiro = toplamNakitPara + gunlukKasaToplam + cariToplam + posToplam + genelYemekToplami - bugunCariTahsilatDusulen + cariDuzeltmeToplam;
  // gelir (yoksa 0). Düzeltmek gerekirse Sheets'ten yapılmalı, buradan değil.
  // Yeni Sheet yapısında bu değer anaKasaTakibi.yarinaDevir altında geliyor — api/gunsonu.js
  // eski (3 sütunlu) kayıtları da aynı şekle çevirip döndürdüğü için burada tek bir okuma
  // yeterli, format farkını düşünmeye gerek yok.
  // Önceki Gün Sonu kaydı yoksa (ilk gün) devir, Muhasebe2'deki TL Kasa'nın bugünden önceki bakiyesidir.
  // Devir TEK KAYNAKTAN gelir: TL Kasa defteri (Muhasebe2). Dünden devir = TL Kasa'nın bugünden ÖNCEKİ bakiyesi;
  // böylece geçmiş güne makbuz/fiş eklenip silinince devir kendiliğinden doğru kalır. Günsonu kaydındaki devir kaynak değildir.
  // Harcama paneli (ana/günlük toplamlar) değişince yeniden okunur.
  const [devirVeri, setDevirVeri] = useState({ dunden: 0, bugunHareket: 0 });
  useEffect(() => {
    let iptal = false;
    fetch(`/api/muhasebe2?resource=gunsonuDevir&tarih=${encodeURIComponent(bugunTarih)}`)
      .then((r) => r.json())
      .then((j) => { if (!iptal && Number.isFinite(Number(j.dunden))) setDevirVeri({ dunden: Number(j.dunden), bugunHareket: Number(j.bugunHareket) || 0 }); })
      .catch(() => {});
    return () => { iptal = true; };
  }, [bugunTarih, anaKasaToplam, gunlukKasaToplam]);
  const dundenDevirAnaKasa = devirVeri.dunden;
  // "Bugünkü Nakit" satırı SAF (hiçbir şey çıkarılmamış) toplamNakitPara'yı gösterir —
  // Ana Kasa harcaması AYRI bir satırda gösterilip SADECE Yarına Devir hesabında düşülür.
  // Böylece ekranda hangi rakamın nereden geldiği (sayılan nakit, ana kasa harcaması,
  // sonuç) karışmadan ayrı ayrı görülebiliyor.
  // DÜZELTME (24 Eylül): ana kasa harcaması DÜŞÜLÜR.
  // 16 Eylül'de burası "+ anaKasaToplam" yapılmıştı, gerekçe günlük kasadaki mantığın aynısıydı
  // ("harcanan para sayıma girmiyor, geri ekle"). Ama o gerekçe sadece ÇEKMECE için doğru:
  // kasiyerin saydığı toplamNakitPara çekmecedeki para. Ana kasa harcaması ise ÇELİK KASADAN
  // çıkıyor (kullanıcı doğruladı: Çelik Kasa = Ana Kasa, harcama oradan ödeniyor) — yani
  // çekmece sayımını hiç etkilemiyor, çelik kasadaki bakiyeyi azaltıyor. Ekleyince harcamanın
  // iki katı kadar fazla devir çıkıyordu (10.000 + 5.000, 3.600 harcama → 18.600 yazıyordu,
  // gerçekte 11.400) ve fark her gün "dünden devir" olarak birikerek taşınıyordu.
  // Ekrandaki "Ana Kasa Harcama" satırı zaten eksi gösteriliyordu; formül artık onunla tutarlı.
  // Kullanıcı kuralı (15-16 Eylül): "Ana kasa gideri yarına devir ana kasadan düşülür."
  // Yarına devir = TL Kasa'nın gün sonu bakiyesi: dünden devir + bugünkü TL Kasa hareketleri (harcamalar dahil) + sayılan nakit + günlük harcama (Günsonu Geliri).
  // Harcamalar fişlerden geldiği için bu, "dünden devir + nakit − ana kasa harcaması" ile aynıdır; fark varsa "diğer hareket" olarak görünür.
  const yarinaDevirAnaKasa = Math.round((dundenDevirAnaKasa + devirVeri.bugunHareket + toplamNakitPara + gunlukKasaToplam) * 100) / 100;
  const digerKasaHareketi = Math.round((devirVeri.bugunHareket + anaKasaToplam + gunlukKasaToplam) * 100) / 100;

  // Enter'a basınca fareyle sıradaki alana tıklamayı beklemeden, DOM sırasındaki bir sonraki
  // "gs-tabbable" alanına odaklanır — sayfadaki neredeyse her giriş kutusunda kullanılıyor.
  function handleTabEnter(e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const all = Array.from(document.querySelectorAll('.gs-tabbable'));
    const idx = all.indexOf(e.target);
    if (idx !== -1 && idx < all.length - 1) all[idx + 1].focus();
  }

  // Yemek kartı tablosu: Enter sütun-sütun ilerler (aşağı, sonra sağdaki sütunun en üstü). Son kutudan sonra odak bırakılır.
  function handleYemekEnter(e, m, k) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const sonraki = m + 1 < YEMEK_KARTLARI.length ? [m + 1, k] : (k + 1 < yemekKolonlari.length ? [0, k + 1] : null);
    if (!sonraki) { e.target.blur(); return; }
    document.getElementById(`gs-y-${sonraki[0]}-${sonraki[1]}`)?.focus();
  }

  const [saving, setSaving] = useState(false);
  const contentRef = useRef(null);
  // Paylaş: sayfanın ekran görüntüsü yerine ayrı "takvim yaprağı" görseli (GunSonuPaylas.jsx)
  const [paylasAcik, setPaylasAcik] = useState(false);

  // ---- Taslak (yalnızca bu bilgisayarda, her değişiklikte yerel) + "Kaydedildi" durumu ----
  // Sayfadan çıkıp dönünce her şey yerinde kalır. Sunucudan gelen veri formu yalnızca sayfa AÇILIRKEN bir kez doldurur;
  // sen yazarken hiçbir cevap alanlara dokunmaz (rakam geldi-gitti olmaz).
  const kayitliKayit = gecmisKayitlar.find((r) => r.tarih === bugunTarih) || null;
  const hydrated = useRef(false);

  // AYLIK CİRO: yalnızca KAYITLI gün sonlarının toplamı (Günsonları sekmesindeki kayıtlar). Satış verisi kullanılmaz.
  // Bugün kaydedildiyse kayıttaki ciro, kaydedilmediyse ekrandaki anlık toplam ciro sayılır (Kaydet'e basana kadar kayıt değeri geçerli).
  const ayCiroKarsilastirma = useMemo(() => {
    const coz = (t) => { const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(t || '').trim()); return m ? { g: +m[1], a: +m[2], y: +m[3] } : null; };
    const kayitCiro = (k) => {
      const c = k.ciro || {};
      if (c.toplam != null) return Number(c.toplam) || 0;
      return (Number(c.nakit) || 0) + (Number(c.kart) || 0) + (Number(c.yemek) || 0) + (Number(c.cari) || 0) + (Number(c.cariTahsilat) || 0) + (Number(c.cariDuzeltme) || 0);
    };
    const bugun = coz(bugunTarih);
    if (!bugun) return { buAy: 0, gecenAy: 0, gecenAyAyniGune: 0, farkTamAy: 0, farkAyniGune: 0 };
    const gAy = bugun.a === 1 ? 12 : bugun.a - 1;
    const gYil = bugun.a === 1 ? bugun.y - 1 : bugun.y;
    let buAy = 0, gecenAy = 0, gecenAyAyniGune = 0;
    gecmisKayitlar.forEach((k) => {
      const t = coz(k.tarih);
      if (!t || k.tarih === bugunTarih) return;
      const c = kayitCiro(k);
      if (t.y === bugun.y && t.a === bugun.a) buAy += c;
      else if (t.y === gYil && t.a === gAy) {
        gecenAy += c;
        if (t.g <= bugun.g) gecenAyAyniGune += c;
      }
    });
    buAy += kayitliKayit ? kayitCiro(kayitliKayit) : toplamCiro;
    return { buAy, gecenAy, gecenAyAyniGune, farkTamAy: buAy - gecenAy, farkAyniGune: buAy - gecenAyAyniGune };
  }, [gecmisKayitlar, bugunTarih, kayitliKayit, toplamCiro]);
  const bazRef = useRef('');
  const [taslakHazir, setTaslakHazir] = useState(false);
  const [eskiTaslak, setEskiTaslak] = useState(null);

  function formUygula(d) {
    setNakitAdet(d.nakitAdet || {});
    setKasaAvansi(typeof d.kasaAvansi === 'number' ? d.kasaAvansi : -2000);
    setPosTutarlari(d.posTutarlari && d.posTutarlari.length ? d.posTutarlari : POS_VARSAYILAN);
    // "Online" sütunu kayıtta durur ama ekranda her zaman bugünkü online siparişlerden yeniden hesaplanır
    const kol = (d.yemekKolonlari || []).filter((k) => k !== ONLINE_KOLON);
    setYemekKolonlari(kol.length ? kol : YEMEK_KOLON_VARSAYILAN);
    setYemekTutarlari(Object.fromEntries(Object.entries(d.yemekTutarlari || {}).map(([m, satir]) => {
      const { [ONLINE_KOLON]: _online, ...rest } = satir || {};
      return [m, rest];
    })));
    setCariOverrides(d.cariOverrides || {});
    setEkstraCariler(d.ekstraCariler || []);
  }
  function kayittanForm(k) {
    const overrides = {};
    Object.entries((k.cariDetay && k.cariDetay.sabitler) || {}).forEach(([ad, v]) => {
      if (Math.abs(parseNum(v) - (bugunFirmaTutarlari[ad] || 0)) > 0.004) overrides[ad] = parseNum(v);
    });
    return { nakitAdet: k.nakitKupurDetayi || {}, kasaAvansi: k.kasaAvansi, posTutarlari: k.posTutarlari, yemekKolonlari: k.yemekDetay && k.yemekDetay.kolonlar, yemekTutarlari: k.yemekDetay && k.yemekDetay.tutarlar, cariOverrides: overrides, ekstraCariler: (k.cariDetay && k.cariDetay.ekstra) || [] };
  }
  function taslagiYaz() {
    try {
      localStorage.setItem(TASLAK_ONEK + bugunTarih, JSON.stringify({ tarih: bugunTarih, kayit: { nakitAdet, kasaAvansi, posTutarlari, yemekKolonlari, yemekTutarlari, cariOverrides, ekstraCariler }, baz: bazRef.current, ts: Date.now() }));
    } catch { /* yerel depo yoksa taslak sessizce kapalı */ }
  }

  useEffect(() => {
    if (loading || hydrated.current) return;
    hydrated.current = true;
    let taslak = null;
    try { taslak = JSON.parse(localStorage.getItem(TASLAK_ONEK + bugunTarih)); } catch { taslak = null; }
    const kayitIz = kayitliKayit ? kayitImzasi(kayitliKayit) : '';
    if (taslak && taslak.kayit) {
      if (kayitliKayit && taslak.baz !== kayitIz) {
        const kayitliyiYukle = window.confirm('Bu gün başka bir bilgisayarda kaydedilmiş ya da düzeltilmiş.\n\nKayıtlı veriyi yüklemek için Tamam, bu bilgisayardaki taslakla devam etmek için İptal.');
        formUygula(kayitliyiYukle ? kayittanForm(kayitliKayit) : taslak.kayit);
      } else {
        formUygula(taslak.kayit);
      }
    } else if (kayitliKayit) {
      formUygula(kayittanForm(kayitliKayit));
    }
    bazRef.current = kayitIz;
    // Başka günlere ait taslaklar: kayıtlı olanlar 3 gün sonra temizlenir; KAYDEDİLMEMİŞ olan sessizce silinmez.
    try {
      const anahtarlar = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(TASLAK_ONEK) && key !== TASLAK_ONEK + bugunTarih) anahtarlar.push(key);
      }
      const kaydedilmemis = [];
      anahtarlar.forEach((key) => {
        const t = JSON.parse(localStorage.getItem(key) || 'null');
        if (!t) return;
        if (gecmisKayitlar.some((r) => r.tarih === t.tarih)) { if (Date.now() - (t.ts || 0) > 3 * 86400000) localStorage.removeItem(key); }
        else kaydedilmemis.push({ ...t, key });
      });
      if (kaydedilmemis.length) setEskiTaslak(kaydedilmemis.sort((a, b) => (b.ts || 0) - (a.ts || 0))[0]);
    } catch { /* yerel depo yoksa taslak özelliği sessizce kapalı */ }
    setTaslakHazir(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  useEffect(() => {
    if (taslakHazir) taslagiYaz();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taslakHazir, nakitAdet, kasaAvansi, posTutarlari, yemekKolonlari, yemekTutarlari, cariOverrides, ekstraCariler]);

  function eskiTaslagiAl() {
    formUygula(eskiTaslak.kayit);
    try { localStorage.removeItem(eskiTaslak.key); } catch { /* */ }
    setEskiTaslak(null);
  }
  function eskiTaslagiSil() {
    if (!window.confirm(`${eskiTaslak.tarih} taslağı silinsin mi?`)) return;
    try { localStorage.removeItem(eskiTaslak.key); } catch { /* */ }
    setEskiTaslak(null);
  }

  const sabitlerHesap = otomatikCariListesi.reduce((acc, ad) => { acc[ad] = cariGosterilenTutar(ad); return acc; }, {});
  const simdikiImza = imzaUret({ cariDuzeltme: cariDuzeltmeToplam, nakitKupurDetayi: nakitAdet, kasaAvansi, posTutarlari, yemekDetay: { kolonlar: yemekKayitKolonlari, tutarlar: yemekKayitTutarlari }, cariDetay: { sabitler: sabitlerHesap, ekstra: ekstraCariler, bireysel: bugunBireyselCariler.map((c) => ({ ad: c.ad, tutar: c.bugunTutar })) } });
  const durum = !kayitliKayit ? 'yok' : simdikiImza !== kayitImzasi(kayitliKayit) ? 'degisti' : Math.abs(gunlukKasaToplam - (kayitliKayit.gunlukKasaToplam || 0)) > 0.004 ? 'harcama' : 'tamam';
  const durumMetni = durum === 'tamam' ? `Kaydedildi ${kayitliKayit.kaydedenSaat || ''}`
    : durum === 'yok' ? 'Kaydedilmedi'
    : durum === 'degisti' ? 'Kaydedilmedi, değişiklik var'
    : `Kaydedildi ${kayitliKayit.kaydedenSaat || ''} ama günlük harcama değişti (${TL(kayitliKayit.gunlukKasaToplam)} → ${TL(gunlukKasaToplam)}). Kaydet'e basınca güncellenir.`;

  async function kaydet() {
    setSaving(true);
    try {
      // Başka bilgisayarda (ya da Günsonları'ndan) bu gün sonradan değiştiyse üstüne yazmadan önce sor.
      try {
        const taze = await (await fetch('/api/gunsonu')).json();
        const tk = (taze.records || []).find((r) => r.tarih === bugunTarih);
        if (tk && kayitImzasi(tk) !== bazRef.current && !window.confirm('Bu gün başka bir yerde kaydedilmiş ya da değiştirilmiş. Üstüne yazılsın mı?')) {
          setSaving(false);
          return;
        }
      } catch { /* kontrol yapılamazsa kayıt yine denenir */ }
      // ARTIK sayfada girilen HER ŞEY ayrı ayrı gönderiliyor — api/gunsonu.js bunları
      // Sheet'te ayrı sütunlara yazıyor (listeler kendi hücrelerinde JSON, toplamlar düz
      // sayı). Önceki sürümde sadece özet toplamlar gidiyordu; nakit kupür kırılımı, POS
      // satırları, harcama satırları, cari override/ekstra detayları ve yemek kartı kolon
      // bazlı dökümü hiç kaydedilmiyordu.
      const payload = {
        tarih: bugunTarih,

        toplamNakitPara,
        nakitKupurDetayi: nakitAdet, // { "5": "3", "10": "2", ... } — girilmemişler zaten yok
        kasaAvansi,

        posToplam,
        posTutarlari, // [{ label, tutar }]

        // Harcama SATIR DETAYI Gün Sonu Kasa sheet'ine artık YAZILMIYOR (16 Eylül kararı):
        // giderin adı/açıklaması Fatura/Fiş sheet'inde tutuluyor ve takip oradan yapılıyor.
        // Buraya sadece hesabı etkileyen toplam rakamlar gidiyor — çift kayıt/çelişki olmasın.
        anaKasaToplam,
        gunlukKasaToplam,

        cariToplam,
        cariDetay: {
          sabitler: otomatikCariListesi.reduce((acc, ad) => {
            acc[ad] = cariGosterilenTutar(ad);
            return acc;
          }, {}),
          ekstra: ekstraCariler, // [{ ad, tutar }]
          bireysel: bugunBireyselCariler.map((c) => ({ ad: c.ad, tutar: c.bugunTutar })),
          bugunCariOdemeOzeti, // havale hariç tahsil edilen ödemeler, bilgi amaçlı
          bugunCariOdemeDetay,
          duzeltmeler: bugunCariDuzeltmeleri.map((d) => ({ ad: d.cariAd, tip: d.tip, hareketTs: d.hareketTs, tutar: d.ciroEtkisi, not: d.notMetni })),
        },

        genelYemekToplami,
        yemekDetay: {
          kolonlar: yemekKayitKolonlari,
          tutarlar: yemekKayitTutarlari, // { marka: { kolon: tutar } } — "Online" sütunu online siparişlerden hesaplanır
        },

        // Sheets'e artık Hippos'un Supabase'den hesapladığı ciro DEĞİL, kasiyerin bu ekranda
        // elle girdiği tutarlar yazılıyor (kullanıcı kararı, 9 Eylül) — Ciro Karşılaştırma
        // paneli hâlâ ekranda canlı gösteriliyor ama sadece anlık kontrol amaçlı, kayda
        // girmiyor. Kasiyer bir alanı boş bırakırsa Sheets'te de 0 olarak kalır.
        ciro: {
          nakit: toplamNakitPara,
          kart: posToplam,
          yemek: genelYemekToplami,
          cari: cariToplam,
          cariTahsilat: -bugunCariTahsilatDusulen,
          cariDuzeltme: cariDuzeltmeToplam,
          toplam: toplamCiro,
        },

        anaKasaTakibi: {
          dundenDevir: dundenDevirAnaKasa,
          bugunkuNakit: toplamNakitPara,
          anaKasaHarcama: anaKasaToplam,
          yarinaDevir: yarinaDevirAnaKasa,
        },
      };
      const res = await fetch('/api/gunsonu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('save failed');

      // Günsonu Geliri: TL Kasa'ya giren nakit ciro (sayılan + günlük harcama) ve Ödeal Kredi Kartı'na giren POS toplamı Muhasebe2 defterine yazılır; gün başına tek kayıt, tekrar kaydedince güncellenir.
      let gelirYazildi = true;
      try {
        const gr = await fetch('/api/muhasebe2?resource=gunsonuGeliriSenkron', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tarih: bugunTarih }) });
        gelirYazildi = gr.ok;
      } catch { gelirYazildi = false; }
      showToast(gelirYazildi ? 'Gün sonu kaydedildi' : 'Gün sonu kaydedildi ama kasa girişi yazılamadı — tekrar Kaydet\'e basın');
      if (data.clearHarcamaTaslagi) data.clearHarcamaTaslagi();
      const gsRes = await fetch('/api/gunsonu');
      const gsJson = await gsRes.json();
      setGecmisKayitlar(gsJson.records || []);
      const yeniKayit = (gsJson.records || []).find((r) => r.tarih === bugunTarih);
      if (yeniKayit) bazRef.current = kayitImzasi(yeniKayit);
      taslagiYaz();
      hg.yenile();
    } catch {
      showToast('Kaydedilemedi — bağlantıyı kontrol et');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="gs-shell">
      <button className="gs-float-back" onClick={() => onNavigate('settings')}><ArrowLeft size={16} /></button>

      <div className="gs-float-menu-wrap">
        <button className="gs-float-menu-btn" onClick={() => setMenuOpen((v) => !v)}><MoreVertical size={18} /></button>
        {menuOpen && (
          <>
            <div className="gs-float-menu-backdrop" onClick={() => setMenuOpen(false)} />
            <div className="gs-float-menu-dropdown">
              <div className="gs-float-menu-tarih">{bugunTarih}</div>
              <button className="gs-share-btn" onClick={() => { setPaylasAcik(true); setMenuOpen(false); }}>
                <Share2 size={15} /> Paylaş
              </button>
              <button className="gs-save-btn" onClick={() => { kaydet(); setMenuOpen(false); }} disabled={saving || durum === 'tamam'}>
                <Save size={16} /> {saving ? 'Kaydediliyor...' : durum === 'tamam' ? 'Kaydedildi' : 'Gün Sonu Kaydet'}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="gsd-header">
      {!loading && taslakHazir && hg.yuklendi && (
        <div className={`gsd-bar gsd-${durum}`} role="status">
          <span className="gsd-metin">{durumMetni}</span>
          <button type="button" className="gsd-btn" onClick={kaydet} disabled={saving || durum === 'tamam'}>{saving ? 'Kaydediliyor...' : 'Kaydet'}</button>
        </div>
      )}
      {!loading && eskiTaslak && (
        <div className="gsd-bar gsd-degisti" role="status">
          <span className="gsd-metin">{eskiTaslak.tarih} gününden kaydedilmemiş taslak var.</span>
          <button type="button" className="gsd-btn" onClick={eskiTaslagiAl}>Bugüne al</button>
          <button type="button" className="gsd-btn" onClick={eskiTaslagiSil}>Sil</button>
        </div>
      )}
      </div>
      {loading ? (
        <p className="gs-loading">Yükleniyor...</p>
      ) : (
        <div className="gs-content-3col" ref={contentRef}>

          <div className="gs-col">
            <section className="gs-card">
              <h2><Users size={16} /> Cari Müşteriler <span className="gs-auto-tag">otomatik</span></h2>
              <div className="gs-cari-list">
                {otomatikCariListesi.map((ad) => (
                  <div key={ad} className="gs-cari-row">
                    {cariEditingFor === ad ? (
                      <>
                        <span className="ad">{ad}</span>
                        <input type="number" autoFocus value={cariEditDraft} onChange={(e) => setCariEditDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveCariEdit()} />
                        <button className="gs-cari-save" onClick={saveCariEdit}><Check size={12} /></button>
                      </>
                    ) : (
                      <>
                        <span className="ad">{ad}</span>
                        {cariGosterilenTutar(ad) > 0 && <MesajRozet cari={cariByAd(ad)} tur="bakiye" />}
                        <strong>{TL(cariGosterilenTutar(ad))}</strong>
                        <button className="gs-cari-edit" onClick={() => startCariEdit(ad)}><Pencil size={11} /></button>
                      </>
                    )}
                  </div>
                ))}
                {ekstraCariler.map((row, idx) => (
                  <div key={idx} className="gs-cari-row extra">
                    <input className="ad-input gs-tabbable" placeholder="Cari adı" value={row.ad} onChange={(e) => updateEkstraCari(idx, 'ad', e.target.value)} onKeyDown={handleTabEnter} />
                    <input type="number" placeholder="0" className="gs-tabbable" value={row.tutar} onChange={(e) => updateEkstraCari(idx, 'tutar', e.target.value)} onKeyDown={handleTabEnter} />
                    <button className="gs-row-del" onClick={() => removeEkstraCari(idx)}><Trash2 size={12} /></button>
                  </div>
                ))}
                <button className="gs-add-row-btn" onClick={addEkstraCari}><Plus size={13} /> Cari Ekle</button>
              </div>
              <div className="gs-row-total main"><span>FİRMA CARİ TOPLAMI</span><strong>{TL(otomatikCariListesi.reduce((s, ad) => s + cariGosterilenTutar(ad), 0) + ekstraCariler.reduce((s, r) => s + parseNum(r.tutar), 0))}</strong></div>

              {/* Bireysel Cariler */}
              {bugunBireyselCariler.length > 0 && (
                <>
                  <span className="gs-subhead" style={{marginTop:12}}>Bireysel Cariler</span>
                  <div className="gs-cari-list">
                    {bugunBireyselCariler.map((c) => (
                      <div key={c.id} className="gs-cari-row">
                        <span className="ad">{c.ad}</span>
                        <MesajRozet cari={cariById(c.id)} tur="bakiye" />
                        <strong>{TL(c.bugunTutar)}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="gs-row-total"><span>BİREYSEL CARİ TOPLAMI</span><strong>{TL(bireyselCariToplam)}</strong></div>
                </>
              )}

              <div className="gs-row-total main" style={{marginTop:8}}><span>TOPLAM CARİ TUTARI</span><strong>{TL(cariToplam)}</strong></div>

              {/* Ödenen Cari Tutarları — havale hariç, cirodan DÜŞÜLÜR */}
              {bugunCariOdemeToplamı > 0 && (
                <div className="gs-cari-odeme-panel">
                  <span className="gs-subhead">Ödenen Cari Tutarları</span>
                  <p className="gs-hint" style={{margin:'2px 0 6px',fontSize:11}}>Havale hariç tahsilatlar toplam cirodan düşülür</p>
                  {Object.entries(bugunCariOdemeOzeti).map(([tur, tutar]) => (
                    <div key={tur} className="gs-cari-row">
                      <span className="ad">{tur}</span>
                      <strong>{TL(tutar)}</strong>
                    </div>
                  ))}
                  <div className="gs-row-total"><span>TOPLAM TAHSİLAT</span><strong className="neg">−{TL(bugunCariOdemeToplamı)}</strong></div>
                  {bugunTahsilatCariler.filter((t) => t.tutar > 0).map((t) => (
                    <div key={t.cariId} className="gs-cari-row">
                      <span className="ad">{cariById(t.cariId)?.ad || 'Cari'} · tahsilat</span>
                      <MesajRozet cari={cariById(t.cariId)} tur="tahsilat" />
                    </div>
                  ))}
                </div>
              )}

              {/* Cari Düzeltmeleri — geçmiş günlere ait cari kayıtlarında bugün yapılan düzeltmeler, toplam ciroya yansır */}
              {bugunCariDuzeltmeleri.length > 0 && (
                <div className="gs-cari-odeme-panel">
                  <span className="gs-subhead">Cari Düzeltmeleri</span>
                  <p className="gs-hint" style={{margin:'2px 0 6px',fontSize:11}}>Geçmiş güne ait cari kayıtlarında yapılan düzeltmeler toplam cirodan düşülür / ciroya eklenir</p>
                  {bugunCariDuzeltmeleri.map((d) => (
                    <div key={d.id} className="gs-cari-row">
                      <span className="ad">
                        {d.cariAd} · {new Date(d.hareketTs).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' })} kaydı {({ sil: 'silindi', tutar: 'tutarı değişti', urun_ekle: 'ürün eklendi', geri_al: 'silme geri alındı' })[d.tip] || 'düzeltildi'}
                      </span>
                      <MesajRozet cari={cariById(d.cariId)} tur="bakiye" />
                      <strong className={d.ciroEtkisi < 0 ? 'neg' : ''}>{d.ciroEtkisi < 0 ? '−' : '+'}{TL(Math.abs(d.ciroEtkisi))}</strong>
                    </div>
                  ))}
                  <div className="gs-row-total"><span>NET DÜZELTME</span><strong className={cariDuzeltmeToplam < 0 ? 'neg' : ''}>{cariDuzeltmeToplam < 0 ? '−' : '+'}{TL(Math.abs(cariDuzeltmeToplam))}</strong></div>
                </div>
              )}
            </section>
          </div>

          <div className="gs-col">
            <section className="gs-card">
              <h2><Banknote size={16} /> Toplam Nakit Para</h2>
              <div className="gs-nakit-table">
                <div className="gs-nakit-head"><span>Kupür</span><span>Adet</span><span>Tutar</span></div>
                {DENOMS.map((d) => (
                  <div key={d} className="gs-nakit-row">
                    <span className="gs-nakit-denom">{d} ₺</span>
                    <input type="number" min={0} className="gs-tabbable" value={nakitAdet[d] || ''} onChange={(e) => setNakitAdet((prev) => ({ ...prev, [d]: e.target.value }))} onKeyDown={handleTabEnter} />
                    <span className="gs-nakit-tutar">{TL(d * (parseInt(nakitAdet[d], 10) || 0))}</span>
                  </div>
                ))}
              </div>
              <div className="gs-row-total"><span>Sayılan Nakit Toplamı</span><strong>{TL(sayilanNakitToplami)}</strong></div>

              <div className="gs-avans-row">
                <div className="gs-avans-info">
                  <span>Sabah Kasaya Konan Bozukluk</span>
                  <strong className="neg">{TL(kasaAvansi)}</strong>
                </div>
                <button className="gs-avans-edit-btn" onClick={openAvansPin}><Lock size={12} /> Değiştir</button>
              </div>
              <div className="gs-row-total main"><span>TOPLAM NAKİT PARA</span><strong>{TL(toplamNakitPara)}</strong></div>
            </section>

            <section className="gs-card">
              <h2><CreditCard size={16} /> Kart Tutarları</h2>
              <div className="gs-dynrow-list">
                {posTutarlari.map((row, idx) => (
                  <div key={idx} className="gs-dynrow">
                    <input className="gs-dynrow-label" value={row.label} onChange={(e) => updatePosRow(idx, 'label', e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
                    <input type="number" placeholder="0" className="gs-tabbable" value={row.tutar} onChange={(e) => updatePosRow(idx, 'tutar', e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && idx === posTutarlari.length - 1) { e.preventDefault(); document.getElementById('gs-y-0-0')?.focus(); } else handleTabEnter(e); }} />
                    {posTutarlari.length > 1 && <button className="gs-row-del" onClick={() => removePosRow(idx)}><Trash2 size={12} /></button>}
                  </div>
                ))}
                <button className="gs-add-row-btn" onClick={addPosRow}><Plus size={13} /> Satır Ekle</button>
              </div>
              <div className="gs-row-total main"><span>POS TOPLAMI</span><strong>{TL(posToplam)}</strong></div>
            </section>

            <section className="gs-card">
              <h2><Utensils size={16} /> Yemek Kartları</h2>
              <div className="gs-yemek-table">
                <div className="gs-yemek-head" style={{ gridTemplateColumns: `88px repeat(${yemekKolonlari.length + (onlineYemekVar ? 1 : 0)}, 1fr) 76px` }}>
                  <span></span>
                  {yemekKolonlari.map((k, i) => (
                    <span key={k} className="gs-yemek-head-col">
                      {k}
                      {i >= 2 && <button className="gs-yemek-kolon-sil" onClick={() => removeYemekKolon(i)}><Trash2 size={10} /></button>}
                    </span>
                  ))}
                  {onlineYemekVar && <span className="gs-yemek-head-col" title="Yemeksepeti / Trendyol Go siparişlerinde yemek kartıyla ödenen tutar — otomatik">Online</span>}
                  <span>Toplam</span>
                </div>
                {YEMEK_KARTLARI.map((marka, mi) => (
                  <div key={marka} className="gs-yemek-row" style={{ gridTemplateColumns: `88px repeat(${yemekKolonlari.length + (onlineYemekVar ? 1 : 0)}, 1fr) 76px` }}>
                    <span className="marka">{marka}</span>
                    {yemekKolonlari.map((k, ki) => (
                      <input key={k} id={`gs-y-${mi}-${ki}`} type="number" placeholder="0" value={(yemekTutarlari[marka] || {})[k] || ''} onChange={(e) => updateYemekTutar(marka, k, e.target.value)} onKeyDown={(e) => handleYemekEnter(e, mi, ki)} />
                    ))}
                    {onlineYemekVar && <input type="text" readOnly tabIndex={-1} className="gs-yemek-online" value={onlineYemek[marka] ? TL(onlineYemek[marka]) : ''} placeholder="—" />}
                    <strong className="gs-yemek-toplam">{TL(yemekMarkaToplam(marka))}</strong>
                  </div>
                ))}
              </div>
              <button className="gs-add-row-btn" onClick={addYemekKolon}><Plus size={13} /> Kolon Ekle</button>
              <div className="gs-row-total main"><span>GENEL YEMEK KARTLARI TOPLAMI</span><strong>{TL(genelYemekToplami)}</strong></div>
            </section>
          </div>

          <div className="gs-col">
            <section className="gs-card">
              <h2><Calculator size={16} /> Harcamalar</h2>
              <HizliGider hg={hg} />
            </section>
          </div>

          {/* SAĞ SÜTUN — Bilgi. En dikkat çekici sütun: büyük tarih/gün başlığı + Hippos'un
              hesapladığı ciro ile burada girdiklerimiz arasındaki farkı canlı gösteriyor. */}
          <div className="gs-col">
            <section className="gs-card gs-bilgi-card">
              <div className="gs-bilgi-tarih">
                <span className="gun">{isGunuTarihiNesne.toLocaleDateString('tr-TR', { weekday: 'long' })}</span>
                <span className="tarih">{isGunuTarihiNesne.toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' })}</span>
                <div className="gs-bilgi-toplam-ciro"><span>TOPLAM CİRO</span><strong>{TL(toplamCiro)}</strong></div>
              </div>

              <span className="gs-subhead big">Ciro Karşılaştırma</span>
              <div className="gs-canli-karsilastirma">
                {(() => {
                  const satirlar = [
                    { label: 'Nakit', fark: toplamNakitPara - (ciro['NAKİT'] || 0) },
                    { label: 'Kredi Kartı', fark: posToplam - (ciro['KREDİ KARTI'] || 0) },
                    { label: 'Yemek Kartı', fark: genelYemekToplami - (ciro['YEMEK KARTI'] || 0) },
                    { label: 'Cari', fark: cariToplam - (ciro['CARİ'] || 0) },
                  ];
                  const toplamFark = satirlar.reduce((t, r) => t + r.fark, 0);
                  return (
                    <>
                      <div className="gs-karsilastirma-grid">
                        {satirlar.map((r) => (
                          <div key={r.label} className="gs-karsilastirma-hucre">
                            <span className="ad">{r.label}</span>
                            <strong className={Math.abs(r.fark) > 0.5 ? 'warn' : 'ok'}>{Math.abs(r.fark) > 0.5 ? TL(r.fark) : '✓'}</strong>
                          </div>
                        ))}
                      </div>
                      <div className="gs-karsilastirma-toplam">
                        <span>Toplam Fark</span>
                        <strong className={Math.abs(toplamFark) > 0.5 ? 'warn' : 'ok'}>{Math.abs(toplamFark) > 0.5 ? TL(toplamFark) : '✓'}</strong>
                      </div>
                    </>
                  );
                })()}
              </div>

              <span className="gs-subhead big" style={{ marginTop: 14 }}>Bugünkü Ekmek Çıkışı</span>
              <div className="gs-ekmek-mini">
                {EKMEK_TURLERI.map((t) => (
                  <div key={t.key}><span>{t.label}</span><strong>{ekmekToplam[t.key]}</strong></div>
                ))}
                <div className="total"><span>Toplam</span><strong>{EKMEK_TURLERI.reduce((s, t) => s + (ekmekToplam[t.key] || 0), 0)} adet</strong></div>
              </div>

              <span className="gs-subhead big" style={{ marginTop: 14 }}>Aylık Ciro Karşılaştırma</span>
              <div className="gs-ciro-karsilastirma">
                <div><span>Bu Ay Ciro</span><strong>{TL(ayCiroKarsilastirma.buAy)}</strong></div>
                <div><span>Geçen Ay Ciro (tam ay)</span><strong>{TL(ayCiroKarsilastirma.gecenAy)}</strong></div>
                <div className={ayCiroKarsilastirma.farkTamAy >= 0 ? 'pos' : 'neg'}><span>Fark</span><strong>{TL(ayCiroKarsilastirma.farkTamAy)}</strong></div>
                <div><span>Geçen Ay (aynı güne kadar)</span><strong>{TL(ayCiroKarsilastirma.gecenAyAyniGune)}</strong></div>
                <div className={ayCiroKarsilastirma.farkAyniGune >= 0 ? 'pos' : 'neg'}><span>Fark</span><strong>{TL(ayCiroKarsilastirma.farkAyniGune)}</strong></div>
              </div>

              <span className="gs-subhead big" style={{ marginTop: 14 }}>Ana Kasa Takibi</span>
              <div className="gs-anakasa-takip">
                <div>
                  <span>Dünden Devir Ana Kasa</span>
                  <strong>{TL(dundenDevirAnaKasa)}</strong>
                </div>
                <div><span>Bugünkü Nakit</span><strong>{TL(toplamNakitPara)}</strong></div>
                <div><span>Ana Kasa Harcama</span><strong>{TL(-anaKasaToplam)}</strong></div>
                {Math.abs(digerKasaHareketi) >= 0.005 && <div><span>Diğer TL Kasa hareketleri</span><strong>{TL(digerKasaHareketi)}</strong></div>}
                <div className="total"><span>Yarına Devir Ana Kasa</span><strong>{TL(yarinaDevirAnaKasa)}</strong></div>
              </div>
            </section>

            <section className="gs-card gs-hedef-card">
              <h2><Banknote size={16} /> Yarına Bozukluk Hedefi
                {!hedefDuzenle && <button type="button" className="gs-avans-edit-btn gs-hedef-duzenle" onClick={openHedefPin}><Lock size={12} /> Düzenle</button>}
              </h2>
              <div className="gs-hedef-table">
                <div className="gs-hedef-head"><span>Kupür</span><span>Gereken</span><span>Girilen</span><span>Eksik</span></div>
                {DENOMS.filter((d) => hedefDuzenle || (hedefKupur[d] || 0) > 0).map((d) => {
                  const hedefAdet = hedefKupur[d] || 0;
                  const girilen = parseInt(nakitAdet[d], 10) || 0;
                  const fark = hedefAdet - girilen;
                  let label, cls;
                  if (fark > 0) { label = fark; cls = 'warn'; }
                  else if (fark < 0) { label = `+${-fark}`; cls = 'fazla'; }
                  else { label = '✓'; cls = 'ok'; }
                  return (
                    <div key={d} className="gs-hedef-row">
                      <span>{d} ₺</span>
                      {hedefDuzenle
                        ? <input type="number" min={0} className="gs-hedef-input" value={hedefDraft[d] ?? ''} onChange={(e) => setHedefDraft((p) => ({ ...p, [d]: e.target.value }))} />
                        : <span>{hedefAdet}</span>}
                      <span>{girilen}</span>
                      <strong className={cls}>{label}</strong>
                    </div>
                  );
                })}
              </div>
              {hedefDuzenle ? (
                <div className="gs-hedef-aksiyon">
                  <button type="button" className="gs-hedef-kaydet" onClick={saveHedef} disabled={hedefKaydediliyor}>{hedefKaydediliyor ? 'Kaydediliyor...' : 'Kaydet'}</button>
                  <button type="button" className="gs-hedef-vazgec" onClick={() => setHedefDuzenle(false)} disabled={hedefKaydediliyor}>Vazgeç</button>
                </div>
              ) : (
                <div className="gs-row-total"><span>Hedef Toplam</span><strong>{TL(hedefToplam)}</strong></div>
              )}
            </section>
          </div>

        </div>
      )}

      {avansPinOpen && (
        <div className="gs-modal-overlay" onClick={() => setAvansPinOpen(false)}>
          {avansStep === 'pin' ? (
            <div className={`gs-modal gs-pin-modal ${avansPinError ? 'shake' : ''}`} onClick={(e) => e.stopPropagation()}>
              <h3><Lock size={15} /> {pinAmac === 'hedef' ? 'Bozukluk Hedefini Değiştir' : 'Kasa Avansını Değiştir'}</h3>
              <div className="gs-pin-dots">
                {[0, 1, 2, 3].map((i) => <span key={i} className={`gs-pin-dot ${avansPinValue.length > i ? 'filled' : ''}`} />)}
              </div>
              {avansPinError && <p className="gs-pin-error">Yanlış PIN, tekrar deneyin</p>}
              <div className="gs-pin-keypad">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
                  <button key={n} onClick={() => pressAvansPinDigit(n)}>{n}</button>
                ))}
                <div />
                <button onClick={() => pressAvansPinDigit('0')}>0</button>
                <button onClick={() => setAvansPinValue((p) => p.slice(0, -1))}><Delete size={16} /></button>
              </div>
            </div>
          ) : (
            <div className="gs-modal" onClick={(e) => e.stopPropagation()}>
              <h3><Banknote size={15} /> Yeni Tutar</h3>
              <input
                autoFocus
                type="number"
                className="gs-modal-input"
                value={avansDraft}
                onChange={(e) => setAvansDraft(e.target.value)}
              />
              <div className="gs-modal-footer two">
                <button className="gs-secondary-btn" onClick={() => setAvansPinOpen(false)}>Vazgeç</button>
                <button className="gs-primary-btn" onClick={saveAvansDraft}>Kaydet</button>
              </div>
            </div>
          )}
        </div>
      )}

      {toast && <div className="gs-toast">{toast}</div>}
      {paylasAcik && (
        <GunSonuPaylas
          onKapat={() => setPaylasAcik(false)}
          v={paylasimVerisi({
            tarih: bugunTarih,
            toplamCiro,
            ay: ayCiroKarsilastirma,
            denoms: DENOMS,
            nakitAdet,
            kasaAvansi,
            toplamNakitPara,
            posTutarlari,
            yemekKartlari: YEMEK_KARTLARI,
            yemekKolonlari: yemekKayitKolonlari,
            yemekTutarlari: yemekKayitTutarlari,
            cariler: [
              ...otomatikCariListesi.map((ad) => ({ ad, tutar: cariGosterilenTutar(ad) })),
              ...ekstraCariler.map((r) => ({ ad: r.ad, tutar: parseNum(r.tutar) })),
              ...bugunBireyselCariler.map((c) => ({ ad: c.ad, tutar: c.bugunTutar })),
            ],
            tahsilatlar: bugunCariOdemeOzeti,
            tahsilatDetay: bugunCariOdemeDetay,
            duzeltmeler: bugunCariDuzeltmeleri.map((d) => ({ cariAd: d.cariAd, hareketTs: d.hareketTs, tip: d.tip, tutar: d.ciroEtkisi })),
            anaKasa: hg.anaKasa,
            gunlukKasa: hg.gunlukKasa,
            anaKasaToplam,
            gunlukKasaToplam,
            dundenDevir: dundenDevirAnaKasa,
            yarinaDevir: yarinaDevirAnaKasa,
            ekmek: EKMEK_TURLERI.map((t) => ({ ad: t.label, adet: ekmekToplam[t.key] || 0 })),
            kaydedildi: durum === 'tamam',
          })}
        />
      )}
    </div>
  );
}
