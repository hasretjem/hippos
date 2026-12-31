import { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '../services/supabase';
import { anlikOku, anlikYaz } from '../services/yerelDepo';
import { aktarimBitinceAbone, baglantiDurumu, bekleyenSayisi, eksikSatisEkle, kuyrugaAlindi, kuyruguAktar } from '../services/baglanti';
import { m2Cagri, musteriFaturaVeri } from '../services/muhasebe2Koprusu';
import { benzersizSatirIdleri } from '../utils/kalemId';
import { bildirimImzasi, ekranEskiMi, kapanmisKalemler, satirDamgasi } from '../utils/masaKontrol';


export const QUICK_SALE = '⚡ Hızlı Satış';

// Ekmek Stok Ekleme özelliği için — 4 sabit ekmek türü + her biri için "bu adedin altına
// düşünce uyar" eşiği ve hazır sipariş metni. Hem Yönetim Paneli'ndeki stok modalında hem
// Masalar'daki Mutfağa Not > Ekmek Gönderme panelinde (stoktan düşme için) kullanılıyor.
export const EKMEK_TURLERI_STOK = [
  {
    key: 'buyukBeyaz',
    label: 'Büyük Beyaz Ekmek',
    esik: 120,
    uyariMesaji: 'Stok 120\'nin altına düştü, 2 koli sipariş edelim.',
    siparisMetni: '2 Koli 1027053 Don.Baget Fransız YP 1/2 (40*160 Gr) Ulker Marifet',
  },
  {
    key: 'kucukBeyaz',
    label: 'Küçük Beyaz Ekmek',
    esik: 100,
    uyariMesaji: 'Stok 100\'ün altına düştü, 2 koli sipariş edelim.',
    siparisMetni: '2 Koli 4400064 1/3 Baget Sade 95 Gr. 50/36',
  },
  {
    key: 'domatesli',
    label: 'Domatesli/Fesleğenli Ekmek',
    esik: 50,
    uyariMesaji: 'Stok 50\'nin altına düştü, 1 koli sipariş edelim.',
    siparisMetni: '1 Koli 4400191 1/2 Artısan Baget Domates&Fesleğen',
  },
  {
    key: 'kucukKepek',
    label: 'Küçük Kepek Ekmeği',
    esik: 75,
    uyariMesaji: 'Stok 75\'in altına düştü, 1 koli sipariş edelim.',
    siparisMetni: '1 Koli 1033506 1/3 Küçük Tahıl Ekmek (70 Ad)',
  },
];
export const SALON_TABLES = ['Masa 1', 'Masa 2', 'Masa 3', 'Masa 4', 'Masa 5', 'Masa 6', 'Masa 7', 'Masa 8', 'Masa 9', 'Masa 10', 'Masa 11'];
export const ALT_TABLES = ['Alt Masa 1', 'Alt Masa 2', 'Alt Masa 3', 'Alt Masa 4', 'Alt Masa 5', 'Alt Masa 6'];
// Fiziksel olarak birleşik duran masalar (görsel gruplama için) — birleştirme yine serbest.
export const TABLE_PAIRS = [['Masa 3', 'Masa 4'], ['Masa 10', 'Masa 11']];
const FIXED_TABLES = [QUICK_SALE, ...SALON_TABLES, ...ALT_TABLES];

export const TL = (n) => (n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 }) + ' ₺';
// Eksi bakiye = müşterinin avansı (bizim ona borcumuz). Ekran ve mesajlarda "ALACAK" olarak yazılır.
export const bakiyeYazi = (n) => ((n || 0) < 0 ? `${TL(-n)} ALACAK` : TL(n));

function loadLS(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}

function emptyTableMap(tables, fill) {
  const o = {};
  tables.forEach((t) => (o[t] = typeof fill === 'function' ? fill() : fill));
  return o;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

// ---- Masa rengi: geçen süreye göre kademe (30 dk aralıklarla) ----
export function getElapsedMinutes(openedAt) {
  if (!openedAt) return 0;
  return Math.max(0, Math.floor((Date.now() - openedAt) / 60000));
}
export function getColorTier(openedAt) {
  if (!openedAt) return -1; // boş masa
  const mins = getElapsedMinutes(openedAt);
  if (mins < 30) return 0; // yeşil
  if (mins < 60) return 1; // turuncu
  return 2; // kırmızı
}

// ---- Supabase satırı <-> uygulama nesnesi dönüşümleri ----
export function rowToProduct(r) {
  return {
    id: r.id,
    kategori: r.kategori,
    altKategori: r.alt_kategori || '',
    ad: r.ad,
    fiyat: Number(r.fiyat),
    durum: r.durum,
    menuSirasi: r.menu_sirasi,
    sabit: r.sabit,
    azPorsiyon: r.az_porsiyon,
    azFiyat: r.az_fiyat === null || r.az_fiyat === undefined ? null : Number(r.az_fiyat),
    parentId: r.parent_id,
    isAzVariant: r.is_az_variant,
    gununMenusuKategori: r.gunun_menusu_kategori || null,
    gununMenusuSira: r.gunun_menusu_sira === null || r.gunun_menusu_sira === undefined ? null : Number(r.gunun_menusu_sira),
    bicakGerekli: !!r.bicak_gerekli,
    ekmekGerekli: !!r.ekmek_gerekli,
    satisAdi: r.satis_adi || null,
    butonRengi: r.buton_rengi || null,
    butonYaziRengi: r.buton_yazi_rengi || null,
    italik: r.italik === null || r.italik === undefined ? null : !!r.italik,
    ikon: r.ikon || null,
    tabletYeri: r.tablet_yeri || null, // sadece tezgah tabletinde: ilk boş kutu ya da en sonda
  };
}
function rowToCategory(r) {
  return {
    name: r.name,
    menuSirasi: r.menu_sirasi,
    sabit: r.sabit,
    butonRengi: r.buton_rengi || null,
    butonYaziRengi: r.buton_yazi_rengi || null,
    italik: r.italik === null || r.italik === undefined ? null : !!r.italik,
    ikon: r.ikon || null,
    ikonBoyutu: r.ikon_boyutu || null,
  };
}
function rowToSubcategory(r) {
  return { kategori: r.kategori, name: r.name, menuSirasi: r.menu_sirasi };
}

function rowToSale(r) {
  return { id: r.id, ts: Number(r.ts), table: r.table_name, amount: Number(r.amount), method: r.method, itemsCount: r.items_count, date: r.date_display, cariTutar: r.cari_tutar != null ? Number(r.cari_tutar) : null };
}
function rowToSoldItem(r) {
  return { id: r.id, ts: Number(r.ts), ad: r.ad, fiyat: Number(r.fiyat), kategori: r.kategori || '', altKategori: r.alt_kategori || '', table: r.table_name };
}
function rowToAction(r) {
  return { id: r.id, description: r.description, time: r.time_display, snapshot: r.snapshot };
}
function rowToCari(r) {
  return {
    platform: !!r.platform, // online platform carisi mi (ayarların kendisi usePlatformLogolari ile okunur)
    id: r.id,
    tip: r.tip,
    ad: r.ad,
    telefon: r.telefon || '',
    adres: r.adres || '',
    not: r.kisa_not || '',
    aciklama: r.aciklama || '',
    iskonto: r.iskonto || 0,
    onOdeme: r.on_odeme || 0,
    ozetTarih: r.ozet_tarih || null,
    tahsilatMesajTarih: r.tahsilat_mesaj_tarih || null,
    odemeTarihi: r.odeme_tarihi || null,
    odemeTarihiBelirsiz: !!r.odeme_tarihi_belirsiz,
    olusturmaTs: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
  };
}
function rowToDuzeltme(r) {
  return {
    id: r.id, cariId: r.cari_id, cariAd: r.cari_ad || '', hareketId: r.hareket_id, tip: r.tip,
    hareketTs: Number(r.hareket_ts), ts: Number(r.ts), gunAnahtari: r.gun_anahtari,
    ciroEtkisi: Number(r.ciro_etkisi) || 0, onceki: r.onceki || null, sonraki: r.sonraki || null,
    notMetni: r.not_metni || '', raporSnapshot: r.rapor_snapshot || null, geriAlindi: !!r.geri_alindi,
  };
}
function rowToHareket(r) {
  return { id: r.id, cariId: r.cari_id, ts: Number(r.ts), urunler: r.urunler || [], toplam: Number(r.toplam), mutfakNotu: r.mutfak_notu || '', personelAd: r.personel_ad || null, yemekKarti: r.yemek_karti || null };
}
function rowToOdeme(r) {
  return { id: r.id, cariId: r.cari_id, ts: Number(r.ts), tutar: Number(r.tutar), tur: r.tur, kaynak: r.kaynak || 'hareket' };
}
function rowToFatura(r) {
  return {
    id: r.id,
    cariId: r.cari_id,
    tarih: r.tarih,
    faturaNo: r.fatura_no,
    tutar: Number(r.tutar),
    eklenmeTs: Number(r.eklenme_ts),
    donemBaslangic: r.donem_baslangic || null,
    donemBitis: r.donem_bitis || null,
    tahsilatTutar: Number(r.tahsilat_tutar || 0),
    odemeLog: Array.isArray(r.odeme_log) ? r.odeme_log : [],
    // Faturalandırınca silinen hareket/ödemelerin kopyası. Eski faturalarda null (kayıt yok).
    hareketlerSnapshot: Array.isArray(r.hareketler_snapshot) ? r.hareketler_snapshot : null,
    odemelerSnapshot: Array.isArray(r.odemeler_snapshot) ? r.odemeler_snapshot : null,
    // Platform ödeme bildirimi: { gelmedi: 'YYYY-MM-DD' } — "Gelmedi" dendiyse bildirim çözülene kadar durur
    kontrol: r.kontrol || null,
  };
}
function rowToGecmis(r) {
  return { id: r.id, cariId: r.cari_id, ts: Number(r.ts), toplamTutar: Number(r.toplam_tutar), aciklama: r.aciklama, sonTahsilatTutar: r.son_tahsilat_tutar != null ? Number(r.son_tahsilat_tutar) : null, odemelerDetay: Array.isArray(r.odemeler_detay) ? r.odemeler_detay : [], hareketlerDetay: Array.isArray(r.hareketler_detay) ? r.hareketler_detay : [] };
}

function rowToPaketTeslimat(r) {
  return {
    id: r.id, paketAdi: r.paket_adi, tip: r.tip,
    tutar: r.tutar === null || r.tutar === undefined ? null : Number(r.tutar),
    odemeYontemi: r.odeme_yontemi, notMetni: r.not_metni, fotoUrl: r.foto_url,
    paketciAdi: r.paketci_adi, durum: r.durum, onayNotu: r.onay_notu,
    odemeTarihi: r.odeme_tarihi || null, odemeTarihiBelirsiz: !!r.odeme_tarihi_belirsiz,
    ts: Number(r.ts), onayTs: r.onay_ts ? Number(r.onay_ts) : null,
  };
}
function rowToCariTeslimatBildirim(r) {
  return {
    id: r.id, cariId: r.cari_id, tip: r.tip, tutar: Number(r.tutar),
    odemeYontemi: r.odeme_yontemi, notMetni: r.not_metni, fotoUrl: r.foto_url,
    paketciAdi: r.paketci_adi, durum: r.durum, onayNotu: r.onay_notu,
    ts: Number(r.ts), onayTs: r.onay_ts ? Number(r.onay_ts) : null,
  };
}
function rowToBosvar(r) {
  return {
    id: r.id, paketAdi: r.paket_adi, paketciAdi: r.paketci_adi,
    durum: r.durum, onayNotu: r.onay_notu,
    ts: Number(r.ts), onayTs: r.onay_ts ? Number(r.onay_ts) : null,
  };
}
// Salon/Alt Salon/Hızlı Satış'tan ödeme SONRASI açılan bağımsız "boş var" kayıtları —
// table_state/paket'ten kopuk, kendi ömrü var (satış/paket kapansa bile silinmez).
function rowToBosvarKaydi(r) {
  return {
    id: r.id, adresNot: r.adres_not, durum: r.durum, paketciNotu: r.paketci_notu,
    ts: Number(r.ts), updatedTs: r.updated_ts ? Number(r.updated_ts) : null,
  };
}

// Tüm sayfaların (DirectSale, Tables, Reports...) paylaştığı tek veri kaynağı.
// App.jsx içinde BİR KEZ çağrılır, sonuçlar prop olarak sayfalara aktarılır.
//
// VERİ MİMARİSİ:
//  - Ürün / kategori / alt kategori / favoriler: nadiren değişir, Google Sheets ile
//    senkronize olur, tarayıcıda (localStorage) tutulur — bu kısım değişmedi.
//  - Masalar / paketler / siparişler / satış geçmişi / cari: saniyeler içinde değişir,
//    birden fazla cihaz aynı anda kullanacağı için Supabase'de tutulur ve gerçek
//    zamanlı (realtime) abonelikle her cihaza anında yansır.
export default function useHipposData(scope = 'full') {
  // ================== ÜRÜN / KATEGORİ / ALT KATEGORİ (Supabase — tüm cihazlarda ortak) ==================
  // Bunlar artık "ortak işletme verisi" — Supabase tek kaynak, gerçek zamanlı paylaşılıyor.
  // Google Sheets sadece arşiv/toplu düzenleme amaçlı — buradan asla CANLI okuma yapılmıyor.
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  // Favoriler kişisel bir tercih olduğu için tarayıcıda (localStorage) kalmaya devam ediyor.
  const [favorites, setFavorites] = useState(() => loadLS('hippos_favorites', [104, 101, 105]));
  useEffect(() => localStorage.setItem('hippos_favorites', JSON.stringify(favorites)), [favorites]);

  function toggleFavorite(id) {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]));
  }

  // Bir ürünü aç/kapa — "Az X" varyantı varsa onu da aynı duruma çeker (bağımsız açık olamaz).
  function toggleProductStatus(id) {
    setProducts((prev) => {
      const target = prev.find((p) => p.id === id);
      if (!target) return prev;
      const nextDurum = target.durum === 'PASIF' ? 'AKTIF' : 'PASIF';
      const variant = prev.find((p) => p.parentId === id);
      const idsToUpdate = variant ? [id, variant.id] : [id];
      supabase.from('products').update({ durum: nextDurum }).in('id', idsToUpdate).then(({ error }) => {
        if (error) console.error('ürün durumu güncellenemedi:', error.message);
      });
      broadcastMenuChanged();
      return prev.map((p) => (idsToUpdate.includes(p.id) ? { ...p, durum: nextDurum } : p));
    });
  }

  // Kategori bazlı toplu aç/kapa — "Sabit Ürün" işaretli ürünler pasife alınırken atlanır.
  function bulkSetCategoryStatus(kategori, durum) {
    setProducts((prev) => {
      const affectedIds = [];
      const next = prev.map((p) => {
        if (p.kategori !== kategori) return p;
        if (durum === 'PASIF' && p.sabit) return p;
        if (p.isAzVariant) {
          const parent = prev.find((q) => q.id === p.parentId);
          if (parent && parent.sabit && durum === 'PASIF') return p;
        }
        affectedIds.push(p.id);
        return { ...p, durum };
      });
      if (affectedIds.length > 0) {
        supabase.from('products').update({ durum }).in('id', affectedIds).then(({ error }) => {
          if (error) console.error('toplu durum güncellenemedi:', error.message);
        });
        broadcastMenuChanged();
      }
      return next;
    });
  }

  // ---- Mutfak Paneli: günlük "bugün hangi yemekler/zeytinyağlılar açık" bildirimi ----
  // Sadece Yemekler + Zeytinyağlılar kategorilerindeki DEĞİŞKEN (sabit olmayan) ürünleri
  // etkiler. Seçilenler AKTİF, o kategorilerdeki seçilmeyen diğer her şey PASİF olur.
  // Sabit ürünlere ASLA dokunulmaz.
  function applyMutfakMenusu(selectedIds, relevantProductIds) {
    const selectedSet = new Set(selectedIds);
    const toActivate = [];
    const toDeactivate = [];
    setProducts((prev) => {
      const next = prev.map((p) => {
        if (!relevantProductIds.includes(p.id) || p.sabit) return p;
        const shouldBeActive = selectedSet.has(p.id);
        const nextDurum = shouldBeActive ? 'AKTIF' : 'PASIF';
        if (nextDurum === p.durum) return p;
        if (shouldBeActive) toActivate.push(p.id);
        else toDeactivate.push(p.id);
        return { ...p, durum: nextDurum };
      });
      return next;
    });
    if (toActivate.length > 0) {
      supabase.from('products').update({ durum: 'AKTIF' }).in('id', toActivate).then(({ error }) => {
        if (error) console.error('mutfak menüsü (aktif) güncellenemedi:', error.message);
      });
    }
    if (toDeactivate.length > 0) {
      supabase.from('products').update({ durum: 'PASIF' }).in('id', toDeactivate).then(({ error }) => {
        if (error) console.error('mutfak menüsü (pasif) güncellenemedi:', error.message);
      });
    }
    if (toActivate.length > 0 || toDeactivate.length > 0) broadcastMenuChanged();
  }

  function addCategory(name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    setCategories((prev) => {
      if (prev.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) return prev;
      const maxOrder = prev.reduce((m, c) => Math.max(m, c.menuSirasi), 0);
      const menuSirasi = Math.min(100, maxOrder + 10) || 10;
      supabase.from('categories').insert({ name: trimmed, menu_sirasi: menuSirasi, sabit: false }).then(({ error }) => {
        if (error) console.error('kategori eklenemedi:', error.message);
      });
      broadcastMenuChanged();
      return [...prev, { name: trimmed, menuSirasi, sabit: false }];
    });
  }

  function updateCategoryMeta(name, patch) {
    setCategories((prev) => prev.map((c) => (c.name === name ? { ...c, ...patch } : c)));
    const dbPatch = {};
    if (patch.menuSirasi !== undefined) dbPatch.menu_sirasi = patch.menuSirasi;
    if (patch.sabit !== undefined) dbPatch.sabit = patch.sabit;
    if (patch.butonRengi !== undefined) dbPatch.buton_rengi = patch.butonRengi;
    if (patch.butonYaziRengi !== undefined) dbPatch.buton_yazi_rengi = patch.butonYaziRengi;
    if (patch.italik !== undefined) dbPatch.italik = patch.italik;
    if (patch.ikon !== undefined) dbPatch.ikon = patch.ikon;
    if (patch.ikonBoyutu !== undefined) dbPatch.ikon_boyutu = patch.ikonBoyutu;
    if (Object.keys(dbPatch).length === 0) return;
    supabase.from('categories').update(dbPatch).eq('name', name).then(({ error }) => {
      if (error) console.error('kategori güncellenemedi:', error.message);
    });
    broadcastMenuChanged();
  }

  // "Sheet'ten Çek" gibi birçok kategoriyi aynı anda etkileyen işlemler için — tek istek.
  function bulkUpdateCategories(patches) {
    if (!patches || patches.length === 0) return;
    setCategories((prev) => {
      const map = new Map(patches.map((p) => [p.name, p.patch]));
      return prev.map((c) => (map.has(c.name) ? { ...c, ...map.get(c.name) } : c));
    });
    const rows = patches.map(({ name, patch }) => {
      const row = { name };
      if (patch.menuSirasi !== undefined) row.menu_sirasi = patch.menuSirasi;
      if (patch.sabit !== undefined) row.sabit = patch.sabit;
      return row;
    });
    supabase.from('categories').upsert(rows, { onConflict: 'name' }).then(({ error }) => {
      if (error) console.error('toplu kategori güncellenemedi:', error.message);
    });
    broadcastMenuChanged();
  }

  function addSubcategory(kategori, name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSubcategories((prev) => {
      if (prev.some((s) => s.kategori === kategori && s.name.toLowerCase() === trimmed.toLowerCase())) return prev;
      const siblings = prev.filter((s) => s.kategori === kategori);
      const maxOrder = siblings.reduce((m, s) => Math.max(m, s.menuSirasi), 0);
      const menuSirasi = Math.min(100, maxOrder + 10) || 10;
      supabase.from('subcategories').insert({ kategori, name: trimmed, menu_sirasi: menuSirasi }).then(({ error }) => {
        if (error) console.error('alt kategori eklenemedi:', error.message);
      });
      broadcastMenuChanged();
      return [...prev, { kategori, name: trimmed, menuSirasi }];
    });
  }

  function updateSubcategoryMeta(kategori, name, patch) {
    setSubcategories((prev) => prev.map((s) => (s.kategori === kategori && s.name === name ? { ...s, ...patch } : s)));
    if (patch.menuSirasi === undefined) return;
    supabase
      .from('subcategories')
      .update({ menu_sirasi: patch.menuSirasi })
      .eq('kategori', kategori)
      .eq('name', name)
      .then(({ error }) => { if (error) console.error('alt kategori güncellenemedi:', error.message); });
    broadcastMenuChanged();
  }

  // "Sheet'ten Çek" gibi birçok alt kategoriyi aynı anda etkileyen işlemler için — tek istek.
  function bulkUpdateSubcategories(patches) {
    if (!patches || patches.length === 0) return;
    setSubcategories((prev) => {
      const map = new Map(patches.map((p) => [`${p.kategori}|${p.name}`, p.patch]));
      return prev.map((s) => {
        const patch = map.get(`${s.kategori}|${s.name}`);
        return patch ? { ...s, ...patch } : s;
      });
    });
    const rows = patches
      .filter(({ patch }) => patch.menuSirasi !== undefined)
      .map(({ kategori, name, patch }) => ({ kategori, name, menu_sirasi: patch.menuSirasi }));
    if (rows.length === 0) return;
    supabase.from('subcategories').upsert(rows, { onConflict: 'kategori,name' }).then(({ error }) => {
      if (error) console.error('toplu alt kategori güncellenemedi:', error.message);
    });
    broadcastMenuChanged();
  }

  function addProduct(product) {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const row = {
      id,
      kategori: product.kategori,
      altKategori: product.altKategori || '',
      ad: product.ad,
      fiyat: product.fiyat || 0,
      durum: 'AKTIF',
      menuSirasi: product.menuSirasi ?? 50,
      sabit: false,
      azPorsiyon: false,
      azFiyat: null,
      parentId: null,
      isAzVariant: false,
    };
    setProducts((prev) => [...prev, row]);
    supabase
      .from('products')
      .insert({
        id, kategori: row.kategori, alt_kategori: row.altKategori, ad: row.ad, fiyat: row.fiyat,
        durum: row.durum, menu_sirasi: row.menuSirasi, sabit: false, az_porsiyon: false, az_fiyat: null,
        parent_id: null, is_az_variant: false,
      })
      .then(({ error }) => { if (error) console.error('ürün eklenemedi:', error.message); });
    broadcastMenuChanged();
    return id;
  }

  // Mutfağın eklediği yeni tatlı: fiyatı kasadaki "Tatlı"dan alır, KAPALI eklenir (menü gönderilince açılır),
  // Masalar'daki şeride haber kartı düşer. Tekrar denenirse aynı id kullanılır, ikinci kayıt oluşmaz.
  async function yeniTatliEkle({ id, ad, fotolar }) {
    const { data: genel, error: h1 } = await supabase.from('products').select('*').eq('kategori', 'YEMEKLER').eq('ad', 'Tatlı').limit(1).maybeSingle();
    if (h1 || !genel) throw new Error('Tatlı fiyatı okunamadı, tekrar dene');
    const { data: satir, error: h2 } = await supabase.from('products').upsert({
      id, kategori: genel.kategori, alt_kategori: genel.alt_kategori, ad, fiyat: genel.fiyat, durum: 'PASIF',
      menu_sirasi: genel.menu_sirasi, sabit: false, az_porsiyon: false, az_fiyat: null, parent_id: null, is_az_variant: false,
      gunun_menusu_kategori: 'tatli',
    }).select().single();
    if (h2) throw new Error('Tatlı eklenemedi, tekrar dene');
    const urun = rowToProduct(satir);
    setProducts((prev) => (prev.some((p) => p.id === urun.id) ? prev : [...prev, urun]));
    broadcastMenuChanged();
    const { error: h3 } = await supabase.from('tezgah_haber').upsert({ id: `urun-${id}`, tip: 'urun', kim: 'Mutfak', maddeler: [{ ad, urunId: id, fotolar }] });
    if (h3) throw new Error('Kasaya haber verilemedi, tekrar dene');
    return urun;
  }

  function updateProduct(id, patch) {
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    const dbPatch = {};
    if (patch.ad !== undefined) dbPatch.ad = patch.ad;
    if (patch.fiyat !== undefined) dbPatch.fiyat = patch.fiyat;
    if (patch.menuSirasi !== undefined) dbPatch.menu_sirasi = patch.menuSirasi;
    if (patch.sabit !== undefined) dbPatch.sabit = patch.sabit;
    if (patch.kategori !== undefined) dbPatch.kategori = patch.kategori;
    if (patch.altKategori !== undefined) dbPatch.alt_kategori = patch.altKategori;
    if (patch.gununMenusuKategori !== undefined) dbPatch.gunun_menusu_kategori = patch.gununMenusuKategori;
    if (patch.gununMenusuSira !== undefined) dbPatch.gunun_menusu_sira = patch.gununMenusuSira;
    if (patch.bicakGerekli !== undefined) dbPatch.bicak_gerekli = patch.bicakGerekli;
    if (patch.ekmekGerekli !== undefined) dbPatch.ekmek_gerekli = patch.ekmekGerekli;
    if (patch.satisAdi !== undefined) dbPatch.satis_adi = patch.satisAdi;
    if (patch.butonRengi !== undefined) dbPatch.buton_rengi = patch.butonRengi;
    if (patch.butonYaziRengi !== undefined) dbPatch.buton_yazi_rengi = patch.butonYaziRengi;
    if (patch.italik !== undefined) dbPatch.italik = patch.italik;
    if (patch.ikon !== undefined) dbPatch.ikon = patch.ikon;
    if (patch.tabletYeri !== undefined) dbPatch.tablet_yeri = patch.tabletYeri;
    if (Object.keys(dbPatch).length === 0) return;
    supabase.from('products').update(dbPatch).eq('id', id).then(({ error }) => {
      if (error) console.error('ürün güncellenemedi:', error.message);
    });
    broadcastMenuChanged();
  }

  // Çok sayıda ürünü TEK seferde günceller (örn. "Sheet'ten Çek" — 200 ürün değiştiyse eskiden
  // 200 ayrı .update() isteği atılıyordu, bu da 200 ayrı ağ isteği demekti; artık tek bir
  // .upsert() isteğiyle gidiyor. NOT: Postgres Realtime satır bazlı çalıştığı için mesaj sayısı
  // yine değişen satır sayısı kadar olur (bu kaçınılmaz) — buradaki asıl kazanç istek/hız
  // tarafında, yüzlerce ayrı ağ isteğinin oluşturduğu yavaşlık ve hata riskini ortadan kaldırmak.
  function bulkUpdateProducts(patches) {
    if (!patches || patches.length === 0) return;
    setProducts((prev) => {
      const map = new Map(patches.map((p) => [p.id, p.patch]));
      return prev.map((p) => (map.has(p.id) ? { ...p, ...map.get(p.id) } : p));
    });
    const rows = patches.map(({ id, patch }) => {
      const row = { id };
      if (patch.ad !== undefined) row.ad = patch.ad;
      if (patch.fiyat !== undefined) row.fiyat = patch.fiyat;
      if (patch.durum !== undefined) row.durum = patch.durum;
      if (patch.menuSirasi !== undefined) row.menu_sirasi = patch.menuSirasi;
      if (patch.sabit !== undefined) row.sabit = patch.sabit;
      if (patch.kategori !== undefined) row.kategori = patch.kategori;
      if (patch.altKategori !== undefined) row.alt_kategori = patch.altKategori;
      if (patch.gununMenusuKategori !== undefined) row.gunun_menusu_kategori = patch.gununMenusuKategori;
      if (patch.gununMenusuSira !== undefined) row.gunun_menusu_sira = patch.gununMenusuSira;
      if (patch.bicakGerekli !== undefined) row.bicak_gerekli = patch.bicakGerekli;
      if (patch.ekmekGerekli !== undefined) row.ekmek_gerekli = patch.ekmekGerekli;
      return row;
    });
    supabase.from('products').upsert(rows, { onConflict: 'id' }).then(({ error }) => {
      if (error) console.error('toplu ürün güncellenemedi:', error.message);
    });
    broadcastMenuChanged();
  }

  function deleteProduct(id) {
    setProducts((prev) => prev.filter((p) => p.id !== id && p.parentId !== id));
    supabase.from('products').delete().or(`id.eq.${id},parent_id.eq.${id}`).then(({ error }) => {
      if (error) console.error('ürün silinemedi:', error.message);
    });
    broadcastMenuChanged();
  }

  function setAzPorsiyon(id, enabled, azFiyat) {
    setProducts((prev) => {
      const parent = prev.find((p) => p.id === id);
      if (!parent) return prev;
      if (enabled) {
        const already = prev.find((p) => p.parentId === id);
        if (already) {
          supabase.from('products').update({ az_porsiyon: true, az_fiyat: azFiyat }).eq('id', id).then(({ error }) => {
            if (error) console.error(error.message);
          });
          supabase.from('products').update({ ad: `Az ${parent.ad}`, fiyat: azFiyat }).eq('id', already.id).then(({ error }) => {
            if (error) console.error(error.message);
          });
          return prev.map((p) =>
            p.id === id ? { ...p, azPorsiyon: true, azFiyat }
            : p.id === already.id ? { ...p, ad: `Az ${parent.ad}`, fiyat: azFiyat }
            : p
          );
        }
        const azId = Date.now() + Math.floor(Math.random() * 1000);
        const azProduct = {
          id: azId,
          kategori: parent.kategori,
          altKategori: parent.altKategori,
          ad: `Az ${parent.ad}`,
          fiyat: azFiyat || 0,
          durum: parent.durum,
          menuSirasi: parent.menuSirasi,
          sabit: false,
          azPorsiyon: false,
          azFiyat: null,
          parentId: id,
          isAzVariant: true,
        };
        supabase.from('products').update({ az_porsiyon: true, az_fiyat: azFiyat }).eq('id', id).then(({ error }) => {
          if (error) console.error(error.message);
        });
        supabase
          .from('products')
          .insert({
            id: azId, kategori: azProduct.kategori, alt_kategori: azProduct.altKategori, ad: azProduct.ad,
            fiyat: azProduct.fiyat, durum: azProduct.durum, menu_sirasi: azProduct.menuSirasi, sabit: false,
            az_porsiyon: false, az_fiyat: null, parent_id: id, is_az_variant: true,
          })
          .then(({ error }) => { if (error) console.error(error.message); });
        return [...prev.map((p) => (p.id === id ? { ...p, azPorsiyon: true, azFiyat } : p)), azProduct];
      }
      supabase.from('products').update({ az_porsiyon: false, az_fiyat: null }).eq('id', id).then(({ error }) => {
        if (error) console.error(error.message);
      });
      supabase.from('products').delete().eq('parent_id', id).then(({ error }) => {
        if (error) console.error(error.message);
      });
      return prev
        .filter((p) => p.parentId !== id)
        .map((p) => (p.id === id ? { ...p, azPorsiyon: false, azFiyat: null } : p));
    });
    broadcastMenuChanged();
  }

  // ================== CANLI VERİ (Supabase + gerçek zamanlı) ==================
  const [orders, setOrders] = useState(() => emptyTableMap(FIXED_TABLES, []));
  const [tableNotes, setTableNotes] = useState(() => emptyTableMap(FIXED_TABLES, ''));
  const [tableDiscounts, setTableDiscounts] = useState(() => emptyTableMap(FIXED_TABLES, () => ({ type: null, value: 0 })));
  const [tableOpenedAt, setTableOpenedAt] = useState({});
  const [tableBosvars, setTableBosvars] = useState({});
  const [packages, setPackages] = useState([]);
  const [packageMeta, setPackageMeta] = useState({ date: todayStr(), next: 1 });
  const [salesHistory, setSalesHistory] = useState([]);
  const [soldItems, setSoldItems] = useState([]);
  const [actionHistory, setActionHistory] = useState([]);
  const [cariler, setCariler] = useState([]);
  const [cariHareketler, setCariHareketler] = useState([]);
  const [cariDuzeltmeler, setCariDuzeltmeler] = useState([]);
  const [cariOdemeler, setCariOdemeler] = useState([]);
  const [cariFaturalar, setCariFaturalar] = useState([]);
  const [cariGecmis, setCariGecmis] = useState([]);
  // İlk Supabase yüklemesi bitince true olur — sayfalar, gerçek veri gelmeden eski/boş
  // durumu "kesin doğru" sanıp yerel taslak oluşturmasın diye bunu bekleyebilir.
  const [dataLoaded, setDataLoaded] = useState(false);
  const dataLoadedRef = useRef(false);
  dataLoadedRef.current = dataLoaded;
  // Paketçi mobil panelinden gelen bildirimler — bunlar SATIŞ VERİSİ DEĞİL, ayrı bir
  // "bildirim/onay" katmanı. Yönetici onaylamadan hiçbir satış/cari kaydını etkilemez.
  const [paketTeslimatlari, setPaketTeslimatlari] = useState([]);
  const [cariTeslimatBildirimleri, setCariTeslimatBildirimleri] = useState([]);
  const [bosvarBildirimleri, setBosvarBildirimleri] = useState([]);
  const [bosvarKayitlari, setBosvarKayitlari] = useState([]);
  const [mutfakHazirNotlar, setMutfakHazirNotlar] = useState([]);
  // Ekmek Stok — Google Sheets tek kaynak ("Ekmek Stok" sekmesi, api/ekmekstok.js).
  // Yönetim Paneli'nde elle eklenir (Ekmek Stok Ekleme), Masalar'daki Mutfağa Not >
  // Ekmek Gönderme'de mutfağa fiilen giden miktar kadar düşülür. Her hareket Sheets'e
  // ayrı bir satır olarak yazılır (tarih/saat/tür/değişim/kaynak), güncel stok bu
  // hareketlerin toplamından hesaplanır — Supabase'e hiç dokunmaz.
  const [ekmekStok, setEkmekStok] = useState({ buyukBeyaz: 0, kucukBeyaz: 0, domatesli: 0, kucukKepek: 0 });
  const [harcamaTaslagi, setHarcamaTaslagi] = useState({ anaKasa: [], gunlukKasa: [] });

  const allTables = useMemo(() => [...FIXED_TABLES, ...packages.map((p) => p.name)], [packages]);
  
  // ================== "Kim nerede" — aynı masaya iki cihazın aynı anda girmesini uyarmak için ==================
  const deviceIdRef = useRef(Math.random().toString(36).slice(2, 10));
  const presenceChannelRef = useRef(null);
  const [presenceMap, setPresenceMap] = useState({}); // { [tableName]: [deviceId, ...] }

  // ---- products/categories/subcategories artık Broadcast ile senkron ----
  const liveChannelRef = useRef(null);
  const fiyatPaketDurumRef = useRef(new Map());
  async function refetchMenuData() {
    const [pr, cat, sub] = await Promise.all([
      supabase.from('products').select('*'),
      supabase.from('categories').select('*'),
      supabase.from('subcategories').select('*'),
    ]);
    setProducts((pr.data || []).map(rowToProduct));
    setCategories((cat.data || []).map(rowToCategory));
    setSubcategories((sub.data || []).map(rowToSubcategory));
  }

  // ---- store_settings — global font/ikon boyutu (satış sayfası). Tek satır (id=1),
  // broadcastMenuChanged akışına dahil edilir ki değişiklik anında tüm cihazlara yansısın.
  const [storeSettings, setStoreSettings] = useState({ globalFontSize: 13, globalIconSize: 22 });
  async function refetchStoreSettings() {
    const { data } = await supabase.from('store_settings').select('*').eq('id', 1).maybeSingle();
    if (data) {
      setStoreSettings({
        globalFontSize: data.global_font_size ?? 13,
        globalIconSize: data.global_icon_size ?? 22,
      });
    }
  }
  function updateStoreSettings(patch) {
    setStoreSettings((prev) => ({ ...prev, ...patch }));
    const dbPatch = { id: 1, updated_at: new Date().toISOString() };
    if (patch.globalFontSize !== undefined) dbPatch.global_font_size = patch.globalFontSize;
    if (patch.globalIconSize !== undefined) dbPatch.global_icon_size = patch.globalIconSize;
    supabase.from('store_settings').upsert([dbPatch], { onConflict: 'id' }).then(({ error }) => {
      if (error) console.error('store_settings güncellenemedi:', error.message);
    });
    broadcastMenuChanged();
  }
  // Ürün/kategori/alt kategoriyi DEĞİŞTİREN her fonksiyon (tekil ya da toplu, fark etmez),
  // kendi Supabase yazmasından sonra bunu çağırır. TEK bir broadcast mesajı gönderir — 200
  // ürün de değişse 1 ürün de değişse, diğer cihazlara giden mesaj sayısı hep 1'dir.
  function broadcastMenuChanged() {
    liveChannelRef.current?.send({ type: 'broadcast', event: 'menu_changed', payload: {} });
  }

  // ---- Ekmek Stok — Google Sheets tek kaynak, Supabase kullanılmıyor.
  async function refetchEkmekStok() {
    try {
      const res = await fetch('/api/ekmekstok');
      const json = await res.json();
      if (json.stok) setEkmekStok(json.stok);
    } catch (err) {
      console.error('ekmek stoğu okunamadı:', err.message);
    }
  }
  async function ekmekStokHareketYaz(delta, kaynak) {
    const hareketler = Object.entries(delta)
      .filter(([, v]) => Number(v) !== 0)
      .map(([tur, v]) => ({ tur, degisim: Number(v), kaynak }));
    if (hareketler.length === 0) return { success: true };
    try {
      const res = await fetch('/api/ekmekstok', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hareketler }),
      });
      const json = await res.json();
      if (!res.ok) return { success: false, message: json.error || 'Kaydedilemedi' };
      if (json.stok) setEkmekStok(json.stok);
      return { success: true };
    } catch (err) {
      return { success: false, message: err.message };
    }
  }
  async function ekmekStokEkle(delta) {
    return ekmekStokHareketYaz(delta, 'Stok Ekleme');
  }
  async function ekmekStoktanDus(miktar) {
    return ekmekStokHareketYaz(
      {
        buyukBeyaz: -(Number(miktar.buyukBeyaz) || 0),
        kucukBeyaz: -(Number(miktar.kucukBeyaz) || 0),
        domatesli: -(Number(miktar.domatesli) || 0),
        kucukKepek: -(Number(miktar.kucukKepek) || 0),
      },
      'Mutfağa Gönderim'
    );
  }

  async function refetchHarcamaTaslagi() {
    const { data } = await supabase.from('gunluk_harcama_taslak').select('*').eq('id', 1).maybeSingle();
    if (data) {
      setHarcamaTaslagi({
        anaKasa: Array.isArray(data.ana_kasa) ? data.ana_kasa : [],
        gunlukKasa: Array.isArray(data.gunluk_kasa) ? data.gunluk_kasa : [],
      });
    }
  }
  async function saveHarcamaTaslagi(taslak) {
    setHarcamaTaslagi(taslak);
    const { error } = await supabase
      .from('gunluk_harcama_taslak')
      .upsert([{ id: 1, ana_kasa: taslak.anaKasa, gunluk_kasa: taslak.gunlukKasa, updated_at: new Date().toISOString() }], { onConflict: 'id' });
    if (error) console.error('Harcama taslağı kaydedilemedi:', error.message);
  }
  async function clearHarcamaTaslagi() {
    setHarcamaTaslagi({ anaKasa: [], gunlukKasa: [] });
    const { error } = await supabase
      .from('gunluk_harcama_taslak')
      .upsert([{ id: 1, ana_kasa: [], gunluk_kasa: [], updated_at: new Date().toISOString() }], { onConflict: 'id' });
    if (error) console.error('Harcama taslağı temizlenemedi:', error.message);
  }

  // Realtime kullanım sayacı 24 Eylül'de kaldırıldı: her cihaz, aldığı her canlı olayı
  // 10 saniyede bir realtime_usage_log tablosuna yazıyordu (37 bin satır, 28 MB) ve bu veriyi
  // hiçbir ekran okumuyordu. Ağustos'taki realtime krizinin teşhisi için kurulmuştu, işi bitti.

  useEffect(() => {
    // KOTA OPTİMİZASYONU: presence kanalı SADECE "başka cihazda açık mı" masa kilidini
    // gösteren satış/masalar sayfaları için gerekli — bunlar yalnızca 'full' scope'ta
    // render edilir. Paketçi (/paketci) ve mutfak (/mutfak) panelleri bu kilidi HİÇ
    // kullanmaz (isTableOccupiedElsewhere/announceViewingTable o sayfalarda çağrılmıyor),
    // ama eskiden yine de presence kanalına bağlanıp her masa navigasyonunda tüm cihazlara
    // gereksiz sync/join/leave mesajı ürettiriyorlardı. Artık full dışındaki scope'lar
    // presence'e HİÇ bağlanmıyor. announceViewingTable/clearViewingTable zaten null-güvenli
    // (?.track / ?.untrack), presenceChannelRef null kaldığında sessizce no-op olurlar.
    if (scope !== 'full') return;
    const channel = supabase.channel('hippos-presence', {
      config: { presence: { key: deviceIdRef.current } },
    });
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const map = {};
        Object.entries(state).forEach(([deviceId, metas]) => {
          const meta = metas[metas.length - 1];
          if (meta && meta.table) {
            (map[meta.table] = map[meta.table] || []).push(deviceId);
          }
        });
        setPresenceMap(map);
      })
      .on('presence', { event: 'join' }, ({ key }) => {
      })
      .on('presence', { event: 'leave' }, ({ key }) => {
      })
      .subscribe();
    presenceChannelRef.current = channel;
    return () => supabase.removeChannel(channel);
  }, []);

  // Bir cihaz bir masayı ekranda açtığında çağrılır — diğer cihazlar bunu anında görür.
  function announceViewingTable(table) {
    presenceChannelRef.current?.track({ table, ts: Date.now() });
  }

  // Cihaz Hızlı Satış ekranından tamamen ayrılınca (Masalar/Ayarlar'a geçince) çağrılır —
  // yoksa son bakılan masa "başka cihazda açık" görünmeye sonsuza kadar devam eder.
  function clearViewingTable() {
    presenceChannelRef.current?.untrack();
  }

  // Bir masada, KENDİMİZ DIŞINDA, o an ekranında duran başka bir cihaz var mı?
  function isTableOccupiedElsewhere(table) {
    const viewers = presenceMap[table] || [];
    return viewers.some((id) => id !== deviceIdRef.current);
  }

  // ---- İlk yükleme + gerçek zamanlı abonelikler ----
  const lastAppliedUpdatedAtRef = useRef({});
  // Tazeleme (loadAll) yarışı koruması: sorgu sunucudan okunurken bu kasada yazılan ya da canlı bildirimle
  // değişen masa/paketin üstüne sorgunun eski hali konmaz. masaYaziliyorRef: yanıtı beklenen yazma sayısı,
  // masaDokunmaRef: son yazma/bildirim zamanı, sonYerelYazmaRef: bu kasanın son yazması.
  const masaYaziliyorRef = useRef({});
  const masaDokunmaRef = useRef({});
  const sonYerelYazmaRef = useRef(0);
  // Kaçan canlı bildirim kontrolü: her masanın sunucudan en son alınan updated_at'i + ekranın güncel hali.
  const sunucuDamgaRef = useRef({});
  const ekranRef = useRef({ orders: {}, packages: [], bildirimler: [] });
  ekranRef.current = { orders, packages, bildirimler: [paketTeslimatlari, cariTeslimatBildirimleri, bosvarBildirimleri, bosvarKayitlari] };
  const tazeleRef = useRef(() => {});
  function masaYazmasiniIzle(table, istek) {
    const isaretle = () => { masaDokunmaRef.current[table] = Date.now(); sonYerelYazmaRef.current = Date.now(); };
    isaretle();
    masaYaziliyorRef.current[table] = (masaYaziliyorRef.current[table] || 0) + 1;
    const bitti = () => {
      isaretle();
      masaYaziliyorRef.current[table] = Math.max(0, (masaYaziliyorRef.current[table] || 1) - 1);
    };
    return istek.then((sonuc) => { bitti(); return sonuc; }, (e) => { bitti(); throw e; });
  }
  useEffect(() => {
    let cancelled = false;
    let yukleniyor = false;
    let tekrarGerek = false;
    let denemeZamanlayici = null;
    function yenidenDene(ms) {
      if (denemeZamanlayici) clearTimeout(denemeZamanlayici);
      denemeZamanlayici = setTimeout(() => { denemeZamanlayici = null; loadAll(); }, ms);
    }

    // ---- SUPABASE YOKKEN ÇALIŞMA ----
    // Supabase'e ulaşılamazsa (bugünkü 555 kesintisi gibi) ekran BOŞALTILMAZ:
    //  - uygulama zaten açıksa eldeki veri olduğu gibi kalır,
    //  - açılışta Supabase yoksa bilgisayarda saklanan son kopyadan açılır.
    // Kayıtlar bu arada services/baglanti.js kuyruğunda bekler; Supabase gelince önce onlar aktarılır,
    // sonra taze veri çekilir (aksi halde sunucudaki eski veri, aktarılmamış yerel kayıtların üzerine yazardı).
    async function loadAll() {
      if (yukleniyor) { tekrarGerek = true; return; }
      yukleniyor = true;
      try {
        await loadAllIc();
      } finally {
        yukleniyor = false;
        if (tekrarGerek && !cancelled) { tekrarGerek = false; loadAll(); }
      }
    }
    async function loadAllIc() {
      const okumaBaslangici = Date.now();
      const [ts, pk, pm, sh, si, ah, cr, ch, co, cf, cg, pr, cat, sub, pt, ctb, mhn, ss, bv, bvk, cdz] = await Promise.all([
        supabase.from('table_state').select('*'),
        supabase.from('packages').select('*'),
        supabase.from('package_meta').select('*').eq('id', 1).maybeSingle(),
        // İş günü başlangıcı (gece 02:00): gece yarısından sonra bugünün satışları eksik yüklenmesin
        supabase.from('sales_history').select('*').gte('ts', (() => { const t = new Date(Date.now() - 2 * 3600 * 1000); t.setHours(2, 0, 0, 0); return t.getTime(); })()),
        supabase.from('sold_items').select('*').gte('ts', (() => { const t = new Date(Date.now() - 2 * 3600 * 1000); t.setHours(2, 0, 0, 0); return t.getTime(); })()),
        supabase.from('action_history').select('*').order('created_at', { ascending: false }).limit(5),
        supabase.from('cariler').select('*'),
        supabase.from('cari_hareketler').select('*'),
        supabase.from('cari_odemeler').select('*'),
        supabase.from('cari_faturalar').select('*'),
        supabase.from('cari_gecmis').select('*'),
        supabase.from('products').select('*'),
        supabase.from('categories').select('*'),
        supabase.from('subcategories').select('*'),
        supabase.from('paket_teslimatlari').select('*'),
        supabase.from('cari_teslimat_bildirimleri').select('*'),
        supabase.from('mutfak_hazir_notlar').select('*').order('created_at', { ascending: true }),
        supabase.from('store_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('bosvar_bildirimleri').select('*'),
        supabase.from('bosvar_kayitlari').select('*'),
        supabase.from('cari_duzeltmeler').select('*'),
      ]);
      if (cancelled) return;

      const hataVar = [ts, pk, pm, sh, si, ah, cr, ch, co, cf, cg, pr, cat, sub, pt, ctb, mhn, ss, bv, bvk, cdz].some((r) => r && r.error);
      if (!hataVar && (await bekleyenSayisi()) > 0) {
        // Supabase geri geldi ama gönderilmeyi bekleyen yerel kayıtlar var: önce onları aktar.
        // Boşalınca aktarimBitinceAbone tekrar loadAll çağırır (taze veri için).
        const bosaldi = await kuyruguAktar();
        if (cancelled) return;
        if (!bosaldi) yenidenDene(10000);
        return;
      }
      if (hataVar) {
        console.warn('Supabase\'e ulaşılamadı — ekran korunuyor, yeniden denenecek.');
        if (!dataLoadedRef.current) {
          const kopya = await anlikOku(`durum-${scope}`);
          if (cancelled) return;
          if (kopya) yerelKopyayiUygula(kopya);
        }
        yenidenDene(10000);
        return;
      }

      setProducts((pr.data || []).map(rowToProduct));
      setCategories((cat.data || []).map(rowToCategory));
      setSubcategories((sub.data || []).map(rowToSubcategory));
      if (ss.data) {
        setStoreSettings({
          globalFontSize: ss.data.global_font_size ?? 13,
          globalIconSize: ss.data.global_icon_size ?? 22,
        });
      }
      setCariDuzeltmeler((cdz.data || []).map(rowToDuzeltme).sort((a, b) => b.ts - a.ts));
      setPaketTeslimatlari((pt.data || []).map(rowToPaketTeslimat).sort((a, b) => b.ts - a.ts));
      setCariTeslimatBildirimleri((ctb.data || []).map(rowToCariTeslimatBildirim).sort((a, b) => b.ts - a.ts));
      setBosvarBildirimleri((bv.data || []).map(rowToBosvar).sort((a, b) => b.ts - a.ts));
      setBosvarKayitlari((bvk.data || []).map(rowToBosvarKaydi).sort((a, b) => b.ts - a.ts));
      setMutfakHazirNotlar((mhn.data || []).map((r) => ({ id: r.id, metin: r.metin })));
      refetchEkmekStok(); // Sheets'ten — Supabase'in loadAll'ından bağımsız.
      refetchHarcamaTaslagi(); // Supabase'ten — kendi bağımsız fetch'i.

      const o = emptyTableMap(FIXED_TABLES, []);
      const n = emptyTableMap(FIXED_TABLES, '');
      const d = emptyTableMap(FIXED_TABLES, () => ({ type: null, value: 0 }));
      const oa = {};
      (ts.data || []).forEach((row) => {
        o[row.table_name] = row.items || [];
        n[row.table_name] = row.note || '';
        d[row.table_name] = { type: row.discount_type, value: row.discount_value || 0 };
        if (row.opened_at) oa[row.table_name] = new Date(row.opened_at).getTime();
        if (row.bosvar) bv[row.table_name] = true;
      });
      // Okuma sürerken değişen masa/paketlerde ekrandaki (daha yeni) hal kalır, diğerleri sunucudan gelir.
      const korunan = new Set([
        ...Object.keys(masaDokunmaRef.current).filter((t) => masaDokunmaRef.current[t] >= okumaBaslangici),
        ...Object.keys(masaYaziliyorRef.current).filter((t) => masaYaziliyorRef.current[t] > 0),
      ]);
      const yeniDamgalar = {};
      (ts.data || []).forEach((row) => { if (!korunan.has(row.table_name)) yeniDamgalar[row.table_name] = satirDamgasi(row); });
      korunan.forEach((t) => { if (t in sunucuDamgaRef.current) yeniDamgalar[t] = sunucuDamgaRef.current[t]; });
      sunucuDamgaRef.current = yeniDamgalar;
      const koru = (yeni) => (prev) => {
        if (korunan.size === 0) return yeni;
        const sonuc = { ...yeni };
        korunan.forEach((t) => { if (t in prev) sonuc[t] = prev[t]; else delete sonuc[t]; });
        return sonuc;
      };
      // Sunucudan gelen not/indirim "zaten kayıtlı" sayılır, geri yazılmaz.
      noteDiscountLastSentRef.current = {
        tableNotes: { ...koru(n)(noteDiscountLastSentRef.current.tableNotes) },
        tableDiscounts: { ...koru(d)(noteDiscountLastSentRef.current.tableDiscounts) },
      };
      setOrders(koru(o));
      setTableNotes(koru(n));
      setTableDiscounts(koru(d));
      setTableOpenedAt(koru(oa));
      setTableBosvars(bv);
      const sunucuPaketleri = (pk.data || []).map((r) => ({ name: r.name, num: r.num }));
      setPackages((prev) => (korunan.size === 0 ? sunucuPaketleri : [
        ...sunucuPaketleri.filter((p) => !korunan.has(p.name)),
        ...prev.filter((p) => korunan.has(p.name)),
      ]));
      // Bu kasanın yazmasıyla çakışan okuma: kısa süre sonra bir kez daha okunup son hal kesinleşir.
      if (korunan.size > 0 && sonYerelYazmaRef.current >= okumaBaslangici - 2000) yenidenDene(2000);
      if (pm.data) setPackageMeta({ date: pm.data.meta_date, next: pm.data.next_num });
      setSalesHistory((sh.data || []).map(rowToSale).sort((a, b) => b.ts - a.ts));
      setSoldItems((si.data || []).map(rowToSoldItem));
      setActionHistory((ah.data || []).map(rowToAction));
      setCariler((cr.data || []).map(rowToCari));
      setCariHareketler((ch.data || []).map(rowToHareket));
      // Eski günlerin fatura tahsilat kayıtları (kaynak='fatura') sadece o günün günsonu için gerekli, sonrasında temizlenir
      const bugunBaslangicTs = (() => { const t = new Date(); t.setHours(0, 0, 0, 0); return t.getTime() - 90 * 24 * 60 * 60 * 1000; })(); // fatura tahsilat kayıtları 3 ay saklanır, bundan eskileri silinir
      const tumOdemeler = (co.data || []).map(rowToOdeme);
      const eskiFaturaOdemeSayisi = tumOdemeler.filter((o) => o.kaynak === 'fatura' && o.ts < bugunBaslangicTs).length;
      setCariOdemeler(tumOdemeler.filter((o) => !(o.kaynak === 'fatura' && o.ts < bugunBaslangicTs)));
      if (eskiFaturaOdemeSayisi > 0) {
        supabase.from('cari_odemeler').delete().eq('kaynak', 'fatura').lt('ts', bugunBaslangicTs)
          .then(({ error }) => { if (error) console.error('eski fatura tahsilatları temizlenemedi:', error.message); });
      }
      setCariFaturalar((cf.data || []).map(rowToFatura));
      setCariGecmis((cg.data || []).map(rowToGecmis));
      setDataLoaded(true);
    }

    // Bilgisayarda saklanan son kopyayı ekrana koyar (açılışta Supabase yoksa).
    function yerelKopyayiUygula(k) {
      const isGunuBasi = (() => { const t = new Date(Date.now() - 2 * 3600 * 1000); t.setHours(2, 0, 0, 0); return t.getTime(); })();
      setProducts(k.products || []);
      setCategories(k.categories || []);
      setSubcategories(k.subcategories || []);
      if (k.storeSettings) setStoreSettings(k.storeSettings);
      setOrders({ ...emptyTableMap(FIXED_TABLES, []), ...(k.orders || {}) });
      setTableNotes({ ...emptyTableMap(FIXED_TABLES, ''), ...(k.tableNotes || {}) });
      setTableDiscounts({ ...emptyTableMap(FIXED_TABLES, () => ({ type: null, value: 0 })), ...(k.tableDiscounts || {}) });
      setTableOpenedAt(k.tableOpenedAt || {});
      setTableBosvars(k.tableBosvars || {});
      setPackages(k.packages || []);
      if (k.packageMeta) setPackageMeta(k.packageMeta);
      const satislar = (k.salesHistory || []).filter((s) => s.ts >= isGunuBasi);
      satislar.forEach((s) => syncedSaleIdsRef.add(s.id)); // bunlar zaten Supabase'te — tekrar yazılmasın
      setSalesHistory(satislar);
      setSoldItems((k.soldItems || []).filter((s) => (s.ts || 0) >= isGunuBasi));
      setActionHistory(k.actionHistory || []);
      setCariler(k.cariler || []);
      setCariHareketler(k.cariHareketler || []);
      setCariOdemeler(k.cariOdemeler || []);
      setCariFaturalar(k.cariFaturalar || []);
      setCariGecmis(k.cariGecmis || []);
      setCariDuzeltmeler(k.cariDuzeltmeler || []);
      setPaketTeslimatlari(k.paketTeslimatlari || []);
      setCariTeslimatBildirimleri(k.cariTeslimatBildirimleri || []);
      setBosvarBildirimleri(k.bosvarBildirimleri || []);
      setBosvarKayitlari(k.bosvarKayitlari || []);
      setMutfakHazirNotlar(k.mutfakHazirNotlar || []);
      setDataLoaded(true);
    }

    loadAll();
    // Kuyruktaki kayıtlar Supabase'e aktarılınca taze veriyi çek (kesinti sırasında diğer kasada olanlar da gelsin).
    const aktarimAboneligi = aktarimBitinceAbone(() => loadAll());

    // ---- MOBİL UYANMA TELAFİSİ ----
    // Telefon kilitlenince / tarayıcı arka plana atılınca işletim sistemi WebSocket'i kesiyor.
    // Supabase geri gelince yeniden bağlanıyor AMA postgres_changes mesajlarının tekrar oynatma
    // (replay) özelliği YOK — bağlantı kopukken olan değişiklikler kalıcı olarak kayboluyor ve
    // ekran, elle yenilenene kadar eski veriyi göstermeye devam ediyor. Paketçinin telefonunda
    // "yenilemeden siparişler düşmüyor" şikâyetinin sebebi tam olarak buydu.
    // Çözüm: sayfa tekrar görünür olduğunda / internet geri geldiğinde bir kez loadAll() çalıştır.
    // Bu bir REALTIME MESAJI DEĞİL, normal bir sorgu — aylık realtime kotasından hiçbir şey yemez.
    let lastSyncTs = Date.now();
    function resyncIfStale() {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      // Üst üste tetiklenmeyi önle (visibilitychange + focus + online aynı anda gelebilir).
      if (Date.now() - lastSyncTs < 3000) return;
      lastSyncTs = Date.now();
      loadAll();
    }
    document.addEventListener('visibilitychange', resyncIfStale);
    window.addEventListener('focus', resyncIfStale);
    window.addEventListener('online', resyncIfStale);
    tazeleRef.current = () => { lastSyncTs = Date.now(); loadAll(); };

    // ---- KAÇAN BİLDİRİM KONTROLÜ (28 Aralık: diğer kasada kapatılan Paket 2 bu kasada açık kaldı) ----
    // Kasa ekranı hep açık ve önde durduğu için yukarıdaki "geri dönünce tazele" hiç çalışmıyor.
    // 1) Canlı bağlantı kopup yeniden kurulunca ekran tazelenir (aşağıdaki subscribe).
    // 2) Dakikada bir masa/paketlerin adı ve değişme saati ile bildirimlerin durumu sorulur (birkaç KB, realtime kotası yemez).
    //    Ekranla farklıysa 4 sn sonra bir daha bakılır (bildirim yoldaysa gelsin); hâlâ farklıysa tazelenir.
    let sonBildirimImza = null; // tazelemeye rağmen fark kapanmıyorsa aynı fark için her dakika tazelenmesin
    async function ekranEski() {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return false;
      if (!dataLoadedRef.current || yukleniyor || baglantiDurumu().sunucuYok) return false;
      if (Object.values(masaYaziliyorRef.current).some((n) => n > 0)) return false;
      if ((await bekleyenSayisi()) > 0) return false;
      const okumaBasi = Date.now();
      const [ts, pk, pm, ...bl] = await Promise.all([
        supabase.from('table_state').select('table_name, updated_at'),
        supabase.from('packages').select('name'),
        supabase.from('package_meta').select('id').eq('id', 1).maybeSingle(),
        supabase.from('paket_teslimatlari').select('id, durum'),
        supabase.from('cari_teslimat_bildirimleri').select('id, durum'),
        supabase.from('bosvar_bildirimleri').select('id, durum'),
        supabase.from('bosvar_kayitlari').select('id, durum'),
      ]);
      // package_meta hiç boş olmaz: boşsa okuma yetkisi yoktur, boş listeye güvenilmez.
      if (cancelled || ts.error || pk.error || pm.error || !pm.data) return false;
      // Okuma sürerken bu kasada bir şey değiştiyse karşılaştırma yanıltır; sonraki turda bakılır.
      if (Object.values(masaDokunmaRef.current).some((t) => t >= okumaBasi)) return false;
      if (!bl.some((r) => r.error)) {
        const imza = bildirimImzasi(bl.map((r) => r.data));
        if (imza === bildirimImzasi(ekranRef.current.bildirimler)) sonBildirimImza = null;
        else if (imza !== sonBildirimImza) return { bildirim: imza };
      }
      return ekranEskiMi({
        satirlar: ts.data || [],
        paketler: (pk.data || []).map((r) => r.name),
        damgalar: sunucuDamgaRef.current,
        ekranPaketleri: ekranRef.current.packages.map((r) => r.name),
        ekranSiparisleri: ekranRef.current.orders,
      });
    }
    let kontrolSuruyor = false;
    async function kacanKontrol() {
      if (kontrolSuruyor) return;
      kontrolSuruyor = true;
      try {
        if (!(await ekranEski())) return;
        await new Promise((coz) => { setTimeout(coz, 4000); });
        const eski = await ekranEski();
        if (cancelled || !eski) return;
        if (eski.bildirim) sonBildirimImza = eski.bildirim;
        console.warn('Canlı bildirim kaçmış — ekran tazeleniyor.');
        tazeleRef.current();
      } catch { /* ağ yoksa sonraki turda */ } finally {
        kontrolSuruyor = false;
      }
    }
    const kontrolSayaci = (scope === 'mutfak' || scope === 'tezgah') ? null : setInterval(kacanKontrol, 60 * 1000);
    let canliBaglandi = false;
    let canliKoptu = false;
    let kopmaZamanlayici = null;

    // Realtime kotasını (aylık mesaj sınırı) boşuna doldurmamak için: hangi ekran/cihaz
    // olduğuna göre SADECE ihtiyacı olan tabloları dinliyoruz. Paketçinin telefonu cari
    // hareketlerini/satış geçmişini/ürün düzenleme geçmişini hiç bilmesine gerek yok;
    // mutfak tableti sadece ürünleri bilsin yeter. Ana panel ('full') eskisi gibi her şeyi
    // dinlemeye devam ediyor — davranışta hiçbir değişiklik yok.
    const need = (tables) => scope === 'full' || tables.includes(scope);
    // 'full' => her tablo; 'paketci' => sadece kendi tablosu adı listede geçenler; aynı şekilde 'mutfak'.
    const wants = {
      products: need(['paketci', 'mutfak', 'tezgah']),
      categories: need(['paketci', 'mutfak', 'tezgah']),
      subcategories: need(['mutfak', 'tezgah']),
      table_state: need(['paketci', 'tezgah']),
      packages: need(['paketci']),
      package_meta: need(['paketci']),
      sales_history: need([]),
      // sold_items: kimse tekil satılan ürünü CANLI izlemiyor (satış verisi zaten Supabase'de
      // ve Sheets'te güvenle saklanıyor, Yönetim Paneli'ndeki "en çok satılan" listesi sayfa
      // yenilenince zaten güncel veriyi çeker) — bu yüzden hiçbir scope'ta dinlenmiyor.
      sold_items: false,
      action_history: need([]),
      cariler: need(['paketci']),
      cari_hareketler: need([]),
      cari_duzeltmeler: need([]),
      cari_odemeler: need([]),
      cari_faturalar: need([]),
      cari_gecmis: need([]),
      paket_teslimatlari: need(['paketci']),
      cari_teslimat_bildirimleri: need(['paketci']),
      bosvar_bildirimleri: need(['paketci']),
      bosvar_kayitlari: need(['paketci']),
      mutfak_hazir_notlar: need([]),
    };

    let channel = null;
    let kanalZamanlayici = null;
    function kanalKur() {
    let kapandi = false;
    channel = supabase.channel('hippos-live');
    const buKanal = channel;

    // ÖNEMLİ MİMARİ DEĞİŞİKLİĞİ: products/categories/subcategories artık postgres_changes
    // (satır bazlı, otomatik) yerine BROADCAST (elle, tek mesajlık) ile senkronize ediliyor.
    // Sebep: postgres_changes satır bazlı çalıştığı için "200 ürünü toplu pasife al" gibi bir
    // işlem 200 ayrı realtime mesajı üretiyordu — bunu hiçbir bulk/`.in()` sorgusu azaltamaz,
    // Postgres'in replikasyon mantığının doğal sonucu. Broadcast ile: bir cihaz ürün/kategori
    // değiştirdiğinde (tek bir ürün olsun, 200 ürün olsun fark etmez) SADECE "menü değişti"
    // diye TEK bir mesaj gönderiyor; bunu alan diğer cihazlar normal (Realtime OLMAYAN) bir
    // sorguyla kendilerini tazeliyor. Sonuç: en büyük toplu işlem bile artık 1 mesaj.
    if (wants.products || wants.categories || wants.subcategories) {
      channel = channel.on('broadcast', { event: 'menu_changed' }, () => {
        refetchMenuData();
        refetchStoreSettings(); // buton görünüm ayarları da aynı broadcast ile yayılıyor
      });
      // Toplu Fiyat Güncelleme: ileri tarihli zam veritabanında (pg_cron) uygulanınca hiçbir cihaz broadcast
      // göndermez — paketin durumu değişince menü tazelenir (nadir olay, tek satır).
      channel = channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'fiyat_paketleri' }, (payload) => {
        const id = payload.new?.id;
        const durum = payload.new?.durum;
        if (fiyatPaketDurumRef.current.get(id) === durum) return; // sadece özet (platform işaretleri) değişti
        fiyatPaketDurumRef.current.set(id, durum);
        if (durum === 'uygulandi' || durum === 'geri_alindi') refetchMenuData();
      });
    }
    if (wants.ekmek_stok) {
      channel = channel.on('broadcast', { event: 'ekmek_stok_changed' }, () => {
        refetchEkmekStok();
      });
    }
    if (wants.table_state) {
      // KOTA OPTİMİZASYONU (Seçenek A, dar kapsamlı): event:'*' yerine sadece INSERT+UPDATE
      // dinleniyor. DELETE dalı callback içinde zaten "hemen return"
      // şeklinde no-op'tu — davranış DEĞİŞMİYOR, sadece işlevsiz mesajlar sunucudan hiç gelmiyor.
      const tableStateHandler = (payload) => {
        if (payload.eventType === 'DELETE') return;
        const row = payload.new;
        const t = row.table_name;
        const incomingTs = row.updated_at ? new Date(row.updated_at).getTime() : 0;
        const lastTs = lastAppliedUpdatedAtRef.current[t] || 0;
        lastAppliedUpdatedAtRef.current[t] = Math.max(incomingTs, lastTs);
        masaDokunmaRef.current[t] = Date.now();
        sunucuDamgaRef.current[t] = incomingTs;
        // Sunucudan gelen not/indirim "zaten kayıtlı" sayılır: kasa onu değişiklik sanıp geri yazmaz
        // (22 Aralık: iki kasanın geri yazması web siparişinin notunu siliyordu).
        noteDiscountLastSentRef.current.tableNotes[t] = row.note || '';
        noteDiscountLastSentRef.current.tableDiscounts[t] = { type: row.discount_type, value: row.discount_value || 0 };
        setOrders((prev) => ({ ...prev, [t]: row.items || [] }));
        // GEÇİCİ TEŞHİS: guard koşulu kaldırıldı, her update koşulsuz uygulanıyor.
        setTableNotes((prev) => ({ ...prev, [t]: row.note || '' }));
        setTableDiscounts((prev) => ({ ...prev, [t]: { type: row.discount_type, value: row.discount_value || 0 } }));
        setTableOpenedAt((prev) => {
          const next = { ...prev };
          if (row.opened_at) next[t] = new Date(row.opened_at).getTime();
          else delete next[t];
          return next;
        });
        setTableBosvars((prev) => {
          if (!!row.bosvar === !!prev[t]) return prev;
          const next = { ...prev };
          if (row.bosvar) next[t] = true; else delete next[t];
          return next;
        });
      };
      channel = channel
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'table_state' }, tableStateHandler)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'table_state' }, tableStateHandler);
    }
    if (wants.packages) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'packages' }, (payload) => {
        supabase.from('packages').select('*').then(({ data }) => setPackages((data || []).map((r) => ({ name: r.name, num: r.num }))));
      });
    }
    if (wants.package_meta) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'package_meta' }, (payload) => {
        if (payload.new) setPackageMeta({ date: payload.new.meta_date, next: payload.new.next_num });
      });
    }
    if (wants.sales_history) {
      channel = channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sales_history' }, (payload) => {
        setSalesHistory((prev) => (prev.some((s) => s.id === payload.new.id) ? prev : [rowToSale(payload.new), ...prev]));
      });
    }
    if (wants.sold_items) {
      channel = channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sold_items' }, (payload) => {
        setSoldItems((prev) => (prev.some((s) => s.id === payload.new.id) ? prev : [rowToSoldItem(payload.new), ...prev]));
      });
    }
    if (wants.action_history) {
      channel = channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'action_history' }, (payload) => {
        setActionHistory((prev) => (prev.some((a) => a.id === payload.new.id) ? prev : [rowToAction(payload.new), ...prev].slice(0, 5)));
      });
    }
    if (wants.cariler) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'cariler' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          setCariler((prev) => prev.filter((c) => c.id !== payload.old.id));
          return;
        }
        const row = rowToCari(payload.new);
        setCariler((prev) => (prev.some((c) => c.id === row.id) ? prev.map((c) => (c.id === row.id ? row : c)) : [...prev, row]));
      });
    }
    if (wants.cari_hareketler) {
      channel = channel
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cari_hareketler' }, (payload) => {
          setCariHareketler((prev) => (prev.some((h) => h.id === payload.new.id) ? prev : [...prev, rowToHareket(payload.new)]));
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'cari_hareketler' }, (payload) => {
          setCariHareketler((prev) => prev.map((h) => (h.id === payload.new.id ? rowToHareket(payload.new) : h)));
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'cari_hareketler' }, (payload) => {
          setCariHareketler((prev) => prev.filter((h) => h.id !== payload.old.id));
        });
    }
    if (wants.cari_duzeltmeler) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'cari_duzeltmeler' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          setCariDuzeltmeler((prev) => prev.filter((d) => d.id !== payload.old.id));
        } else {
          const row = rowToDuzeltme(payload.new);
          setCariDuzeltmeler((prev) => (prev.some((d) => d.id === row.id) ? prev.map((d) => (d.id === row.id ? row : d)) : [row, ...prev]));
        }
      });
    }
    if (wants.cari_odemeler) {
      channel = channel
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cari_odemeler' }, (payload) => {
          setCariOdemeler((prev) => (prev.some((o) => o.id === payload.new.id) ? prev : [...prev, rowToOdeme(payload.new)]));
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'cari_odemeler' }, (payload) => {
          setCariOdemeler((prev) => prev.filter((o) => o.id !== payload.old.id));
        });
    }
    if (wants.cari_faturalar) {
      channel = channel
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cari_faturalar' }, (payload) => {
          setCariFaturalar((prev) => (prev.some((f) => f.id === payload.new.id) ? prev : [...prev, rowToFatura(payload.new)]));
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'cari_faturalar' }, (payload) => {
          setCariFaturalar((prev) => prev.map((f) => (f.id === payload.new.id ? rowToFatura(payload.new) : f)));
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'cari_faturalar' }, (payload) => {
          setCariFaturalar((prev) => prev.filter((f) => f.id !== payload.old.id));
        });
    }
    if (wants.cari_gecmis) {
      channel = channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cari_gecmis' }, (payload) => {
        setCariGecmis((prev) => (prev.some((g) => g.id === payload.new.id) ? prev : [...prev, rowToGecmis(payload.new)]));
      });
    }
    if (wants.paket_teslimatlari) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'paket_teslimatlari' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          setPaketTeslimatlari((prev) => prev.filter((p) => p.id !== payload.old.id));
          return;
        }
        const row = rowToPaketTeslimat(payload.new);
        setPaketTeslimatlari((prev) =>
          prev.some((p) => p.id === row.id) ? prev.map((p) => (p.id === row.id ? row : p)) : [row, ...prev]
        );
      });
    }
    if (wants.cari_teslimat_bildirimleri) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'cari_teslimat_bildirimleri' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          setCariTeslimatBildirimleri((prev) => prev.filter((c) => c.id !== payload.old.id));
          return;
        }
        const row = rowToCariTeslimatBildirim(payload.new);
        setCariTeslimatBildirimleri((prev) =>
          prev.some((c) => c.id === row.id) ? prev.map((c) => (c.id === row.id ? row : c)) : [row, ...prev]
        );
      });
    }
    if (wants.bosvar_bildirimleri) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'bosvar_bildirimleri' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          setBosvarBildirimleri((prev) => prev.filter((b) => b.id !== payload.old.id));
          return;
        }
        const row = rowToBosvar(payload.new);
        setBosvarBildirimleri((prev) =>
          prev.some((b) => b.id === row.id) ? prev.map((b) => (b.id === row.id ? row : b)) : [row, ...prev]
        );
      });
    }
    if (wants.bosvar_kayitlari) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'bosvar_kayitlari' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          setBosvarKayitlari((prev) => prev.filter((b) => b.id !== payload.old.id));
          return;
        }
        const row = rowToBosvarKaydi(payload.new);
        setBosvarKayitlari((prev) =>
          prev.some((b) => b.id === row.id) ? prev.map((b) => (b.id === row.id ? row : b)) : [row, ...prev]
        );
      });
    }
    if (wants.mutfak_hazir_notlar) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'mutfak_hazir_notlar' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          setMutfakHazirNotlar((prev) => prev.filter((n) => n.id !== payload.old.id));
          return;
        }
        const row = { id: payload.new.id, metin: payload.new.metin };
        setMutfakHazirNotlar((prev) => (prev.some((n) => n.id === row.id) ? prev : [...prev, row]));
      });
    }

    channel = channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        console.log('✅ Hippos canlı senkron bağlandı');
        // Kopukken gelen değişiklikler tekrar gönderilmez: yeniden bağlanınca ekran tazelenir.
        // Bağlantı üst üste gidip gelirse en çok 15 sn'de bir.
        if (canliBaglandi && canliKoptu && !kopmaZamanlayici) {
          kopmaZamanlayici = setTimeout(() => {
            kopmaZamanlayici = null;
            if (!cancelled) tazeleRef.current();
          }, Math.max(300, 15000 - (Date.now() - lastSyncTs)));
        }
        canliBaglandi = true;
        canliKoptu = false;
      } else {
        canliKoptu = true;
        // CLOSED: sunucu kanalı kapattı, kütüphane kendiliğinden geri bağlanmaz — kanal yeniden kurulur.
        if (status === 'CLOSED' && !cancelled && channel === buKanal && !kapandi) {
          kapandi = true;
          kanalZamanlayici = setTimeout(async () => {
            await supabase.removeChannel(buKanal).catch(() => {});
            if (!cancelled) kanalKur();
          }, 5000);
        }
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') console.error('❌ Hippos canlı senkron bağlanamadı:', status);
    });
    liveChannelRef.current = channel;
    }
    kanalKur();

    return () => {
      cancelled = true;
      if (denemeZamanlayici) clearTimeout(denemeZamanlayici);
      if (kontrolSayaci) clearInterval(kontrolSayaci);
      if (kopmaZamanlayici) clearTimeout(kopmaZamanlayici);
      if (kanalZamanlayici) clearTimeout(kanalZamanlayici);
      aktarimAboneligi();
      document.removeEventListener('visibilitychange', resyncIfStale);
      window.removeEventListener('focus', resyncIfStale);
      window.removeEventListener('online', resyncIfStale);
      liveChannelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, []);


  // ---- TEŞHİS: orders state'i her (referans olarak) değiştiğinde, hangi masa(lar)ın
  // gerçekten değiştiğini ve o anki ürün sayısını logla.
  const prevOrdersForLogRef = useRef({});
  useEffect(() => {
    const prev = prevOrdersForLogRef.current;
    Object.keys(orders).forEach((t) => {
      if (orders[t] !== prev[t]) {
        console.log(`🟥 [5-ORDERS STATE DEĞİŞTİ] masa: "${t}" — ürün sayısı: ${(orders[t] || []).length} — local: ${Date.now()}`);
      }
    });
    prevOrdersForLogRef.current = orders;
  }, [orders]);

  // ---- Masa notu / indirim senkronu — SADECE bu iki alan için (items HARİÇ).
  // "items" (sipariş satırları) artık BURADAN asla yazılmıyor — tek yol RPC fonksiyonları.
  // ÖNEMLİ: bu efekt eskiden HER TUŞ VURUŞUNDA Supabase'e yazıyordu (debounce yoktu) —
  // bir not yazarken her harf ayrı bir realtime mesajı tetikliyordu (bağlı her cihaza).
  // 600ms debounce eklenmişti AMA TEK bir ortak zamanlayıcıyla — yani BAŞKA bir masada
  // herhangi bir hareket olduğunda (ürün eklenmesi, ödeme vs.) SENİN bekleyen not yazman da
  // sıfırlanıp yeniden başlıyordu; yoğun bir dükkânda bu notun hiç yazılmamasına ya da eski
  // veriyle üzerine yazılmasına (yani "kendiliğinden silinmesine") yol açıyordu. Artık her
  // masanın KENDİ ayrı zamanlayıcısı var — başka masalardaki hareket seninkini etkilemiyor.
  const noteDiscountLastSentRef = useRef({ tableNotes: {}, tableDiscounts: {} });
  const noteDiscountTimersRef = useRef({}); // "yazma bekliyor" (600ms debounce) kilidi
  const noteDiscountEchoGuardRef = useRef({}); // "yazma az önce gitti, yankısını görmezden gel" kilidi
  // ÖNEMLİ: sayfa ilk açıldığında noteDiscountLastSentRef BOŞ ({}) başlıyordu — veriler
  // Supabase'ten yüklenip tableNotes gerçek değerlerle dolunca, HER masa "boş'tan gerçek
  // değere değişti" gibi algılanıp gereksiz yere yeniden yazılıyordu (kullanıcı hiçbir şeye
  // dokunmasa bile, her açılışta TÜM masalara toplu, gerçek bir Supabase yazması gidiyordu —
  // "18 masa aynı anda değişti" bugının kaynağı buydu). Artık ilk çalıştırmada sadece mevcut
  // durumu "zaten gönderilmiş" olarak işaretliyoruz, hiçbir şey YAZMIYORUZ — sonraki
  // çalıştırmalar (gerçek kullanıcı değişiklikleri) normal şekilde yazmaya devam ediyor.
  const noteDiscountInitializedRef = useRef(false);
  useEffect(() => {
    if (!dataLoaded) {
      // Veri henüz Supabase'ten yüklenmedi (tableNotes hâlâ başlangıç değeri boş obje) —
      // bu durumu "gerçek" kabul edip seed'lemiyoruz, veri gelince tekrar denenecek.
      noteDiscountLastSentRef.current = { tableNotes: { ...tableNotes }, tableDiscounts: { ...tableDiscounts } };
      return;
    }
    if (!noteDiscountInitializedRef.current) {
      noteDiscountInitializedRef.current = true;
      noteDiscountLastSentRef.current = { tableNotes: { ...tableNotes }, tableDiscounts: { ...tableDiscounts } };
      return;
    }
    const tablesToCheck = new Set([...allTables, ...Object.keys(tableNotes), ...Object.keys(tableDiscounts)]);
    tablesToCheck.forEach((t) => {
      if (t === QUICK_SALE) return; // Hızlı Satış hiçbir zaman Supabase'e yazılmaz (items ile aynı kural)
      // KRİTİK (realtime sonsuz döngü düzeltmesi): indirim bir OBJE ({type, value}) ve
      // realtime her mesajda bu objeyi YENİDEN oluşturuyor. Eskiden burada obje referansı
      // karşılaştırılıyordu, bu yüzden değerler birebir aynı olsa bile "değişti" sanılıyor,
      // 600ms sonra Supabase'e yazılıyor, yazma geri realtime olarak geliyor ve döngü hiç
      // durmuyordu. Artık REFERANS değil DEĞER karşılaştırılıyor.
      const d = tableDiscounts[t] || { type: null, value: 0 };
      const dSon = noteDiscountLastSentRef.current.tableDiscounts[t] || { type: null, value: 0 };
      const noteChanged = (tableNotes[t] || '') !== (noteDiscountLastSentRef.current.tableNotes[t] || '');
      const discountChanged = (d.type ?? null) !== (dSon.type ?? null) || (d.value || 0) !== (dSon.value || 0);
      if (!noteChanged && !discountChanged) return;

      if (noteDiscountTimersRef.current[t]) clearTimeout(noteDiscountTimersRef.current[t]);
      noteDiscountTimersRef.current[t] = setTimeout(() => {
        delete noteDiscountTimersRef.current[t]; // 600ms'lik "yazma bekliyor" kilidi bitti
        // Sadece bu kasada değiştirilen alan yazılır; diğeri başka kasada değişmiş olabilir.
        if (noteChanged) noteDiscountLastSentRef.current.tableNotes[t] = tableNotes[t] || '';
        if (discountChanged) noteDiscountLastSentRef.current.tableDiscounts[t] = d;

        // KRİTİK: yazma isteği Supabase'e gidip veritabanına ulaşana kadar geçen sürede
        // (ağ gecikmesi), o masaya ait EN AZ BİR gecikmeli/yankı realtime mesajı gelebilir —
        // bu da az önce gönderdiğimiz taze veriyi eski veriyle ezerdi. Bu yüzden "yazma
        // bekliyor" kilidini kaldırır kaldırmaz hemen değil, yazma isteğini attıktan sonra
        // da 1.5 saniye daha ayrı bir "yankı koruması" kilidi tutuyoruz — bu süre zarfında
        // gelen realtime mesajları bu masa için yok sayılıyor.
        if (noteDiscountEchoGuardRef.current[t]) clearTimeout(noteDiscountEchoGuardRef.current[t]);
        noteDiscountEchoGuardRef.current[t] = setTimeout(() => {
          delete noteDiscountEchoGuardRef.current[t];
        }, 1500);

        masaYazmasiniIzle(t, supabase
          .from('table_state')
          .upsert(
            [{
              table_name: t,
              ...(noteChanged ? { note: tableNotes[t] || '' } : {}),
              ...(discountChanged ? { discount_type: d.type ?? null, discount_value: d.value ?? 0 } : {}),
              updated_at: new Date().toISOString(),
            }],
            { onConflict: 'table_name' }
          ))
          .then(({ error }) => {
            if (error) console.error('Not/indirim senkronize edilemedi:', error.message);
          });
      }, 600);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableNotes, tableDiscounts, allTables, dataLoaded]);

  // ---- Son verinin bilgisayardaki kopyası (Supabase yokken açılış için) ----
  // Supabase'ten yüklenen ve sonra ekranda değişen her şey 2 sn sonra bilgisayara da yazılır.
  useEffect(() => {
    if (!dataLoaded) return undefined;
    const t = setTimeout(() => {
      anlikYaz(`durum-${scope}`, {
        kayitZamani: Date.now(),
        products, categories, subcategories, storeSettings,
        orders, tableNotes, tableDiscounts, tableOpenedAt, tableBosvars, packages, packageMeta,
        salesHistory, soldItems, actionHistory,
        cariler, cariHareketler, cariOdemeler, cariFaturalar, cariGecmis, cariDuzeltmeler,
        paketTeslimatlari, cariTeslimatBildirimleri, bosvarBildirimleri, bosvarKayitlari, mutfakHazirNotlar,
      });
    }, 2000);
    return () => clearTimeout(t);
  }, [dataLoaded, scope, products, categories, subcategories, storeSettings, orders, tableNotes, tableDiscounts, tableOpenedAt, tableBosvars, packages, packageMeta, salesHistory, soldItems, actionHistory, cariler, cariHareketler, cariOdemeler, cariFaturalar, cariGecmis, cariDuzeltmeler, paketTeslimatlari, cariTeslimatBildirimleri, bosvarBildirimleri, bosvarKayitlari, mutfakHazirNotlar]);

  // ---- Yeni satış kayıtlarını Supabase'e yaz (DirectSale doğrudan setSalesHistory çağırıyor) ----
  const syncedSaleIdsRef = useRef(new Set()).current;
  useEffect(() => {
    const newOnes = salesHistory.filter((s) => !syncedSaleIdsRef.has(s.id));
    if (newOnes.length === 0) return;
    newOnes.forEach((s) => syncedSaleIdsRef.add(s.id));
    const rows = newOnes.map((s) => ({ id: s.id, ts: s.ts, table_name: s.table, amount: s.amount, method: s.method, items_count: s.itemsCount, date_display: s.date, cari_tutar: s.cariTutar != null ? s.cariTutar : null }));
    supabase.from('sales_history').insert(rows).then(({ error }) => {
      if (error) console.error('Satış kaydı senkronize edilemedi:', error.message);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesHistory]);

  // İlk yükleme sırasında Supabase'ten gelen kayıtları "zaten senkron" olarak işaretle
  useEffect(() => {
    salesHistory.forEach((s) => syncedSaleIdsRef.add(s.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ================== SİPARİŞ SATIRLARI (items) — TEK YÖNLÜ AKIŞ ==================
  // NOT: Daha önce burada bir polling (5sn'de bir veritabanını tarayan) güvenlik ağı vardı —
  // bir noktada Realtime'ın bazen bildirim göndermeyi atladığı gözlemlenmişti. Ama bu polling
  // aynı zamanda henüz yazılmayı bekleyen taze bir yerel değişikliği (özellikle masa notu)
  // eski veritabanı değeriyle EZEREK "kendiliğinden silinme" hatasına da yol açıyordu. Bu
  // güvenlik ağının bedeli faydasından ağır bastığı için kaldırıldı — artık tamamen Realtime'a
  // güveniliyor. Realtime'ın mesaj kaçırdığı fark edilirse, bu notu tekrar gündeme getirin.
  // Yerel setOrders çağrıları hâlâ hiçbir yere GERİ YAZILMIYOR — sadece ekran için.

  function addOrderItem(table, item) {
    console.log(`🟦 [1-ÇAĞRILDI] addOrderItem — masa: "${table}" — ürün: "${item.ad}" — local: ${Date.now()}`);
    setOrders((prev) => ({ ...prev, [table]: [...(prev[table] || []), item] }));
    registerPackageIfNeeded(table);
    console.log(`🟨 [2-RPC GÖNDERİLİYOR] append_order_item — masa: "${table}" — local: ${Date.now()}`);
    masaYazmasiniIzle(table, supabase.rpc('append_order_item', { p_table_name: table, p_item: item })).then(({ error }) => {
      console.log(`🟩 [3-RPC DÖNDÜ] append_order_item — masa: "${table}" — hata: ${error ? error.message : 'yok'} — local: ${Date.now()}`);
      if (error) console.error('ürün eklenemedi:', error.message);
    });
  }

  function removeOrderItem(table, itemId) {
    console.log(`🟦 [1-ÇAĞRILDI] removeOrderItem — masa: "${table}" — local: ${Date.now()}`);
    setOrders((prev) => ({ ...prev, [table]: (prev[table] || []).filter((i) => i.id !== itemId) }));
    console.log(`🟨 [2-RPC GÖNDERİLİYOR] remove_order_item — masa: "${table}" — local: ${Date.now()}`);
    masaYazmasiniIzle(table, supabase.rpc('remove_order_item', { p_table_name: table, p_item_id: itemId })).then(({ error }) => {
      console.log(`🟩 [3-RPC DÖNDÜ] remove_order_item — masa: "${table}" — hata: ${error ? error.message : 'yok'} — local: ${Date.now()}`);
      if (error) console.error('ürün silinemedi:', error.message);
    });
  }

  function updateOrderItem(table, itemId, patch) {
    console.log(`🟦 [1-ÇAĞRILDI] updateOrderItem — masa: "${table}" — local: ${Date.now()}`);
    setOrders((prev) => ({
      ...prev,
      [table]: (prev[table] || []).map((i) => (i.id === itemId ? { ...i, ...patch } : i)),
    }));
    console.log(`🟨 [2-RPC GÖNDERİLİYOR] update_order_item — masa: "${table}" — local: ${Date.now()}`);
    masaYazmasiniIzle(table, supabase.rpc('update_order_item', { p_table_name: table, p_item_id: itemId, p_patch: patch })).then(({ error }) => {
      console.log(`🟩 [3-RPC DÖNDÜ] update_order_item — masa: "${table}" — hata: ${error ? error.message : 'yok'} — local: ${Date.now()}`);
      if (error) console.error('ürün güncellenemedi:', error.message);
    });
  }

  // Masanın TÜM sipariş listesini tek seferde değiştirir — sadece bilinçli, tek aktörlü toplu
  // işlemler için (ödeme sonrası kalanları yazma, taşıma, birleştirme, masayı boşaltma).
  // Ekleme/silme/güncelleme için KULLANILMAZ — o işlemler yukarıdaki atomik fonksiyonlardan gider.
  function setOrderItemsRemote(table, items, opts = {}) {
    const patch = { table_name: table, items, updated_at: new Date().toISOString() };
    if ('note' in opts) {
      patch.note = opts.note;
      noteDiscountLastSentRef.current.tableNotes[table] = opts.note || ''; // aşağıda yazılıyor, tekrar gönderilmesin
      if (noteDiscountTimersRef.current[table]) {
        // Bekleyen eski not yazması bu yazmanın üstüne binmesin (indirim değiştiyse efekt yeniden kurar)
        clearTimeout(noteDiscountTimersRef.current[table]);
        delete noteDiscountTimersRef.current[table];
      }
      // Notu yerelde de hemen güncelle: canlı bildirim gecikirse satış ekranı boş notu görüp
      // yazdır/kaydet sırasında asıl notun (ör. web siparişinin müşteri bilgisi) üstüne yazmasın
      setTableNotes((prev) => ({ ...prev, [table]: opts.note || '' }));
    }
    if ('openedAt' in opts) {
      patch.opened_at = opts.openedAt ? new Date(opts.openedAt).toISOString() : null;
    } else if (items.length > 0 && !tableOpenedAt[table]) {
      // Bu masa/paket ilk kez doluyor ama açılış zamanı hiç ayarlanmamış — HATA BUYDU
      // ("Invalid Date / 0 dk" sabit kalıyordu). Şimdi burada, tek merkezden garanti ediyoruz.
      patch.opened_at = new Date().toISOString();
    }
    if ('discount' in opts) {
      patch.discount_type = opts.discount?.type ?? null;
      patch.discount_value = opts.discount?.value ?? 0;
    }
    if ('bosvar' in opts) patch.bosvar = !!opts.bosvar;
    // Paket, ilk kez içerik kazandığı an "gerçek" hale gelsin — bu çağrı eskiden addOrderItem
    // içinden geliyordu, yeni "yerel taslak" mimarisinde o yol devre dışı kaldığı için paketler
    // hiç kayda geçmiyordu (Paketler panelinde görünmüyordu). Artık tek merkezden garanti ediliyor.
    // Aynı şekilde paket BOŞALINCA da kaydı kaldırılmalı — yoksa (ödeme alındıktan sonra bile)
    // "hayalet" olarak hem Masalar/Paketler panelinde hem Paketçi ekranında görünmeye devam eder.
    if (items.length > 0) registerPackageIfNeeded(table);
    else if (table.startsWith('Paket ')) {
      removePackageRecord(table);
      // Paket numaraları artık tekrar kullanılabiliyor (Paket 4 kapanınca bir sonraki
      // "Yeni Paket" yine Paket 4 olabilir) — bu yüzden eski paketçi teslimat bildirimleri
      // (onaylı/reddedilmiş/bekleyen) burada temizlenmezse, yeni siparişe "yapışmış" gibi
      // görünmeye devam ediyordu. Paket kapanınca kendi geçmişini de kapatıyoruz.
      clearPaketTeslimatlariFor(table);
      clearBosvarBildirimleriFor(table);
    } else if (table.startsWith('Tezgah ')) {
      // Tezgah adisyonu ödemesiz boşaldı/taşındı: kasadaki kartı kapansın (ödenenler DirectSale'de 'odendi' olur)
      supabase.from('tezgah_haber').update({ durum: 'kapandi' }).eq('tip', 'siparis').eq('masa', table).eq('durum', 'acik').then(({ error }) => {
        if (error) console.error('tezgah adisyonu kapatılamadı:', error.message);
      });
    }
    return masaYazmasiniIzle(table, supabase.from('table_state').upsert(patch, { onConflict: 'table_name' })).then((sonuc) => {
      const { error } = sonuc;
      if (error) {
        console.error('masa durumu yazılamadı:', error.message);
        return { success: false, error: error.message };
      }
      // Normalde masa listesi Supabase'in canlı bildirimiyle güncellenir. Supabase yokken bu bildirim
      // gelmez: masanın son hali burada yerelde işlenir ki Masalar ekranı doğru görünsün ve sonraki
      // işlem eski (boş) listeye göre yazıp öncekinin üzerine yazmasın.
      // opts.yerel (web siparişi): canlı bildirim kaçsa bile ürünler bu kasada hemen görünsün.
      if (opts.yerel) setOrders((prev) => ({ ...prev, [table]: items }));
      if (kuyrugaAlindi(sonuc)) {
        setOrders((prev) => ({ ...prev, [table]: items }));
        if ('note' in opts) setTableNotes((prev) => ({ ...prev, [table]: opts.note || '' }));
        if ('discount' in opts) setTableDiscounts((prev) => ({ ...prev, [table]: { type: opts.discount?.type ?? null, value: opts.discount?.value || 0 } }));
        if (patch.opened_at !== undefined) {
          setTableOpenedAt((prev) => {
            const n = { ...prev };
            if (patch.opened_at) n[table] = new Date(patch.opened_at).getTime();
            else delete n[table];
            return n;
          });
        }
      }
      return { success: true };
    });
  }


  // NOT: burada eskiden registerPackageIfNeeded çağrısı vardı — yani sadece NOT yazmak
  // (hiç ürün eklemeden) paketi Supabase'e kaydedip paketçiye anında görünür yapıyordu.
  // Bu hem "boş paket sayı tüketmesin" kuralını deliyor hem gereksiz anlık mesaj (realtime)
  // tüketiyordu. Artık kayıt SADECE gerçek bir ürün eklenince oluşuyor (setOrderItemsRemote).
  function updateTableNote(table, value) {
    setTableNotes((prev) => ({ ...prev, [table]: value }));
  }

  async function saveTableNoteNow(table, note) {
    setTableNotes((prev) => ({ ...prev, [table]: note }));

    const zatenBekleyenTimerYok = !noteDiscountTimersRef.current[table];
    const zatenGuncelGonderilmis = noteDiscountLastSentRef.current.tableNotes[table] === note;
    if (zatenBekleyenTimerYok && zatenGuncelGonderilmis) return { success: true };

    if (noteDiscountTimersRef.current[table]) {
      clearTimeout(noteDiscountTimersRef.current[table]);
      delete noteDiscountTimersRef.current[table];
    }

    const discountForTable = tableDiscounts[table] || { type: null, value: 0 };
    noteDiscountLastSentRef.current.tableNotes[table] = note;
    noteDiscountLastSentRef.current.tableDiscounts[table] = discountForTable;

    if (noteDiscountEchoGuardRef.current[table]) clearTimeout(noteDiscountEchoGuardRef.current[table]);
    noteDiscountEchoGuardRef.current[table] = setTimeout(() => {
      delete noteDiscountEchoGuardRef.current[table];
    }, 1500);

    const { error } = await masaYazmasiniIzle(table, supabase
      .from('table_state')
      .upsert(
        [{
          table_name: table,
          note: note || '',
          discount_type: discountForTable.type ?? null,
          discount_value: discountForTable.value ?? 0,
          updated_at: new Date().toISOString(),
        }],
        { onConflict: 'table_name' }
      ));

    if (error) {
      console.error('Not anlık kaydedilemedi:', error.message);
      return { success: false, error: error.message };
    }
    return { success: true };
  }

  function getTableTotal(table) {
    const items = orders[table] || [];
    const subtotal = items.reduce((s, i) => s + (i.note ? 0 : i.fiyat), 0);
    const d = tableDiscounts[table];
    let discount = 0;
    if (d && d.value > 0) {
      discount = d.type === 'percent' ? (subtotal * d.value) / 100 : d.value;
    }
    return Math.max(0, subtotal - discount);
  }

  // ---- Paketler ----
  // "Yeni Paket" butonuna basınca çağrılır — SADECE bir isim üretir (ör. "Paket 1"),
  // sayacı henüz TÜKETMEZ. Sayı, paket GERÇEKTEN içerik kazandığında (registerPackageIfNeeded)
  // kesinleşir. Böylece "Yeni Paket'e bas, hiç ürün ekleme, Gönder" durumunda numara boşa
  // harcanmaz — bir sonraki gerçek paket yine aynı numarayı alır.
  // Sayaç hep ileri gitmek yerine, o an AÇIK OLAN paketler arasında BOŞTA KALAN en küçük
  // numarayı bulur. Böylece Paket 1 kapanınca bir sonraki "Yeni Paket" yine Paket 1 olur —
  // numaralar sürekli büyümez, kullanılabilir olan en küçüğü tekrar devreye girer.
  function openPackage() {
    const acikNumaralar = new Set(packages.map((p) => p.num));
    let num = 1;
    while (acikNumaralar.has(num)) num++;
    const name = `Paket ${num}`;
    // Numara yeniden kullanılıyor: önceki paketin ürünleri ekranda kalmışsa (kapanış bildirimi kaçtıysa) temizle
    setOrders((prev) => (prev[name]?.length ? { ...prev, [name]: [] } : prev));
    setTableNotes((prev) => ({ ...prev, [name]: '' }));
    setTableDiscounts((prev) => ({ ...prev, [name]: { type: null, value: 0 } }));
    noteDiscountLastSentRef.current.tableNotes[name] = '';
    noteDiscountLastSentRef.current.tableDiscounts[name] = { type: null, value: 0 };
    return name;
  }

  function registerPackageIfNeeded(table) {
    if (!table.startsWith('Paket ')) return;
    setPackages((prev) => {
      if (prev.some((p) => p.name === table)) return prev;
      const num = parseInt(table.replace('Paket ', ''), 10) || 0;
      masaYazmasiniIzle(table, supabase.from('packages').insert({ name: table, num })).then(({ error }) => {
        if (error) console.error('paket eklenemedi:', error.message);
      });
      return [...prev, { name: table, num }];
    });
  }

  function removePackageRecord(name) {
    setPackages((prev) => prev.filter((p) => p.name !== name));
    setTableOpenedAt((p) => {
      if (!(name in p)) return p;
      const n = { ...p };
      delete n[name];
      return n;
    });
    masaYazmasiniIzle(name, supabase.from('packages').delete().eq('name', name)).then(({ error }) => {
      if (error) console.error('paket silinemedi:', error.message);
    });
    supabase.from('table_state').delete().eq('table_name', name).then(({ error }) => {
      if (error) console.error('paket durumu silinemedi:', error.message);
    });
  }

  // Paket kapanınca, o paket adına ait TÜM paketçi teslimat bildirimlerini (onaylı,
  // reddedilmiş, bekleyen — hepsini) temizler. Bu numara ileride tekrar kullanılırsa
  // (Paket 4 kapanıp yeniden açılırsa) yeni sipariş eski geçmişi devralmasın diye.
  // Paket kapanınca, o paket adına ait TÜM paketçi teslimat bildirimlerini (onaylı,
  // reddedilmiş, bekleyen — hepsini) VE onlara ait fotoğrafları Storage'dan da siler.
  // Fotoğrafları saklamak gereksiz yer kapladığı için sadece veritabanı satırını değil,
  // gerçek dosyayı da kaldırıyoruz. Bu numara ileride tekrar kullanılırsa (Paket 4 kapanıp
  // yeniden açılırsa) yeni sipariş eski geçmişi/fotoğrafları devralmasın diye.
  function clearPaketTeslimatlariFor(name) {
    const silinecekler = paketTeslimatlari.filter((p) => p.paketAdi === name);
    const fotoYollari = silinecekler
      .map((p) => {
        if (!p.fotoUrl) return null;
        const parcalar = p.fotoUrl.split('/teslimat-fotograflari/');
        return parcalar.length > 1 ? parcalar[1] : null;
      })
      .filter(Boolean);
    if (fotoYollari.length > 0) {
      supabase.storage.from('teslimat-fotograflari').remove(fotoYollari).then(({ error }) => {
        if (error) console.error('paket fotoğrafları silinemedi:', error.message);
      });
    }
    setPaketTeslimatlari((prev) => prev.filter((p) => p.paketAdi !== name));
    supabase.from('paket_teslimatlari').delete().eq('paket_adi', name).then(({ error }) => {
      if (error) console.error('eski paket bildirimleri temizlenemedi:', error.message);
    });
  }

  // ---- Geri al geçmişi (son 5 işlem, tam durum anlık görüntüsü ile) ----
  function snapshotState() {
    return { orders, tableNotes, tableDiscounts, tableOpenedAt, packages, packageMeta };
  }
  function pushHistory(description) {
    const entry = {
      id: Date.now() + Math.random(),
      description,
      time: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      snapshot: snapshotState(),
    };
    setActionHistory((prev) => [entry, ...prev].slice(0, 5));
    supabase
      .from('action_history')
      .insert({ description: entry.description, time_display: entry.time, snapshot: entry.snapshot })
      .then(({ error }) => { if (error) console.error('işlem geçmişi kaydedilemedi:', error.message); });
  }
  function undoLastAction() {
    setActionHistory((prev) => {
      if (prev.length === 0) return prev;
      const [last, ...rest] = prev;
      const s = last.snapshot;
      // Bu, bilinçli "tam duruma geri dön" işlemi olduğu için toptan yazım burada doğrudur —
      // önceki hatada bu fonksiyon SADECE yerelde değişiyordu, Supabase'e hiç yazılmıyordu
      // (yani geri alma diğer cihazlarda görünmüyor, sayfa yenilenince kayboluyordu).
      const allSnapTables = new Set([
        ...Object.keys(s.orders || {}),
        ...Object.keys(s.tableNotes || {}),
        ...Object.keys(s.tableDiscounts || {}),
      ]);
      allSnapTables.delete(QUICK_SALE); // Hızlı Satış geri alma sırasında da Supabase'e yazılmaz
      const rows = [...allSnapTables].map((t) => ({
        table_name: t,
        items: (s.orders && s.orders[t]) || [],
        note: (s.tableNotes && s.tableNotes[t]) || '',
        discount_type: (s.tableDiscounts && s.tableDiscounts[t] && s.tableDiscounts[t].type) ?? null,
        discount_value: (s.tableDiscounts && s.tableDiscounts[t] && s.tableDiscounts[t].value) ?? 0,
        opened_at: s.tableOpenedAt && s.tableOpenedAt[t] ? new Date(s.tableOpenedAt[t]).toISOString() : null,
        updated_at: new Date().toISOString(),
      }));
      if (rows.length > 0) {
        supabase.from('table_state').upsert(rows, { onConflict: 'table_name' }).then(({ error }) => {
          if (error) console.error('geri alma senkronize edilemedi:', error.message);
        });
      }
      if (s.packageMeta) {
        supabase
          .from('package_meta')
          .upsert({ id: 1, meta_date: s.packageMeta.date, next_num: s.packageMeta.next })
          .then(({ error }) => { if (error) console.error(error.message); });
      }
      (s.packages || []).forEach((p) => registerPackageIfNeeded(p.name));
      return rest;
    });
  }

  // ---- Masa taşı / birleştir (Masalar ekranından, herhangi iki masa arasında) ----
  function transferTable(from, to) {
    if (from === to) return;
    pushHistory(`${from} → ${to} taşındı`);
    setOrderItemsRemote(to, orders[from] || [], {
      note: tableNotes[from] || '',
      discount: tableDiscounts[from] || { type: null, value: 0 },
      openedAt: tableOpenedAt[from] || null,
    });
    setOrderItemsRemote(from, [], { note: '', discount: { type: null, value: 0 }, openedAt: null });
    if (from.startsWith('Paket ')) removePackageRecord(from);
  }

  function mergeTable(from, to) {
    if (from === to) return;
    pushHistory(`${from} + ${to} birleştirildi`);
    const mergedItems = [...(orders[to] || []), ...(orders[from] || [])];
    const mergedNote = [tableNotes[to], tableNotes[from]].filter(Boolean).join(' | ');
    const a = tableOpenedAt[to];
    const b = tableOpenedAt[from];
    const mergedOpenedAt = a && b ? Math.min(a, b) : b || a || null;
    setOrderItemsRemote(to, mergedItems, { note: mergedNote, openedAt: mergedOpenedAt });
    setOrderItemsRemote(from, [], { note: '', discount: { type: null, value: 0 }, openedAt: null });
    if (from.startsWith('Paket ')) removePackageRecord(from);
  }

  // FİŞ KAYDI ARTIK AYRICA YAZILMIYOR (23 Eylül).
  // Eskiden her satışta /api/receipt çağrılıp Sheets'teki Fişler + Fiş Detayları
  // sekmelerine ikinci bir kopya yazılıyordu (satış başına ~6 Google isteği).
  // Aynı bilgi zaten sales_history + sold_items tablolarında duruyor:
  //   - fiş numarasını Postgres otomatik veriyor (sales_history.fis_no)
  //   - hangi ürünün hangi fişe ait olduğunu sold_items.satis_id söylüyor
  // Sheets'teki fiş arşivi bu iki tablodan gece arşiv işiyle üretiliyor.

  // Ödemeden hemen önce: ödenecek ürünler sunucuda hâlâ duruyor mu? (Başka kasada kapatılmışsa ikinci kez
  // satış yazılmasın.) bilinen: bu kasaya sunucudan gelmiş kalemler. İnternet/sunucu yoksa, cevap 2,5 sn'de
  // gelmezse ya da bu kasanın yazması yoldaysa ENGELLEMEZ — kasa durmaz.
  // Dönen: null (ödeme alınabilir) | { bitti, items, not } (bitti: masada hiç ürün kalmamış)
  async function odemeOncesiKontrol(table, odenecek, bilinen) {
    try {
      const bilinenIdler = new Set((bilinen || []).filter((i) => i.id != null).map((i) => String(i.id)));
      if (!odenecek.some((i) => bilinenIdler.has(String(i.id)))) return null;
      if (baglantiDurumu().sunucuYok || (masaYaziliyorRef.current[table] || 0) > 0) return null;
      const oku = (async () => {
        if ((await bekleyenSayisi()) > 0) return null;
        const [ts, pm] = await Promise.all([
          supabase.from('table_state').select('*').eq('table_name', table).maybeSingle(),
          supabase.from('package_meta').select('id').eq('id', 1).maybeSingle(),
        ]);
        if (ts.error || pm.error || !pm.data) return null; // okunamadı / okuma yetkisi yok
        return { satir: ts.data };
      })();
      const cevap = await Promise.race([oku, new Promise((coz) => { setTimeout(() => coz(null), 2500); })]);
      if (!cevap) return null;
      const items = cevap.satir?.items || [];
      if (kapanmisKalemler(odenecek, bilinenIdler, items).length === 0) return null;
      // Ekrandaki eski hali hemen düzelt, gerisini tazeleme getirir.
      const not = cevap.satir?.note || '';
      const indirim = { type: cevap.satir?.discount_type ?? null, value: cevap.satir?.discount_value || 0 };
      noteDiscountLastSentRef.current.tableNotes[table] = not;
      noteDiscountLastSentRef.current.tableDiscounts[table] = indirim;
      setOrders((prev) => ({ ...prev, [table]: items }));
      setTableNotes((prev) => ({ ...prev, [table]: not }));
      setTableDiscounts((prev) => ({ ...prev, [table]: indirim }));
      const bitti = !items.some((i) => !i.note);
      if (bitti && table.startsWith('Paket ')) setPackages((prev) => prev.filter((p) => p.name !== table));
      tazeleRef.current();
      return { bitti, items, not };
    } catch {
      return null;
    }
  }

  // ---- Masayı ödeme ile tamamen kapat (Masalar ekranından, 3 nokta > Masayı Kapat) ----
  function closeTableWithPayment(table, method) {
    const items = orders[table] || [];
    const payable = items.filter((i) => !i.note);
    if (payable.length === 0) return;
    const totalPay = payable.reduce((s, i) => s + i.fiyat, 0);
    // Satış kimliği burada üretiliyor ve ürün kalemlerine de veriliyor — fişi
    // oluşturan bağ bu. Ek bir sunucu isteği yok, bekleme yok.
    const satisId = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    logSoldItems(payable, table, satisId);
    pushHistory(`${table} kapatıldı (${method})`);
    setSalesHistory((prev) => [
      { id: satisId, ts: Date.now(), table, amount: totalPay, method, itemsCount: payable.length, date: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) },
      ...prev,
    ]);
    setOrderItemsRemote(table, [], { note: '', discount: { type: null, value: 0 }, openedAt: null });
    if (table.startsWith('Paket ')) removePackageRecord(table);
  }

  // Ödemesi alınan ürünleri (Bugün paneli / en çok satanlar için hızlı önbellek — kalıcı
  // kayıt Sheets'tedir) kalıcı günlüğe yazar.
  function logSoldItems(items, table, satisId = null) {
    if (!items || items.length === 0) return;
    const ts = Date.now();
    const kalemler = items.filter((i) => !i.note);
    const idler = benzersizSatirIdleri(ts, kalemler);
    const rows = kalemler
      .map((i, n) => ({
        id: idler[n],
        ad: i.ad,
        fiyat: i.fiyat,
        kategori: i.kategori || '',
        altKategori: i.altKategori || '',
        table,
        ts,
        satisId,
      }));
    if (rows.length === 0) return;
    setSoldItems((prev) => [...rows, ...prev]);
    const yazim = satilanUrunleriYaz(rows);

    // ---- SATIŞ ANI MALİYET SNAPSHOT'I ----
    // Bilinçli olarak satış kaydından TAMAMEN AYRI, ASENKRON ve fire-and-forget: satış akışı
    // (Normal/Hızlı Satış/Paket/Masa/Cari, ödeme yöntemi fark etmeksizin — hepsi bu fonksiyona
    // uğruyor) reçete/maliyet hesabının sonucunu HİÇ beklemez, bir hata olsa bile satış
    // etkilenmez. Reçete ve ham madde fiyatları Supabase'de (api/recete.js) —
    // satış anındaki GÜNCEL maliyeti Supabase'e snapshot olarak yazıyoruz ki malzeme fiyatı
    // yarın değişse bile bugünün satışının maliyeti bugünkü değerde kilitli kalsın.
    // Ürün satırları yazıldıktan sonra çalışır (maliyet var olan satıra işlenir).
    yazim.then((yazildi) => { if (yazildi) snapshotSoldItemCosts(rows); });
  }

  // Ürün listesini yazar; reddedilirse 2 sn sonra bir kez daha dener (zaten yazılmış satırlar atlanır),
  // yine olmazsa kasada uyarı şeridi çıkar. Satış akışını bekletmez. İnternet yoksa kuyruk zaten devrededir.
  async function satilanUrunleriYaz(rows) {
    const satirlar = rows.map((r) => ({ id: r.id, ts: r.ts, ad: r.ad, fiyat: r.fiyat, kategori: r.kategori, alt_kategori: r.altKategori, table_name: r.table, satis_id: r.satisId }));
    try {
      const { error } = await supabase.from('sold_items').insert(satirlar);
      if (!error) return true;
      console.error('satılan ürün kaydedilemedi, yeniden denenecek:', error.message);
    } catch (e) {
      console.error('satılan ürün kaydedilemedi, yeniden denenecek:', e?.message);
    }
    await new Promise((r) => { setTimeout(r, 2000); });
    try {
      const { error } = await supabase.from('sold_items').upsert(satirlar, { onConflict: 'id', ignoreDuplicates: true });
      if (!error) return true;
      console.error('satılan ürün ikinci denemede de kaydedilemedi:', error.message);
    } catch (e) {
      console.error('satılan ürün ikinci denemede de kaydedilemedi:', e?.message);
    }
    eksikSatisEkle({
      table: rows[0].table,
      saat: new Date(rows[0].ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }),
      tutar: rows.reduce((t, r) => t + (Number(r.fiyat) || 0), 0),
    });
    return false;
  }

  // rows: logSoldItems'ın az önce Supabase'e insert ettiği satırlar (henüz maliyetsiz).
  // Aynı üründen birden fazla satır varsa (aynı üründen 2+ adet satılmışsa) ürün adına göre
  // GRUPLAYIP reçete/maliyet hesabını bir kez yapıyoruz (gereksiz tekrar Sheets sorgusu değil),
  // sonra o üründen kaç satır varsa hepsine aynı unit_cost_at_sale'i yazıyoruz — her satır zaten
  // TEK BİR adet ürünü temsil ettiği için total_cost_at_sale = unit_cost_at_sale (miktar 1).
  async function snapshotSoldItemCosts(rows) {
    const adGruplari = new Map(); // ad -> [row, row, ...]
    rows.forEach((r) => {
      if (!adGruplari.has(r.ad)) adGruplari.set(r.ad, []);
      adGruplari.get(r.ad).push(r);
    });

    // Her grup için bir DURUM yazılır (cost_snapshot_status) — fire-and-forget olduğu için
    // satışın kendisi asla beklemez/engellenmez, ama maliyetin eksik kaldığı SESSİZ kalmaz:
    // 'ok' = snapshot başarılı, 'no_recipe' = ürünün reçetesi yok, 'missing_cost' = reçetede
    // maliyeti bilinmeyen malzeme var, 'error' = ağ/API hatası. Bu sütun sonradan (ör. Reçeteler
    // ekranında ya da ileride bir raporda) "maliyeti eksik kalan satışlar" diye filtrelenebilir.
    async function durumYaz(idler, patch) {
      const { error } = await supabase.from('sold_items').update(patch).in('id', idler);
      if (error) console.error('[maliyet snapshot] durum yazılamadı:', error.message);
    }

    for (const [ad, grupRows] of adGruplari) {
      const idler = grupRows.map((r) => r.id);
      try {
        // Ürünün Supabase products kaydını isimle bul (sipariş satırları products.id taşımıyor,
        // sadece ad — mevcut sistemin geneli zaten isim bazlı çalışıyor, tutarlı).
        const urun = products.find((p) => p.ad === ad);
        if (!urun) {
          console.warn(`[maliyet snapshot] "${ad}" için Supabase'de ürün kaydı bulunamadı, maliyet snapshot'ı atlandı.`);
          await durumYaz(idler, { cost_snapshot_status: 'error' });
          continue;
        }
        // Paket satışta "paket" işaretli kalemler (kutu, poşet…) da maliyete eklenir; masa ve hızlı satışta eklenmez.
        const paketMi = String(grupRows[0]?.table || '').startsWith('Paket ') ? 1 : 0;
        const res = await fetch(`/api/recete?resource=recete&urunId=${urun.id}&paket=${paketMi}`);
        const hesap = await res.json();

        if (hesap.receteYok) {
          // Reçetesi hiç yok — satış zaten kaydedildi (üstte), sadece maliyet snapshot'ı boş
          // kalıyor. Bilinçli: reçetesiz ürünler için satış ASLA engellenmez/bozulmaz.
          console.info(`[maliyet snapshot] "${ad}" için reçete tanımlanmamış, maliyet boş bırakıldı.`);
          await durumYaz(idler, { cost_snapshot_status: 'no_recipe' });
          continue;
        }
        if (hesap.maliyet === null || hesap.eksikMalzemeler?.length > 0) {
          // Eksik malzeme maliyeti var — KRİTİK KURAL: 0 TL yazılmaz, sessizce yanlış maliyet
          // üretilmez. Loglanır, snapshot alanları NULL kalır, satış bozulmaz, DURUM işaretlenir.
          console.warn(`[maliyet snapshot] "${ad}" için eksik malzeme maliyeti: ${(hesap.eksikMalzemeler || []).join(', ')} — maliyet snapshot'ı atlandı.`);
          await durumYaz(idler, { cost_snapshot_status: 'missing_cost' });
          continue;
        }

        const birimMaliyet = hesap.maliyet; // reçetenin toplam maliyeti = 1 adet ürünün maliyeti
        const { error } = await supabase
          .from('sold_items')
          .update({ unit_cost_at_sale: birimMaliyet, total_cost_at_sale: birimMaliyet, cost_snapshot_status: 'ok' })
          .in('id', idler);
        if (error) {
          console.error(`[maliyet snapshot] "${ad}" için sold_items güncellenemedi:`, error.message);
          await durumYaz(idler, { cost_snapshot_status: 'error' });
        }
      } catch (err) {
        // Ağ hatası, Sheets API hatası vb. — satış zaten tamamlanmış durumda, burada sessizce
        // loglayıp devam ediyoruz. Maliyet snapshot'ı eksik kalabilir ama satış ASLA geri alınmaz.
        console.error(`[maliyet snapshot] "${ad}" için maliyet hesabı başarısız:`, err.message);
        await durumYaz(idler, { cost_snapshot_status: 'error' }).catch(() => {});
      }
    }
  }

  // ================== CARİ YÖNETİMİ ==================
  function getCariBakiye(cariId) {
    const borc = cariHareketler.filter((h) => h.cariId === cariId).reduce((s, h) => s + h.toplam, 0);
    // Sadece hareket kaynaklı ödemeler hareket borcundan düşülür; fatura ödemeleri karışmaz
    const odenen = cariOdemeler.filter((o) => o.cariId === cariId && (o.kaynak || 'hareket') !== 'fatura').reduce((s, o) => s + o.tutar, 0);
    const faturaKalan = cariFaturalar.filter((f) => f.cariId === cariId).reduce((s, f) => s + (f.tutar - (f.tahsilatTutar || 0)), 0);
    // Eksi değer = müşteri avans bırakmış (alacaklı). Artık sıfıra sabitlenmiyor.
    return Math.round((borc + faturaKalan - odenen) * 100) / 100;
  }

  function getCariSonHareket(cariId) {
    const list = cariHareketler.filter((h) => h.cariId === cariId).sort((a, b) => b.ts - a.ts);
    return list[0] || null;
  }

  function getCariSonOdeme(cariId) {
    const list = cariOdemeler.filter((o) => o.cariId === cariId).sort((a, b) => b.ts - a.ts);
    return list[0] || null;
  }

  function addCari({ tip, ad, telefon, adres, not: notu }) {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const cari = { id, tip, ad, telefon: telefon || '', adres: adres || '', not: notu || '', aciklama: '', olusturmaTs: Date.now() };
    setCariler((prev) => [...prev, cari]);
    supabase
      .from('cariler')
      .insert({ id, tip, ad, telefon: cari.telefon, adres: cari.adres, kisa_not: cari.not, aciklama: '' })
      .then(({ error }) => { if (error) console.error('cari oluşturulamadı:', error.message); });
    return id;
  }

  function updateCari(id, patch) {
    setCariler((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    const dbPatch = {};
    if (patch.telefon !== undefined) dbPatch.telefon = patch.telefon;
    if (patch.adres !== undefined) dbPatch.adres = patch.adres;
    if (patch.aciklama !== undefined) dbPatch.aciklama = patch.aciklama;
    if (patch.not !== undefined) dbPatch.kisa_not = patch.not;
    if (patch.ad !== undefined) dbPatch.ad = patch.ad;
    if (patch.iskonto !== undefined) dbPatch.iskonto = patch.iskonto;
    if (patch.onOdeme !== undefined) dbPatch.on_odeme = patch.onOdeme;
    if (patch.ozetTarih !== undefined) dbPatch.ozet_tarih = patch.ozetTarih;
    if (patch.tahsilatMesajTarih !== undefined) dbPatch.tahsilat_mesaj_tarih = patch.tahsilatMesajTarih;
    if (patch.odemeTarihi !== undefined) dbPatch.odeme_tarihi = patch.odemeTarihi;
    if (patch.odemeTarihiBelirsiz !== undefined) dbPatch.odeme_tarihi_belirsiz = patch.odemeTarihiBelirsiz;
    if (Object.keys(dbPatch).length === 0) return;
    supabase.from('cariler').update(dbPatch).eq('id', id).then(({ error }) => {
      if (error) console.error('cari güncellenemedi:', error.message);
    });
    // Muhasebe2'de bu müşterinin carisi varsa adı da değişsin (bağ cari numarasıyladır; yoksa hiçbir şey yapılmaz)
    if (patch.ad !== undefined && String(patch.ad).trim()) {
      m2Cagri('musteriAdGuncelle', { body: { cariId: id, ad: String(patch.ad).trim() } })
        .catch((e) => console.error('Muhasebe2 müşteri adı güncellenemedi:', e.message));
    }
  }

  // Cariyi ve ona ait TÜM geçmişi (hareket/ödeme/fatura/arşiv) kalıcı olarak siler.
  // Güvenlik: borcu olan (bakiyesi > 0) bir cari yanlışlıkla silinmesin diye çağıran taraf
  // (Cariler.jsx) silmeden önce bakiyeyi kontrol edip kullanıcıyı uyarıyor.
  function deleteCari(id) {
    setCariler((prev) => prev.filter((c) => c.id !== id));
    setCariHareketler((prev) => prev.filter((h) => h.cariId !== id));
    setCariOdemeler((prev) => prev.filter((o) => o.cariId !== id));
    setCariFaturalar((prev) => prev.filter((f) => f.cariId !== id));
    supabase.from('cari_hareketler').delete().eq('cari_id', id).then(({ error }) => {
      if (error) console.error('cari hareketleri silinemedi:', error.message);
    });
    supabase.from('cari_odemeler').delete().eq('cari_id', id).then(({ error }) => {
      if (error) console.error('cari ödemeleri silinemedi:', error.message);
    });
    supabase.from('cari_faturalar').delete().eq('cari_id', id).then(({ error }) => {
      if (error) console.error('cari faturaları silinemedi:', error.message);
    });
    supabase.from('cari_gecmis').delete().eq('cari_id', id).then(({ error }) => {
      if (error) console.error('cari geçmişi silinemedi:', error.message);
    });
    supabase.from('cariler').delete().eq('id', id).then(({ error }) => {
      if (error) console.error('cari silinemedi:', error.message);
    });
  }

  // Bir siparişi (Masalar/Hızlı Satış'tan) bir cariye hareket olarak işler.
  async function deleteCariHareketler(hareketIds) {
    const idSet = new Set(hareketIds);
    setCariHareketler((prev) => prev.filter((h) => !idSet.has(h.id)));
    await Promise.all([...idSet].map((hid) =>
      supabase.from('cari_hareketler').delete().eq('id', hid).then(({ error }) => { if (error) console.error(error.message); })
    ));
  }

  // ---- Cari Personel ----
  const [cariPersonel, setCariPersonel] = useState([]);

  useEffect(() => {
    supabase.from('cari_personel').select('*').then(({ data }) => {
      if (data) setCariPersonel(data.map((r) => ({ id: r.id, cariId: r.cari_id, ad: r.ad, eklenmeTs: Number(r.eklenme_ts) })));
    });
  }, []);

  function addCariPersonel(cariId, ad) {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const eklenmeTs = Date.now();
    setCariPersonel((prev) => [...prev, { id, cariId, ad, eklenmeTs }]);
    supabase.from('cari_personel').insert({ id, cari_id: cariId, ad, eklenme_ts: eklenmeTs })
      .then(({ error }) => { if (error) console.error('personel kaydedilemedi:', error.message); });
    return id;
  }

  useEffect(() => {
    function handlePersonelGuncelle(e) {
      const { id, ad } = e.detail;
      setCariPersonel((prev) => prev.map((p) => p.id === id ? { ...p, ad } : p));
      supabase.from('cari_personel').update({ ad }).eq('id', id)
        .then(({ error }) => { if (error) console.error('personel güncellenemedi:', error.message); });
    }
    window.addEventListener('personelGuncelle', handlePersonelGuncelle);
    return () => window.removeEventListener('personelGuncelle', handlePersonelGuncelle);
  }, []);

  function deleteCariPersonel(personelId) {
    setCariPersonel((prev) => prev.filter((p) => p.id !== personelId));
    supabase.from('cari_personel').delete().eq('id', personelId)
      .then(({ error }) => { if (error) console.error('personel silinemedi:', error.message); });
  }

  // yemekKarti: online siparişte müşteri yemek kartıyla ödediyse { marka, brut, komisyon } — cariye yalnız komisyon (eksi) yazılır
  function addCariHareket(cariId, { urunler, toplam, mutfakNotu, personelAd, yemekKarti = null }) {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const ts = Date.now();
    setCariHareketler((prev) => [...prev, { id, cariId, ts, urunler, toplam, mutfakNotu: mutfakNotu || '', personelAd: personelAd || null, yemekKarti }]);
    supabase
      .from('cari_hareketler')
      .insert({ id, cari_id: cariId, ts, urunler, toplam, mutfak_notu: mutfakNotu || '', personel_ad: personelAd || null, yemek_karti: yemekKarti })
      .then(({ error }) => { if (error) console.error('cari hareketi kaydedilemedi:', error.message); });
    return id;
  }

  async function addCariOdeme(cariId, { tutar, tur }) {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const ts = Date.now();
    const odeme = { id, cariId, ts, tutar, tur };
    setCariOdemeler((prev) => [...prev, odeme]);
    const { error } = await supabase
      .from('cari_odemeler')
      .insert({ id, cari_id: cariId, ts, tutar, tur });
    if (error) console.error('cari ödemesi kaydedilemedi:', error.message);
    return odeme;
  }

  // Firma carilerinde: o ana kadarki faturalanmamış bakiyeyi bir faturaya bağlar.
  // Firma carilerinde: o ana kadarki faturalanmamış bakiyeyi bir faturaya bağlar.
  // id verilirse (otomatik dönem faturası) o kullanılır: iki kasa aynı faturayı aynı anda açmaya çalışırsa ikincisi reddedilir.
  async function addCariFatura(cariId, { id: verilenId = null, tarih, faturaNo, tutar, donemBaslangic, donemBitis, hareketlerSnapshot = null, odemelerSnapshot = null }) {
    const id = verilenId || Date.now() + Math.floor(Math.random() * 1000);
    const eklenmeTs = Date.now();
    const fatura = { id, cariId, tarih, faturaNo, tutar, eklenmeTs, donemBaslangic: donemBaslangic || null, donemBitis: donemBitis || null, tahsilatTutar: 0, odemeLog: [], hareketlerSnapshot, odemelerSnapshot };
    setCariFaturalar((prev) => [...prev, fatura]);
    const { error } = await supabase
      .from('cari_faturalar')
      .insert({ id, cari_id: cariId, tarih, fatura_no: faturaNo, tutar, eklenme_ts: eklenmeTs, donem_baslangic: donemBaslangic || null, donem_bitis: donemBitis || null, tahsilat_tutar: 0, hareketler_snapshot: hareketlerSnapshot, odemeler_snapshot: odemelerSnapshot });
    if (error) {
      console.error('fatura kaydedilemedi:', error.message);
      setCariFaturalar((prev) => prev.filter((f) => f.id !== id));
      return null;
    }
    // Muhasebe2'ye müşteri faturası (müşteri cari borçlanır). Başarısız olursa Cariler ekranı açılışta yeniden dener.
    const cariAd = cariler.find((c) => c.id === cariId)?.ad;
    if (tutar > 0 && cariAd) {
      m2Cagri('musteriFaturaYaz', { body: musteriFaturaVeri(fatura, cariAd, tutar) })
        .catch((e) => console.error('Muhasebe2 müşteri faturası yazılamadı:', e.message));
    }
    return id;
  }

  async function deleteCariOdemeler(odemeIds) {
    const idSet = new Set(odemeIds);
    setCariOdemeler((prev) => prev.filter((o) => !idSet.has(o.id)));
    await Promise.all([...idSet].map((oid) =>
      supabase.from('cari_odemeler').delete().eq('id', oid).then(({ error }) => { if (error) console.error(error.message); })
    ));
  }

  // Faturayı iptal eder: faturalandırırken silinen hareket ve ödemeleri ORİJİNAL id/saat/tutarlarıyla
  // geri yazar, sonra faturayı siler. Sıra bilinçli: önce geri yaz, sonra sil — yarıda kalırsa
  // veri kaybolmaz (upsert olduğu için tekrar denenebilir).
  async function geriAlFatura(faturaId) {
    const fatura = cariFaturalar.find((f) => f.id === faturaId);
    if (!fatura) return { ok: false, mesaj: 'Fatura bulunamadı' };
    if (!Array.isArray(fatura.hareketlerSnapshot)) return { ok: false, mesaj: 'Bu faturanın hareket kaydı yok (eski fatura), geri alınamaz' };
    if ((fatura.tahsilatTutar || 0) !== 0 || (fatura.odemeLog || []).length > 0) return { ok: false, mesaj: 'Ödemesi işlenmiş fatura geri alınamaz' };
    const hareketler = fatura.hareketlerSnapshot;
    const odemeler = Array.isArray(fatura.odemelerSnapshot) ? fatura.odemelerSnapshot : [];

    // Muhasebe2'deki müşteri faturası da silinir (orada hiç işlem yapılmamış gibi olur). Başarısız olursa hiçbir şey geri alınmaz.
    try {
      await m2Cagri('musteriFaturaSil', { body: { faturaId } });
    } catch (e) {
      return { ok: false, mesaj: 'Muhasebe2 ile bağlantı kurulamadı, fatura geri alınmadı: ' + e.message };
    }

    if (hareketler.length > 0) {
      const { error } = await supabase.from('cari_hareketler').upsert(
        hareketler.map((h) => ({ id: h.id, cari_id: fatura.cariId, ts: h.ts, urunler: h.urunler || [], toplam: h.toplam, mutfak_notu: h.mutfakNotu || '', personel_ad: h.personelAd || null, yemek_karti: h.yemekKarti || null })),
        { onConflict: 'id' }
      );
      if (error) return { ok: false, mesaj: 'Hareketler geri yazılamadı, fatura silinmedi: ' + error.message };
    }
    if (odemeler.length > 0) {
      const { error } = await supabase.from('cari_odemeler').upsert(
        odemeler.map((o) => ({ id: o.id, cari_id: fatura.cariId, ts: o.ts, tutar: o.tutar, tur: o.tur, kaynak: o.kaynak || 'hareket' })),
        { onConflict: 'id' }
      );
      if (error) return { ok: false, mesaj: 'Ödemeler geri yazılamadı, fatura silinmedi: ' + error.message };
    }
    // Veritabanına yazıldı — ekranı da aynı anda güncelle (aynı id varsa tekrar eklenmez)
    setCariHareketler((prev) => {
      const ids = new Set(prev.map((h) => h.id));
      return [...prev, ...hareketler.filter((h) => !ids.has(h.id)).map((h) => ({ id: h.id, cariId: fatura.cariId, ts: h.ts, urunler: h.urunler || [], toplam: Number(h.toplam), mutfakNotu: h.mutfakNotu || '', personelAd: h.personelAd || null, yemekKarti: h.yemekKarti || null }))];
    });
    setCariOdemeler((prev) => {
      const ids = new Set(prev.map((o) => o.id));
      return [...prev, ...odemeler.filter((o) => !ids.has(o.id)).map((o) => ({ id: o.id, cariId: fatura.cariId, ts: o.ts, tutar: Number(o.tutar), tur: o.tur, kaynak: o.kaynak || 'hareket' }))];
    });
    const { error: silHata } = await supabase.from('cari_faturalar').delete().eq('id', faturaId);
    if (silHata) return { ok: false, mesaj: 'Hareketler geri yazıldı ama fatura silinemedi. Tekrar "Geri Al"a basın: ' + silHata.message };
    setCariFaturalar((prev) => prev.filter((f) => f.id !== faturaId));
    return { ok: true };
  }

  // Futura: tam tahsilat — faturayı siler, bakiye 0 ise hareketleri de arşivler
  // Havale ile alınan tahsilat Muhasebe2'ye de yazılır (müşteri carisine Tahsilat + seçilen banka/ortak carisine Ödeme).
  // Yazılamazsa Hippos'ta da tahsilat kaydedilmez ({ok:false, mesaj}). Diğer ödeme yöntemleri eskisi gibidir.
  async function havaleM2Yaz(fatura, odemeId, tutar, havale) {
    if (!havale || !havale.yontemTuru || !havale.hesapAdi) return { ok: false, mesaj: 'Havale için banka veya ortak seçin' };
    const cariAd = cariler.find((c) => c.id === fatura.cariId)?.ad || '';
    const kalanOnce = Math.max(0, fatura.tutar - (fatura.tahsilatTutar || 0));
    try {
      await m2Cagri('musteriTahsilat', {
        body: {
          odemeId, faturaId: fatura.id, cariId: fatura.cariId, cariAd, tutar,
          yontemTuru: havale.yontemTuru, hesapAdi: havale.hesapAdi, faturaNo: fatura.faturaNo || '',
          fatura: musteriFaturaVeri(fatura, cariAd, kalanOnce),
        },
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, mesaj: 'Muhasebe2\'ye yazılamadı, tahsilat kaydedilmedi: ' + e.message };
    }
  }

  async function futuraTamOde(faturaId, odemeTur = 'NAKİT', havale = null) {
    const fatura = cariFaturalar.find((f) => f.id === faturaId);
    if (!fatura) return { ok: false, mesaj: 'Fatura bulunamadı' };
    const odemeId = Date.now() + Math.floor(Math.random() * 1000);
    if (odemeTur === 'HAVALE') {
      const m2 = await havaleM2Yaz(fatura, odemeId, Math.max(0, fatura.tutar - (fatura.tahsilatTutar || 0)), havale);
      if (!m2.ok) return m2;
    }
    setCariFaturalar((prev) => prev.filter((f) => f.id !== faturaId));
    await supabase.from('cari_faturalar').delete().eq('id', faturaId).then(({ error }) => { if (error) console.error(error.message); });
    // Ödeme kaydı: cari_odemeler'e yaz (panelde ve günsonu tahsilatlarında görünsün)
    const odemeTs = Date.now();
    const eklenenOdeme = { id: odemeId, cariId: fatura.cariId, ts: odemeTs, tutar: Math.max(0, fatura.tutar - (fatura.tahsilatTutar || 0)), tur: odemeTur, kaynak: 'fatura' };
    setCariOdemeler((prev) => [...prev, eklenenOdeme]);
    // Satış geçmişine de TAHSİLAT_ kaydı yaz — Ayarlar'daki canlı ciro tahsilatları buradan okuyor.
    // Tutar: şu an fiilen alınan kısım (daha önce kısmi ödeme alındıysa sadece kalanı).
    setSalesHistory((prev) => [
      { id: Date.now() * 1000 + Math.floor(Math.random() * 1000), ts: Date.now(), table: cariler.find((c) => c.id === fatura.cariId)?.ad || '', amount: Math.max(0, fatura.tutar - (fatura.tahsilatTutar || 0)), method: `TAHSİLAT_${odemeTur}`, itemsCount: 0, date: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) },
      ...prev,
    ]);
    supabase.from('cari_odemeler').insert({ id: odemeId, cari_id: fatura.cariId, ts: odemeTs, tutar: Math.max(0, fatura.tutar - (fatura.tahsilatTutar || 0)), tur: odemeTur, kaynak: 'fatura' })
      .then(({ error }) => { if (error) console.error('futura tam ödeme kaydı:', error.message); });
    // Fatura silindikten sonra bu carinin başka faturası ve hareketi kalmadıysa arşivle
    const kalanFatura = cariFaturalar.filter((f) => f.cariId === fatura.cariId && f.id !== faturaId);
    const kalanHareket = cariHareketler.filter((h) => h.cariId === fatura.cariId);
    if (kalanFatura.length === 0 && kalanHareket.length === 0) {
      archiveCari(fatura.cariId, Math.max(0, fatura.tutar - (fatura.tahsilatTutar || 0)), eklenenOdeme);
    }
    return { ok: true };
  }

  // Ödeme Yap: alacaklı cariye bizim ödememiz. cari_odemeler'e EKSİ yazılır; veritabanı önce eski borç faturalarını kapatır,
  // artanı açık hareketlerden düşer (cari_odeme_yap). Fazla ödenirse bakiye artıya geçer, cari bize borçlu olur.
  // Tahsilat olmadığı için satış geçmişine TAHSİLAT_ yazılmaz. Aynı odemeId ile tekrar denemek ikinci kayıt açmaz.
  async function cariOdemeYap({ odemeId, cariId, tutar, tur, yontemTuru, hesapAdi, kasaGrubu, kisa }) {
    const cari = cariler.find((c) => c.id === cariId);
    if (!cari || !(tutar > 0)) return { ok: false, mesaj: 'Tutar girin' };
    const bakiye = getCariBakiye(cariId);
    try {
      await m2Cagri('musteriOdeme', { body: { odemeId, cariId, cariAd: cari.ad, tutar, borcTutar: Math.min(tutar, Math.max(0, -bakiye)), yontemTuru, hesapAdi, kasaGrubu } });
    } catch (e) {
      return { ok: false, mesaj: `Muhasebe2'ye yazılamadı, ödeme kaydedilmedi: ${e.message}` };
    }
    const { data: sonuc, error } = await supabase.rpc('cari_odeme_yap', { p_id: odemeId, p_cari: cariId, p_tutar: tutar, p_tur: `${tur} · ${kisa || hesapAdi}` });
    if (error) return { ok: false, muhasebeYazildi: true, mesaj: `Cariye yazılamadı, tekrar deneyin: ${error.message}` };
    setCariOdemeler((prev) => [...prev.filter((o) => o.cariId !== cariId), ...(sonuc.odemeler || []).map(rowToOdeme)]);
    setCariFaturalar((prev) => [...prev.filter((f) => f.cariId !== cariId), ...(sonuc.faturalar || []).map(rowToFatura)]);
    // Platform carisi arşivlenmez: açık haftanın siparişleri hafta bitince faturalanıp bu ödemeyle kapanır.
    if (!cari.platform && Math.abs(bakiye + tutar) < 0.005) {
      archiveCari(cariId, null, { id: odemeId, cariId, ts: Date.now(), tutar: -tutar, tur: `${tur} · ${kisa || hesapAdi}` });
    }
    return { ok: true };
  }

  // Platform borç faturası (eksi tutar, ör. yemek kartı komisyonu): platforma ödendi ya da hakedişten düşüldü → kapatılır.
  // Eksi faturalar Muhasebe2'ye hiç yazılmadığı için orada silinecek bir şey yok.
  async function platformBorcKapat(faturaId) {
    const fatura = cariFaturalar.find((f) => f.id === faturaId);
    if (!fatura) return { ok: false, mesaj: 'Fatura bulunamadı' };
    if (!(fatura.tutar < 0)) return { ok: false, mesaj: 'Bu fatura borç faturası değil' };
    const { error } = await supabase.from('cari_faturalar').delete().eq('id', faturaId);
    if (error) return { ok: false, mesaj: 'Kapatılamadı: ' + error.message };
    setCariFaturalar((prev) => prev.filter((f) => f.id !== faturaId));
    return { ok: true };
  }

  // Platform ödeme bildirimi: "Gelmedi" → bildirim çözülene kadar durur, kontrol günü yazılır
  async function faturaKontrolYaz(faturaId, kontrol) {
    setCariFaturalar((prev) => prev.map((f) => (f.id === faturaId ? { ...f, kontrol } : f)));
    const { error } = await supabase.from('cari_faturalar').update({ kontrol }).eq('id', faturaId);
    if (error) console.error('fatura kontrolü kaydedilemedi:', error.message);
    return !error;
  }

  // Tahsilat alınmamış faturanın tutarını düzeltir (ör. platform reklam kesintisi): Muhasebe2'deki müşteri faturası silinip yeni tutarla yeniden yazılır.
  async function faturaTutarDuzelt(faturaId, yeniTutar, not = '') {
    const fatura = cariFaturalar.find((f) => f.id === faturaId);
    if (!fatura) return { ok: false, mesaj: 'Fatura bulunamadı' };
    if ((fatura.tahsilatTutar || 0) > 0 || (fatura.odemeLog || []).length > 0) return { ok: false, mesaj: 'Tahsilat alınmış faturanın tutarı değiştirilemez' };
    const tutar = Math.round((Number(yeniTutar) || 0) * 100) / 100;
    if (!(tutar > 0)) return { ok: false, mesaj: 'Geçerli bir tutar girin' };
    const fark = Math.round((tutar - fatura.tutar) * 100) / 100;
    const farkYazi = `${fark > 0 ? '+' : '−'}${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(fark))} ₺`;
    const ek = `fark ${farkYazi}${(not || '').trim() ? ` (${not.trim()})` : ''}`;
    const faturaNo = [fatura.faturaNo, ek].filter(Boolean).join(' · ');
    try {
      await m2Cagri('musteriFaturaSil', { body: { faturaId } });
    } catch (e) {
      return { ok: false, mesaj: 'Muhasebe2 ile bağlantı kurulamadı, tutar değişmedi: ' + e.message };
    }
    const { error } = await supabase.from('cari_faturalar').update({ tutar, fatura_no: faturaNo }).eq('id', faturaId);
    if (error) return { ok: false, mesaj: 'Fatura güncellenemedi: ' + error.message };
    const yeni = { ...fatura, tutar, faturaNo };
    setCariFaturalar((prev) => prev.map((f) => (f.id === faturaId ? yeni : f)));
    const cariAd = cariler.find((c) => c.id === fatura.cariId)?.ad;
    if (cariAd) {
      m2Cagri('musteriFaturaYaz', { body: musteriFaturaVeri(yeni, cariAd, tutar) })
        .catch((e) => console.error('Muhasebe2 müşteri faturası yazılamadı:', e.message));
    }
    return { ok: true };
  }

  // Futura: kısmi ödeme — sadece fatura üzerindeki tahsilat artar, log'a eklenir
  async function futuraKismiOde(faturaId, tutar, odemeTur = 'NAKİT', havale = null) {
    const fatura = cariFaturalar.find((f) => f.id === faturaId);
    if (!fatura) return { ok: false, mesaj: 'Fatura bulunamadı' };
    const odemeId = Date.now() + Math.floor(Math.random() * 1000);
    if (odemeTur === 'HAVALE') {
      const m2 = await havaleM2Yaz(fatura, odemeId, tutar, havale);
      if (!m2.ok) return m2;
    }
    const yeniTahsilat = (fatura.tahsilatTutar || 0) + tutar;
    const tarihStr = new Date().toLocaleDateString('tr-TR');
    const yeniLog = [...(fatura.odemeLog || []), { tutar, tarih: tarihStr, tur: odemeTur }];
    setCariFaturalar((prev) => prev.map((f) =>
      f.id === faturaId ? { ...f, tahsilatTutar: yeniTahsilat, odemeLog: yeniLog } : f
    ));
    supabase.from('cari_faturalar')
      .update({ tahsilat_tutar: yeniTahsilat, odeme_log: yeniLog })
      .eq('id', faturaId)
      .then(({ error }) => { if (error) console.error(error.message); });
    // Ödeme kaydı: cari_odemeler'e yaz (panelde ve günsonu tahsilatlarında görünsün)
    const odemeTs = Date.now();
    setCariOdemeler((prev) => [...prev, { id: odemeId, cariId: fatura.cariId, ts: odemeTs, tutar, tur: odemeTur, kaynak: 'fatura' }]);
    // Satış geçmişine de TAHSİLAT_ kaydı yaz — Ayarlar'daki canlı ciro tahsilatları buradan okuyor.
    setSalesHistory((prev) => [
      { id: Date.now() * 1000 + Math.floor(Math.random() * 1000), ts: Date.now(), table: cariler.find((c) => c.id === fatura.cariId)?.ad || '', amount: tutar, method: `TAHSİLAT_${odemeTur}`, itemsCount: 0, date: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) },
      ...prev,
    ]);    supabase.from('cari_odemeler').insert({ id: odemeId, cari_id: fatura.cariId, ts: odemeTs, tutar, tur: odemeTur, kaynak: 'fatura' })
      .then(({ error }) => { if (error) console.error('futura kısmi ödeme kaydı:', error.message); });
    return { ok: true };
  }

  function getCariFaturalanmamisTutar(cariId) {
    const toplamHareket = cariHareketler.filter((h) => h.cariId === cariId).reduce((s, h) => s + h.toplam, 0);
    const faturalanan = cariFaturalar.filter((f) => f.cariId === cariId).reduce((s, f) => s + f.tutar, 0);
    return Math.max(0, toplamHareket - faturalanan);
  }

 // Bakiye sıfırlanınca geçmişi silmez — tek satırlık özet olarak arşivler, cariyi listeden gizler.
  // ekstraOdeme: archiveCari'den hemen önce addCariOdeme çağrılmışsa, o ödemeyi buradan da geçir —
  // setCariOdemeler'in state'e işlenmesi React'te async olduğu için cariOdemeler closure'ı burada
  // henüz güncellenmemiş olabilir (stale closure). Bu parametre olmadan o son ödeme odemelerDetay'a
  // hiç yazılmıyordu ve günsonu paneli tahsilatı cirodan düşemiyordu.
  function archiveCari(cariId, sonTahsilatTutar = null, ekstraOdeme = null) {
    const toplam = cariHareketler.filter((h) => h.cariId === cariId).reduce((s, h) => s + h.toplam, 0);
    const ts = Date.now();
    const mevcutOdemeler = cariOdemeler.filter((o) => o.cariId === cariId);
    const odemelerKaynagi = (ekstraOdeme && !mevcutOdemeler.some((o) => o.id === ekstraOdeme.id))
      ? [...mevcutOdemeler, ekstraOdeme]
      : mevcutOdemeler;
    const odemelerDetay = odemelerKaynagi.map((o) => ({ ts: o.ts, tutar: o.tutar, tur: o.tur }));
    const hareketlerDetay = cariHareketler.filter((h) => h.cariId === cariId).map((h) => ({ ts: h.ts, tutar: h.toplam }));
    setCariGecmis((prev) => [...prev, { id: Date.now() + Math.floor(Math.random() * 1000), cariId, ts, toplamTutar: toplam, aciklama: 'Tamamlandı', sonTahsilatTutar, odemelerDetay, hareketlerDetay }]);
    setCariHareketler((prev) => prev.filter((h) => h.cariId !== cariId));
    setCariOdemeler((prev) => prev.filter((o) => o.cariId !== cariId));
    setCariFaturalar((prev) => prev.filter((f) => f.cariId !== cariId));

    supabase.from('cari_gecmis').insert({ cari_id: cariId, ts, toplam_tutar: toplam, aciklama: 'Tamamlandı', son_tahsilat_tutar: sonTahsilatTutar, odemeler_detay: odemelerDetay, hareketler_detay: hareketlerDetay }).then(({ error }) => {
      if (error) console.error('cari arşivlenemedi:', error.message);
    });
    supabase.from('cari_hareketler').delete().eq('cari_id', cariId).then(({ error }) => { if (error) console.error(error.message); });
    supabase.from('cari_odemeler').delete().eq('cari_id', cariId).then(({ error }) => { if (error) console.error(error.message); });
    supabase.from('cari_faturalar').delete().eq('cari_id', cariId).then(({ error }) => { if (error) console.error(error.message); });
    // Cari kapandı — ödeme günü uyarısı da kalkar.
    updateCari(cariId, { odemeTarihi: null, odemeTarihiBelirsiz: false });
  }

  // ================== CARİ HAREKET DÜZENLEME (sil / tutar değiştir / ürün ekle) ==================
  // MİMARİ: Geçmiş günlerin günsonu kayıtlarına DOKUNULMAZ. Her düzeltme cari_duzeltmeler'e yazılır ve
  // DÜZELTMENİN YAPILDIĞI günün günsonunda ayrı bir "Cari Düzeltme" satırı olarak görünüp o günün
  // cirosuna eklenir/düşer. Aynı gün içindeki düzeltmede ciro etkisi 0'dır: bugünkü cari toplamı zaten
  // doğrudan cari_hareketler'den hesaplanıyor, hareket değişince toplam kendiliğinden değişir.
  // Silme GERÇEKTEN silmez: hareketin tam kopyası düzeltme kaydında (onceki) saklanır, geri alınabilir.
  function duzIsGunu(ms) {
    return new Date(ms - 2 * 3600 * 1000).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  }
  const duzYuvarla = (n) => Math.round((Number(n) || 0) * 100) / 100;

  // Hareketin satış raporundaki karşılığı: aynı anda yazılmış, aynı tutarlı CARİ satış kaydı + ürün satırları.
  // Eşleşme bulunamazsa (ön ödeme/eski kayıt) null döner — cari düzeltilir, rapor değişmez, kullanıcıya söylenir.
  async function duzRaporBul(h) {
    try {
      const { data: sh, error } = await supabase.from('sales_history').select('*')
        .eq('method', 'CARİ').gte('ts', h.ts - 5000).lte('ts', h.ts + 5000);
      if (error) return null;
      const aday = (sh || [])
        .filter((r) => Math.abs(Number(r.amount) - Number(h.toplam)) < 0.005)
        .sort((a, b) => Math.abs(Number(a.ts) - h.ts) - Math.abs(Number(b.ts) - h.ts))[0];
      if (!aday) return null;
      const { data: items } = await supabase.from('sold_items').select('*').eq('satis_id', aday.id);
      return { satis: aday, items: items || [] };
    } catch {
      return null;
    }
  }

  async function duzKaydiYaz(dz) {
    const { error } = await supabase.from('cari_duzeltmeler').insert({
      id: dz.id, cari_id: dz.cariId, cari_ad: dz.cariAd, hareket_id: dz.hareketId, tip: dz.tip,
      hareket_ts: dz.hareketTs, ts: dz.ts, gun_anahtari: dz.gunAnahtari, ciro_etkisi: dz.ciroEtkisi,
      onceki: dz.onceki, sonraki: dz.sonraki, not_metni: dz.notMetni || null,
      rapor_snapshot: dz.raporSnapshot, geri_alindi: false,
    });
    return error;
  }

  async function silCariHareket(hareketId, notMetni) {
    const h = cariHareketler.find((x) => x.id === hareketId);
    if (!h) return { ok: false, mesaj: 'Kayıt bulunamadı (başka cihazda silinmiş olabilir)' };
    const cari = cariler.find((c) => c.id === h.cariId);
    const simdi = Date.now();
    const gecmisGun = duzIsGunu(h.ts) < duzIsGunu(simdi);
    const rapor = await duzRaporBul(h);
    const dz = {
      id: simdi * 1000 + Math.floor(Math.random() * 1000), cariId: h.cariId, cariAd: cari?.ad || '',
      hareketId: h.id, tip: 'sil', hareketTs: h.ts, ts: simdi, gunAnahtari: duzIsGunu(simdi),
      ciroEtkisi: gecmisGun ? -duzYuvarla(h.toplam) : 0,
      onceki: { urunler: h.urunler, toplam: h.toplam, mutfakNotu: h.mutfakNotu || '', personelAd: h.personelAd || null },
      sonraki: null, notMetni: (notMetni || '').trim(), geriAlindi: false,
      raporSnapshot: rapor ? { satis: rapor.satis, items: rapor.items } : null,
    };
    const yazHata = await duzKaydiYaz(dz);
    if (yazHata) return { ok: false, mesaj: 'Düzeltme kaydı yazılamadı, hiçbir şey silinmedi: ' + yazHata.message };
    const { error: silHata } = await supabase.from('cari_hareketler').delete().eq('id', h.id);
    if (silHata) {
      await supabase.from('cari_duzeltmeler').delete().eq('id', dz.id);
      return { ok: false, mesaj: 'Hareket silinemedi: ' + silHata.message };
    }
    if (rapor) {
      if (rapor.items.length > 0) await supabase.from('sold_items').delete().eq('satis_id', rapor.satis.id);
      await supabase.from('sales_history').delete().eq('id', rapor.satis.id);
      setSalesHistory((prev) => prev.filter((r) => r.id !== rapor.satis.id));
      setSoldItems((prev) => prev.filter((r) => r.satisId !== rapor.satis.id));
    }
    setCariHareketler((prev) => prev.filter((x) => x.id !== h.id));
    setCariDuzeltmeler((prev) => [{ ...dz }, ...prev]);
    return { ok: true, raporSenkron: !!rapor, ciroEtkisi: dz.ciroEtkisi };
  }

  // urunler: [{ ad, fiyat }] — mevcut kalemler AYNI SIRADA (fiyatı değişmiş olabilir), yeni kalemler sona eklenir.
  async function guncelleCariHareket(hareketId, urunler, notMetni) {
    const h = cariHareketler.find((x) => x.id === hareketId);
    if (!h) return { ok: false, mesaj: 'Kayıt bulunamadı (başka cihazda değişmiş olabilir)' };
    const eski = h.urunler || [];
    const yeni = (urunler || []).map((u) => ({ ad: u.ad, fiyat: duzYuvarla(u.fiyat) }));
    if (yeni.length < eski.length) return { ok: false, mesaj: 'Kalem çıkarmak için kaydı sil' };
    if (yeni.some((u) => !u.ad || !(u.fiyat >= 0))) return { ok: false, mesaj: 'Ürün adı ve geçerli bir fiyat gerekli' };
    const hamEski = eski.reduce((s, u) => s + (Number(u.fiyat) || 0), 0);
    const hamYeni = yeni.reduce((s, u) => s + u.fiyat, 0);
    if (yeni.length === eski.length && Math.abs(hamYeni - hamEski) < 0.005 && yeni.every((u, i) => u.fiyat === duzYuvarla(eski[i].fiyat))) {
      return { ok: false, mesaj: 'Değişiklik yok' };
    }
    const cari = cariler.find((c) => c.id === h.cariId);
    const isk = cari?.iskonto || 0;
    const delta = hamYeni - hamEski;
    const deltaNet = isk > 0 ? Math.round(delta * (1 - isk / 100)) : duzYuvarla(delta);
    const yeniToplam = duzYuvarla(Number(h.toplam) + deltaNet);
    if (yeniToplam < 0) return { ok: false, mesaj: 'Toplam eksiye düşemez' };
    const eklenen = yeni.slice(eski.length);
    const tip = eklenen.length > 0 ? 'urun_ekle' : 'tutar';
    const simdi = Date.now();
    const gecmisGun = duzIsGunu(h.ts) < duzIsGunu(simdi);
    const rapor = await duzRaporBul(h);

    let raporDegisim = null;
    let degisenler = [];
    let eklenenRows = [];
    if (rapor) {
      const kullanildi = new Set();
      eski.forEach((u, i) => {
        if (duzYuvarla(yeni[i].fiyat) === duzYuvarla(u.fiyat)) return;
        const bulunan = rapor.items.find((it) => !kullanildi.has(it.id) && it.ad === u.ad && duzYuvarla(it.fiyat) === duzYuvarla(u.fiyat));
        if (bulunan) { kullanildi.add(bulunan.id); degisenler.push({ id: bulunan.id, eskiFiyat: Number(bulunan.fiyat), yeniFiyat: yeni[i].fiyat }); }
      });
      eklenenRows = eklenen.map((u, j) => {
        const urun = (products || []).find((p) => p.ad === u.ad);
        return {
          id: `${h.ts}-dz${simdi}-${j}`, ts: h.ts, ad: u.ad, fiyat: u.fiyat,
          kategori: urun?.kategori || '', alt_kategori: urun?.altKategori || '',
          table_name: rapor.satis.table_name, satis_id: rapor.satis.id,
        };
      });
      raporDegisim = {
        satisId: rapor.satis.id, eskiAmount: Number(rapor.satis.amount), eskiItemsCount: rapor.satis.items_count,
        degisen: degisenler, eklenenIdler: eklenenRows.map((r) => r.id),
      };
    }

    const dz = {
      id: simdi * 1000 + Math.floor(Math.random() * 1000), cariId: h.cariId, cariAd: cari?.ad || '',
      hareketId: h.id, tip, hareketTs: h.ts, ts: simdi, gunAnahtari: duzIsGunu(simdi),
      ciroEtkisi: gecmisGun ? duzYuvarla(yeniToplam - Number(h.toplam)) : 0,
      onceki: { urunler: eski, toplam: Number(h.toplam) }, sonraki: { urunler: yeni, toplam: yeniToplam },
      notMetni: (notMetni || '').trim(), geriAlindi: false, raporSnapshot: raporDegisim,
    };
    const yazHata = await duzKaydiYaz(dz);
    if (yazHata) return { ok: false, mesaj: 'Düzeltme kaydı yazılamadı, hiçbir şey değişmedi: ' + yazHata.message };
    const { error: upHata } = await supabase.from('cari_hareketler').update({ urunler: yeni, toplam: yeniToplam }).eq('id', h.id);
    if (upHata) {
      await supabase.from('cari_duzeltmeler').delete().eq('id', dz.id);
      return { ok: false, mesaj: 'Hareket güncellenemedi: ' + upHata.message };
    }
    if (rapor) {
      await Promise.all(degisenler.map((d) => supabase.from('sold_items').update({ fiyat: d.yeniFiyat }).eq('id', d.id)));
      if (eklenenRows.length > 0) await supabase.from('sold_items').insert(eklenenRows);
      await supabase.from('sales_history').update({ amount: yeniToplam, items_count: (rapor.satis.items_count || 0) + eklenenRows.length }).eq('id', rapor.satis.id);
      setSalesHistory((prev) => prev.map((r) => (r.id === rapor.satis.id ? { ...r, amount: yeniToplam, itemsCount: (r.itemsCount || 0) + eklenenRows.length } : r)));
    }
    setCariHareketler((prev) => prev.map((x) => (x.id === h.id ? { ...x, urunler: yeni, toplam: yeniToplam } : x)));
    setCariDuzeltmeler((prev) => [{ ...dz }, ...prev]);
    return { ok: true, raporSenkron: !!rapor, ciroEtkisi: dz.ciroEtkisi, yeniToplam };
  }

  // Silinen bir cari kaydını (ve varsa rapor kayıtlarını) olduğu gibi geri getirir.
  async function geriAlSilinenCariHareket(duzeltmeId) {
    const dz = cariDuzeltmeler.find((d) => d.id === duzeltmeId);
    if (!dz || dz.tip !== 'sil' || dz.geriAlindi || !dz.onceki) return { ok: false, mesaj: 'Geri alınacak kayıt bulunamadı' };
    if (!cariler.some((c) => c.id === dz.cariId)) return { ok: false, mesaj: 'Bu cari artık yok, kayıt geri getirilemez' };
    const o = dz.onceki;
    const { error: hErr } = await supabase.from('cari_hareketler').upsert(
      { id: dz.hareketId, cari_id: dz.cariId, ts: dz.hareketTs, urunler: o.urunler || [], toplam: o.toplam, mutfak_notu: o.mutfakNotu || '', personel_ad: o.personelAd || null },
      { onConflict: 'id' }
    );
    if (hErr) return { ok: false, mesaj: 'Hareket geri yazılamadı: ' + hErr.message };
    const snap = dz.raporSnapshot;
    if (snap && snap.satis) {
      await supabase.from('sales_history').upsert(snap.satis, { onConflict: 'id' });
      if ((snap.items || []).length > 0) await supabase.from('sold_items').upsert(snap.items, { onConflict: 'id' });
    }
    const simdi = Date.now();
    await supabase.from('cari_duzeltmeler').update({ geri_alindi: true }).eq('id', dz.id);
    // Düzeltme başka (kapanmış) bir günün günsonuna yazılmışsa, geri alma bugüne ters yönde ciro düzeltmesi olarak yazılır.
    let yeniKayit = null;
    if (dz.gunAnahtari !== duzIsGunu(simdi) && dz.ciroEtkisi !== 0) {
      yeniKayit = {
        id: simdi * 1000 + Math.floor(Math.random() * 1000), cariId: dz.cariId, cariAd: dz.cariAd,
        hareketId: dz.hareketId, tip: 'geri_al', hareketTs: dz.hareketTs, ts: simdi, gunAnahtari: duzIsGunu(simdi),
        ciroEtkisi: -dz.ciroEtkisi, onceki: null, sonraki: o, notMetni: 'Silme geri alındı', raporSnapshot: null, geriAlindi: false,
      };
      await duzKaydiYaz(yeniKayit);
    }
    setCariHareketler((prev) => (prev.some((x) => x.id === dz.hareketId) ? prev : [...prev, { id: dz.hareketId, cariId: dz.cariId, ts: dz.hareketTs, urunler: o.urunler || [], toplam: Number(o.toplam), mutfakNotu: o.mutfakNotu || '', personelAd: o.personelAd || null }]));
    setCariDuzeltmeler((prev) => [...(yeniKayit ? [yeniKayit] : []), ...prev.map((d) => (d.id === dz.id ? { ...d, geriAlindi: true } : d))]);
    return { ok: true };
  }

  // ================== PAKETÇİ MOBİL PANELİ ==================
  // Bu fonksiyonların hiçbiri satış/cari kaydını DEĞİŞTİRMEZ — sadece "bildirim" oluşturur,
  // yönetici onaylayana/reddedene kadar ayrı bir katmanda bekler.

  async function uploadTeslimatFoto(file) {
    if (!file) return null;
    const ext = file.name.split('.').pop() || 'jpg';
    const path = `${Date.now()}-${Math.floor(Math.random() * 100000)}.${ext}`;
    const { error } = await supabase.storage.from('teslimat-fotograflari').upload(path, file);
    if (error) {
      console.error('fotoğraf yüklenemedi:', error.message);
      return null;
    }
    const { data } = supabase.storage.from('teslimat-fotograflari').getPublicUrl(path);
    return data?.publicUrl || null;
  }

  // Paketçi "Teslim Ettim" / "Kısmi Ödeme Aldım" gönderince çağrılır. Oluşan kaydı (id ile
  // birlikte) geri döner — paketçi ekranı bunu "son 5 işlem" geri-al listesinde tutar.
  async function submitPaketTeslimat({ paketAdi, tip, tutar, odemeYontemi, notMetni, fotoUrl, paketciAdi, odemeTarihi = null, odemeTarihiBelirsiz = false }) {
    const ts = Date.now();
    const row = {
      paket_adi: paketAdi, tip, tutar: tutar ?? null, odeme_yontemi: odemeYontemi || null,
      not_metni: notMetni || null, foto_url: fotoUrl || null, paketci_adi: paketciAdi, durum: 'bekliyor', ts,
      odeme_tarihi: odemeTarihi || null, odeme_tarihi_belirsiz: !!odemeTarihiBelirsiz,
    };
    const { data, error } = await supabase.from('paket_teslimatlari').insert(row).select().single();
    if (error) {
      console.error('teslimat bildirilemedi:', error.message);
      return null;
    }
    const created = rowToPaketTeslimat(data);
    setPaketTeslimatlari((prev) => [created, ...prev]);
    return created;
  }

  // Mükerrer ödeme bildirimi koruması (14 Aralık Gemo: paketçi 3 sn arayla iki kez gönderdi, ikisi de onaylandı).
  // 1) Aynı bildirim gönderilirken ikinci basış hiç işlenmez. 2) Aynı cariye aynı tip+tutarda 10 dk içinde
  // bekleyen bildirim varsa (başka telefondan bile) yenisi yazılmaz, { mukerrer: true } döner.
  const gonderilenCariBildirimleri = useRef(new Set());
  async function submitCariTeslimatBildirim({ cariId, tip, tutar, odemeYontemi, notMetni, fotoUrl, paketciAdi }) {
    const anahtar = `${cariId}|${tip}|${Number(tutar)}`;
    if (gonderilenCariBildirimleri.current.has(anahtar)) return { mukerrer: true };
    gonderilenCariBildirimleri.current.add(anahtar);
    try {
      return await cariBildirimYaz({ cariId, tip, tutar, odemeYontemi, notMetni, fotoUrl, paketciAdi });
    } finally {
      gonderilenCariBildirimleri.current.delete(anahtar);
    }
  }
  async function cariBildirimYaz({ cariId, tip, tutar, odemeYontemi, notMetni, fotoUrl, paketciAdi }) {
    const ts = Date.now();
    const { data: ayni, error: kontrolHata } = await supabase.from('cari_teslimat_bildirimleri').select('id')
      .eq('cari_id', cariId).eq('tip', tip).eq('tutar', tutar).eq('durum', 'bekliyor')
      .gte('ts', ts - 10 * 60 * 1000).limit(1);
    if (!kontrolHata && (ayni || []).length > 0) return { mukerrer: true, id: ayni[0].id };
    const row = {
      cari_id: cariId, tip, tutar, odeme_yontemi: odemeYontemi,
      not_metni: notMetni || null, foto_url: fotoUrl || null, paketci_adi: paketciAdi, durum: 'bekliyor', ts,
    };
    const { data, error } = await supabase.from('cari_teslimat_bildirimleri').insert(row).select().single();
    if (error) {
      console.error('cari ödeme bildirilemedi:', error.message);
      return null;
    }
    const created = rowToCariTeslimatBildirim(data);
    setCariTeslimatBildirimleri((prev) => [created, ...prev]);
    return created;
  }

  // Paketçinin KENDİ az önce yaptığı işlemi geri alması için (henüz onaylanmamışsa).
  function deletePaketTeslimat(id) {
    setPaketTeslimatlari((prev) => prev.filter((p) => p.id !== id));
    supabase.from('paket_teslimatlari').delete().eq('id', id).then(({ error }) => {
      if (error) console.error('geri alınamadı:', error.message);
    });
  }
  function deleteCariTeslimatBildirim(id) {
    setCariTeslimatBildirimleri((prev) => prev.filter((c) => c.id !== id));
    supabase.from('cari_teslimat_bildirimleri').delete().eq('id', id).then(({ error }) => {
      if (error) console.error('geri alınamadı:', error.message);
    });
  }

  // ---- Boş Var bildirimleri ----
  async function submitBosvarBildirim({ paketAdi, paketciAdi }) {
    const ts = Date.now();
    const row = { paket_adi: paketAdi, paketci_adi: paketciAdi, durum: 'bekliyor', ts };
    const { data, error } = await supabase.from('bosvar_bildirimleri').insert(row).select().single();
    if (error) { console.error('bosvar bildirilemedi:', error.message); return null; }
    const created = rowToBosvar(data);
    setBosvarBildirimleri((prev) => [created, ...prev]);
    return created;
  }
  function deleteBosvarBildirim(id) {
    setBosvarBildirimleri((prev) => prev.filter((b) => b.id !== id));
    supabase.from('bosvar_bildirimleri').delete().eq('id', id).then(({ error }) => {
      if (error) console.error('bosvar geri alınamadı:', error.message);
    });
  }
  function clearBosvarBildirimleriFor(paketAdi) {
    setBosvarBildirimleri((prev) => prev.filter((b) => b.paketAdi !== paketAdi));
    supabase.from('bosvar_bildirimleri').delete().eq('paket_adi', paketAdi).then(({ error }) => {
      if (error) console.error('bosvar temizlenemedi:', error.message);
    });
  }
  function setBosvarTik(paketAdi, deger) {
    setTableBosvars((prev) => {
      const next = { ...prev };
      if (deger) next[paketAdi] = true; else delete next[paketAdi];
      return next;
    });
    setOrderItemsRemote(paketAdi, orders[paketAdi] || [], { bosvar: deger });
  }

  // ---- Boş Var kayıtları (Salon/Alt Salon/Hızlı Satış — ödeme sonrası, satıştan bağımsız) ----
  async function submitBosvarKaydi(adresNot) {
    const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    const ts = Date.now();
    const row = { id, adres_not: adresNot, durum: 'bekliyor', ts };
    setBosvarKayitlari((prev) => [rowToBosvarKaydi(row), ...prev]);
    const { error } = await supabase.from('bosvar_kayitlari').insert(row);
    if (error) console.error('boş var kaydedilemedi:', error.message);
    return { success: !error };
  }
  function paketciBosvarAldi(id) {
    const updated_ts = Date.now();
    setBosvarKayitlari((prev) => prev.map((b) => (b.id === id ? { ...b, durum: 'alindi', updatedTs: updated_ts } : b)));
    supabase.from('bosvar_kayitlari').update({ durum: 'alindi', updated_ts }).eq('id', id).then(({ error }) => {
      if (error) console.error('boş var güncellenemedi:', error.message);
    });
  }
  function paketciBosvarAlamadi(id, not) {
    const updated_ts = Date.now();
    setBosvarKayitlari((prev) => prev.map((b) => (b.id === id ? { ...b, durum: 'bekliyor', paketciNotu: not, updatedTs: updated_ts } : b)));
    supabase.from('bosvar_kayitlari').update({ durum: 'bekliyor', paketci_notu: not, updated_ts }).eq('id', id).then(({ error }) => {
      if (error) console.error('boş var güncellenemedi:', error.message);
    });
  }

  // Mutfağa Not ekranındaki hazır not butonları — tüm cihazlarda görünür.
  function addMutfakHazirNot(metin) {
    if (!metin.trim()) return;
    const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    const row = { id, metin: metin.trim() };
    setMutfakHazirNotlar((prev) => [...prev, row]);
    supabase.from('mutfak_hazir_notlar').insert({ id, metin: row.metin }).then(({ error }) => {
      if (error) console.error('hazır not eklenemedi:', error.message);
    });
  }
  function deleteMutfakHazirNot(id) {
    setMutfakHazirNotlar((prev) => prev.filter((n) => n.id !== id));
    supabase.from('mutfak_hazir_notlar').delete().eq('id', id).then(({ error }) => {
      if (error) console.error('hazır not silinemedi:', error.message);
    });
  }

  // ---- Yönetici onay/red (ana panelden) ----
  function onaylaPaketTeslimat(id) {
    const onayTs = Date.now();
    setPaketTeslimatlari((prev) => prev.map((p) => (p.id === id ? { ...p, durum: 'onaylandi', onayTs } : p)));
    supabase.from('paket_teslimatlari').update({ durum: 'onaylandi', onay_ts: onayTs }).eq('id', id).then(({ error }) => {
      if (error) console.error(error.message);
    });
  }
  function reddetPaketTeslimat(id, onayNotu) {
    const onayTs = Date.now();
    setPaketTeslimatlari((prev) => prev.map((p) => (p.id === id ? { ...p, durum: 'reddedildi', onayNotu, onayTs } : p)));
    supabase.from('paket_teslimatlari').update({ durum: 'reddedildi', onay_notu: onayNotu, onay_ts: onayTs }).eq('id', id).then(({ error }) => {
      if (error) console.error(error.message);
    });
  }
  // Onaylama: SADECE burada gerçek bir cari ödemesi oluşur ve bakiye düşer. Paketçinin
  // bildirimi kendi başına ASLA cari verisini etkilemez — onay bu ayrımın tek geçidi.
  const onaylanmaktaOlanBildirimler = useRef(new Set());
  async function onaylaCariTeslimatBildirim(id, odemeTur) {
    const bildirim = cariTeslimatBildirimleri.find((c) => c.id === id);
    if (!bildirim || !odemeTur) return;
    // Aynı bildirim iki kez onaylanamaz (çift tıklama / iki kasa).
    if (onaylanmaktaOlanBildirimler.current.has(id)) return;
    onaylanmaktaOlanBildirimler.current.add(id);
    setCariTeslimatBildirimleri((prev) => prev.filter((c) => c.id !== id));
    supabase.from('cari_teslimat_bildirimleri').delete().eq('id', id).then(({ error }) => {
      if (error) console.error(error.message);
    });
    // Gerçek ödeme kaydı — bakiyeyi düşüren tek yer burası.
      const kalanBakiye = Math.round((getCariBakiye(bildirim.cariId) - bildirim.tutar) * 100) / 100;    const eklenenOdeme = await addCariOdeme(bildirim.cariId, { tutar: bildirim.tutar, tur: odemeTur });
    setSalesHistory((prev) => [
      { id: Date.now() * 1000 + Math.floor(Math.random() * 1000), ts: Date.now(), table: cariler.find((c) => c.id === bildirim.cariId)?.ad || '', amount: bildirim.tutar, method: `TAHSİLAT_${odemeTur}`, itemsCount: 0, date: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) },
      ...prev,
    ]);
    if (kalanBakiye === 0) {
      archiveCari(bildirim.cariId, bildirim.tutar, eklenenOdeme);
    }
  }
  function reddetCariTeslimatBildirim(id, onayNotu) {
    const onayTs = Date.now();
    setCariTeslimatBildirimleri((prev) => prev.map((c) => (c.id === id ? { ...c, durum: 'reddedildi', onayNotu, onayTs } : c)));
    supabase.from('cari_teslimat_bildirimleri').update({ durum: 'reddedildi', onay_notu: onayNotu, onay_ts: onayTs }).eq('id', id).then(({ error }) => {
      if (error) console.error(error.message);
    });
  }

  return {
    products,
    refetchMenuData,
    broadcastMenuChanged,
    toggleProductStatus,
    bulkSetCategoryStatus,
    applyMutfakMenusu,
    addProduct,
    yeniTatliEkle,
    updateProduct,
    bulkUpdateProducts,
    bulkUpdateCategories,
    bulkUpdateSubcategories,
    deleteProduct,
    setAzPorsiyon,
    categories,
    addCategory,
    updateCategoryMeta,
    subcategories,
    addSubcategory,
    updateSubcategoryMeta,
    storeSettings,
    updateStoreSettings,
    favorites,
    toggleFavorite,
    allTables,
    packages,
    removePackageRecord,
    openPackage,
    orders,
    addOrderItem,
    removeOrderItem,
    updateOrderItem,
    setOrderItemsRemote,
    tableNotes,
    setTableNotes,
    updateTableNote,
    saveTableNoteNow,
    tableDiscounts,
    setTableDiscounts,
    tableOpenedAt,
    salesHistory,
    setSalesHistory,
    soldItems,
    logSoldItems,
    getTableTotal,
    actionHistory,
    undoLastAction,
    transferTable,
    mergeTable,
    closeTableWithPayment,
    odemeOncesiKontrol,
    tazele: () => tazeleRef.current(),
    announceViewingTable,
    clearViewingTable,
    isTableOccupiedElsewhere,
    presenceMap,
    dataLoaded,
    cariler,
    cariHareketler,
    cariDuzeltmeler,
    silCariHareket,
    guncelleCariHareket,
    geriAlSilinenCariHareket,
    cariOdemeler,
    cariFaturalar,
    cariGecmis,
    getCariBakiye,
    getCariSonHareket,
    getCariSonOdeme,
    addCari,
    updateCari,
    deleteCari,
    addCariHareket,
    addCariOdeme,
    cariPersonel,
    addCariPersonel,
    deleteCariPersonel,
    addCariFatura,
    platformBorcKapat,
    cariOdemeYap,
    faturaKontrolYaz,
    geriAlFatura,
    futuraTamOde,
    futuraKismiOde,
    faturaTutarDuzelt,
    deleteCariHareketler,
    deleteCariOdemeler,
    getCariFaturalanmamisTutar,
    archiveCari,
    paketTeslimatlari,
    cariTeslimatBildirimleri,
    uploadTeslimatFoto,
    submitPaketTeslimat,
    submitCariTeslimatBildirim,
    deletePaketTeslimat,
    deleteCariTeslimatBildirim,
    mutfakHazirNotlar,
    addMutfakHazirNot,
    deleteMutfakHazirNot,
    ekmekStok,
    ekmekStokEkle,
    ekmekStoktanDus,
    harcamaTaslagi,
    saveHarcamaTaslagi,
    clearHarcamaTaslagi,
    onaylaPaketTeslimat,
    reddetPaketTeslimat,
    onaylaCariTeslimatBildirim,
    reddetCariTeslimatBildirim,
    bosvarBildirimleri,
    bosvarKayitlari,
    submitBosvarKaydi,
    paketciBosvarAldi,
    paketciBosvarAlamadi,
    submitBosvarBildirim,
    deleteBosvarBildirim,
    tableBosvars,
    setBosvarTik,
  };
}