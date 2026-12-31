import React, { useState, useEffect, useMemo, useRef } from 'react';
import { cariAcAl } from '../../utils/cariAc';
import './Cariler.css';
import { TL, bakiyeYazi } from '../../hooks/useHipposData';
import {
  Search, Plus, User, Building2, Phone, MapPin, Clock, Wallet,
  Copy, MessageCircle, X, ChevronUp, ChevronDown, FileText, History, Check,
  Banknote, CreditCard, UtensilsCrossed, Landmark, StickyNote, ArrowLeft, Download, Trash2, Pencil, Undo2, CalendarDays,
} from 'lucide-react';
import OdemeTarihiSecici from '../../components/OdemeTarihi/OdemeTarihiSecici';
import useIsMobile from '../../hooks/useIsMobile';
import { m2Cagri, musteriFaturaVeri } from '../../services/muhasebe2Koprusu';
import { getDisplayName } from '../../components/ProductButton';
import { faturaPdfIndir } from '../../utils/faturaPdf';
import { odemeGunuDurumu, odemeSecimiGecerli, trTarih, isGunuAnahtarMs } from '../../utils/odemeTarihi';
import { supabase } from '../../services/supabase';
import PlatformOdemeModal from './PlatformOdeme';
import OdemeYapModal from '../../components/OdemeYap/OdemeYapModal';
import PlatformAyarlari, { otoFaturaAcik } from './PlatformAyarlari';
import { platformLogolariYenile } from '../../hooks/usePlatformLogolari';
import { bekleyenOzet, bugunStr, donemTipi, gunStr, odemeNotu, odenecekBorc, tahminiOdeme, tutarOku } from './platformOdeme';

function fmtDateTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.toLocaleDateString('tr-TR')} · ${d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
}
function fmtDate(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('tr-TR');
}
function padLine(name, price, width = 28) {
  const priceStr = TL(price);
  const dots = '.'.repeat(Math.max(2, width - name.length - priceStr.length));
  return `${name} ${dots} ${priceStr}`;
}

// ==== GEÇMİŞ TARİHLİ MESAJ YARDIMCILARI (BAŞLANGIÇ) ====
// Bu fonksiyonlar sadece hesap yapar, ekrana dokunmaz. Bakiyeyi şu anki bakiyeden geriye doğru sararak bulur.
function msgTarihStr(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function msgGunBas(str) { return new Date(str + 'T00:00:00').getTime(); }
function msgGunSon(str) { return new Date(str + 'T23:59:59.999').getTime(); }
function msgKur(n) { return Math.round(n * 100) / 100; }

// Bir carinin bilinen tüm hareket ve ödemeleri: canlı kayıtlar + faturalandırırken faturaya kopyalananlar
function cariOlaylari(cariId, veri) {
  const hareketler = veri.cariHareketler
    .filter((h) => h.cariId === cariId)
    .map((h) => ({ id: h.id, ts: h.ts, toplam: Number(h.toplam) || 0, urunler: h.urunler || [], personelAd: h.personelAd || null }));
  const hIdler = new Set(hareketler.map((h) => h.id));
  const odemeler = veri.cariOdemeler
    .filter((o) => o.cariId === cariId)
    .map((o) => ({ id: o.id, ts: o.ts, tutar: Number(o.tutar) || 0, tur: o.tur }));
  const oIdler = new Set(odemeler.map((o) => o.id));
  veri.cariFaturalar.filter((f) => f.cariId === cariId).forEach((f) => {
    (Array.isArray(f.hareketlerSnapshot) ? f.hareketlerSnapshot : []).forEach((h) => {
      if (hIdler.has(h.id)) return;
      hIdler.add(h.id);
      hareketler.push({ id: h.id, ts: h.ts, toplam: Number(h.toplam) || 0, urunler: h.urunler || [], personelAd: h.personelAd || null });
    });
    (Array.isArray(f.odemelerSnapshot) ? f.odemelerSnapshot : []).forEach((o) => {
      if (oIdler.has(o.id)) return;
      oIdler.add(o.id);
      odemeler.push({ id: o.id, ts: o.ts, tutar: Number(o.tutar) || 0, tur: o.tur });
    });
    // Faturaya kısmi ödemeler: satırı silinmişse (3 aydan eski) fatura logundan tamamla, saati bilinmez
    (f.odemeLog || []).forEach((l, i) => {
      const tutar = Number(l.tutar) || 0;
      const varMi = odemeler.some((o) => new Date(o.ts).toLocaleDateString('tr-TR') === l.tarih && o.tutar === tutar && o.tur === l.tur);
      if (varMi) return;
      const [g, a, y] = String(l.tarih).split('.').map(Number);
      if (!g || !a || !y) return;
      odemeler.push({ id: `log-${f.id}-${i}`, ts: new Date(y, a - 1, g, 12, 0, 0).getTime(), tutar, tur: l.tur, saatYok: true });
    });
  });
  return { hareketler, odemeler };
}

// T anındaki bakiye = şu anki bakiye - T'den sonraki hareketler + T'den sonraki ödemeler
function bakiyeZamaninda(cariId, T, veri, mevcutBakiye) {
  const { hareketler, odemeler } = cariOlaylari(cariId, veri);
  const h = hareketler.filter((x) => x.ts > T).reduce((s, x) => s + x.toplam, 0);
  const o = odemeler.filter((x) => x.ts > T).reduce((s, x) => s + x.tutar, 0);
  return msgKur(mevcutBakiye - h + o);
}

// Arşiv, müşterinin ödemesiyle değil bizim "Ödeme Yap" ile mi kapandı (son ödeme eksi)
function bizimOdemeyleKapandi(g) {
  const l = [...(g.odemelerDetay || [])].sort((a, b) => a.ts - b.ts);
  return l.length > 0 && l[l.length - 1].tutar < 0;
}

// Takvimde hangi günlerde sipariş / tahsilat var
function gunIsaretleriHesapla(cariId, veri) {
  const { hareketler, odemeler } = cariOlaylari(cariId, veri);
  const m = {};
  const isle = (ts, k) => { const g = msgTarihStr(ts); (m[g] = m[g] || {})[k] = true; };
  hareketler.forEach((h) => isle(h.ts, 'siparis'));
  odemeler.filter((o) => o.tutar > 0).forEach((o) => isle(o.ts, 'tahsilat'));
  veri.cariGecmis.filter((g) => g.cariId === cariId).forEach((g) => (g.odemelerDetay || []).filter((o) => o.tutar > 0).forEach((o) => isle(o.ts, 'tahsilat')));
  return m;
}

// Seçilen günde alınan ödemeler (her biri için o andan sonraki bakiye ile)
function gunOdemeleriHesapla(cariId, dStr, veri, mevcutBakiye) {
  const bas = msgGunBas(dStr);
  const son = msgGunSon(dStr);
  const { odemeler } = cariOlaylari(cariId, veri);
  const liste = odemeler
    .filter((o) => o.tutar > 0 && o.ts >= bas && o.ts <= son)
    .map((o) => ({ ts: o.ts, tutar: o.tutar, tur: o.tur, bakiye: bakiyeZamaninda(cariId, o.saatYok ? son : o.ts, veri, mevcutBakiye) }));
  // Ödemesi tamamlanıp kapanan (arşivlenen) cariler: bakiyeyi arşiv kaydının kendi hareket/ödemelerinden hesapla
  veri.cariGecmis.filter((g) => g.cariId === cariId).forEach((g) => {
    const hd = g.hareketlerDetay || [];
    const od = g.odemelerDetay || [];
    od.filter((o) => o.tutar > 0 && o.ts >= bas && o.ts <= son).forEach((o) => {
      const bak = msgKur(
        hd.filter((x) => x.ts <= o.ts).reduce((s, x) => s + (Number(x.tutar) || 0), 0)
        - od.filter((x) => x.ts <= o.ts).reduce((s, x) => s + (Number(x.tutar) || 0), 0)
      );
      liste.push({ ts: o.ts, tutar: Number(o.tutar) || 0, tur: o.tur, bakiye: bak });
    });
  });
  return liste.sort((a, b) => a.ts - b.ts);
}

// Geçmiş güne ait cari bakiye mesajı. Sonuç: { metin } veya { hata }
function gecmisOzetMetni(cari, dStr, veri, mevcutBakiye) {
  const bas = msgGunBas(dStr);
  const son = msgGunSon(dStr);
  const { hareketler, odemeler } = cariOlaylari(cari.id, veri);
  const gunH = hareketler.filter((h) => h.ts >= bas && h.ts <= son).sort((a, b) => a.ts - b.ts);
  const gunO = odemeler.filter((o) => o.ts >= bas && o.ts <= son).sort((a, b) => a.ts - b.ts);
  if (gunH.length === 0) {
    const eskiFatura = veri.cariFaturalar.find((f) => f.cariId === cari.id && !Array.isArray(f.hareketlerSnapshot) && f.donemBaslangic && f.donemBitis && dStr >= f.donemBaslangic && dStr <= f.donemBitis);
    if (eskiFatura) {
      const g = (s) => new Date(s + 'T12:00:00').toLocaleDateString('tr-TR');
      return { hata: `Bu tarih ${g(eskiFatura.donemBaslangic)} – ${g(eskiFatura.donemBitis)} faturasına dahil, hareket kaydı yok (eski fatura)` };
    }
    return { hata: 'Bu tarihte sipariş kaydı bulunamadı' };
  }
  const iskonto = cari.iskonto || 0;
  const toplam = gunH.reduce((s, h) => s + h.toplam, 0);
  const toplamHam = iskonto > 0 ? Math.round(toplam / (1 - iskonto / 100)) : toplam;
  const onceki = bakiyeZamaninda(cari.id, bas - 1, veri, mevcutBakiye);
  const sonBakiye = bakiyeZamaninda(cari.id, son, veri, mevcutBakiye);
  // Önceki bakiye eksi (müşterinin avansı) ise sipariş önce avanstan düşer
  const avansDusulen = onceki < 0 && toplam > 0 ? Math.min(toplam, -onceki) : 0;
  const tarihGoster = new Date(bas).toLocaleDateString('tr-TR');
  const ayrac = '━━━━━━━━━━━━━━';
  const siparisSatirlari = [];
  if (cari.tip === 'firma') {
    gunH.forEach((h, i) => {
      siparisSatirlari.push(`${h.personelAd || `Sipariş ${i + 1}`}:`);
      (h.urunler || []).forEach((u) => siparisSatirlari.push(`- ${u.ad} .. ${TL(u.fiyat)}`));
      if (i < gunH.length - 1) siparisSatirlari.push('');
    });
  } else {
    gunH.forEach((h) => (h.urunler || []).forEach((u) => siparisSatirlari.push(padLine(u.ad, u.fiyat))));
  }
  const bakiyeEtiketi = cari.tip === 'firma' ? 'Toplam Güncel Bakiye' : 'Güncel Cari Bakiye';
  const metin = [
    `🌟 ${cari.ad}`,
    `📅 ${tarihGoster}`,
    '',
    '📋 Önceki Cari Bakiye',
    bakiyeYazi(onceki),
    '',
    `🛒 ${tarihGoster} Siparişleri`,
    ayrac,
    ...siparisSatirlari,
    ayrac,
    ...(iskonto > 0 ? [`🏷️ %${iskonto} İskonto: -${TL(Math.round(toplamHam * (iskonto / 100)))}`, ''] : []),
    `💰 Günün Toplamı: ${TL(toplam)}`,
    ...(avansDusulen > 0 ? [`➖ Avanstan Düşülen: ${TL(avansDusulen)}`] : []),
    ...(gunO.length > 0 ? ['', ...gunO.map((o) => (o.tutar < 0 ? `💸 Size yapılan ödeme: ${TL(-o.tutar)}` : `💳 Ödeme: ${TL(o.tutar)} (${o.tur})`))] : []),
    '',
    `📊 ${bakiyeEtiketi}: ${bakiyeYazi(sonBakiye)}`,
    ...(sonBakiye < 0 ? ['(Bir sonraki siparişlerinizden düşülecektir)'] : []),
    '',
    'Afiyet olsun, iyi günler! 😇🍽️✨',
    '',
    '_(Bu bilgi mesajı, düzenli hesap mutabakatı kapsamında sistem tarafından otomatik oluşturulmuştur.)_',
  ].join('\n');
  return { metin };
}

// Geçmiş güne ait tahsilat mesajı. Sonuç: { metin } veya { hata }
function gecmisTahsilatMetni(cari, dStr, veri, mevcutBakiye) {
  const liste = gunOdemeleriHesapla(cari.id, dStr, veri, mevcutBakiye);
  if (liste.length === 0) return { hata: 'Bu tarihte tahsilat kaydı bulunamadı' };
  const kalan = liste[liste.length - 1].bakiye;
  const metin = [
    `💚 Merhaba ${cari.ad},`,
    '',
    ...liste.map((o) => `✅ ${TL(o.tutar)} tutarındaki tahsilatınız alınmıştır.`),
    `📊 Güncel bakiyeniz: ${bakiyeYazi(kalan)}`,
    ...(kalan < 0 ? ['(Bir sonraki siparişlerinizden düşülecektir)'] : []),
    '',
    'Teşekkürler, iyi günler! 🙏✨',
  ].join('\n');
  return { metin };
}
// ==== GEÇMİŞ TARİHLİ MESAJ YARDIMCILARI (BİTİŞ) ====

function FuturaModal({ onClose, futuraBaslangic, futuraBitis, futuraGunSec, onSubmit, donemOzet }) {
  const GUNLER = ['Pts', 'Sal', 'Çar', 'Per', 'Cum', 'Cts', 'Paz'];
  const AYLAR = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
  const bugun = new Date();
  const [takvimYil, setTakvimYil] = useState(bugun.getFullYear());
  const [takvimAy, setTakvimAy] = useState(bugun.getMonth());

  function buildCalendar(yil, ay) {
    const ilkGun = new Date(yil, ay, 1);
    const sonGun = new Date(yil, ay + 1, 0);
    const bosluk = (ilkGun.getDay() + 6) % 7;
    const gunler = [];
    for (let i = 0; i < bosluk; i++) gunler.push(null);
    for (let d = 1; d <= sonGun.getDate(); d++) gunler.push(new Date(yil, ay, d));
    return gunler;
  }
  function toStr(d) {
    if (!d) return null;
    const yil = d.getFullYear();
    const ay = String(d.getMonth() + 1).padStart(2, '0');
    const gun = String(d.getDate()).padStart(2, '0');
    return `${yil}-${ay}-${gun}`;
  }
  function gunSinif(d) {
    if (!d) return '';
    const s = toStr(d);
    if (futuraBaslangic && futuraBitis && s >= futuraBaslangic && s <= futuraBitis) return 'futura-range';
    if (s === futuraBaslangic || s === futuraBitis) return 'futura-selected';
    return '';
  }
  const gunler = buildCalendar(takvimYil, takvimAy);
  const sonrakiAy = takvimAy === 11 ? { yil: takvimYil + 1, ay: 0 } : { yil: takvimYil, ay: takvimAy + 1 };
  const sonrakiGunler = buildCalendar(sonrakiAy.yil, sonrakiAy.ay);

  return (
    <div className="cr-modal-overlay" onClick={onClose}>
      <div className="cr-modal cr-futura-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cr-modal-head">
          <h3>Tarih Aralığı Seç</h3>
          <button className="cr-modal-x" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="futura-cal-wrap">
          <div className="futura-cal">
            <div className="futura-cal-head">
              <button onClick={() => { if (takvimAy === 0) { setTakvimYil(y => y-1); setTakvimAy(11); } else setTakvimAy(m => m-1); }}>‹</button>
              <span>{AYLAR[takvimAy]} {takvimYil}</span>
              <span />
            </div>
            <div className="futura-cal-grid">
              {GUNLER.map((g) => <div key={g} className="futura-cal-label">{g}</div>)}
              {gunler.map((d, i) => (
                <button key={i} className={`futura-cal-day ${d ? gunSinif(d) : 'futura-empty'}`}
                  disabled={!d} onClick={() => d && futuraGunSec(toStr(d))}>
                  {d ? d.getDate() : ''}
                </button>
              ))}
            </div>
          </div>
          <div className="futura-cal">
            <div className="futura-cal-head">
              <span />
              <span>{AYLAR[sonrakiAy.ay]} {sonrakiAy.yil}</span>
              <button onClick={() => { if (takvimAy === 11) { setTakvimYil(y => y+1); setTakvimAy(0); } else setTakvimAy(m => m+1); }}>›</button>
            </div>
            <div className="futura-cal-grid">
              {GUNLER.map((g) => <div key={g} className="futura-cal-label">{g}</div>)}
              {sonrakiGunler.map((d, i) => (
                <button key={i} className={`futura-cal-day ${d ? gunSinif(d) : 'futura-empty'}`}
                  disabled={!d} onClick={() => d && futuraGunSec(toStr(d))}>
                  {d ? d.getDate() : ''}
                </button>
              ))}
            </div>
          </div>
        </div>
        {futuraBaslangic && (() => {
          function trFmt(s) { const [y,m,d] = s.split('-'); return `${d}.${m}.${y}`; }
          return (
                        <div className="futura-secim-info">
              <div className="futura-secim-tarih">
                {trFmt(futuraBaslangic)} {futuraBitis ? `→ ${trFmt(futuraBitis)}` : '→ (bitiş seçin)'}
              </div>
              {donemOzet && (
                <div className="futura-secim-toplam">
                  <strong>{TL(donemOzet.tutar)}</strong>
                  <span>
                    {donemOzet.hareketler.length} hareket
                    {donemOzet.odemeToplam > 0 ? ` · ${TL(donemOzet.odemeToplam)} ödeme düşüldü` : ''}
                    {!futuraBitis ? ' · yalnızca seçili gün' : ''}
                  </span>
                </div>
              )}
            </div>
          );
        })()}
        <div className="cr-modal-footer">
          <button className="cr-secondary" onClick={onClose}>Vazgeç</button>
          <button className="cr-primary" disabled={!futuraBaslangic || !futuraBitis} onClick={onSubmit}>Faturalandır</button>
        </div>
      </div>
    </div>
  );
}
function PersonelYonetim({ cariId, cariPersonel, addCariPersonel, deleteCariPersonel, updateCari }) {
  const [yeniAd, setYeniAd] = useState('');
  const [duzenleId, setDuzenleId] = useState(null);
  const [duzenleAd, setDuzenleAd] = useState('');
  const personeller = cariPersonel.filter((p) => p.cariId === cariId);

  function duzenleKaydet(p) {
    if (!duzenleAd.trim()) return;
    window.dispatchEvent(new CustomEvent('personelGuncelle', { detail: { id: p.id, ad: duzenleAd.trim() } }));
    setDuzenleId(null);
    setDuzenleAd('');
  }

  return (
    <div className="cr-personel-wrap">
      <label>Personel Listesi</label>
      {personeller.length === 0 && <p className="cr-empty" style={{fontSize:12}}>Henüz personel eklenmedi</p>}
      {personeller.map((p) => (
        <div key={p.id} className="cr-personel-row">
          {duzenleId === p.id ? (
            <>
              <input
                className="cr-personel-duzenle-input"
                value={duzenleAd}
                onChange={(e) => setDuzenleAd(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') duzenleKaydet(p); if (e.key === 'Escape') setDuzenleId(null); }}
                autoFocus
              />
              <button onClick={() => duzenleKaydet(p)} style={{color:'var(--olive)'}}>✓</button>
              <button onClick={() => setDuzenleId(null)}><X size={12} /></button>
            </>
          ) : (
            <>
              <span onClick={() => { setDuzenleId(p.id); setDuzenleAd(p.ad); }} style={{cursor:'pointer'}}>{p.ad}</span>
              <button onClick={() => deleteCariPersonel(p.id)}><X size={12} /></button>
            </>
          )}
        </div>
      ))}
      <div className="cr-personel-add">
        <input
          placeholder="Personel adı"
          value={yeniAd}
          onChange={(e) => setYeniAd(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && yeniAd.trim()) {
              addCariPersonel(cariId, yeniAd.trim());
              setYeniAd('');
            }
          }}
        />
        <button
          className="cr-personel-ekle-btn"
          disabled={!yeniAd.trim()}
          onClick={() => { addCariPersonel(cariId, yeniAd.trim()); setYeniAd(''); }}
        >+ Ekle</button>
      </div>
    </div>
  );
}

export default function Cariler({ data, onNavigate }) {
  const {
    cariler, cariHareketler, cariOdemeler, cariFaturalar, cariGecmis,
    getCariBakiye, getCariSonHareket, getCariSonOdeme,
    addCari, updateCari, deleteCari, addCariOdeme, addCariFatura, geriAlFatura, futuraTamOde, futuraKismiOde, faturaTutarDuzelt, deleteCariHareketler, deleteCariOdemeler, getCariFaturalanmamisTutar, archiveCari,
    cariPersonel, addCariPersonel, deleteCariPersonel,
    cariTeslimatBildirimleri, onaylaCariTeslimatBildirim, reddetCariTeslimatBildirim,
    cariDuzeltmeler, silCariHareket, guncelleCariHareket, geriAlSilinenCariHareket, products,
  } = data;
  // Telefon görünümü: cari seçilince liste gizlenir, sadece detay görünür (masaüstünde kullanılmaz)
  const mobil = useIsMobile();

  function bekleyenBildirim(cariId) {
    return cariTeslimatBildirimleri.find((b) => b.cariId === cariId && b.durum === 'bekliyor') || null;
  }

  // Satış ekranındaki web müşteri kutusundan "Cari" ile gelindiyse o cari açık gelir
  const [acilacakCari] = useState(() => cariAcAl());
  const [activeTab, setActiveTab] = useState(acilacakCari?.tip === 'firma' ? 'firma' : 'bireysel');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCariId, setSelectedCariId] = useState(acilacakCari?.id ?? null);
  const [duzenleHareketId, setDuzenleHareketId] = useState(null); // düzenleme/silme penceresi açık hareket
  const [odemeTarihiModal, setOdemeTarihiModal] = useState(false);
  const [detailTab, setDetailTab] = useState('hareketler');
  const searchRef = useRef(null);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key.length === 1 && /[a-zçğıöşüA-ZÇĞİÖŞÜ0-9]/.test(e.key)) {
        searchRef.current?.focus();
        setSearchQuery((q) => q + e.key);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const [showAllCariler, setShowAllCariler] = useState(false);
  const [deleteCariConfirm, setDeleteCariConfirm] = useState(null); // { cari, bakiye }

  function askDeleteCari(cari) {
    const bakiye = getCariBakiye(cari.id);
    setDeleteCariConfirm({ cari, bakiye });
  }
  function confirmDeleteCari() {
    if (!deleteCariConfirm) return;
    deleteCari(deleteCariConfirm.cari.id);
    setSelectedCariId(null);
    setDeleteCariConfirm(null);
    showToast('Cari silindi');
  }
  const [bugunTahsilatYapildi, setBugunTahsilatYapildi] = useState({}); // { [cariId]: true }

  // ---- Liste kartı: bugünkü mesaj durumu (sadece görünüm — veriye dokunmaz) ----
  function listeYerelGun(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  // Döner: { cariGerekli, cariAtildi, tahsilatGerekli, tahsilatAtildi, durum: 'bekliyor' | 'tamam' | null }
  function cariMesajDurumu(c) {
    const bas = new Date().setHours(0, 0, 0, 0);
    const gun = listeYerelGun(Date.now());
    const telVar = !!String(c.telefon || '').trim();
    const sh = getCariSonHareket(c.id);
    const cariGerekli = telVar && !!sh && sh.ts >= bas;
    const tahsilatGerekli = telVar && (
      cariOdemeler.some((x) => x.cariId === c.id && x.tutar > 0 && x.ts >= bas)
      || cariGecmis.some((g) => g.cariId === c.id && g.ts >= bas && !bizimOdemeyleKapandi(g))
      || !!bugunTahsilatYapildi[c.id]
    );
    const cariAtildi = c.ozetTarih === gun;
    const tahsilatAtildi = c.tahsilatMesajTarih === gun;
    let durum = null;
    if (cariGerekli || tahsilatGerekli) {
      durum = (cariGerekli && !cariAtildi) || (tahsilatGerekli && !tahsilatAtildi) ? 'bekliyor' : 'tamam';
    }
    return { cariGerekli, cariAtildi, tahsilatGerekli, tahsilatAtildi, durum };
  }
  // Son işlem zamanı: son cari kaydı, son tahsilat veya son arşiv (hangisi yeniyse)
  function cariSonIslemTs(c) {
    const sh = getCariSonHareket(c.id);
    const so = getCariSonOdeme(c.id);
    let ts = Math.max(sh ? sh.ts : 0, so ? so.ts : 0);
    cariGecmis.forEach((g) => { if (g.cariId === c.id && g.ts > ts) ts = g.ts; });
    return ts;
  }
  // 05316580254 -> "0531 658 02 54" (sadece görünüm; arama ham numarayla çalışır)
  function telGoster(t) {
    const r = String(t || '').replace(/\D/g, '');
    if (r.length === 11 && r[0] === '0') return `${r.slice(0, 4)} ${r.slice(4, 7)} ${r.slice(7, 9)} ${r.slice(9)}`;
    if (r.length === 10) return `${r.slice(0, 3)} ${r.slice(3, 6)} ${r.slice(6, 8)} ${r.slice(8)}`;
    return t;
  }
  // Bugün / Dün HH:MM, daha eskiyse tarih · saat
  function listeTarih(ts) {
    if (!ts) return '—';
    const saat = new Date(ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    const bas = new Date().setHours(0, 0, 0, 0);
    if (ts >= bas) return `Bugün ${saat}`;
    if (ts >= bas - 86400000) return `Dün ${saat}`;
    return fmtDateTime(ts);
  }

  const visibleCariler = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cariler
      .filter((c) => c.tip === activeTab)
      .filter((c) => {
        if (showAllCariler) return true;
        if (getCariBakiye(c.id) !== 0) return true;
                // Bugün tahsilat yapıldıysa veya bugün arşivlendiyse borç sıfır olsa bile göster
        const bugunBaslangic = new Date().setHours(0, 0, 0, 0);
        return cariOdemeler.some((o) => o.cariId === c.id && o.ts >= bugunBaslangic)
          || cariGecmis.some((g) => g.cariId === c.id && g.ts >= bugunBaslangic);
      }) // "Hepsini Göster" kapalıyken pasif (borcu sıfır) cariler gizlenir
      .filter((c) => !q || c.ad.toLowerCase().includes(q) || (c.telefon || '').includes(q) || (c.not || '').toLowerCase().includes(q))
      .map((c) => ({ c, d: cariMesajDurumu(c), ts: cariSonIslemTs(c) }))
      .sort((a, b) => {
        // 1) mesajı atılmayanlar  2) mesajları atılanlar  3) bugün işlemi olmayanlar
        const sira = (x) => (x.d.durum === 'bekliyor' ? 0 : x.d.durum === 'tamam' ? 1 : 2);
        if (sira(a) !== sira(b)) return sira(a) - sira(b);
        // Grup içinde son işlem saatine göre: en yeni en üstte
        if (b.ts !== a.ts) return b.ts - a.ts;
        return a.c.ad.localeCompare(b.c.ad, 'tr');
      })
      .map((x) => x.c);
  }, [cariler, activeTab, searchQuery, cariHareketler, cariOdemeler, cariGecmis, showAllCariler, bugunTahsilatYapildi]);

  const selectedCari = cariler.find((c) => c.id === selectedCariId) || null;

  // Seçili cari başka sekmeye geçince ya da listeden kaybolunca detay panelini temizle
  useEffect(() => {
    if (selectedCariId && !cariler.some((c) => c.id === selectedCariId)) setSelectedCariId(null);
  }, [cariler, selectedCariId]);

  // ---- Yeni Cari ----
  const [yeniCariModalOpen, setYeniCariModalOpen] = useState(false);
  const [yeniCariForm, setYeniCariForm] = useState({ ad: '', telefon: '', adres: '', not: '' });

  function openYeniCari() {
    setYeniCariForm({ ad: '', telefon: '', adres: '', not: '' });
    setYeniCariModalOpen(true);
  }
  function submitYeniCari() {
    if (!yeniCariForm.ad.trim()) return;
    const id = addCari({ tip: activeTab, ...yeniCariForm });
    setYeniCariModalOpen(false);
    setSelectedCariId(id);
    setDetailTab('bilgiler');
  }

  // ---- Ödeme Al ----
  const [odemeModalOpen, setOdemeModalOpen] = useState(false);
  const [odemeYapOpen, setOdemeYapOpen] = useState(false); // bakiye eksi (cari alacaklı) → Ödeme Yap
  const [odemeTutar, setOdemeTutar] = useState('');
  const [odemeTur, setOdemeTur] = useState('NAKİT');
  const [odemeShareOpen, setOdemeShareOpen] = useState(false);
  const [odemeShareText, setOdemeShareText] = useState('');
  const [lastOdemeKalan, setLastOdemeKalan] = useState(0);

  function openOdemeModal() {
    setOdemeTutar('');
    setOdemeTur('NAKİT');
    setOdemeModalOpen(true);
  }

  async function submitOdeme() {
    const tutar = parseFloat(String(odemeTutar).replace(',', '.')) || 0;
    if (tutar <= 0 || !selectedCari) return;
         // Eksi kalan = fazla ödeme (avans). Cari kapanmaz, bakiye alacak olarak durur.
    const kalan = Math.round((getCariBakiye(selectedCari.id) - tutar) * 100) / 100;
        const eklenenOdeme = await addCariOdeme(selectedCari.id, { tutar, tur: odemeTur });    data.setSalesHistory((prev) => [
      { id: Date.now() * 1000 + Math.floor(Math.random() * 1000), ts: Date.now(), table: selectedCari.ad, amount: tutar, method: `TAHSİLAT_${odemeTur}`, itemsCount: 0, date: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) },
      ...prev,
    ]);
    setLastOdemeKalan(kalan);
    setOdemeModalOpen(false);
    setOdemeShareText(
      [
        `💚 Merhaba ${selectedCari.ad},`,
        '',
        `✅ ${TL(tutar)} tutarındaki tahsilatınız alınmıştır.`,
          `📊 Güncel bakiyeniz: ${bakiyeYazi(kalan)}`,
        ...(kalan < 0 ? ['(Bir sonraki siparişlerinizden düşülecektir)'] : []),
        '',
        'Teşekkürler, iyi günler! 🙏✨',
            ].join('\n')
    );
    setBugunTahsilatYapildi((prev) => ({ ...prev, [selectedCari.id]: true }));
    setOdemeShareOpen(true);
     if (kalan === 0) {
      archiveCari(selectedCari.id, tutar, eklenenOdeme);
    }
  }
  // wa.me, numarayı ülke koduyla (90...) ve başında 0 OLMADAN ister — kayıtlı numaralar
  // genelde yerel formatta (0532...) tutulduğu için bu dönüşüm olmadan link geçersiz oluyordu.
  function normalizeTrPhone(phone) {
    let digits = (phone || '').replace(/[^0-9]/g, '');
    if (digits.startsWith('0')) digits = digits.slice(1);
    if (!digits.startsWith('90')) digits = '90' + digits;
    return digits;
  }
  function whatsappShare(text, phone) {
    // Telefonda WhatsApp'a yönlendirilmez: mesaj panoya kopyalanır, istenen telefondan yapıştırılır.
    if (mobil) { copyText(text); return; }
    const digits = normalizeTrPhone(phone);
    if (!digits || digits === '90') {
      showToast('Bu caride kayıtlı telefon numarası yok');
      return;
    }
    const url = `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
    const win = window.open(url, '_blank');
    if (!win) {
      // Tarayıcı popup'ı sessizce engellemiş olabilir — hiç sekme açılmaz, hata da
      // fırlatmaz. Bu durumda kullanıcıya açıkça haber veriyoruz.
      showToast('Tarayıcı pencereyi engelledi — adres çubuğundaki popup ikonundan izin ver');
    }
  }
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Panoya kopyalandı');
    } catch {
      showToast('Kopyalanamadı');
    }
  }

  const [toast, setToast] = useState('');
  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 1800);
  }

  // ---- Fatura ----
  const [faturaModalOpen, setFaturaModalOpen] = useState(false);
  const [faturaForm, setFaturaForm] = useState({ tarih: '', faturaNo: '' });

  function openFaturaModal() {
    setFaturaForm({ tarih: new Date().toISOString().slice(0, 10), faturaNo: '' });
    setFaturaModalOpen(true);
  }
  function submitFatura() {
    if (!selectedCari || !faturaForm.faturaNo.trim()) return;
    const tutar = getCariFaturalanmamisTutar(selectedCari.id);
    if (tutar <= 0) return;
    addCariFatura(selectedCari.id, { tarih: faturaForm.tarih, faturaNo: faturaForm.faturaNo.trim(), tutar });
    setFaturaModalOpen(false);
    showToast('Faturalandırıldı');
  }

  // ---- Futura (tarih aralıklı faturalandırma) ----
  const [futuraOpen, setFuturaOpen] = useState(false);
  const [futuraBaslangic, setFuturaBaslangic] = useState(null); // 'YYYY-MM-DD'
  const [futuraBitis, setFuturaBitis] = useState(null);         // 'YYYY-MM-DD'
  const [futuraTahsilatModal, setFuturaTahsilatModal] = useState(null); // { faturaId, kalan, mod: 'tam'|'kismi', odemeTur }
  const [futuraTahsilatInput, setFuturaTahsilatInput] = useState('');

  function futuraDonemStr(f) {
    if (!f.donemBaslangic || !f.donemBitis) return '';
    function trFmt(s) {
      const [y, m, d] = s.split('-');
      return `${d}.${m}.${y}`;
    }
    return `${trFmt(f.donemBaslangic)} – ${trFmt(f.donemBitis)}`;
  }
  function futuraBekleyenGun(f) {
    const gun = Math.floor((Date.now() - f.eklenmeTs) / 86400000);
    return gun;
  }
  function futuraKalanTutar(f) {
    return Math.max(0, f.tutar - f.tahsilatTutar);
  }

  function futuraGunSec(gunStr) {
    // Takvimde gün seçimi: ilk tık başlangıç, ikinci tık bitiş (başlangıç > bitiş ise sıfırla)
    if (!futuraBaslangic || (futuraBaslangic && futuraBitis)) {
      setFuturaBaslangic(gunStr);
      setFuturaBitis(null);
    } else {
      if (gunStr < futuraBaslangic) {
        setFuturaBaslangic(gunStr);
        setFuturaBitis(null);
      } else {
        setFuturaBitis(gunStr);
      }
    }
  }

 // Seçilen tarih aralığının hareket/ödeme toplamı. Canlı gösterim için kullanılır.
  // bitisStr boşsa (sadece başlangıç seçilmişse) o tek günün toplamı hesaplanır.
  function donemHesapla(basStr, bitStr) {
    if (!selectedCari || !basStr) return null;
    const bas = new Date(basStr + 'T00:00:00').getTime();
    const bit = new Date((bitStr || basStr) + 'T23:59:59').getTime();
    const hareketler = cariHareketler.filter((h) => h.cariId === selectedCari.id && h.ts >= bas && h.ts <= bit);
    // Sadece hareket kaynaklı ödemeler (eski faturaların tahsilatları karışmaz)
    const odemeler = cariOdemeler.filter((o) => o.cariId === selectedCari.id && o.ts >= bas && o.ts <= bit && (o.kaynak || 'hareket') !== 'fatura');
    const hareketToplam = hareketler.reduce((s, h) => s + h.toplam, 0);
    const odemeToplam = odemeler.reduce((s, o) => s + o.tutar, 0);
    return { hareketler, odemeler, hareketToplam, odemeToplam, tutar: Math.max(0, hareketToplam - odemeToplam) };
  }

  // ---- Geçmiş tarihli cari / tahsilat mesajı ----
  const [mesajTarih, setMesajTarih] = useState(null);          // 'YYYY-MM-DD' veya null (= bugün)
  const [mesajTakvimOpen, setMesajTakvimOpen] = useState(false);
  // Başka bir cariye geçince tarih tekrar "Bugün"e döner (yanlış günün mesajı yanlışlıkla gitmesin)
  useEffect(() => { setMesajTarih(null); setMesajTakvimOpen(false); }, [selectedCari?.id]);
  const mesajVeri = { cariHareketler, cariOdemeler, cariFaturalar, cariGecmis };

  function openOzetGecmis(dStr) {
    if (!selectedCari) return;
    const sonuc = gecmisOzetMetni(selectedCari, dStr, mesajVeri, getCariBakiye(selectedCari.id));
    if (sonuc.hata) { showToast(sonuc.hata); return; }
    setOzetText(sonuc.metin);
    setOzetModalOpen(true);
  }

  function openTahsilatGecmis(dStr) {
    if (!selectedCari) return;
    const sonuc = gecmisTahsilatMetni(selectedCari, dStr, mesajVeri, getCariBakiye(selectedCari.id));
    if (sonuc.hata) { showToast(sonuc.hata); return; }
    setOdemeShareText(sonuc.metin);
    setOdemeShareOpen(true);
  }

  // ---- Fatura: hareketleri görüntüle / geri al ----
  const [faturaHareketModal, setFaturaHareketModal] = useState(null); // faturaId
  const [faturaPdfBusy, setFaturaPdfBusy] = useState(false);
  const [geriAlModal, setGeriAlModal] = useState(null);               // faturaId
  const [geriAlBusy, setGeriAlBusy] = useState(false);
  const [geriAlHata, setGeriAlHata] = useState('');

  async function submitGeriAl() {
    if (!geriAlModal || geriAlBusy) return;
    setGeriAlBusy(true);
    setGeriAlHata('');
    const sonuc = await geriAlFatura(geriAlModal);
    setGeriAlBusy(false);
    if (sonuc.ok) {
      setGeriAlModal(null);
      showToast('Fatura geri alındı, hareketler geri geldi');
    } else {
      setGeriAlHata(sonuc.mesaj || 'Geri alınamadı');
    }
  }

  // ---- Platform (Yemeksepeti / Uber Eats) ödemesi ----
  // Platform carileri: cariler.platform alanı dolu olanlar (renkleri de oradan).
  const [platformCariler, setPlatformCariler] = useState({}); // { cariId: platform }
  const [platformOdemeOpen, setPlatformOdemeOpen] = useState(false);
  useEffect(() => {
    let iptal = false;
    supabase.from('cariler').select('id, platform').not('platform', 'is', null).then(({ data: satirlar, error }) => {
      if (iptal || error) return;
      const m = {};
      (satirlar || []).forEach((r) => { if (r.platform) m[r.id] = r.platform; });
      setPlatformCariler(m);
    });
    return () => { iptal = true; };
  }, []);
  useEffect(() => { setPlatformOdemeOpen(false); }, [selectedCari?.id]);

  // Platform dönemleri veritabanında saat başı kendiliğinden faturalanır (platform_oto_fatura).
  // Sayfa açılınca bir kez daha tetiklenir ki bitmiş dönem beklemeden görünsün.
  useEffect(() => {
    if (Object.keys(platformCariler).length === 0) return;
    supabase.rpc('platform_oto_fatura').then(({ data: adet, error }) => {
      if (!error && adet > 0) showToast(`${adet} platform dönemi faturalandı`);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platformCariler]);

  // Platform borç faturası (eksi): ödendi / hakedişten düşüldü
  const [borcKapatModal, setBorcKapatModal] = useState(null); // { faturaId, tutar, ad, hata, busy }
  async function borcKapatOnay() {
    const m = borcKapatModal;
    if (!m || m.busy) return;
    setBorcKapatModal({ ...m, busy: true, hata: '' });
    const sonuc = await data.platformBorcKapat(m.faturaId);
    if (!sonuc.ok) { setBorcKapatModal({ ...m, busy: false, hata: sonuc.mesaj || 'Kapatılamadı' }); return; }
    setBorcKapatModal(null);
    showToast('Borç kapatıldı');
  }

  // Yemeksepeti faturası: yatan tutar farklıysa (ör. reklam kesintisi) tutar düzeltilir, fark nota yazılır
  const [tutarDuzeltModal, setTutarDuzeltModal] = useState(null); // { faturaId, eski, tutar, not, hata, busy }
  async function tutarDuzeltKaydet() {
    const m = tutarDuzeltModal;
    if (!m || m.busy) return;
    const yeni = tutarOku(m.tutar);
    if (!yeni) { setTutarDuzeltModal({ ...m, hata: 'Yatan tutarı yazın' }); return; }
    setTutarDuzeltModal({ ...m, busy: true, hata: '' });
    const sonuc = await faturaTutarDuzelt(m.faturaId, yeni, m.not);
    if (!sonuc.ok) { setTutarDuzeltModal({ ...m, busy: false, hata: sonuc.mesaj || 'Düzeltilemedi' }); return; }
    try {
      const yapilan = JSON.parse(localStorage.getItem('m2-musteri-aktarilan') || '{}');
      delete yapilan[m.faturaId];
      localStorage.setItem('m2-musteri-aktarilan', JSON.stringify(yapilan));
    } catch { /* yoksay */ }
    setTutarDuzeltModal(null);
    setFuturaTahsilatInput('');
    setFuturaTahsilatModal({ faturaId: m.faturaId, kalan: yeni, mod: 'tam' });
    showToast('Tutar düzeltildi — ödeme yöntemini seç');
  }

  // Ödeme Geldi › dönem faturası: tutar tutuyorsa doğrudan Tahsil Et; tutmuyorsa (tahsilat alınmamışsa) önce fatura tutarı yatan tutara düzeltilir.
  async function platformFaturaTahsil({ fatura, yatan, fark, odemeId, aciklama }) {
    const kalan = Math.max(0, fatura.tutar - (fatura.tahsilatTutar || 0));
    const tahsilatVar = (fatura.tahsilatTutar || 0) > 0 || (fatura.odemeLog || []).length > 0;
    if (Math.abs(fark) >= 0.015 && tahsilatVar) {
      setFuturaTahsilatInput(String(yatan));
      setFuturaTahsilatModal({ faturaId: fatura.id, kalan, mod: 'kismi' });
      return true;
    }
    if (Math.abs(fark) >= 0.015 || (odemeId || '').trim()) {
      // Ödeme ID'si (ve fark) faturaya yazılır; fark varsa tutar da yatan tutara çekilir
      const not = [(odemeId || '').trim() ? `Ödeme ${odemeId.trim()}` : '', (aciklama || '').trim()].filter(Boolean).join(' · ');
      if (Math.abs(fark) >= 0.015) {
        const sonuc = await faturaTutarDuzelt(fatura.id, yatan, not);
        if (!sonuc.ok) return sonuc.mesaj || 'Fatura tutarı düzeltilemedi';
        try {
          const yapilan = JSON.parse(localStorage.getItem('m2-musteri-aktarilan') || '{}');
          delete yapilan[fatura.id];
          localStorage.setItem('m2-musteri-aktarilan', JSON.stringify(yapilan));
        } catch { /* yoksay */ }
      } else {
        const faturaNo = [fatura.faturaNo, `Ödeme ${odemeId.trim()}`].filter(Boolean).join(' · ');
        await supabase.from('cari_faturalar').update({ fatura_no: faturaNo }).eq('id', fatura.id);
      }
    }
    setDetailTab('fatura');
    setFuturaTahsilatInput('');
    setFuturaTahsilatModal({ faturaId: fatura.id, kalan: Math.abs(fark) >= 0.015 ? yatan : kalan, mod: 'tam' });
    return true;
  }

  // Seçilen siparişleri yatan tutarla faturalar, ardından Tahsil Et penceresini açar (Havale → banka seçimi).
  async function platformOdemeKaydet({ secilenIdler, yatan, odemeId, fark, aciklama }) {
    if (!selectedCari) return false;
    const idSet = new Set(secilenIdler);
    const hareketler = cariHareketler.filter((h) => h.cariId === selectedCari.id && idSet.has(h.id)).sort((a, b) => a.ts - b.ts);
    if (hareketler.length === 0) { showToast('Sipariş seçilmedi'); return false; }
    const tarih = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
    const hareketlerSnapshot = hareketler.map((h) => ({ id: h.id, ts: h.ts, urunler: h.urunler || [], toplam: h.toplam, mutfakNotu: h.mutfakNotu || '', personelAd: h.personelAd || null }));
    const faturaId = await addCariFatura(selectedCari.id, {
      tarih,
      faturaNo: odemeNotu(odemeId, fark, aciklama),
      tutar: yatan,
      donemBaslangic: gunStr(hareketler[0].ts),
      donemBitis: gunStr(hareketler[hareketler.length - 1].ts),
      hareketlerSnapshot,
      odemelerSnapshot: [],
    });
    if (!faturaId) { showToast('Fatura kaydedilemedi, hiçbir kayıt silinmedi'); return false; }
    await deleteCariHareketler(hareketler.map((h) => h.id));
    setDetailTab('fatura');
    setFuturaTahsilatInput('');
    setFuturaTahsilatModal({ faturaId, kalan: yatan, mod: 'tam' });
    showToast('Faturalandı — ödeme yöntemini seç');
    return true;
  }

  async function submitFutura() {
    if (!selectedCari || !futuraBaslangic || !futuraBitis) return;
    const bas = new Date(futuraBaslangic + 'T00:00:00').getTime();
    const bit = new Date(futuraBitis + 'T23:59:59').getTime();
    const hareketler = cariHareketler.filter((h) => h.cariId === selectedCari.id && h.ts >= bas && h.ts <= bit);
    if (hareketler.length === 0) { showToast('Bu aralıkta hareket yok'); return; }
    const toplamHareket = hareketler.reduce((s, h) => s + h.toplam, 0);
    // Aynı dönemdeki ödemeleri de hesaba kat (sadece hareket kaynaklı, eski faturaların tahsilatları karışmaz)
    const donemOdemeleri = cariOdemeler.filter((o) => o.cariId === selectedCari.id && o.ts >= bas && o.ts <= bit && (o.kaynak || 'hareket') !== 'fatura');
    const toplamOdeme = donemOdemeleri.reduce((s, o) => s + o.tutar, 0);
    const tutar = Math.max(0, toplamHareket - toplamOdeme);
    const tarih = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
      // Silinecek hareket/ödemelerin kopyası faturaya kaydedilir (Hareketler görünümü ve Geri Al için)
    const hareketlerSnapshot = hareketler.map((h) => ({ id: h.id, ts: h.ts, urunler: h.urunler || [], toplam: h.toplam, mutfakNotu: h.mutfakNotu || '', personelAd: h.personelAd || null }));
    const odemelerSnapshot = donemOdemeleri.map((o) => ({ id: o.id, ts: o.ts, tutar: o.tutar, tur: o.tur, kaynak: o.kaynak || 'hareket' }));
    // Önce faturayı (kopyalarıyla) oluştur, kaydedilemezse hiçbir şey silinmez
    const faturaId = await addCariFatura(selectedCari.id, { tarih, faturaNo: '', tutar, donemBaslangic: futuraBaslangic, donemBitis: futuraBitis, hareketlerSnapshot, odemelerSnapshot });
    if (!faturaId) { showToast('Fatura kaydedilemedi, hiçbir kayıt silinmedi'); return; }
    // Fatura kaydedildi, şimdi hareketleri sil
    await deleteCariHareketler(hareketler.map((h) => h.id));
    // Dönemdeki hareket ödemelerini de sil (fatura tutarına dahil edildi)
    if (donemOdemeleri.length > 0) {
      await deleteCariOdemeler(donemOdemeleri.map((o) => o.id));
    }
    setFuturaOpen(false);
    setFuturaBaslangic(null);
    setFuturaBitis(null);
    showToast('Faturalandırıldı');
  }

  // Havale seçilince banka/ortak hesabı da seçilir (Muhasebe2'ye yazılır). null = seçim ekranı kapalı.
  const [havaleSecim, setHavaleSecim] = useState(null); // { yukleniyor, bankalar, ortaklar, hata }
  const [tahsilatHata, setTahsilatHata] = useState('');
  const [tahsilatBusy, setTahsilatBusy] = useState(false);
  useEffect(() => { setHavaleSecim(null); setTahsilatHata(''); }, [futuraTahsilatModal?.faturaId, futuraTahsilatModal?.mod]);

  async function havaleSecimiAc() {
    if (futuraTahsilatModal?.mod === 'kismi') {
      const t = parseFloat(String(futuraTahsilatInput).replace(',', '.')) || 0;
      if (t <= 0) { setTahsilatHata('Önce ödeme tutarını girin'); return; }
    }
    setTahsilatHata('');
    setHavaleSecim({ yukleniyor: true, bankalar: [], ortaklar: [], hata: '' });
    try {
      const j = await m2Cagri('musteriYontemler', { method: 'GET' });
      setHavaleSecim({ yukleniyor: false, bankalar: j.bankalar || [], ortaklar: j.ortaklar || [], hata: '' });
    } catch (e) {
      setHavaleSecim({ yukleniyor: false, bankalar: [], ortaklar: [], hata: e.message });
    }
  }

  async function submitFuturaTamOde(odemeTur, havale = null) {
    if (!futuraTahsilatModal || !odemeTur || tahsilatBusy) return;
    setTahsilatBusy(true);
    setTahsilatHata('');
    const sonuc = await futuraTamOde(futuraTahsilatModal.faturaId, odemeTur, havale);
    setTahsilatBusy(false);
    if (sonuc && sonuc.ok === false) { setTahsilatHata(sonuc.mesaj || 'Kaydedilemedi'); return; }
    setFuturaTahsilatModal(null);
    showToast('Fatura tahsil edildi');
  }

  async function submitFuturaKismiOde(odemeTur, havale = null) {
    const tutar = parseFloat(String(futuraTahsilatInput).replace(',', '.')) || 0;
    if (!futuraTahsilatModal || tutar <= 0 || !odemeTur || tahsilatBusy) return;
    setTahsilatBusy(true);
    setTahsilatHata('');
    const sonuc = await futuraKismiOde(futuraTahsilatModal.faturaId, tutar, odemeTur, havale);
    setTahsilatBusy(false);
    if (sonuc && sonuc.ok === false) { setTahsilatHata(sonuc.mesaj || 'Kaydedilemedi'); return; }
    setFuturaTahsilatModal(null);
    setFuturaTahsilatInput('');
    showToast('Kısmi ödeme kaydedildi');
  }

  // Bu özellikten önce kesilmiş / Muhasebe2'ye yazılamamış açık faturalar: müşteri carisine borç olarak aktarılır.
  // Sunucu aynı faturayı ikinci kez yazmaz; cihazda başarılılar hatırlanır ki her açılışta tekrar gönderilmesin.
  useEffect(() => {
    if (!cariFaturalar || cariFaturalar.length === 0 || !cariler || cariler.length === 0) return;
    let yapilan = {};
    try { yapilan = JSON.parse(localStorage.getItem('m2-musteri-aktarilan') || '{}'); } catch { yapilan = {}; }
    const liste = cariFaturalar
      .filter((f) => !yapilan[f.id] && Math.max(0, f.tutar - (f.tahsilatTutar || 0)) > 0)
      .map((f) => ({ f, ad: cariler.find((c) => c.id === f.cariId)?.ad }))
      .filter((x) => x.ad);
    if (liste.length === 0) return;
    m2Cagri('musteriFaturalariAktar', {
      body: { faturalar: liste.map(({ f, ad }) => musteriFaturaVeri(f, ad, Math.max(0, f.tutar - (f.tahsilatTutar || 0)))) },
    }).then((j) => {
      const hataliIdler = new Set((j.hatalar || []).map((h) => String(h.faturaId)));
      liste.forEach(({ f }) => { if (!hataliIdler.has(String(f.id))) yapilan[f.id] = 1; });
      try { localStorage.setItem('m2-musteri-aktarilan', JSON.stringify(yapilan)); } catch { /* yoksay */ }
    }).catch((e) => console.error('Muhasebe2 müşteri faturaları aktarılamadı:', e.message));
  }, [cariFaturalar?.length, cariler?.length]);

  // ---- Cari Özeti Oluştur (firma) ----
  const [ozetModalOpen, setOzetModalOpen] = useState(false);
  const [ozetText, setOzetText] = useState('');

  // ---- Hareket Dökümü (PDF) ----
  const [dokumModalOpen, setDokumModalOpen] = useState(false);
  const [dokumMode, setDokumMode] = useState('sifirdan'); // 'sifirdan' | 'aralik'
  const [dokumBaslangic, setDokumBaslangic] = useState('');
  const [dokumBitis, setDokumBitis] = useState('');
  const [dokumData, setDokumData] = useState(null);

  function openDokumModal() {
    setDokumMode('sifirdan');
    setDokumBaslangic('');
    setDokumBitis('');
    setDokumModalOpen(true);
  }

  function sonSifirlanmaTs(cariId) {
    const kayitlar = cariGecmis.filter((g) => g.cariId === cariId).sort((a, b) => b.ts - a.ts);
    return kayitlar[0]?.ts || null;
  }

  function generateDokum() {
    if (!selectedCari) return;
    const cariId = selectedCari.id;
    let baslangicTs, bitisTs;
    if (dokumMode === 'sifirdan') {
      baslangicTs = sonSifirlanmaTs(cariId) || 0;
      bitisTs = Date.now();
    } else {
      baslangicTs = dokumBaslangic ? new Date(dokumBaslangic + 'T00:00:00').getTime() : 0;
      bitisTs = dokumBitis ? new Date(dokumBitis + 'T23:59:59').getTime() : Date.now();
    }
    const rows = [
      ...cariHareketler
        .filter((h) => h.cariId === cariId && h.ts >= baslangicTs && h.ts <= bitisTs)
        .map((h) => ({ ts: h.ts, tip: 'siparis', aciklama: 'Sipariş', urunler: h.urunler, tutar: h.toplam })),
      ...cariOdemeler
        .filter((o) => o.cariId === cariId && o.kaynak !== 'fatura' && o.ts >= baslangicTs && o.ts <= bitisTs)
        .map((o) => ({ ts: o.ts, tip: 'odeme', aciklama: `${o.tutar < 0 ? 'Ödeme Yapıldı' : 'Ödeme Alındı'} — ${o.tur}`, urunler: null, tutar: -o.tutar })),
    ].sort((a, b) => a.ts - b.ts);
    setDokumData({ cari: selectedCari, rows, baslangicTs, bitisTs });
    setDokumModalOpen(false);
    setTimeout(() => window.print(), 150);
  }

  function openOzet() {
    if (!selectedCari) return;
    const now = Date.now();
    const bugunBaslangic = new Date().setHours(0, 0, 0, 0);
    const bugunkuHareketler = cariHareketler.filter((h) => h.cariId === selectedCari.id && h.ts >= bugunBaslangic);
    const bugunkuOdemeler = cariOdemeler.filter((o) => o.cariId === selectedCari.id && o.ts >= bugunBaslangic);
    const iskonto = selectedCari.iskonto || 0;
    // h.toplam zaten iskontolu kaydedildiği için tekrar iskonto uygulanmaz
    const bugunToplam = bugunkuHareketler.reduce((s, h) => s + h.toplam, 0);
    // Ham tutar = iskontolu tutardan geri hesaplanır (sadece şablon gösterimi için)
    const bugunToplamHam = iskonto > 0 ? Math.round(bugunToplam / (1 - iskonto / 100)) : bugunToplam;
       const oncekiCari = Math.round((getCariBakiye(selectedCari.id) - bugunToplam + bugunkuOdemeler.reduce((s, o) => s + o.tutar, 0)) * 100) / 100;
    // Önceki bakiye eksi (müşterinin avansı) ise bugünkü sipariş önce avanstan düşer
    const avansDusulen = oncekiCari < 0 && bugunToplam > 0 ? Math.min(bugunToplam, -oncekiCari) : 0;
    // Sadece ödeme alınmış (sipariş yok) gün: sipariş bölümünü gösterme
    const sadeceOdemeGunu = bugunkuHareketler.length === 0 && bugunkuOdemeler.length > 0;
    const urunSatirlari = [];
    bugunkuHareketler.forEach((h) => h.urunler.forEach((u) => urunSatirlari.push(padLine(u.ad, u.fiyat))));

    const simdi = new Date();
    const tarihSaat = `${simdi.toLocaleDateString('tr-TR')} · ${simdi.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
    const text = [
      `🌟 ${selectedCari.ad}`,
      `📅 ${tarihSaat}`,
      '',
      '📋 Önceki Cari Bakiye',
      bakiyeYazi(oncekiCari),      '',
     ...(sadeceOdemeGunu ? [] : [
      '\uD83D\uDED2 Bug\u00FCnk\u00FC Sipari\u015fler',      '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
      ...(() => {
        if (bugunkuHareketler.length === 0) return ['(bug\u00FCn sipari\u015f yok)'];
        const firmaPersonelVar = selectedCari.tip === 'firma' && bugunkuHareketler.some((h) => h.personelAd);
        if (firmaPersonelVar || selectedCari.tip === 'firma') {
          // Firma — personel bazlı veya sipariş bazlı grupla
          const satirlar = [];
          bugunkuHareketler.forEach((h, i) => {
            const baslik = h.personelAd || `Sipari\u015f ${i + 1}`;
            satirlar.push(`${baslik}:`);
            (h.urunler || []).forEach((u) => satirlar.push(`- ${u.ad} .. ${TL(u.fiyat)}`));
            if (i < bugunkuHareketler.length - 1) satirlar.push('');
          });
          return satirlar;
        }
        return urunSatirlari.length ? urunSatirlari : ['(bug\u00FCn sipari\u015f yok)'];
      })(),
      '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
      ...(iskonto > 0 ? [`🏷️ %${iskonto} İskonto: -${TL(Math.round(bugunToplamHam * (iskonto / 100)))}`, ''] : []),
      `💰 Bugünkü Toplam: ${TL(bugunToplam)}`,
      ...(avansDusulen > 0 ? [`➖ Avanstan Düşülen: ${TL(avansDusulen)}`] : []),
      ]),
      ...(bugunkuOdemeler.length > 0
        ? [...(sadeceOdemeGunu ? [] : ['']), ...bugunkuOdemeler.map((o) => (o.tutar < 0 ? `💸 Bugün size yapılan ödeme: ${TL(-o.tutar)}` : `💳 Bugünkü Ödeme: ${TL(o.tutar)} (${o.tur})`))]
        : []),
      '',
      ...(() => {
        if (selectedCari.tip !== 'firma') {
         const gb = getCariBakiye(selectedCari.id);
          return [
            `\uD83D\uDCCA G\u00FCncel Cari Bakiye: ${bakiyeYazi(gb)}`,
            ...(gb < 0 ? ['(Bir sonraki siparişlerinizden düşülecektir)'] : []),
          ];        }
        const faturaEdilmis = cariFaturalar
          .filter((f) => f.cariId === selectedCari.id)
          .reduce((s, f) => s + (f.tutar - (f.tahsilatTutar || 0)), 0);
        const faturaEdilmemis = cariHareketler
          .filter((h) => h.cariId === selectedCari.id)
          .reduce((s, h) => s + h.toplam, 0)
          - cariOdemeler.filter((o) => o.cariId === selectedCari.id && (o.kaynak || 'hareket') !== 'fatura').reduce((s, o) => s + o.tutar, 0);
        const toplam = getCariBakiye(selectedCari.id);
        const satirlar = [];
        if (faturaEdilmis > 0) satirlar.push(`\uD83D\uDCCB Fatura Edilmi\u015f Bakiye: ${TL(faturaEdilmis)}`);
        if (faturaEdilmemis > 0) satirlar.push(`\uD83D\uDCDD Hen\u00FCz Fatura Edilmemi\u015f Bakiye: ${TL(faturaEdilmemis)}`);
        satirlar.push(`\uD83D\uDCCA Toplam G\u00FCncel Bakiye: ${bakiyeYazi(toplam)}`);
        if (toplam < 0) satirlar.push('(Bir sonraki siparişlerinizden düşülecektir)');        return satirlar;
      })(),
      '',
      ...((selectedCari.tip !== 'firma' && selectedCari.odemeTarihi && !selectedCari.odemeTarihiBelirsiz) ? [`🗓️ ${trTarih(selectedCari.odemeTarihi)} tarihinde ödeme yapacağınızı söylemiştiniz 😊 Hatırlatmak istedik 🙏`, ''] : []),
      'Afiyet olsun, iyi günler! 😇🍽️✨',
      '',
      '_(Bu bilgi mesajı, düzenli hesap mutabakatı kapsamında sistem tarafından otomatik oluşturulmuştur.)_',
    ].join('\n');
    setOzetText(text);
    setOzetModalOpen(true);
  }

  // ---- Scroll yardımcı okları (liste) ----
  const listRef = useRef(null);
  function scrollList(direction) {
    listRef.current?.scrollBy({ top: direction * 220, behavior: 'smooth' });
  }

  // ---- Geçmiş Hareketler (arşiv) ----
  const [gecmisOpen, setGecmisOpen] = useState(false);

  const bakiye = selectedCari ? getCariBakiye(selectedCari.id) : 0;
  const sonHareket = selectedCari ? getCariSonHareket(selectedCari.id) : null;
  const sonOdeme = selectedCari ? getCariSonOdeme(selectedCari.id) : null;
  const hareketlerListe = selectedCari
    ? cariHareketler.filter((h) => h.cariId === selectedCari.id).sort((a, b) => b.ts - a.ts)
    : [];
  const odemelerListe = selectedCari
    ? cariOdemeler.filter((o) => o.cariId === selectedCari.id && o.tutar > 0 && o.kaynak !== 'fatura').sort((a, b) => b.ts - a.ts)
    : [];
  // Bizim yaptığımız ödemeler (eksi): borç faturalarına dağıtılan parçalar tek satırda toplanır.
  const yapilanOdemeler = selectedCari
    ? [...cariOdemeler.filter((o) => o.cariId === selectedCari.id && o.tutar < 0)
      .reduce((m, o) => { const k = `${o.ts}|${o.tur}`; const v = m.get(k); m.set(k, v ? { ...v, tutar: Math.round((v.tutar + o.tutar) * 100) / 100 } : { ...o }); return m; }, new Map()).values()]
    : [];
  const toplamTahsilat = odemelerListe.reduce((s, o) => s + o.tutar, 0);
  // Hareketler ve Ödeme Hareketleri artık tek, kronolojik bir listede birleşik.
  const birlesikHareketler = selectedCari
    ? [
        ...hareketlerListe.map((h) => ({ tip: 'siparis', ts: h.ts, data: h })),
        ...odemelerListe.map((o) => ({ tip: 'odeme', ts: o.ts, data: o })),
        ...yapilanOdemeler.map((o) => ({ tip: 'odeme', ts: o.ts, data: o })),
      ].sort((a, b) => b.ts - a.ts)
    : [];
  const iptalEdilenler = selectedCari
    ? (cariDuzeltmeler || []).filter((d) => d.cariId === selectedCari.id && d.tip === 'sil' && !d.geriAlindi)
    : [];
  const birlesikGosterim = [
    ...birlesikHareketler,
    ...iptalEdilenler.map((d) => ({ tip: 'iptal', ts: d.hareketTs, data: d })),
  ].sort((a, b) => b.ts - a.ts);
  function sonDuzenleme(hareketId) {
    return (cariDuzeltmeler || []).filter((d) => d.hareketId === hareketId && (d.tip === 'tutar' || d.tip === 'urun_ekle') && !d.geriAlindi).sort((a, b) => b.ts - a.ts)[0] || null;
  }
  async function hareketKaydet(hareketId, urunler, notMetni) {
    const r = await guncelleCariHareket(hareketId, urunler, notMetni);
    if (r.ok) {
      setDuzenleHareketId(null);
      showToast(`Kayıt güncellendi${r.ciroEtkisi ? ` · günsonu cirosuna ${r.ciroEtkisi > 0 ? '+' : ''}${TL(r.ciroEtkisi)}` : ''}${r.raporSenkron ? '' : ' · satış raporu eşleşmedi, raporlar değişmedi'}`);
    }
    return r;
  }
  async function hareketSil(hareketId, notMetni) {
    const r = await silCariHareket(hareketId, notMetni);
    if (r.ok) {
      setDuzenleHareketId(null);
      showToast(`Kayıt iptal edildi${r.ciroEtkisi ? ` · günsonu cirosundan ${TL(Math.abs(r.ciroEtkisi))} düşülecek` : ''}${r.raporSenkron ? '' : ' · satış raporu eşleşmedi, raporlar değişmedi'}`);
    }
    return r;
  }
  async function iptaliGeriAl(duzeltmeId) {
    if (!window.confirm('Bu kayıt geri getirilsin mi?')) return;
    const r = await geriAlSilinenCariHareket(duzeltmeId);
    showToast(r.ok ? 'Kayıt geri getirildi' : r.mesaj);
  }
  const faturalanmamis = selectedCari ? getCariFaturalanmamisTutar(selectedCari.id) : 0;
  const faturalarListe = selectedCari ? cariFaturalar.filter((f) => f.cariId === selectedCari.id).sort((a, b) => b.eklenmeTs - a.eklenmeTs) : [];

  return (
    <div className="cr-shell" data-msecili={mobil ? (selectedCariId ? '1' : '0') : undefined}>
      <div className="cr-columns">
        {/* SOL: LİSTE */}
        <div className="cr-left">
          {acilacakCari && onNavigate && (
            <button type="button" className="cr-siparise-don" onClick={() => onNavigate('pos')}>
              ← Siparişe dön
            </button>
          )}
          <div className="cr-tabs">
            <button className={activeTab === 'bireysel' ? 'active' : ''} onClick={() => { setActiveTab('bireysel'); setSelectedCariId(null); }}>
              <User size={15} /> Bireysel
            </button>
            <button className={activeTab === 'firma' ? 'active' : ''} onClick={() => { setActiveTab('firma'); setSelectedCariId(null); }}>
              <Building2 size={15} /> Firmalar
            </button>
          </div>

          {activeTab === 'bireysel' && (() => {
            const toplam = cariler
              .filter((c) => c.tip === 'bireysel')
              .reduce((s, c) => s + Math.max(0, getCariBakiye(c.id)), 0);
            return (
              <div className="cr-sekme-toplam">
                <span>Toplam Bakiye</span>
                <strong>{TL(toplam)}</strong>
              </div>
            );
          })()}

          {activeTab === 'firma' && (() => {
            const firmalar = cariler.filter((c) => c.tip === 'firma');
            const faturaEdilmis = cariFaturalar
              .filter((f) => firmalar.some((c) => c.id === f.cariId))
              .reduce((s, f) => s + (f.tutar - (f.tahsilatTutar || 0)), 0);
            const faturaEdilmemis = firmalar.reduce((s, c) => {
              const hareketler = cariHareketler.filter((h) => h.cariId === c.id).reduce((a, h) => a + h.toplam, 0);
              const odemeler = cariOdemeler.filter((o) => o.cariId === c.id && (o.kaynak || 'hareket') !== 'fatura').reduce((a, o) => a + o.tutar, 0);
              return s + Math.max(0, hareketler - odemeler);
            }, 0);
            const toplam = faturaEdilmis + faturaEdilmemis;
            return (
              <div className="cr-sekme-toplam firma">
                <div className="cr-sekme-toplam-row"><span>Fatura Edilmiş</span><span>{TL(faturaEdilmis)}</span></div>
                <div className="cr-sekme-toplam-row"><span>Fatura Edilmemiş</span><span>{TL(faturaEdilmemis)}</span></div>
                <div className="cr-sekme-toplam-row toplam"><span>Toplam</span><strong>{TL(toplam)}</strong></div>
              </div>
            );
          })()}

          <div className="cr-search">
            <Search size={15} />
            <input ref={searchRef} type="text" placeholder="Ara..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
          </div>

          <label className="cr-show-all">
            <input type="checkbox" checked={showAllCariler} onChange={(e) => setShowAllCariler(e.target.checked)} />
            Borcu sıfır olanları da göster
          </label>

          <div className="cr-list-wrap">
            <div className="cr-list" ref={listRef}>
              {visibleCariler.length === 0 && <p className="cr-empty">{showAllCariler ? 'Kayıtlı cari yok' : 'Aktif borcu olan cari yok'}</p>}
              {visibleCariler.map((c) => {
                const b = getCariBakiye(c.id);
                const sh = getCariSonHareket(c.id);
                const bekleyen = bekleyenBildirim(c.id);
                const md = cariMesajDurumu(c);
                const eksik = [];
                if (md.cariGerekli && !md.cariAtildi) eksik.push('Cari mesajı atılmadı');
                if (md.tahsilatGerekli && !md.tahsilatAtildi) eksik.push('Tahsilat mesajı atılmadı');
                const durumSinif = md.durum === 'bekliyor' ? 'cr-item-bekliyor' : md.durum === 'tamam' ? 'cr-item-tamam' : '';
                return (
                  <button key={c.id} className={`cr-item ${durumSinif} ${selectedCariId === c.id ? 'active' : ''}`} onClick={() => { setSelectedCariId(c.id); setDetailTab('hareketler'); }}>
                    <div className="cr-item-top">
                      <span className="cr-item-name">{c.ad}</span>
                      <span className="cr-item-balance">{bakiyeYazi(b)}</span>
                    </div>
                    {c.telefon
                      ? <div className="cr-item-phone">{telGoster(c.telefon)}</div>
                      : c.tip === 'bireysel' && <div className="cr-item-phone missing">📵 Numara yok</div>}
                    <div className="cr-item-bottom">
                      <span className="cr-item-date">{sh ? listeTarih(sh.ts) : '—'}</span>
                      {c.not && <span className="cr-item-note">{c.not}</span>}
                    </div>
                    {md.durum && (
                      <div className="cr-item-mesaj">
                        {md.durum === 'tamam'
                          ? <span className="cr-item-mesaj-ok">✓ Mesajlar atıldı</span>
                          : eksik.map((e) => <span key={e} className="cr-item-mesaj-eksik">{e}</span>)}
                      </div>
                    )}
                    {(() => {
                      const od = odemeGunuDurumu(c, b);
                      if (!od) return null;
                      return <div className="cr-odeme-gunu-uyari">⏰ {od.tip === 'bugun' ? 'Bugün ödeme günü' : `Ödeme günü geçti (${od.gun} gün)`}</div>;
                    })()}
                    {bekleyen && (
                      <div className="cr-pending-badge">🟡 Bekleyen ödeme talebi ({TL(bekleyen.tutar)})</div>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="cr-scroll-btns">
              <button onClick={() => scrollList(-1)}><ChevronUp size={16} /></button>
              <button onClick={() => scrollList(1)}><ChevronDown size={16} /></button>
            </div>
          </div>

          <button className="cr-add-btn" onClick={openYeniCari}>
            <Plus size={16} /> Yeni Cari
          </button>
          <button className="cr-history-link" onClick={() => setGecmisOpen(true)}>
            <History size={13} /> Geçmiş Hareketler
          </button>
        </div>

        {/* SAĞ: DETAY */}
        <div className="cr-right">
          {!selectedCari ? (
            <div className="cr-no-selection">
              <User size={32} />
              <p>Detayları görmek için sol taraftan bir cari seç</p>
            </div>
          ) : (
            <>
              {mobil && (
                <button className="cr-mgeri" onClick={() => setSelectedCariId(null)}>
                  <ArrowLeft size={18} /> Cariler
                </button>
              )}
              {bekleyenBildirim(selectedCari.id) && (
                <CariBekleyenKart
                  key={bekleyenBildirim(selectedCari.id).id}
                  bildirim={bekleyenBildirim(selectedCari.id)}
                  bakiye={getCariBakiye(selectedCari.id)}
                  ayniBildirimSayisi={cariTeslimatBildirimleri.filter((b) => {
                    const ilk = bekleyenBildirim(selectedCari.id);
                    return b.id !== ilk.id && b.cariId === ilk.cariId && b.durum === 'bekliyor' && b.tip === ilk.tip && Number(b.tutar) === Number(ilk.tutar);
                  }).length}
                  onOnayla={(odemeTur) => onaylaCariTeslimatBildirim(bekleyenBildirim(selectedCari.id).id, odemeTur)}
                  onReddet={(sebep) => reddetCariTeslimatBildirim(bekleyenBildirim(selectedCari.id).id, sebep)}
                />
              )}
              {selectedCari.tip === 'bireysel' && selectedCari.odemeTarihi && !selectedCari.odemeTarihiBelirsiz && (() => {
                const od = odemeGunuDurumu(selectedCari, bakiye);
                return (
                  <button type="button" className={`cr-odeme-banner${od ? ' acil' : ''}`} onClick={() => setOdemeTarihiModal(true)}>
                    <CalendarDays size={15} />
                    {od ? (od.tip === 'bugun' ? 'BUGÜN ÖDEME GÜNÜ' : `ÖDEME GÜNÜ GEÇTİ (${od.gun} gün)`) : 'Ödeme tarihi'}: {trTarih(selectedCari.odemeTarihi)}
                  </button>
                );
              })()}
              <div className="cr-summary-card">
                <div className="cr-summary-head">
                  <div>
                    <h2>{selectedCari.ad}</h2>
                    <span className="cr-summary-tip">{selectedCari.tip === 'firma' ? 'Firma' : 'Bireysel'}</span>
                  </div>
                  <div className="cr-summary-actions">
                    {/* Cari Bakiye Mesajı At */}
                    <div className="cr-ozet-btn-wrap">
                      <button className="cr-ozet-btn" onClick={() => (mesajTarih ? openOzetGecmis(mesajTarih) : openOzet())}><FileText size={14} /> Cari Bakiye Mesajı At</button>
                      {(() => {
                        const bugunStr = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })();
                        const gonderildi = selectedCari.ozetTarih === bugunStr;
                        if (mesajTarih) return null;
                        // Bugün cariye bir şey yazılmadıysa gönderilecek mesaj yok — etiket gösterilmez
                        const shBugun = getCariSonHareket(selectedCari.id);
                        if (!shBugun || shBugun.ts < new Date().setHours(0, 0, 0, 0)) return null;
                        if (!selectedCari.telefon) return <span className="cr-wa-etiket gri" title="Telefon yok">—</span>;
                        return (
                          <button
                            className={`cr-wa-etiket ${gonderildi ? 'gonderildi' : 'gonderilmedi'}`}
                            onClick={() => updateCari(selectedCari.id, { ozetTarih: gonderildi ? null : bugunStr })}
                          >
                            {gonderildi ? '\u2705 Gönderildi' : '\u274C Gönderilmedi'}
                          </button>
                        );
                      })()}
                    </div>
                    {/* Mesaj tarihi seçici (geçmiş güne ait cari / tahsilat mesajı) */}
                    <div className="cr-mt-wrap">
                      <button
                        className={`cr-mt-chip ${mesajTarih ? 'gecmis' : ''}`}
                        onClick={() => setMesajTakvimOpen(true)}
                        title="Mesaj tarihini seç"
                      >
                        📅 {mesajTarih ? new Date(mesajTarih + 'T12:00:00').toLocaleDateString('tr-TR') : 'Bugün'}
                      </button>
                      {mesajTarih && (() => {
                        const odemeVar = gunOdemeleriHesapla(selectedCari.id, mesajTarih, mesajVeri, getCariBakiye(selectedCari.id)).length > 0;
                        return (
                          <button
                            className="cr-ozet-btn cr-tahsilat-mesaj-btn"
                            disabled={!odemeVar}
                            title={odemeVar ? '' : 'Bu günde tahsilat kaydı yok'}
                            onClick={() => openTahsilatGecmis(mesajTarih)}
                          >
                            <MessageCircle size={14} /> Tahsilat Mesajı At
                          </button>
                        );
                      })()}
                    </div>
                    {/* Tahsilat Mesajı At */}
                    {(() => {
                      function localDateStr(ts) {
                        const d = new Date(ts);
                        return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
                      }
                      const bugunStr = localDateStr(Date.now());
                      if (mesajTarih) return null; const bugunOdeme = cariOdemeler.find((o) => o.cariId === selectedCari.id && o.tutar > 0 && localDateStr(o.ts) === bugunStr);
                      // Tam ödenen cari arşivlenince ödeme kaydı silinir — bugünkü arşiv kaydına da bak
                      const bugunArsiv = cariGecmis.filter((g) => g.cariId === selectedCari.id && localDateStr(g.ts) === bugunStr && !bizimOdemeyleKapandi(g)).sort((a, b) => b.ts - a.ts)[0];
                      const tahsilatVar = bugunOdeme || bugunArsiv || bugunTahsilatYapildi[selectedCari.id];
                      if (!tahsilatVar) return null;
                      const tahsilatGonderildi = selectedCari.tahsilatMesajTarih === bugunStr;
                      return (
                        <div className="cr-ozet-btn-wrap">
                          <button className="cr-ozet-btn cr-tahsilat-mesaj-btn" onClick={() => {
                            const bugunOdemeler = cariOdemeler
                              .filter((o) => {
                                const d = new Date(o.ts);
                                const bugun = new Date();
                                return o.cariId === selectedCari.id && o.tutar > 0 &&
                                  d.getFullYear() === bugun.getFullYear() &&
                                  d.getMonth() === bugun.getMonth() &&
                                  d.getDate() === bugun.getDate();
                              })
                              .sort((a, b) => b.ts - a.ts);
                            const sonOdeme = bugunOdemeler[0];
                            const tutar = sonOdeme ? sonOdeme.tutar : (bugunArsiv ? (bugunArsiv.sonTahsilatTutar ?? bugunArsiv.toplamTutar) : 0);
                            const kalan = getCariBakiye(selectedCari.id);
                            setOdemeShareText([
                              `\uD83D\uDC9A Merhaba ${selectedCari.ad},`,
                              '',
                              `\u2705 ${TL(tutar)} tutarındaki tahsilatınız alınmıştır.`,
                              `\uD83D\uDCCA Güncel bakiyeniz: ${bakiyeYazi(kalan)}`,
                              ...(kalan < 0 ? ['(Bir sonraki siparişlerinizden düşülecektir)'] : []),                              '',
                              'Teşekkürler, iyi günler! \uD83D\uDE4F\u2728',
                            ].join('\n'));
                            setOdemeShareOpen(true);
                          }}>
                            <MessageCircle size={14} /> Tahsilat Mesajı At
                          </button>
                          {selectedCari.telefon ? (
                            <button
                              className={`cr-wa-etiket ${tahsilatGonderildi ? 'gonderildi' : 'gonderilmedi'}`}
                              onClick={() => updateCari(selectedCari.id, { tahsilatMesajTarih: tahsilatGonderildi ? null : bugunStr })}
                            >
                              {tahsilatGonderildi ? '\u2705 Gönderildi' : '\u274C Gönderilmedi'}
                            </button>
                          ) : <span className="cr-wa-etiket gri">—</span>}
                        </div>
                      );
                    })()}
                    {bakiye < 0
                      ? <button className="cr-pay-btn cr-pay-btn-yap" onClick={() => setOdemeYapOpen(true)}><Wallet size={15} /> Ödeme Yap</button>
                      : <button className="cr-pay-btn" onClick={openOdemeModal}><Wallet size={15} /> Ödeme Al</button>}
                  </div>
                </div>
                <div className="cr-summary-grid">
                  <div><Phone size={13} /><span>{selectedCari.telefon || '—'}</span></div>
                  <div><MapPin size={13} /><span>{selectedCari.adres || '—'}</span></div>
                  <div><Clock size={13} /><span>Son Sipariş: {sonHareket ? fmtDateTime(sonHareket.ts) : '—'}</span></div>
                  <div><Wallet size={13} /><span>{sonOdeme?.tutar < 0 ? 'Son Ödememiz' : 'Son Tahsilat'}: {sonOdeme ? fmtDateTime(sonOdeme.ts) : '—'}</span></div>
                  {selectedCari.tip === 'bireysel' && (
                    <button type="button" className="cr-odeme-tarih-satir" onClick={() => setOdemeTarihiModal(true)}>
                      <CalendarDays size={13} />
                      <span>Ödeme Tarihi: {selectedCari.odemeTarihi ? trTarih(selectedCari.odemeTarihi) : selectedCari.odemeTarihiBelirsiz ? 'Belirsiz' : '—'} (değiştir)</span>
                    </button>
                  )}
                </div>
                <div className="cr-balance-row">
                  <span>Güncel Cari Bakiye</span>
                  <strong>{bakiyeYazi(bakiye)}</strong>                </div>
              </div>

              <div className="cr-detail-tabs">
                <button className={detailTab === 'hareketler' ? 'active' : ''} onClick={() => setDetailTab('hareketler')}>Hareketler</button>
                <button className={detailTab === 'bilgiler' ? 'active' : ''} onClick={() => setDetailTab('bilgiler')}>Cari Bilgileri</button>
                {selectedCari.tip === 'firma' && (
                  <button className={detailTab === 'fatura' ? 'active' : ''} onClick={() => setDetailTab('fatura')}>Fatura</button>
                )}
                <button className="cr-dokum-btn" onClick={openDokumModal}><Download size={13} /> Hareket Dökümü</button>
              </div>

              <div className="cr-detail-body">
                {detailTab === 'hareketler' && (
                  <div className="cr-hareket-list">
                    {birlesikGosterim.length === 0 && <p className="cr-empty">Henüz hareket yok</p>}
                    {odemelerListe.length > 0 && (
                      <div className="cr-odeme-total">
                        <span>Toplam Tahsilat</span>
                        <strong>{TL(toplamTahsilat)}</strong>
                      </div>
                    )}
                    {birlesikGosterim.map((entry) =>
                      entry.tip === 'iptal' ? (
                        <div key={`i-${entry.data.id}`} className="cr-hareket-card cr-hareket-iptal">
                          <div className="cr-hareket-head">
                            <span>{fmtDateTime(entry.data.hareketTs)} · İPTAL EDİLDİ</span>
                            <strong>{TL(entry.data.onceki?.toplam || 0)}</strong>
                          </div>
                          <div className="cr-hareket-items">
                            {(entry.data.onceki?.urunler || []).map((u, i) => (
                              <div key={i} className="cr-hareket-item"><span>{u.ad}</span><span>{TL(u.fiyat)}</span></div>
                            ))}
                          </div>
                          <div className="cr-hareket-note"><StickyNote size={11} /> {fmtDateTime(entry.data.ts)} tarihinde iptal edildi{entry.data.notMetni ? ` — ${entry.data.notMetni}` : ''}</div>
                          <button className="cr-iptal-geri-btn" onClick={() => iptaliGeriAl(entry.data.id)}><Undo2 size={12} /> Geri Al</button>
                        </div>
                      ) : entry.tip === 'siparis' ? (
                        <div key={`s-${entry.data.id}`} className="cr-hareket-card">
                          <div className="cr-hareket-head">
                            <span className="cr-hareket-tarih">
                              {fmtDateTime(entry.data.ts)}
                              <button className="cr-duz-btn" title="Kaydı düzenle" onClick={() => setDuzenleHareketId(entry.data.id)}><Pencil size={13} /></button>
                            </span>
                            {(() => {
                              const isk = selectedCari.iskonto || 0;
                              if (isk <= 0) return <strong>{TL(entry.data.toplam)}</strong>;
                              const ham = Math.round(entry.data.toplam / (1 - isk / 100));
                              const indirim = ham - entry.data.toplam;
                              return (
                                <div className="cr-hareket-iskonto-wrap">
                                  <span className="cr-hareket-iskonto-detay">
                                    {TL(ham)} × %{isk} = -{TL(indirim)}
                                  </span>
                                  <strong>{TL(entry.data.toplam)}</strong>
                                </div>
                              );
                            })()}
                          </div>
                          <div className="cr-hareket-items">
                            {entry.data.urunler.map((u, i) => (
                              <div key={i} className="cr-hareket-item">
                                <span>{u.ad}</span>
                                <span>{TL(u.fiyat)}</span>
                              </div>
                            ))}
                          </div>
                          {entry.data.mutfakNotu && <div className="cr-hareket-note"><StickyNote size={11} /> {entry.data.mutfakNotu}</div>}
                          {(() => {
                            const d = sonDuzenleme(entry.data.id);
                            if (!d) return null;
                            return <div className="cr-hareket-duzenlendi"><Pencil size={10} /> Düzenlendi ({fmtDateTime(d.ts)}) — önceki tutar {TL(d.onceki?.toplam || 0)}{d.notMetni ? ` · ${d.notMetni}` : ''}</div>;
                          })()}
                        </div>
                      ) : (
                        <div key={`o-${entry.data.id}`} className="cr-odeme-row">
                          <span className="cr-odeme-date">{fmtDateTime(entry.data.ts)}</span>
                          <span className="cr-odeme-tur">{entry.data.tutar < 0 ? 'Ödeme Yapıldı' : 'Ödeme Alındı'} — {entry.data.tur}</span>
                          <strong className="cr-odeme-tutar">{entry.data.tutar < 0 ? `+${TL(-entry.data.tutar)}` : `-${TL(entry.data.tutar)}`}</strong>
                        </div>
                      )
                    )}
                  </div>
                )}

                {detailTab === 'fatura' && selectedCari.tip === 'firma' && (() => {
                  const ysCari = otoFaturaAcik(platformCariler[selectedCari.id]);
                  const plTip = donemTipi(platformCariler[selectedCari.id]);
                  const plAd = platformCariler[selectedCari.id]?.ad || selectedCari.ad;
                  // Yemeksepeti dönem faturaları ödeme sırasıyla (en eski dönem üstte); diğerleri en yeni üstte
                  const futuraFaturalar = cariFaturalar
                    .filter((f) => f.cariId === selectedCari.id)
                    .sort((a, b) => (ysCari ? (a.donemBaslangic || a.tarih || '').localeCompare(b.donemBaslangic || b.tarih || '') : b.eklenmeTs - a.eklenmeTs));
                  return (
                    <div className="cr-futura-wrap">
                      {platformCariler[selectedCari.id] && (() => {
                        const pl = platformCariler[selectedCari.id];
                        const bek = bekleyenOzet(cariHareketler.filter((h) => h.cariId === selectedCari.id));
                        const acik = cariFaturalar.filter((f) => f.cariId === selectedCari.id && f.tutar - (f.tahsilatTutar || 0) > 0.005);
                        const acikToplam = acik.reduce((t, f) => t + Math.max(0, f.tutar - (f.tahsilatTutar || 0)), 0);
                        const borclar = cariFaturalar.filter((f) => f.cariId === selectedCari.id && f.tutar < 0);
                        const borcToplam = borclar.reduce((t, f) => t + f.tutar - (f.tahsilatTutar || 0), 0);
                        // Yemeksepeti: dönemler otomatik faturalandığı için yalnızca tek satır özet (para yatınca faturadan Tahsil Et)
                        if (otoFaturaAcik(pl)) {
                          return (
                            <div className="cr-po-ozet">
                              Bekleyen: <b>{acik.length} fatura · {TL(acikToplam)}</b>
                              {borclar.length > 0 && <> · {pl.ad || 'Platform'}'a borç: <b>{TL(-borcToplam)}</b></>}
                              {bek && <> · Bu dönem: <b>{bek.adet} sipariş · {TL(bek.toplam)}</b></>}
                            </div>
                          );
                        }
                        return (
                          <div className="cr-po-kutu">
                            <div className="cr-po-bekleyen">
                              {acik.length > 0 && <div>Ödeme bekleyen: <b>{acik.length} fatura · {TL(acikToplam)}</b></div>}
                              {bek
                                ? <div>Faturalanmamış: <b>{bek.adet} sipariş · {TL(bek.toplam)}</b><> · en eskisi {fmtDate(bek.enEski)}</></div>
                                : acik.length === 0 && <div>Ödemesi bekleyen sipariş yok</div>}
                            </div>
                            <button
                              className="cr-po-btn"
                              style={{ background: pl.renk || '#E94F37', color: pl.yazi || '#fff' }}
                              onClick={() => setPlatformOdemeOpen(true)}
                            >
                              <Banknote size={15} /> Ödeme Geldi
                            </button>
                          </div>
                        );
                      })()}
                      <button className="cr-fatura-btn" onClick={() => { setFuturaBaslangic(null); setFuturaBitis(null); setFuturaOpen(true); }}>
                        + Tarih Aralığı Faturalandır
                      </button>
                      {futuraFaturalar.length === 0 && <p className="cr-empty">Henüz fatura yok</p>}
                      {futuraFaturalar.map((f) => {
                        const kalan = futuraKalanTutar(f);
                        const gun = futuraBekleyenGun(f);
                        const kayitVar = Array.isArray(f.hareketlerSnapshot);
                        const tahsilatVar = (f.tahsilatTutar || 0) !== 0 || (f.odemeLog || []).length > 0;
                        return (
                          <div key={f.id} className="cr-futura-card">
                            <div className="cr-futura-donem">{futuraDonemStr(f) || f.tarih}</div>
                            {f.faturaNo && <div className="cr-futura-no">{f.faturaNo}</div>}
                            {f.tutar < 0 && (
                              <div className="cr-po-borc">
                                {plAd}'a borç (yemek kartı komisyonu vb.): <b>{TL((f.tahsilatTutar || 0) - f.tutar)}</b>{f.tahsilatTutar < 0 ? ` (${TL(-f.tahsilatTutar)} ödendi)` : ''}. Ödediysen yukarıdaki Ödeme Yap ile işle.
                              </div>
                            )}
                            {ysCari && f.donemBitis && kalan > 0 && (() => {
                              const t = tahminiOdeme(f.donemBitis, plTip);
                              const gecti = bugunStr() > t;
                              const [y, a, g] = t.split('-');
                              const gunAd = new Date(`${t}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'short' });
                              return <div className={`cr-po-tahmini ${gecti ? 'gecti' : ''}`}>{gecti ? 'Ödeme gecikti — beklenen' : 'Tahmini ödeme'}: {gunAd} {g}.{a}.{y}</div>;
                            })()}
                            <div className="cr-futura-info">
                              {!(ysCari && f.donemBitis) ? <span className="cr-futura-gun">{gun} gündür ödeme bekliyor</span> : <span />}
                              <strong className="cr-futura-tutar">{TL(f.tutar)}</strong>
                            </div>
                            {(f.odemeLog || []).map((log, i) => (
                              <div key={i} className="cr-futura-kismi">
                                -{TL(log.tutar)} · {log.tarih} tarihinde ödendi
                              </div>
                            ))}
                            {f.tahsilatTutar > 0 && (
                              <div className="cr-futura-kismi cr-futura-kalan">
                                Kalan: <strong>{TL(kalan)}</strong>
                              </div>
                            )}
                            {f.tutar < 0 ? (
                              <div className="cr-futura-butonlar">
                                <button className="cr-tahsilat-btn cr-tahsilat-tam" onClick={() => setBorcKapatModal({ faturaId: f.id, tutar: (f.tahsilatTutar || 0) - f.tutar, ad: plAd, hata: '', busy: false })}>
                                  Hakedişten düşüldü
                                </button>
                              </div>
                            ) : (
                            <div className="cr-futura-butonlar">
                              <button
                                className="cr-tahsilat-btn cr-tahsilat-tam"
                                onClick={() => { setFuturaTahsilatModal({ faturaId: f.id, kalan, mod: 'tam' }); setFuturaTahsilatInput(''); }}
                              >
                                Tahsil Et
                              </button>
                              <button
                                className="cr-tahsilat-btn cr-tahsilat-kismi"
                                onClick={() => { setFuturaTahsilatModal({ faturaId: f.id, kalan, mod: 'kismi' }); setFuturaTahsilatInput(''); }}
                              >
                                Kısmi Ödeme Al
                              </button>
                            </div>
                            )}
                            {ysCari && !tahsilatVar && f.tutar > 0 && (
                              <button className="cr-po-duzelt" onClick={() => setTutarDuzeltModal({ faturaId: f.id, eski: f.tutar, tutar: '', not: '', hata: '', busy: false })}>
                                <Pencil size={13} /> Tutarı Düzelt (eksik/fazla yattıysa)
                              </button>
                            )}
                            <div className="cr-futura-butonlar">
                              <button
                                className="cr-fh-btn cr-fh-btn-hareket"
                                disabled={!kayitVar}
                                onClick={() => setFaturaHareketModal(f.id)}
                              >
                                Hareketler
                              </button>
                              <button
                                className="cr-fh-btn cr-fh-btn-geri"
                                disabled={!kayitVar || tahsilatVar}
                                onClick={() => { setGeriAlHata(''); setGeriAlModal(f.id); }}
                              >
                                Geri Al
                              </button>
                            </div>
                            {!kayitVar && <div className="cr-fh-not">Eski fatura — hareket kaydı yok</div>}
                            {kayitVar && tahsilatVar && <div className="cr-fh-not">Tahsilat alınmış fatura geri alınamaz</div>}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {detailTab === 'bilgiler' && (
                  <div className="cr-bilgi-form">
                    <label>Cari Adı</label>
                    <input
                      value={selectedCari.ad}
                      onChange={(e) => updateCari(selectedCari.id, { ad: e.target.value })}
                      lang="tr"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck="false"
                    />
                    <label>Telefon</label>
                    <input value={selectedCari.telefon} onChange={(e) => updateCari(selectedCari.id, { telefon: e.target.value })} />
                    <label>Adres</label>
                    <input value={selectedCari.adres} onChange={(e) => updateCari(selectedCari.id, { adres: e.target.value })} />
                    <label>Açıklama</label>
                    <input value={selectedCari.aciklama} onChange={(e) => updateCari(selectedCari.id, { aciklama: e.target.value })} />
                    <label>Not</label>
                    <input value={selectedCari.not} onChange={(e) => updateCari(selectedCari.id, { not: e.target.value })} />

                    {selectedCari.tip === 'firma' && !platformCariler[selectedCari.id] && (
                      <>
                      <label>İskonto (%)</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={selectedCari.iskonto || 0}
                        onChange={(e) => {
                          const v = Math.min(100, Math.max(0, parseInt(e.target.value) || 0));
                          updateCari(selectedCari.id, { iskonto: v });
                        }}
                      />
                      </>
                    )}

                    {!platformCariler[selectedCari.id] && (
                      <>
                      <label>Ön Ödeme (₺)</label>
                      <input
                        type="number"
                        min="0"
                        value={selectedCari.onOdeme || 0}
                        onChange={(e) => {
                          const v = Math.max(0, parseInt(e.target.value) || 0);
                          updateCari(selectedCari.id, { onOdeme: v });
                        }}
                      />
                      </>
                    )}

                    {selectedCari.tip === 'firma' && (
                      <PlatformAyarlari
                        cari={selectedCari}
                        platform={platformCariler[selectedCari.id] || null}
                        tumPlatformlar={platformCariler}
                        onDegisti={(id, pl) => { platformLogolariYenile(); setPlatformCariler((prev) => {
                          const m = { ...prev };
                          if (pl) m[id] = pl; else delete m[id];
                          return m;
                        }); }}
                      />
                    )}

                    {selectedCari.tip === 'firma' && (
                      <PersonelYonetim
                        cariId={selectedCari.id}
                        cariPersonel={cariPersonel}
                        addCariPersonel={addCariPersonel}
                        deleteCariPersonel={deleteCariPersonel}
                      />
                    )}

                    <button className="cr-delete-cari-btn" onClick={() => askDeleteCari(selectedCari)}>
                      <Trash2 size={14} /> Cariyi Sil
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {toast && <div className="cr-toast">{toast}</div>}

      {/* YENİ CARİ */}
      {yeniCariModalOpen && (
        <div className="cr-modal-overlay" onClick={() => setYeniCariModalOpen(false)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3>Yeni Cari ({activeTab === 'firma' ? 'Firma' : 'Bireysel'})</h3>
              <button className="cr-modal-x" onClick={() => setYeniCariModalOpen(false)}><X size={16} /></button>
            </div>
            <input autoFocus className="cr-modal-input" placeholder="Ad Soyad / Firma Adı" value={yeniCariForm.ad} onChange={(e) => setYeniCariForm((f) => ({ ...f, ad: e.target.value }))} />
            <input className="cr-modal-input" placeholder="Telefon" value={yeniCariForm.telefon} onChange={(e) => setYeniCariForm((f) => ({ ...f, telefon: e.target.value }))} />
            <input className="cr-modal-input" placeholder="Adres" value={yeniCariForm.adres} onChange={(e) => setYeniCariForm((f) => ({ ...f, adres: e.target.value }))} />
            <input className="cr-modal-input" placeholder="Not (örn: Recep Abi, Kırmızılı Kadın)" value={yeniCariForm.not} onChange={(e) => setYeniCariForm((f) => ({ ...f, not: e.target.value }))} />
            <div className="cr-modal-footer">
              <button className="cr-secondary" onClick={() => setYeniCariModalOpen(false)}>Vazgeç</button>
              <button className="cr-primary" onClick={submitYeniCari}>Oluştur</button>
            </div>
          </div>
        </div>
      )}

      {/* ÖDEME YAP — cari alacaklıysa */}
      {odemeYapOpen && selectedCari && (
        <OdemeYapModal
          key={selectedCari.id}
          data={data}
          cari={selectedCari}
          onerilen={platformCariler[selectedCari.id] ? odenecekBorc(bakiye, cariHareketler.filter((h) => h.cariId === selectedCari.id)) : 0}
          onKapat={() => setOdemeYapOpen(false)}
          onBitti={showToast}
        />
      )}

      {/* ÖDEME AL */}
      {odemeModalOpen && selectedCari && (
        <div className="cr-modal-overlay" onClick={() => setOdemeModalOpen(false)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3>Ödeme Al — {selectedCari.ad}</h3>
              <button className="cr-modal-x" onClick={() => setOdemeModalOpen(false)}><X size={16} /></button>
            </div>
            <div className="cr-odeme-summary">
               <div><span>Güncel Cari Bakiyesi</span><strong>{bakiyeYazi(bakiye)}</strong></div>            </div>
            <label className="cr-field-label">Tahsil Edilen Tutar</label>
            <input
              autoFocus
              className="cr-modal-input"
              inputMode="decimal"
              placeholder="0"
              value={odemeTutar}
              onChange={(e) => setOdemeTutar(e.target.value.replace(/[^0-9,]/g, ''))}
            />
            <label className="cr-field-label">Ödeme Türü</label>
            <div className="cr-odeme-tur-grid">
              {[
                { key: 'NAKİT', Icon: Banknote },
                { key: 'KREDİ KARTI', Icon: CreditCard },
                { key: 'YEMEK KARTI', Icon: UtensilsCrossed },
                { key: 'HAVALE', Icon: Landmark },
              ].map(({ key, Icon }) => (
                <button key={key} className={odemeTur === key ? 'active' : ''} onClick={() => setOdemeTur(key)}>
                  <Icon size={15} /> {key}
                </button>
              ))}
            </div>
            <div className="cr-odeme-summary">
             <div><span>Tahsilattan Sonra Kalan Bakiye</span><strong>{bakiyeYazi(Math.round((bakiye - (parseFloat(String(odemeTutar).replace(',', '.')) || 0)) * 100) / 100)}</strong></div>
              {(parseFloat(String(odemeTutar).replace(',', '.')) || 0) > Math.max(0, bakiye) && (
                <div><span>⚠ Fazla tutar cariye avans (alacak) olarak yazılacak</span><strong>{TL((parseFloat(String(odemeTutar).replace(',', '.')) || 0) - Math.max(0, bakiye))}</strong></div>
              )}            </div>
            <div className="cr-modal-footer">
              <button className="cr-secondary" onClick={() => setOdemeModalOpen(false)}>İptal</button>
              <button className="cr-primary" onClick={submitOdeme}>Tahsil Et</button>
            </div>
          </div>
        </div>
      )}

      {/* ÖDEME SONRASI PAYLAŞIM */}
      {odemeShareOpen && selectedCari && (
        <div className="cr-modal-overlay" onClick={() => setOdemeShareOpen(false)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3><Check size={15} /> Tahsilat Alındı</h3>
              <button className="cr-modal-x" onClick={() => setOdemeShareOpen(false)}><X size={16} /></button>
            </div>
            <textarea className="cr-share-textarea" rows={5} value={odemeShareText} onChange={(e) => setOdemeShareText(e.target.value)} />
            <div className="cr-share-actions">
              {!mobil && <button onClick={() => copyText(odemeShareText)}><Copy size={14} /> Kopyala</button>}
              <button className="whatsapp" onClick={() => {
                whatsappShare(odemeShareText, selectedCari.telefon);
                const d = new Date();
                const bugunStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
                updateCari(selectedCari.id, { tahsilatMesajTarih: bugunStr });
              }}>{mobil ? <><Copy size={14} /> Kopyala</> : <><MessageCircle size={14} /> WhatsApp ile Paylaş</>}</button>
            </div>
            {(() => {
              const d = new Date();
              const bugunStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
              const gonderildi = selectedCari.tahsilatMesajTarih === bugunStr;
              if (!selectedCari.telefon) return null;
              return (
                <button
                  className={`cr-wa-etiket ${gonderildi ? 'gonderildi' : 'gonderilmedi'}`}
                  style={{width:'100%', marginTop:'8px'}}
                  onClick={() => updateCari(selectedCari.id, { tahsilatMesajTarih: gonderildi ? null : bugunStr })}
                >
                  {gonderildi ? '\u2705 Tahsilat mesajı gönderildi' : '\u274C Tahsilat mesajı gönderilmedi'}
                </button>
              );
            })()}
          </div>
        </div>
      )}

      {futuraOpen && selectedCari && (
        <FuturaModal
          onClose={() => setFuturaOpen(false)}
          futuraBaslangic={futuraBaslangic}
          futuraBitis={futuraBitis}
          futuraGunSec={futuraGunSec}
          onSubmit={submitFutura}
          donemOzet={donemHesapla(futuraBaslangic, futuraBitis)}
        />
      )}

      {mesajTakvimOpen && selectedCari && (
        <MesajTarihModal
          onClose={() => setMesajTakvimOpen(false)}
          seciliTarih={mesajTarih}
          onSec={(s) => { setMesajTarih(s); setMesajTakvimOpen(false); }}
          isaretler={gunIsaretleriHesapla(selectedCari.id, mesajVeri)}
        />
      )}

      {faturaHareketModal && (() => {
        const f = cariFaturalar.find((x) => x.id === faturaHareketModal);
        if (!f || !Array.isArray(f.hareketlerSnapshot)) return null;
        const siparisler = f.hareketlerSnapshot;
        const odemeler = Array.isArray(f.odemelerSnapshot) ? f.odemelerSnapshot : [];
        const hareketToplam = siparisler.reduce((t, h) => t + Number(h.toplam || 0), 0);
        const odemeToplam = odemeler.reduce((t, o) => t + Number(o.tutar || 0), 0);
        const girdiler = [
          ...siparisler.map((h) => ({ tip: 'siparis', ts: h.ts, data: h })),
          ...odemeler.map((o) => ({ tip: 'odeme', ts: o.ts, data: o })),
        ].sort((a, b) => b.ts - a.ts);
        return (
          <div className="cr-modal-overlay" onClick={() => setFaturaHareketModal(null)}>
            <div className="cr-modal cr-fh-modal" onClick={(e) => e.stopPropagation()}>
              <div className="cr-modal-head">
                <h3 className="cr-fh-baslik">Fatura Hareketleri</h3>
                <button className="cr-modal-x" onClick={() => setFaturaHareketModal(null)}><X size={16} /></button>
              </div>
              <button
                className="cr-fh-pdf-btn"
                disabled={faturaPdfBusy}
                onClick={async () => {
                  setFaturaPdfBusy(true);
                  try {
                    await faturaPdfIndir({
                      cari: cariler.find((c) => c.id === f.cariId) || selectedCari,
                      fatura: f,
                      donem: futuraDonemStr(f) || f.tarih,
                      siparisler,
                      odemeler,
                    });
                  } catch (e) {
                    console.error('PDF oluşturulamadı', e);
                    alert('PDF oluşturulamadı: ' + (e?.message || e));
                  } finally {
                    setFaturaPdfBusy(false);
                  }
                }}
              >
                <Download size={14} /> {faturaPdfBusy ? 'PDF hazırlanıyor…' : 'PDF indir'}
              </button>
              <div className="cr-fh-ozet">
                <div className="cr-fh-donem">{futuraDonemStr(f) || f.tarih}</div>
                <div className="cr-fh-satir"><span>Hareket toplamı ({siparisler.length})</span><strong>{TL(hareketToplam)}</strong></div>
                {odemeToplam > 0 && <div className="cr-fh-satir"><span>Dönemde alınan ödemeler</span><strong>-{TL(odemeToplam)}</strong></div>}
                <div className="cr-fh-satir cr-fh-satir-toplam"><span>Fatura tutarı</span><strong>{TL(f.tutar)}</strong></div>
              </div>
              <div className="cr-fh-liste">
                {girdiler.map((g) => g.tip === 'siparis' ? (
                  <div key={`s-${g.data.id}`} className="cr-fh-card">
                    <div className="cr-fh-card-head">
                      <span>{fmtDateTime(g.data.ts)}{g.data.personelAd ? ` · ${g.data.personelAd}` : ''}</span>
                      <strong>{TL(g.data.toplam)}</strong>
                    </div>
                    <div className="cr-fh-items">
                      {(g.data.urunler || []).map((u, i) => (
                        <div key={i} className="cr-fh-item"><span>{u.ad}</span><span>{TL(u.fiyat)}</span></div>
                      ))}
                    </div>
                    {g.data.mutfakNotu && <div className="cr-fh-notu">{g.data.mutfakNotu}</div>}
                  </div>
                ) : (
                  <div key={`o-${g.data.id}`} className="cr-fh-odeme">
                    <span>{fmtDateTime(g.data.ts)} · {g.data.tutar < 0 ? 'Ödeme Yapıldı' : 'Ödeme Alındı'} — {g.data.tur}</span>
                    <strong>{g.data.tutar < 0 ? `+${TL(-g.data.tutar)}` : `-${TL(g.data.tutar)}`}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {geriAlModal && (() => {
        const f = cariFaturalar.find((x) => x.id === geriAlModal);
        if (!f) return null;
        const adet = (f.hareketlerSnapshot || []).length;
        return (
          <div className="cr-modal-overlay" onClick={() => { if (!geriAlBusy) { setGeriAlModal(null); setGeriAlHata(''); } }}>
            <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
              <div className="cr-modal-head">
                <h3 className="cr-fh-baslik">Faturayı Geri Al</h3>
                <button className="cr-modal-x" disabled={geriAlBusy} onClick={() => { setGeriAlModal(null); setGeriAlHata(''); }}><X size={16} /></button>
              </div>
              <p className="cr-fh-metin">
                <strong>{futuraDonemStr(f) || f.tarih}</strong> dönemli <strong>{TL(f.tutar)}</strong> tutarındaki fatura iptal edilecek.
                {' '}{adet} hareket eski haline, Hareketler sekmesine geri dönecek.
              </p>
              {geriAlHata && <p className="cr-fh-hata">{geriAlHata}</p>}
              <div className="cr-modal-footer">
                <button className="cr-secondary" disabled={geriAlBusy} onClick={() => { setGeriAlModal(null); setGeriAlHata(''); }}>Vazgeç</button>
                <button className="cr-fh-geri-onay" disabled={geriAlBusy} onClick={submitGeriAl}>{geriAlBusy ? 'Geri alınıyor…' : 'Evet, Geri Al'}</button>
              </div>
            </div>
          </div>
        );
      })()}

      {platformOdemeOpen && selectedCari && platformCariler[selectedCari.id] && (
        <PlatformOdemeModal
          cari={selectedCari}
          platform={platformCariler[selectedCari.id]}
          hareketler={cariHareketler.filter((h) => h.cariId === selectedCari.id)}
          faturalar={cariFaturalar.filter((f) => f.cariId === selectedCari.id).sort((a, b) => (a.donemBaslangic || a.tarih || '').localeCompare(b.donemBaslangic || b.tarih || ''))}
          onKapat={() => setPlatformOdemeOpen(false)}
          onOnay={platformOdemeKaydet}
          onFaturaTahsil={platformFaturaTahsil}
        />
      )}

      {tutarDuzeltModal && (
        <div className="cr-modal-overlay" onClick={() => setTutarDuzeltModal(null)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3 className="cr-po-baslik">Fatura Tutarını Düzelt</h3>
              <button className="cr-modal-x" onClick={() => setTutarDuzeltModal(null)}><X size={16} /></button>
            </div>
            <p className="cr-po-not">Fatura tutarı: <b>{TL(tutarDuzeltModal.eski)}</b>. Hesabına yatan tutarı yaz; fark faturaya not olarak düşülür, ardından ödeme yöntemini seçersin.</p>
            <label className="cr-field-label">Yatan tutar</label>
            <input className="cr-modal-input cr-po-tutar" inputMode="decimal" placeholder="Ör. 536,65" autoFocus value={tutarDuzeltModal.tutar} onChange={(e) => setTutarDuzeltModal({ ...tutarDuzeltModal, tutar: e.target.value, hata: '' })} />
            {tutarOku(tutarDuzeltModal.tutar) > 0 && (
              <p className="cr-po-not">Fark: <b>{TL(Math.round((tutarOku(tutarDuzeltModal.tutar) - tutarDuzeltModal.eski) * 100) / 100)}</b></p>
            )}
            <label className="cr-field-label">Sebep (isteğe bağlı)</label>
            <input className="cr-modal-input" placeholder="Ör. reklam kesintisi" value={tutarDuzeltModal.not} onChange={(e) => setTutarDuzeltModal({ ...tutarDuzeltModal, not: e.target.value })} />
            {tutarDuzeltModal.hata && <p className="cr-havale-hata">{tutarDuzeltModal.hata}</p>}
            <div className="cr-modal-footer">
              <button className="cr-secondary" onClick={() => setTutarDuzeltModal(null)}>Vazgeç</button>
              <button className="cr-primary" disabled={tutarDuzeltModal.busy} onClick={tutarDuzeltKaydet}>{tutarDuzeltModal.busy ? 'Kaydediliyor…' : 'Düzelt ve Tahsil Et'}</button>
            </div>
          </div>
        </div>
      )}

      {borcKapatModal && (
        <div className="cr-modal-overlay" onClick={() => !borcKapatModal.busy && setBorcKapatModal(null)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3 className="cr-fh-baslik">Hakedişten düşüldü mü?</h3>
              <button className="cr-modal-x" disabled={borcKapatModal.busy} onClick={() => setBorcKapatModal(null)}><X size={16} /></button>
            </div>
            <p className="cr-fh-metin">
              {borcKapatModal.ad}'a <strong>{TL(borcKapatModal.tutar)}</strong> borç. Bir sonraki ödemeden düşüldüyse kapat. Kendin ödediysen kapatma, Ödeme Yap ile işle.
            </p>
            {borcKapatModal.hata && <p className="cr-fh-hata">{borcKapatModal.hata}</p>}
            <div className="cr-modal-footer">
              <button className="cr-secondary" disabled={borcKapatModal.busy} onClick={() => setBorcKapatModal(null)}>Vazgeç</button>
              <button className="cr-fh-geri-onay" disabled={borcKapatModal.busy} onClick={borcKapatOnay}>{borcKapatModal.busy ? 'Kapatılıyor…' : 'Evet, kapat'}</button>
            </div>
          </div>
        </div>
      )}

      {futuraTahsilatModal && (
        <div className="cr-modal-overlay" onClick={() => setFuturaTahsilatModal(null)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3>{futuraTahsilatModal.mod === 'tam' ? 'Tahsil Et' : 'Kısmi Ödeme Al'}</h3>
              <button className="cr-modal-x" onClick={() => setFuturaTahsilatModal(null)}><X size={16} /></button>
            </div>
            <p style={{marginBottom: '12px'}}>Kalan tutar: <strong>{TL(futuraTahsilatModal.kalan)}</strong></p>
            {futuraTahsilatModal.mod === 'kismi' && (
              <input
                className="cr-modal-input"
                type="number"
                placeholder="Ödeme tutarı"
                value={futuraTahsilatInput}
                onChange={(e) => setFuturaTahsilatInput(e.target.value)}
                autoFocus
                style={{marginBottom: '12px'}}
              />
            )}
            {!havaleSecim ? (
              <>
                <p style={{fontSize: '12px', color: 'var(--ink-muted)', marginBottom: '8px'}}>Ödeme yöntemi seç:</p>
                <div className="cr-odeme-tur-grid">
                  {['NAKİT', 'KREDİ KARTI', 'HAVALE', 'ÇEK'].map((tur) => (
                    <button
                      key={tur}
                      className="cr-odeme-tur-btn"
                      disabled={tahsilatBusy}
                      onClick={() => {
                        if (tur === 'HAVALE') havaleSecimiAc();
                        else if (futuraTahsilatModal.mod === 'tam') submitFuturaTamOde(tur);
                        else submitFuturaKismiOde(tur);
                      }}
                    >
                      {tur}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="cr-havale-secim">
                <p className="cr-havale-baslik">Havale hangi hesaba geldi?</p>
                {havaleSecim.yukleniyor && <p className="cr-havale-not">Hesaplar yükleniyor…</p>}
                {havaleSecim.hata && <p className="cr-havale-hata">{havaleSecim.hata}</p>}
                {havaleSecim.bankalar.length > 0 && (
                  <>
                    <p className="cr-havale-grup">Banka havalesi</p>
                    <div className="cr-odeme-tur-grid">
                      {havaleSecim.bankalar.map((ad) => (
                        <button
                          key={`b-${ad}`}
                          className="cr-odeme-tur-btn"
                          disabled={tahsilatBusy}
                          onClick={() => {
                            const h = { yontemTuru: 'Banka Havalesi', hesapAdi: ad };
                            if (futuraTahsilatModal.mod === 'tam') submitFuturaTamOde('HAVALE', h);
                            else submitFuturaKismiOde('HAVALE', h);
                          }}
                        >
                          {ad}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {havaleSecim.ortaklar.length > 0 && (
                  <>
                    <p className="cr-havale-grup">Ortak (cepten)</p>
                    <div className="cr-odeme-tur-grid">
                      {havaleSecim.ortaklar.map((ad) => (
                        <button
                          key={`o-${ad}`}
                          className="cr-odeme-tur-btn"
                          disabled={tahsilatBusy}
                          onClick={() => {
                            const h = { yontemTuru: 'Ortaklar', hesapAdi: ad };
                            if (futuraTahsilatModal.mod === 'tam') submitFuturaTamOde('HAVALE', h);
                            else submitFuturaKismiOde('HAVALE', h);
                          }}
                        >
                          {ad}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <button className="cr-havale-geri" disabled={tahsilatBusy} onClick={() => { setHavaleSecim(null); setTahsilatHata(''); }}>‹ Yönteme dön</button>
              </div>
            )}
            {tahsilatBusy && <p className="cr-havale-not">Kaydediliyor…</p>}
            {tahsilatHata && <p className="cr-havale-hata">{tahsilatHata}</p>}
            <div className="cr-modal-footer">
              <button className="cr-secondary" onClick={() => setFuturaTahsilatModal(null)}>Vazgeç</button>
            </div>
          </div>
        </div>
      )}

      {faturaModalOpen && selectedCari && (
        <div className="cr-modal-overlay" onClick={() => setFaturaModalOpen(false)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3>Faturalandır — {TL(faturalanmamis)}</h3>
              <button className="cr-modal-x" onClick={() => setFaturaModalOpen(false)}><X size={16} /></button>
            </div>
            <label className="cr-field-label">Fatura Tarihi</label>
            <input type="date" className="cr-modal-input" value={faturaForm.tarih} onChange={(e) => setFaturaForm((f) => ({ ...f, tarih: e.target.value }))} />
            <label className="cr-field-label">Fatura No</label>
            <input className="cr-modal-input" placeholder="Fatura No" value={faturaForm.faturaNo} onChange={(e) => setFaturaForm((f) => ({ ...f, faturaNo: e.target.value }))} />
            <div className="cr-modal-footer">
              <button className="cr-secondary" onClick={() => setFaturaModalOpen(false)}>Vazgeç</button>
              <button className="cr-primary" onClick={submitFatura}>Kaydet</button>
            </div>
          </div>
        </div>
      )}

      {/* CARİ ÖZETİ */}
      {ozetModalOpen && selectedCari && (
        <div className="cr-modal-overlay" onClick={() => setOzetModalOpen(false)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3><FileText size={15} /> Cari Özeti</h3>
              <button className="cr-modal-x" onClick={() => setOzetModalOpen(false)}><X size={16} /></button>
            </div>
            <textarea className="cr-share-textarea mono" rows={20} value={ozetText} onChange={(e) => setOzetText(e.target.value)} />
            <div className="cr-share-actions">
              {!mobil && <button onClick={() => copyText(ozetText)}><Copy size={14} /> Kopyala</button>}
              <button className="whatsapp" onClick={() => whatsappShare(ozetText, selectedCari.telefon)}>{mobil ? <><Copy size={14} /> Kopyala</> : <><MessageCircle size={14} /> WhatsApp ile Paylaş</>}</button>
            </div>
            {(() => {
              const bugunStr = listeYerelGun(Date.now());
              const gonderildi = selectedCari.ozetTarih === bugunStr;
              return (
                <button
                  className={`cr-ozet-gonderildi-btn ${gonderildi ? 'aktif' : ''}`} disabled={!!mesajTarih}
                  onClick={() => updateCari(selectedCari.id, { ozetTarih: gonderildi ? null : bugunStr })}
                >
                  {gonderildi ? '\u2705 Gönderildi olarak işaretlendi — iptal et' : '\u274C Gönderildi olarak işaretle'}
                </button>
              );
            })()}
          </div>
        </div>
      )}

      {/* CARİ SİL — ONAY */}
      {deleteCariConfirm && (
        <div className="cr-modal-overlay" onClick={() => setDeleteCariConfirm(null)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3><Trash2 size={15} /> Cariyi Sil</h3>
              <button className="cr-modal-x" onClick={() => setDeleteCariConfirm(null)}><X size={16} /></button>
            </div>
            {deleteCariConfirm.bakiye < 0 ? (
              <p className="cr-delete-warning">
                <strong>{deleteCariConfirm.cari.ad}</strong> adlı carinin <strong>{TL(-deleteCariConfirm.bakiye)}</strong> avans (alacak) bakiyesi var. Silerseniz bu kayıt da kaybolur — yine de silmek istiyorsanız onaylayabilirsiniz.
              </p>
            ) : deleteCariConfirm.bakiye > 0 ? (              <>
                <p className="cr-delete-warning">
                  <strong>{deleteCariConfirm.cari.ad}</strong> adlı carinin ödenmemiş <strong>{TL(deleteCariConfirm.bakiye)}</strong> bakiyesi var.
                  Önce bu bakiyeyi kapatmadan (ödeme alarak) silmeni önermiyoruz — yine de silmek istiyorsan onaylayabilirsin.
                </p>
              </>
            ) : (
              <p className="cr-delete-warning">
                <strong>{deleteCariConfirm.cari.ad}</strong> ve bu cariye ait TÜM hareket/ödeme/fatura geçmişi kalıcı olarak silinecek. Bu işlem geri alınamaz.
              </p>
            )}
            <div className="cr-share-actions">
              <button onClick={() => setDeleteCariConfirm(null)}>Vazgeç</button>
              <button className="danger" onClick={confirmDeleteCari}>Evet, Sil</button>
            </div>
          </div>
        </div>
      )}

      {/* HAREKET DÖKÜMÜ (PDF için tarih aralığı seçimi) */}
      {dokumModalOpen && selectedCari && (
        <div className="cr-modal-overlay" onClick={() => setDokumModalOpen(false)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3><Download size={15} /> Hareket Dökümü</h3>
              <button className="cr-modal-x" onClick={() => setDokumModalOpen(false)}><X size={16} /></button>
            </div>
            <div className="cr-dokum-mode">
              <label className={dokumMode === 'sifirdan' ? 'active' : ''}>
                <input type="radio" checked={dokumMode === 'sifirdan'} onChange={() => setDokumMode('sifirdan')} />
                Son bakiye sıfırlandığından bugüne
              </label>
              <label className={dokumMode === 'aralik' ? 'active' : ''}>
                <input type="radio" checked={dokumMode === 'aralik'} onChange={() => setDokumMode('aralik')} />
                Tarih aralığı seç
              </label>
            </div>
            {dokumMode === 'aralik' && (
              <div className="cr-dokum-range">
                <div>
                  <span>Başlangıç</span>
                  <input type="date" value={dokumBaslangic} onChange={(e) => setDokumBaslangic(e.target.value)} />
                </div>
                <div>
                  <span>Bitiş</span>
                  <input type="date" value={dokumBitis} onChange={(e) => setDokumBitis(e.target.value)} />
                </div>
              </div>
            )}
            <button className="cr-dokum-generate" onClick={generateDokum}>
              <Download size={14} /> PDF Oluştur (Yazdır ekranından "PDF olarak kaydet" seç)
            </button>
          </div>
        </div>
      )}

      {/* Yazdırma şablonu — sadece @media print'te görünür, normalde gizli */}
      {dokumData && (
        <div id="cr-print-statement">
          <h2>{dokumData.cari.ad}</h2>
          <p className="cr-print-range">
            {fmtDate(dokumData.baslangicTs)} — {fmtDate(dokumData.bitisTs)}
          </p>
          <div className="cr-print-rows">
            {dokumData.rows.length === 0 && <p>Bu aralıkta hareket bulunamadı.</p>}
            {dokumData.rows.map((r, i) => (
              <div key={i} className="cr-print-block">
                <div className="cr-print-block-head">
                  <span>{fmtDate(r.ts)}</span>
                  <span>{r.aciklama}</span>
                  <strong>{r.tutar < 0 ? '-' : ''}{TL(Math.abs(r.tutar))}</strong>
                </div>
                {r.urunler && r.urunler.length > 0 && (
                  <div className="cr-print-items">
                    {r.urunler.map((u, ui) => (
                      <div key={ui} className="cr-print-item-row">
                        <span>{u.ad}</span>
                        <span>{TL(u.fiyat)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="cr-print-total">
            <span>Dönem Bakiyesi</span>
            <strong>{TL(dokumData.rows.reduce((s, r) => s + r.tutar, 0))}</strong>
          </div>
        </div>
      )}

      {/* KAYIT DÜZENLE / SİL */}
      {duzenleHareketId && (() => {
        const hd = cariHareketler.find((h) => h.id === duzenleHareketId);
        if (!hd) return null;
        return (
          <HareketDuzenleModal
            hareket={hd}
            cari={selectedCari}
            products={products || []}
            onClose={() => setDuzenleHareketId(null)}
            onKaydet={hareketKaydet}
            onSil={hareketSil}
          />
        );
      })()}

      {/* ÖDEME TARİHİ DEĞİŞTİR */}
      {odemeTarihiModal && selectedCari && (
        <OdemeTarihiModal
          cari={selectedCari}
          onClose={() => setOdemeTarihiModal(false)}
          onKaydet={(secim) => {
            updateCari(selectedCari.id, { odemeTarihi: secim.belirsiz ? null : secim.tarih, odemeTarihiBelirsiz: !!secim.belirsiz });
            setOdemeTarihiModal(false);
            showToast(secim.belirsiz ? 'Ödeme tarihi belirsiz olarak kaydedildi' : `Ödeme tarihi ${trTarih(secim.tarih)} olarak kaydedildi`);
          }}
        />
      )}

      {/* GEÇMİŞ HAREKETLER (arşiv) */}
      {gecmisOpen && (
        <div className="cr-modal-overlay" onClick={() => setGecmisOpen(false)}>
          <div className="cr-modal cr-gecmis-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3><History size={15} /> Geçmiş Hareketler</h3>
              <button className="cr-modal-x" onClick={() => setGecmisOpen(false)}><X size={16} /></button>
            </div>
            <div className="cr-gecmis-list">
              {cariGecmis.length === 0 && <p className="cr-empty">Henüz arşivlenmiş cari yok</p>}
              {[...cariGecmis].sort((a, b) => b.ts - a.ts).map((g) => {
                const c = cariler.find((x) => x.id === g.cariId);
                return (
                  <div key={g.id} className="cr-gecmis-row">
                    <span>{fmtDate(g.ts)}</span>
                    <span>{c ? c.ad : 'Silinmiş cari'}</span>
                    <strong>{TL(g.toplamTutar)}</strong>
                    <span className="cr-gecmis-badge">{g.aciklama}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Ödeme tarihi değiştirme penceresi ----
function OdemeTarihiModal({ cari, onClose, onKaydet }) {
  const [secim, setSecim] = useState({ tarih: cari.odemeTarihi || null, belirsiz: !!cari.odemeTarihiBelirsiz });
  const degisti = (secim.tarih || null) !== (cari.odemeTarihi || null) || !!secim.belirsiz !== !!cari.odemeTarihiBelirsiz;
  return (
    <div className="cr-modal-overlay" onClick={onClose}>
      <div className="cr-modal cr-odeme-tarih-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cr-modal-head">
          <h3 className="cr-duz-baslik">{cari.ad} — Ödeme Tarihi</h3>
          <button className="cr-modal-x" onClick={onClose}><X size={16} /></button>
        </div>
        <OdemeTarihiSecici value={secim} onChange={setSecim} />
        <div className="cr-modal-footer">
          <button className="cr-secondary" onClick={onClose}>Vazgeç</button>
          <button className="cr-primary" disabled={!odemeSecimiGecerli(secim) || !degisti} onClick={() => onKaydet(secim)}>Kaydet</button>
        </div>
      </div>
    </div>
  );
}

// ---- Cari kaydı düzenleme / silme penceresi ----
// Düzenleme: tutar değiştir + menüden ürün ekle. Silme: kayıt silinmez, iptal edildi olarak saklanır (geri alınabilir).
function HareketDuzenleModal({ hareket, cari, products, onClose, onKaydet, onSil }) {
  const [mod, setMod] = useState('duzenle'); // 'duzenle' | 'sil'
  const [satirlar, setSatirlar] = useState(() => (hareket.urunler || []).map((u) => ({ ad: u.ad, fiyat: String(u.fiyat) })));
  const [eklenenler, setEklenenler] = useState([]);
  const [arama, setArama] = useState('');
  const [notMetni, setNotMetni] = useState('');
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState('');

  const sayi = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
  const eskiUrunler = hareket.urunler || [];
  const yeniUrunler = [...satirlar, ...eklenenler].map((u) => ({ ad: u.ad, fiyat: sayi(u.fiyat) }));
  const gecerli = yeniUrunler.every((u) => u.ad && u.fiyat >= 0);
  const hamEski = eskiUrunler.reduce((a, u) => a + (Number(u.fiyat) || 0), 0);
  const hamYeni = yeniUrunler.reduce((a, u) => a + (Number.isFinite(u.fiyat) ? u.fiyat : 0), 0);
  const isk = cari?.iskonto || 0;
  const delta = hamYeni - hamEski;
  const deltaNet = isk > 0 ? Math.round(delta * (1 - isk / 100)) : Math.round(delta * 100) / 100;
  const yeniToplam = Math.round((Number(hareket.toplam) + deltaNet) * 100) / 100;
  const degisti = eklenenler.length > 0 || satirlar.some((u, i) => sayi(u.fiyat) !== Number(eskiUrunler[i].fiyat));
  const gecmisGun = isGunuAnahtarMs(hareket.ts) < isGunuAnahtarMs(Date.now());

  const aramaSonuc = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase('tr-TR');
    if (!q) return [];
    return (products || [])
      .filter((p) => p.durum !== 'PASIF' && !p.isAzVariant && (getDisplayName(p) || '').toLocaleLowerCase('tr-TR').includes(q))
      .slice(0, 8);
  }, [arama, products]);

  async function kaydet() {
    if (!gecerli || !degisti || busy) return;
    setBusy(true); setHata('');
    const r = await onKaydet(hareket.id, yeniUrunler, notMetni);
    setBusy(false);
    if (!r.ok) setHata(r.mesaj);
  }
  async function sil() {
    if (notMetni.trim().length < 2 || busy) return;
    setBusy(true); setHata('');
    const r = await onSil(hareket.id, notMetni);
    setBusy(false);
    if (!r.ok) setHata(r.mesaj);
  }

  const ciroNotu = gecmisGun
    ? 'Bu kayıt geçmiş güne ait: o günün günsonu değişmez, fark BUGÜNÜN günsonunda "Cari Düzeltme" olarak ayrıca gösterilir ve cirodan düşer / ciroya eklenir.'
    : 'Bu kayıt bugüne ait: bugünkü günsonu cari toplamı doğrudan güncellenir.';

  return (
    <div className="cr-modal-overlay" onClick={onClose}>
      <div className="cr-modal cr-duz-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cr-modal-head">
          <h3 className="cr-duz-baslik">{fmtDateTime(hareket.ts)} — Kaydı Düzenle</h3>
          <button className="cr-modal-x" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="cr-duz-mod">
          <button className={mod === 'duzenle' ? 'active' : ''} onClick={() => { setMod('duzenle'); setHata(''); }}><Pencil size={13} /> Tutar / Ürün</button>
          <button className={`sil ${mod === 'sil' ? 'active' : ''}`} onClick={() => { setMod('sil'); setHata(''); }}><Trash2 size={13} /> Kaydı Sil</button>
        </div>

        {mod === 'duzenle' ? (
          <>
            <div className="cr-duz-liste">
              {satirlar.map((u, i) => (
                <div key={i} className="cr-duz-satir">
                  <span className="ad">{u.ad}</span>
                  <input type="text" inputMode="decimal" value={u.fiyat} onChange={(e) => setSatirlar((prev) => prev.map((x, j) => (j === i ? { ...x, fiyat: e.target.value } : x)))} />
                </div>
              ))}
              {eklenenler.map((u, i) => (
                <div key={`e-${i}`} className="cr-duz-satir yeni">
                  <span className="ad">+ {u.ad}</span>
                  <input type="text" inputMode="decimal" value={u.fiyat} onChange={(e) => setEklenenler((prev) => prev.map((x, j) => (j === i ? { ...x, fiyat: e.target.value } : x)))} />
                  <button className="cr-duz-x" onClick={() => setEklenenler((prev) => prev.filter((_, j) => j !== i))}><X size={12} /></button>
                </div>
              ))}
            </div>

            <div className="cr-duz-ekle">
              <input className="cr-modal-input" placeholder="Menüden ürün ekle... (ara)" value={arama} onChange={(e) => setArama(e.target.value)} />
              {aramaSonuc.length > 0 && (
                <div className="cr-duz-sonuc">
                  {aramaSonuc.map((p) => (
                    <button key={p.id} onClick={() => { setEklenenler((prev) => [...prev, { ad: getDisplayName(p), fiyat: String(p.fiyat) }]); setArama(''); }}>
                      <span>{getDisplayName(p)}</span><strong>{TL(p.fiyat)}</strong>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="cr-duz-toplam">
              <span>Cariye yazılan toplam</span>
              <span><s>{TL(hareket.toplam)}</s> → <strong>{TL(yeniToplam)}</strong></span>
            </div>
            {isk > 0 && <div className="cr-duz-ipucu">Cari iskontosu (%{isk}) fark üzerine uygulanır.</div>}
            <div className="cr-duz-ipucu">{ciroNotu}</div>
            <input className="cr-modal-input" placeholder="Not (opsiyonel) — neden düzeltildi?" value={notMetni} onChange={(e) => setNotMetni(e.target.value)} />
          </>
        ) : (
          <>
            <div className="cr-duz-liste">
              {eskiUrunler.map((u, i) => (
                <div key={i} className="cr-duz-satir salt"><span className="ad">{u.ad}</span><span>{TL(u.fiyat)}</span></div>
              ))}
            </div>
            <div className="cr-duz-toplam sil"><span>Silinecek tutar</span><strong>{TL(hareket.toplam)}</strong></div>
            <div className="cr-duz-ipucu">Kayıt gerçekten silinmez: "iptal edildi" olarak saklanır, istersen Geri Al ile getirirsin. Satış raporlarından da düşülür.</div>
            <div className="cr-duz-ipucu">{gecmisGun ? `Bugünün günsonunda "Cari Düzeltme: ${cari?.ad} −${TL(hareket.toplam)}" olarak gösterilir ve toplam cirodan düşer.` : 'Bugüne ait: bugünkü günsonu cari toplamından kendiliğinden düşer.'}</div>
            <input className="cr-modal-input" placeholder="Neden siliniyor? (zorunlu)" value={notMetni} onChange={(e) => setNotMetni(e.target.value)} />
          </>
        )}

        {hata && <div className="cr-duz-hata">{hata}</div>}
        <div className="cr-modal-footer">
          <button className="cr-secondary" onClick={onClose}>Vazgeç</button>
          {mod === 'duzenle'
            ? <button className="cr-primary" disabled={!gecerli || !degisti || busy} onClick={kaydet}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
            : <button className="cr-primary cr-danger-btn" disabled={notMetni.trim().length < 2 || busy} onClick={sil}>{busy ? 'Siliniyor…' : 'Kaydı Sil'}</button>}
        </div>
      </div>
    </div>
  );
}

// ---- Paketçiden gelen, henüz onaylanmamış ödeme bildirimi kartı ----
// Onaylamadan önce cari bakiyesine ASLA dokunulmaz — sadece bu bildirim gösterilir.
function CariBekleyenKart({ bildirim, bakiye, ayniBildirimSayisi = 0, onOnayla, onReddet }) {
  // Onaydan sonra bakiye 0'ın altına düşecekse (cari zaten kapanmış / tutar borçtan fazla) mükerrer olabilir:
  // kasiyer ayrıca "yine de onayla" kutusunu işaretlemeden onaylayamaz.
  const kalanSonra = Math.round(((Number(bakiye) || 0) - (Number(bildirim.tutar) || 0)) * 100) / 100;
  const fazlaTahsilat = kalanSonra < 0;
  const [yineDeOnay, setYineDeOnay] = useState(false);
  const [onaylaniyor, setOnaylaniyor] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectText, setRejectText] = useState('');
  const [photoOpen, setPhotoOpen] = useState(false);
  const [odemeYontemModal, setOdemeYontemModal] = useState(false);
  const [secilenYontem, setSecilenYontem] = useState(null);

  return (
    <div className="cr-pending-card">
      <div className="cr-pending-head">
        <span className="cr-pending-title">🟡 Bekleyen Paketçi İşlemi</span>
      </div>
      <div className="cr-pending-grid">
        <div><span>Paketçi</span><strong>{bildirim.paketciAdi}</strong></div>
        <div><span>İşlem</span><strong>{bildirim.tip === 'tam_odeme' ? 'Ödeme bildirimi' : 'Kısmi ödeme bildirimi'}</strong></div>
        <div><span>Talep Edilen Tutar</span><strong>{TL(bildirim.tutar)}</strong></div>
        <div><span>Ödeme Yöntemi</span><strong>{bildirim.odemeYontemi}</strong></div>
        <div><span>Tarih</span><strong>{fmtDateTime(bildirim.ts)}</strong></div>
      </div>
      {ayniBildirimSayisi > 0 && (
        <div className="cr-pending-uyari">⚠ Mükerrer olabilir: bu cari için aynı tutarda {ayniBildirimSayisi} bildirim daha bekliyor. Birini onaylayıp diğerini reddet.</div>
      )}
      {fazlaTahsilat && (
        <div className="cr-pending-uyari">⚠ Carinin güncel bakiyesi {TL(bakiye)}. Bu onayla cari {TL(-kalanSonra)} alacaklı olur — bildirim mükerrer olabilir.</div>
      )}
      {bildirim.notMetni && (
        <div className="cr-pending-note"><StickyNote size={12} /> "{bildirim.notMetni}"</div>
      )}
      {bildirim.fotoUrl && (
        <button className="cr-pending-foto-btn" onClick={() => setPhotoOpen(true)}>Fotoğrafı Gör</button>
      )}

      {!rejectOpen ? (
        <div className="cr-pending-actions">
          <button className="cr-pending-reject" onClick={() => setRejectOpen(true)}><X size={14} /> Reddet</button>
          <button className="cr-pending-approve" disabled={onaylaniyor} onClick={() => { setSecilenYontem(null); setYineDeOnay(false); setOdemeYontemModal(true); }}><Check size={14} /> {onaylaniyor ? 'Onaylanıyor…' : 'Onayla'}</button>
        </div>
      ) : (
        <div className="cr-pending-reject-form">
          <textarea
            autoFocus
            placeholder='Red sebebi — örn: "Yanlış müşteri seçilmiş"'
            value={rejectText}
            onChange={(e) => setRejectText(e.target.value)}
          />
          <div className="cr-pending-actions">
            <button className="cr-pending-cancel" onClick={() => { setRejectOpen(false); setRejectText(''); }}>Vazgeç</button>
            <button className="cr-pending-reject" disabled={!rejectText.trim()} onClick={() => { onReddet(rejectText.trim()); setRejectOpen(false); }}>
              Reddi Onayla
            </button>
          </div>
        </div>
      )}

      {photoOpen && (
        <div className="cr-photo-modal-overlay" onClick={() => setPhotoOpen(false)}>
          <div className="cr-photo-modal" onClick={(e) => e.stopPropagation()}>
            <button className="cr-photo-modal-x" onClick={() => setPhotoOpen(false)}><X size={18} /></button>
            <img src={bildirim.fotoUrl} alt="Paketçi fotoğrafı" />
          </div>
        </div>
      )}

      {odemeYontemModal && (
        <div className="cr-photo-modal-overlay" onClick={() => setOdemeYontemModal(false)}>
          <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cr-modal-head">
              <h3>Ödeme Yöntemi Seç</h3>
              <button className="cr-modal-x" onClick={() => setOdemeYontemModal(false)}><X size={16} /></button>
            </div>
            <div className="cr-odeme-summary">
              <div><span>Onaylanacak Tutar</span><strong>{TL(bildirim.tutar)}</strong></div>
            </div>
            <label className="cr-field-label">Paketçinin bildirdiği yöntem: {bildirim.odemeYontemi} (bilgi amaçlı)</label>
            <div className="cr-odeme-tur-grid">
              {[
                { key: 'NAKİT', Icon: Banknote },
                { key: 'KREDİ KARTI', Icon: CreditCard },
                { key: 'YEMEK KARTI', Icon: UtensilsCrossed },
                { key: 'HAVALE', Icon: Landmark },
              ].map(({ key, Icon }) => (
                <button key={key} className={secilenYontem === key ? 'active' : ''} onClick={() => setSecilenYontem(key)}>
                  <Icon size={15} /> {key}
                </button>
              ))}
            </div>
            {fazlaTahsilat && (
              <label className="cr-pending-yinede">
                <input type="checkbox" checked={yineDeOnay} onChange={(e) => setYineDeOnay(e.target.checked)} />
                Bakiye {TL(bakiye)} — cari {TL(-kalanSonra)} alacaklı olacak. Mükerrer olmadığından eminim, yine de onayla.
              </label>
            )}
            <div className="cr-modal-footer">
              <button className="cr-secondary" onClick={() => setOdemeYontemModal(false)}>İptal</button>
              <button
                className="cr-primary"
                disabled={!secilenYontem || onaylaniyor || (fazlaTahsilat && !yineDeOnay)}
                onClick={async () => {
                  if (onaylaniyor) return;
                  setOnaylaniyor(true);
                  setOdemeYontemModal(false);
                  try { await onOnayla(secilenYontem); } finally { setOnaylaniyor(false); }
                }}
              >
                Onayla
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
// Geçmiş tarihli mesaj için tarih seçici takvim (tek gün seçilir)
function MesajTarihModal({ onClose, seciliTarih, onSec, isaretler }) {
  const GUNLER = ['Pts', 'Sal', 'Çar', 'Per', 'Cum', 'Cts', 'Paz'];
  const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const bugun = new Date();
  const toStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const bugunStr = toStr(bugun);
  const ilk = seciliTarih ? new Date(seciliTarih + 'T12:00:00') : bugun;
  const [yil, setYil] = useState(ilk.getFullYear());
  const [ay, setAy] = useState(ilk.getMonth());
  const bosluk = (new Date(yil, ay, 1).getDay() + 6) % 7;
  const gunSayisi = new Date(yil, ay + 1, 0).getDate();
  const hucreler = [];
  for (let i = 0; i < bosluk; i++) hucreler.push(null);
  for (let d = 1; d <= gunSayisi; d++) hucreler.push(new Date(yil, ay, d));
  const buAy = yil === bugun.getFullYear() && ay === bugun.getMonth();
  function oncekiAy() { if (ay === 0) { setYil(yil - 1); setAy(11); } else setAy(ay - 1); }
  function sonrakiAy() { if (buAy) return; if (ay === 11) { setYil(yil + 1); setAy(0); } else setAy(ay + 1); }

  return (
    <div className="cr-modal-overlay" onClick={onClose}>
      <div className="cr-modal cr-mt-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cr-modal-head">
          <h3 className="cr-fh-baslik">Mesaj Tarihi</h3>
          <button className="cr-modal-x" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="cr-mt-nav">
          <button onClick={oncekiAy}>‹</button>
          <strong>{AYLAR[ay]} {yil}</strong>
          <button onClick={sonrakiAy} disabled={buAy}>›</button>
        </div>
        <div className="cr-mt-grid">
          {GUNLER.map((g) => <div key={g} className="cr-mt-gun-baslik">{g}</div>)}
          {hucreler.map((d, i) => {
            if (!d) return <div key={`b${i}`} />;
            const s = toStr(d);
            const isr = isaretler[s] || {};
            const secili = (seciliTarih || bugunStr) === s;
            return (
              <button
                key={s}
                disabled={s > bugunStr}
                className={`cr-mt-gun ${s === bugunStr ? 'bugun' : ''} ${secili ? 'secili' : ''}`}
                onClick={() => onSec(s === bugunStr ? null : s)}
              >
                <span>{d.getDate()}</span>
                <span className="cr-mt-noktalar">
                  {isr.siparis && <span className="cr-mt-nokta siparis" />}
                  {isr.tahsilat && <span className="cr-mt-nokta tahsilat" />}
                </span>
              </button>
            );
          })}
        </div>
        <div className="cr-mt-lejant">
          <span><span className="cr-mt-nokta siparis" /> Sipariş var</span>
          <span><span className="cr-mt-nokta tahsilat" /> Tahsilat var</span>
        </div>
        <div className="cr-mt-alt">
          <button className="cr-mt-bugun-btn" onClick={() => onSec(null)}>Bugün</button>
        </div>
      </div>
    </div>
  );
}