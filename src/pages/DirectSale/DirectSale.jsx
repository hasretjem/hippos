import { WebSiparisSerit } from '../../web/WebSiparisler';
import { HizliMenuDugmesi } from '../../web/HizliMenu';
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import './DirectSale.css';
import { TL, QUICK_SALE, bakiyeYazi } from '../../hooks/useHipposData';
import { supabase } from '../../services/supabase';
import {
  Pencil, ArrowLeftRight, Link2, ClipboardPaste, X, StickyNote, PackageOpen,
  Percent, Banknote, CreditCard, UtensilsCrossed, BookOpen, Printer, Undo2,
  Trash2, Star, Check, AlertTriangle, Wallet, Send, ChevronDown, ChevronUp, ArrowLeft, Package, Calculator, Delete,
  MessageCircle, Building2, User, MapPin, Phone, ReceiptText, ArrowRight } from 'lucide-react';
import ProductButton, { getDisplayName } from '../../components/ProductButton';
import { resolveButtonStyle } from '../../constants/themeDefaults';
import PaketFotolari from './PaketFotolari';
import BosVarPanel from '../../components/bosvar/BosVarPanel';
import OdemeTarihiSecici from '../../components/OdemeTarihi/OdemeTarihiSecici';
import useIsMobile, { panoyaKopyala } from '../../hooks/useIsMobile';
import { bugunAnahtar, trTarih, odemeSecimiGecerli } from '../../utils/odemeTarihi';
import '../../components/bosvar/bosvar.css';
import OnlineSatis from '../OnlineSiparis/OnlineSatis';
import { ekmekUrunuMu } from '../../web/webMenu';
import OnlineFis from '../OnlineSiparis/OnlineFis';
import FisSablonu from '../../components/FisSablonu';
import WebFis, { webFisMi } from '../../web/WebFis';
import { webNotunuAyir, webMusteriBilgisi, telAnahtar } from '../../web/webMenu';
import { MusteriKutusu } from '../../web/MusteriKarti';
import { cariAcIste } from '../../utils/cariAc';
import { yeniKalemId } from '../../utils/kalemId';
import useMusteriOzet from '../../web/musteriOzet';
import { mesgulAyarla } from '../../services/surum';
import { odemeAcBekliyor, odemeAcBitir } from '../../tezgah/odemeAc';
import { OTO_YAZDIR_OLAY, yazdirAl } from '../../web/otoYazdir';
import { ONLINE_KATEGORI, ONLINE_ETIKET, kalemYerlestir, kurus, netDagit, notaSiparisNoEkle, onlineFiyatla, onlineOzet, odemeYemekMarkasi, siparisNoBul, yemekKartiOzet, musteriTutariKalem } from '../OnlineSiparis/olSatis';
import { YEMEK_KARTLARI } from '../../constants/yemekKartlari';
import usePlatformLogolari from '../../hooks/usePlatformLogolari';

export default function DirectSale({ data, selectedTable, setSelectedTable, onNavigate }) {
  // Perpa Sandviç sitesi: ürün düğmesine 1 sn basılı tut → tükendi (kasada satış serbest)
  const webTk = (p) => (data.web?.aktif ? data.web.tukendi(p) : false);
  const webTkDegis = data.web?.aktif ? data.web.tukendiDegis : null;
  // Ekmeklerde süreli tükendi (⏱ 5/10/15/20 dk)
  const webSure = (p) => (data.web?.aktif && data.web.tukendiSureVer && ekmekUrunuMu(p) ? data.web.tukendiSureVer : null);
  const webKalan = (p) => (data.web?.aktif && data.web.tukendiKalanDk ? data.web.tukendiKalanDk(p) : null);
  // Hızlı stok: rozete dokun → 1–7 adet; satışta düşer, adisyondan silinince geri artar
  const webStok = (p) => (data.web?.aktif && data.web.stokKalan ? data.web.stokKalan(p) : null);
  const webStokSec = data.web?.aktif && data.web.stokSec ? data.web.stokSec : null;
  const webRef = useRef(data.web);
  webRef.current = data.web;
  const stokGeriVer = (items) => { (items || []).forEach((i) => { if (i?.hs != null) webRef.current?.stokArtir?.(i.hs); }); };
  const {
    products,
    favorites,
    toggleFavorite,
    allTables,
    orders,
    dataLoaded,
    setOrderItemsRemote,
    tableNotes,
    setTableNotes,
    updateTableNote,
    saveTableNoteNow,
    tableDiscounts,
    setTableDiscounts,
    setSalesHistory,
    logSoldItems,
    getTableTotal,
    categories: rawCategories,
    subcategories,
    announceViewingTable,
    clearViewingTable,
    isTableOccupiedElsewhere,
    paketTeslimatlari,
    onaylaPaketTeslimat,
    reddetPaketTeslimat,
    bosvarBildirimleri,
    tableBosvars,
    setBosvarTik,
    submitBosvarKaydi,
    presenceMap,
    cariler,
    addCari,
    updateCari,
    addCariHareket,
    getCariBakiye,
    cariPersonel,
  } = data;

  // Ürünün bağlı olduğu kategori objesini bulur — renk/italik/ikon fallback zinciri için.
  const categoryByName = useMemo(() => {
    const map = {};
    (rawCategories || []).forEach((c) => { map[c.name] = c; });
    return map;
  }, [rawCategories]);
  function getCategoryFor(product) {
    return categoryByName[product.kategori] || null;
  }

  // ---- Ekran durumu ----
  const categories = useMemo(() => {
    const sorted = [...rawCategories].sort((a, b) => a.menuSirasi - b.menuSirasi || a.name.localeCompare(b.name, 'tr'));
    return sorted.map((c) => c.name);
  }, [rawCategories]);
  // Açılış kategorisi: bu cihaza (localStorage) özel, PC'ler arası paylaşılmaz.
  // Kullanıcı bir alt kategori başlığındaki yıldıza basınca o ANA kategori kaydedilir.
  const [defaultCategory, setDefaultCategoryState] = useState(() => {
    try { return localStorage.getItem('hippos_default_category') || ''; } catch { return ''; }
  });
  function setDefaultCategory(cat) {
    setDefaultCategoryState(cat);
    try { localStorage.setItem('hippos_default_category', cat); } catch { /* localStorage kapalıysa sessizce geç */ }
  }
  const [activeCategory, setActiveCategory] = useState('');
  useEffect(() => {
    // Kategoriler ilk yüklendiğinde (ya da hepsi silinip yeniden geldiğinde) sıradaki
    // en küçük kategoriyi otomatik seç — kullanıcı bir "açılış kategorisi" kaydettiyse
    // (yıldız ile, bu cihaza özel) onu, yoksa ilk kategoriyi kullan.
    if (!activeCategory && categories.length > 0) {
      const tercih = defaultCategory && categories.includes(defaultCategory) ? defaultCategory : categories[0];
      setActiveCategory(tercih);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories, activeCategory]);
  const [searchQuery, setSearchQuery] = useState('');
  const [payMode, setPayMode] = useState(false);
  const [showChangeCalc, setShowChangeCalc] = useState(false);
  const [receivedAmount, setReceivedAmount] = useState('');
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [occupiedConfirmTable, setOccupiedConfirmTable] = useState(null);
  const tablePickerListRef = useRef(null);
  const productsScrollRef = useRef(null);
  const bigColScrollRef = useRef(null);
  const smallColScrollRef = useRef(null);

  // Aşağı/yukarı bastıkça, o an görünen kadarlık bir "sayfa" ileri/geri kayar — yani şu an
  // ekranda duran satırlar tamamen kaybolup hemen altındaki (ya da üstündeki) satırlar gelir.
  function scrollByPage(ref, direction) {
    if (ref.current) {
      ref.current.scrollBy({ top: direction * ref.current.clientHeight, behavior: 'smooth' });
    }
  }

  const [numpadOpen, setNumpadOpen] = useState(false);
  const numpadInputRef = useRef(null);

  // ================== YEREL TASLAK (draftItems) ==================
  // Masaya girdiğimizde o masanın o anki hâli taslak olarak yüklenir. Ürün ekleme/silme/
  // değiştirme SIRASINDA hiçbir şey Supabase'e yazılmaz — tamamen yerel, anında, beklemesiz.
  // Sadece masadan ÇIKARKEN (başka masa seçilince, Gönder ile Masalar'a geçilince, ya da
  // sayfadan tamamen ayrılınca) taslak TEK SEFERDE Supabase'e yazılır ve diğer cihazlara
  // o zaman yansır. Bu, sık sık anlık senkrona ihtiyaç duymayan gerçek kullanım şekline
  // (bir masada tek kişi çalışır, bitirince gönderir) çok daha uygun ve çok daha hızlı.
  //
  // İSTİSNA — Hızlı Satış (⚡): bu bir "masa" DEĞİL. Her cihazın kendine ait, tamamen
  // bağımsız/yerel bir oturumu var. Supabase'e ASLA yazılmaz, kilitlenmez, diğer cihazlarla
  // paylaşılmaz. Gönder/Ödeme Al ile satış GERÇEK bir kayıt olur (sales_history/Sheets),
  // ama "masa" olarak hiçbir yerde saklanmaz.
  const [draftItems, setDraftItems] = useState(() => (selectedTable === QUICK_SALE ? [] : orders[selectedTable] || []));
  const draftItemsRef = useRef(draftItems);
  useEffect(() => {
    draftItemsRef.current = draftItems;
  }, [draftItems]);
  // Yarım sepet (gönderilmemiş / ödenmemiş) varken Hippos yeni sürüm için kendini yenilemesin
  useEffect(() => {
    const yuklenen = yuklenenRef.current || [];
    mesgulAyarla('satis', draftItems !== yuklenenRef.current && !(draftItems.length === 0 && yuklenen.length === 0));
  }, [draftItems]);
  useEffect(() => () => mesgulAyarla('satis', false), []);

  const tableNotesRef = useRef(tableNotes);
  useEffect(() => {
    tableNotesRef.current = tableNotes;
  }, [tableNotes]);
  const tableDiscountsRef = useRef(tableDiscounts);
  useEffect(() => {
    tableDiscountsRef.current = tableDiscounts;
  }, [tableDiscounts]);

  const prevTableRef = useRef(selectedTable);
  // Taşıma/birleştirme sonrası hedef masanın GÜNCEL (henüz Supabase'ten yankısı gelmemiş)
  // içeriğini elle taslağa yazdığımızda, aşağıdaki "masa değişince yükle" efektinin bunu
  // ESKİ (henüz güncellenmemiş) orders[table] ile EZMESİNİ önlemek için kullanılır.
  const skipNextDraftLoadRef = useRef(false);
  // Taslağa en son sunucudan (orders) yüklenen dizi. Taslak hâlâ bu diziyse kullanıcı dokunmamıştır:
  // sunucudan yeni içerik gelirse taslak onu izler, çıkarken de boş/eski taslak geri yazılmaz.
  const yuklenenRef = useRef(null);
  function taslagiYukle(liste) {
    yuklenenRef.current = liste;
    setDraftItems(liste);
  }

  function flushDraftToSupabase(table, items) {
    if (!table || table === QUICK_SALE) return; // Hızlı Satış hiçbir zaman Supabase'e yazılmaz
    if (items === yuklenenRef.current) return; // kullanıcı taslağa dokunmadı: sunucudakini ezme
    const baseline = orders[table] || [];
    const noteBaseline = tableNotesRef.current[table] || '';
    const discountBaseline = tableDiscountsRef.current[table] || { type: null, value: 0 };
    const itemsChanged = JSON.stringify(baseline) !== JSON.stringify(items);
    if (!itemsChanged) return; // ürün değişmediyse yazma (not/indirim ayrı, kendi debounce'unda gider)
    // Not/indirimi de AYNI yazmaya dahil ediyoruz — aksi halde ürün yazması ile ayrı giden
    // (debounce'lu) not yazması arasında yarış durumu oluşup not "kendiliğinden silinmiş" gibi
    // görünebiliyordu (biri diğerinin üstüne, eski veriyle yazabiliyordu).
    setOrderItemsRemote(table, items, {
      note: noteBaseline,
      discount: discountBaseline,
      ...(items.length === 0 ? { openedAt: null } : {}),
    });
  }

  // Masa değişince: ÖNCEKİ masanın taslağını gönder, sonra YENİ masanın güncel halini yükle
  // (taşıma/birleştirme az önce elle doğru taslağı verdiyse bu adım atlanır).
  useEffect(() => {
    const leaving = prevTableRef.current;
    if (leaving && leaving !== selectedTable) {
      flushDraftToSupabase(leaving, draftItemsRef.current);
    }
    if (skipNextDraftLoadRef.current) {
      skipNextDraftLoadRef.current = false;
    } else {
      taslagiYukle(selectedTable === QUICK_SALE ? [] : orders[selectedTable] || []);
    }
    if (selectedTable !== QUICK_SALE) announceViewingTable(selectedTable); // Hızlı Satış kilitlenmez
    prevTableRef.current = selectedTable;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTable]);

  // Sayfa ilk açıldığında Supabase verisi henüz gelmemiş olabilir — geldiği an (dataLoaded
  // true olunca) taslağı bir kez daha gerçek veriyle eşitliyoruz (henüz kimse bir şey
  // eklemediyse). Böylece "boş görünüp aslında dolu olan masa" riski ortadan kalkar.
  const hasResyncedAfterLoadRef = useRef(false);
  useEffect(() => {
    if (dataLoaded && !hasResyncedAfterLoadRef.current) {
      hasResyncedAfterLoadRef.current = true;
      if (selectedTable !== QUICK_SALE) taslagiYukle(orders[selectedTable] || []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataLoaded]);

  // Masaya girildiğinde içerik henüz gelmemişse (ör. web siparişi onaylanıp hemen açıldığında)
  // ya da başka kasadan değiştiyse: kullanıcı taslağa dokunmadıysa sunucudaki güncel içeriği al.
  const sunucuIcerik = selectedTable === QUICK_SALE ? null : orders[selectedTable];
  // Kasa bu masada ürün eklerken tezgah da aynı masaya yazarsa: tezgahın yeni ürünleri taslağa katılır,
  // yoksa masadan çıkarken taslak onların üstüne yazardı. Bir kez görülen ürün (silinse/ödense bile) geri gelmez.
  const gorulenRef = useRef({ masa: null, idler: new Set() });
  useEffect(() => {
    if (gorulenRef.current.masa !== selectedTable) gorulenRef.current = { masa: selectedTable, idler: new Set() };
    const { idler } = gorulenRef.current;
    draftItems.forEach((i) => idler.add(String(i.id)));
    if (selectedTable === QUICK_SALE || !sunucuIcerik) return;
    if (draftItems === yuklenenRef.current) { sunucuIcerik.forEach((i) => idler.add(String(i.id))); return; }
    const yeni = sunucuIcerik.filter((i) => i.tz && !idler.has(String(i.id)));
    if (yeni.length === 0) return;
    yeni.forEach((i) => idler.add(String(i.id)));
    setDraftItems((prev) => [...prev, ...yeni]);
  }, [draftItems, sunucuIcerik, selectedTable]);
  useEffect(() => {
    if (selectedTable === QUICK_SALE || !sunucuIcerik) return;
    if (draftItemsRef.current !== yuklenenRef.current || draftItems !== yuklenenRef.current) return;
    if (sunucuIcerik === yuklenenRef.current) return;
    taslagiYukle(sunucuIcerik);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sunucuIcerik]);

  // Sayfadan tamamen ayrılınca (Masalar/Ayarlar'a geçince): son taslağı gönder, kilidi bırak.
  useEffect(() => {
    return () => {
      flushDraftToSupabase(prevTableRef.current, draftItemsRef.current);
      if (prevTableRef.current !== QUICK_SALE) clearViewingTable();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Masa/paket ödemeyle tamamen kapanınca Masalar'a dön (Hızlı Satış hariç). Bir sonraki çizimde
  // yapılır: taslak/not ref'leri güncellenmiş olsun, ayrılırken eski ürünler geri yazılmasın.
  const [masayaDon, setMasayaDon] = useState(false);
  useEffect(() => {
    if (!masayaDon) return;
    setMasayaDon(false);
    onNavigate('tables');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masayaDon]);

  useEffect(() => {
    if (numpadOpen) {
      const t = setTimeout(() => numpadInputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [numpadOpen]);
  const [numpadValue, setNumpadValue] = useState('');

  const [priceModal, setPriceModal] = useState(null); // { item, value }
  const [genericModal, setGenericModal] = useState(null);
  const [kitchenNoteModal, setKitchenNoteModal] = useState(false);
  const [kitchenNoteText, setKitchenNoteText] = useState('');
  const [kitchenQuickNotes, setKitchenQuickNotes] = useState([]);

  // Mutfağa not hızlı notlarını çek
  React.useEffect(() => {
    supabase.from('ds_kitchen_quick_notes').select('*').order('created_at', { ascending: false }).then(({ data: qdata }) => {
      if (qdata) setKitchenQuickNotes(qdata);
    });
  }, [kitchenNoteModal]);

  async function saveKitchenQuickNote() {
    if (!kitchenNoteText.trim()) return;
    const { data: qdata } = await supabase.from('ds_kitchen_quick_notes').insert({ note: kitchenNoteText.trim() }).select().single();
    if (qdata) setKitchenQuickNotes((prev) => [qdata, ...prev]);
  }

  async function deleteKitchenQuickNote(id) {
    await supabase.from('ds_kitchen_quick_notes').delete().eq('id', id);
    setKitchenQuickNotes((prev) => prev.filter((n) => n.id !== id));
  }

  function confirmKitchenNote() {
    if (!kitchenNoteText.trim()) return;
    setDraftItems((prev) => [...prev, { id: yeniKalemId(), ad: kitchenNoteText.trim(), fiyat: 0, selected: false, note: true }]);
    setKitchenNoteText('');
    setKitchenNoteModal(false);
  } // { title, showInput, showSelect, selectOptions, placeholder, onConfirm }
  const [favModalOpen, setFavModalOpen] = useState(false);
  const [favModalCategory, setFavModalCategory] = useState('Tümü');
  const [favModalSearch, setFavModalSearch] = useState('');
  const [toast, setToast] = useState('');
  const [fotolarAcik, setFotolarAcik] = useState(false); // paketçi fotoğrafları penceresi
  const kismiOnaylandi = useRef(false); // bu pencerede kısmi ödeme onaylandı mı
  const odemeOtoAcildi = useRef(0); // ödeme penceresi foto onayıyla ne zaman açıldı

  const currentOrder = draftItems;
  // Telefon görünümü: sipariş paneli alttan açılan çekmece olur (masaüstünde kullanılmaz)
  const mobil = useIsMobile();
  const [mSepetAcik, setMSepetAcik] = useState(false);

  function getCurrentDraftTotal() {
    const subtotal = currentOrder.reduce((s, i) => s + (i.note ? 0 : i.fiyat), 0);
    const d = tableDiscounts[selectedTable];
    let discount = 0;
    if (d && d.value > 0) {
      discount = d.type === 'percent' ? (subtotal * d.value) / 100 : d.value;
    }
    return Math.max(0, subtotal - discount);
  }

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 1500);
  }

  const subtotal = currentOrder.reduce((s, i) => s + (i.note ? 0 : i.fiyat), 0);
  const discountObj = tableDiscounts[selectedTable];
  const discountAmount = discountObj && discountObj.value > 0
    ? (discountObj.type === 'percent' ? (subtotal * discountObj.value) / 100 : discountObj.value)
    : 0;
  const finalTotal = Math.max(0, subtotal - discountAmount);
  const selectedItems = currentOrder.filter((i) => i.selected);
  const selectedTotal = selectedItems.reduce((s, i) => s + i.fiyat, 0);
  const isOrderEmpty = currentOrder.length === 0;

  // ---- Ürün işlemleri — TAMAMEN YEREL, Supabase'e masadan çıkınca yazılır ----
  // Online siparişi olan masaya Soğuk Sandviç'ten ürün eklenirken uyar (ekstralar platform fiyatıyla Online sipariş › Ekstralar'dan eklenmeli).
  const selectedTableRef = useRef(selectedTable);
  selectedTableRef.current = selectedTable;
  const onlineSiparisVarRef = useRef(false);
  onlineSiparisVarRef.current = draftItems.some((i) => i.online);
  const [onlineUyari, setOnlineUyari] = useState(null); // eklenmek istenen ürün
  const [onlineSekmeIstegi, setOnlineSekmeIstegi] = useState(null); // { sekme, n }

  const addProductToOrder = useCallback((product, uyariAtla = false) => {
    // Online siparişin içine dükkân ürünü eklenemez (dükkân fiyatıyla girip cari tutarını bozuyordu). Fiyatsız not kalemleri serbest.
    if (!uyariAtla && Number(product.fiyat) > 0 && onlineSiparisVarRef.current) {
      setOnlineUyari(product);
      return;
    }
    const newItem = {
      id: yeniKalemId(),
      ad: product.ad,
      satisAdi: product.satisAdi,
      fiyat: product.fiyat,
      kategori: product.kategori,
      altKategori: product.altKategori,
      selected: false,
      note: product.fiyat === 0,
      bicakGerekli: !!product.bicakGerekli,
      ekmekGerekli: !!product.ekmekGerekli,
    };
    // Hızlı stoklu ürün: bir adet düşer, kalem işaretlenir (silinirse geri artar)
    const w = webRef.current;
    const sk = w?.aktif && w.stokAnahtari ? w.stokAnahtari(product) : null;
    if (sk != null && w.stokDus(sk)) newItem.hs = sk;
    setDraftItems((prev) => [...prev, newItem]);
  }, []);

  function removeItem(id) {
    stokGeriVer(draftItemsRef.current.filter((i) => i.id === id || i.online?.ustId === id));
    // "Kendi Sandviçini Oluştur" kalemi silinince ona bağlı ekstralar da silinir.
    setDraftItems((prev) => onlineFiyatla(prev.filter((i) => i.id !== id && i.online?.ustId !== id)));
  }

  // ---- Online sipariş (Yemeksepeti vb.) ----
  const onlineAktif = activeCategory === ONLINE_KATEGORI && !searchQuery;
  const onlineEkle = useCallback((kalemler) => {
    setDraftItems((prev) => onlineFiyatla(kalemYerlestir(prev, kalemler)));
  }, []);
  // Malzeme eklenen / düzenlenen sandviç: { id, bugu }. bugu: "Düzenle"ye basıldı, ekranın geri kalanı buğulanır.
  const [onlineDuzen, setOnlineDuzen] = useState(null);
  useEffect(() => { setOnlineDuzen(null); }, [selectedTable]);
  useEffect(() => {
    if (onlineDuzen && !draftItems.some((i) => i.id === onlineDuzen.id)) setOnlineDuzen(null);
  }, [draftItems, onlineDuzen]);
  function onlineDuzenle(item) {
    setActiveCategory(ONLINE_KATEGORI);
    setSearchQuery('');
    setMSepetAcik(false);
    setOnlineDuzen({ id: item.id, bugu: true });
  }
  const onlineKalemGuncelle = useCallback((id, alanlar) => {
    setDraftItems((prev) => prev.map((i) => (i.id === id ? { ...i, online: { ...i.online, ...alanlar } } : i)));
  }, []);
  // Pencereye girilen sipariş no masa notuna da yazılır (Masalar ekranında siparişi numarasından izlemek için).
  const onlineSiparisNo = useCallback((no) => {
    setTableNoteDraft((mevcut) => notaSiparisNoEkle(mevcut, no));
  }, []);

  function toggleSelectItem(id) {
    setDraftItems((prev) => prev.map((i) => (i.id === id ? { ...i, selected: !i.selected } : i)));
  }

  function handleUndoLastItem() {
    stokGeriVer(draftItemsRef.current.slice(-1));
    setDraftItems((prev) => prev.slice(0, -1));
  }

  function handleClearSelection() {
    setDraftItems((prev) => prev.map((i) => ({ ...i, selected: false })));
  }

  // "Art arda aynı ürün" vurgusu artık veride saklanmıyor, ekranda anlık hesaplanıyor
  // (bir alanı sürekli güncellemek yerine — daha az yazma, daha basit senkron).
  function isConsecutiveDuplicate(items, index) {
    if (index === 0) return false;
    const cur = items[index];
    const prev = items[index - 1];
    return !cur.note && !prev.note && !cur.online && cur.ad === prev.ad;
  }

  // ---- Masa notu — artık her harfte YAZMIYOR (realtime kotasını boşuna dolduruyordu).
  // Yerel taslakta tutulup sadece "Gönder" ikonuna ya da Enter'a basınca gönderiliyor.
  const [tableNoteDraft, setTableNoteDraft] = useState('');
  // Bu masa için EN SON bilinen "uzak" (Supabase/realtime) not değeri. Kullanıcının kendi
  // yazdığını uzaktan gelen bir güncellemenin silmemesi için kıyas noktası olarak tutuluyor.
  const sonUzakNotRef = useRef('');
  useEffect(() => {
    sonUzakNotRef.current = tableNotes[selectedTable] || '';
    setTableNoteDraft(sonUzakNotRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTable]);
  // KRİTİK: eskiden bu senkron SADECE masa değişince çalışıyordu, bu yüzden diğer kasadan
  // gelen not realtime ile doğru şekilde geldiği hâlde ekrandaki kutuya hiç yansımıyordu
  // (masadan çıkıp girince ya da F5'te görünüyordu). Artık uzak not değişince de çalışıyor.
  // KORUMA: taslak, son bilinen uzak değerden farklıysa kullanıcı o an bir şey yazıyor
  // demektir, bu durumda yazdığının üzerine YAZILMIYOR.
  useEffect(() => {
    const uzak = tableNotes[selectedTable] || '';
    if (uzak === sonUzakNotRef.current) return;
    setTableNoteDraft((mevcut) => (mevcut === sonUzakNotRef.current ? uzak : mevcut));
    sonUzakNotRef.current = uzak;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableNotes[selectedTable], selectedTable]);
  function sendTableNote() {
    updateTableNote(selectedTable, tableNoteDraft);
  }

  async function pasteToTableNote() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      setTableNoteDraft((current) => (current ? `${current} ${text}` : text));
    } catch {
      showToast('Panoya erişilemedi');
    }
  }

  async function pasteKitchenNote() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return;
      setDraftItems((prev) => [...prev, { id: yeniKalemId(), ad: text.trim(), fiyat: 0, selected: false, note: true }]);
    } catch {
      showToast('Panoya erişilemedi');
    }
  }

  // ---- Mutfak notu ekleme (genel modal ile) ----
  function openKitchenNoteModal() {
    setKitchenNoteText('');
    setKitchenNoteModal(true);
  }

  function editNoteItem(item) {
    setGenericModal({
      title: 'Notu Düzenle',
      placeholder: 'Örn: Acısız olsun / Paket saat 13:00',
      showInput: true,
      defaultValue: item.ad,
      onConfirm: (text) => {
        if (!text.trim()) return;
        setDraftItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ad: text.trim() } : i)));
      },
    });
  }

  // ---- İndirim tuşluğu ----
  function pressNumpad(val) {
    setNumpadValue((prev) => (prev === '0' ? val : prev + val));
  }
  function applyDiscount(type) {
    const val = parseFloat(numpadValue);
    if (isNaN(val) || val <= 0) return;
    setTableDiscounts((prev) => ({ ...prev, [selectedTable]: { type, value: val } }));
    setNumpadValue('');
  }

  // ---- Fiyat değiştirme modalı ----
  function openPriceModal(item) {
    setPriceModal({ item, value: item.fiyat ? item.fiyat.toString().replace('.', ',') : '' });
  }
  function pressPriceNum(val) {
    setPriceModal((pm) => {
      if (!pm) return pm;
      if (val === ',' && pm.value.includes(',')) return pm;
      // İlk rakama basınca mevcut değeri sil, yeni rakamdan başla
      if (!pm.firstKeyPressed && val !== ',') {
        return { ...pm, value: val, firstKeyPressed: true };
      }
      const next = pm.value === '0' && val !== ',' ? val : pm.value + val;
      return { ...pm, value: next, firstKeyPressed: true };
    });
  } 
  function confirmPriceModal() {
    if (!priceModal) return;
    const parsed = parseFloat(priceModal.value.replace(',', '.'));
    if (!isNaN(parsed) && parsed >= 0) {
      setDraftItems((prev) => prev.map((i) => (i.id === priceModal.item.id ? { ...i, fiyat: parsed } : i)));
    }
    setPriceModal(null);
  }

  // ---- Masa taşı / birleştir ----
  function handleTableTransfer() {
    if (currentOrder.length === 0) {
      setGenericModal({ title: 'Transfer edilecek sipariş yok!', showInput: false });
      return;
    }
    if (isTableOccupiedElsewhere(selectedTable)) {
      setGenericModal({ title: 'Bu masa şu an başka bir cihazda açık, taşıma yapılamaz!', showInput: false });
      return;
    }
    const emptyTables = allTables.filter(
      (t) => t !== selectedTable && (!orders[t] || orders[t].length === 0) && !isTableOccupiedElsewhere(t)
    );
    // En üstte "Boş paket": masayı / hızlı satışı yeni bir pakete çevirir (uygun en küçük paket no otomatik)
    const YENI_PAKET = '__yeni_paket__';
    const paketOlur = typeof data.openPackage === 'function';
    if (emptyTables.length === 0 && !paketOlur) {
      setGenericModal({ title: 'Transfer edilebilecek boş ve kilitsiz masa bulunamadı!', showInput: false });
      return;
    }
    setGenericModal({
      title: `${selectedTable} Masasını Başka Masaya Taşı`,
      showInput: false,
      showSelect: true,
      selectOptions: [
        ...(paketOlur ? [{ value: YENI_PAKET, label: '📦 Boş paket (yeni paket aç)' }] : []),
        ...emptyTables.map((t) => ({ value: t, label: `${t} [Boş]` })),
      ],
      onConfirm: (_, secilen) => {
        const targetTable = secilen === YENI_PAKET ? data.openPackage() : secilen;
        if (!targetTable) return;
        if (isTableOccupiedElsewhere(selectedTable) || isTableOccupiedElsewhere(targetTable)) {
          showToast('Masa(lar) artık kilitli, taşınamadı');
          return;
        }
        const finalItems = currentOrder;
        setOrderItemsRemote(targetTable, finalItems, {
          note: tableNotes[selectedTable] || '',
          discount: tableDiscounts[selectedTable] || { type: null, value: 0 },
        });
        setOrderItemsRemote(selectedTable, [], { note: '', discount: { type: null, value: 0 }, openedAt: null });
        // Otomatik "masadan çıkış" efektinin, biraz önce elle boşalttığımız kaynak masayı
        // TEKRAR (bayat taslakla) yazmaya çalışmasını önlemek için referansı elle ilerletiyoruz.
        prevTableRef.current = targetTable;
        // Hedef masanın Supabase'teki yankısı henüz gelmediği için, "masa değişince yükle"
        // efektinin eski (taşımadan önceki) veriyi göstermesini engelleyip, doğru sonucu
        // (sayfaya geri dönmeden, ANINDA) burada elle veriyoruz.
        skipNextDraftLoadRef.current = true;
        setSelectedTable(targetTable);
        setDraftItems(finalItems);
      },
    });
  }

  function handleTableMerge() {
    if (currentOrder.length === 0) {
      setGenericModal({ title: 'Birleştirilecek sipariş bulunmuyor!', showInput: false });
      return;
    }
    if (isTableOccupiedElsewhere(selectedTable)) {
      setGenericModal({ title: 'Bu masa şu an başka bir cihazda açık, birleştirme yapılamaz!', showInput: false });
      return;
    }
    const occupiedTables = allTables.filter(
      (t) => t !== selectedTable && orders[t] && orders[t].length > 0 && !isTableOccupiedElsewhere(t)
    );
    if (occupiedTables.length === 0) {
      setGenericModal({ title: 'Birleştirilebilecek dolu ve kilitsiz masa bulunamadı!', showInput: false });
      return;
    }
    setGenericModal({
      title: `${selectedTable} Masasını Dolu Masa İle Birleştir`,
      showInput: false,
      showSelect: true,
      selectOptions: occupiedTables.map((t) => ({ value: t, label: `${t} (${TL(getTableTotal(t))})` })),
      onConfirm: (_, targetTable) => {
        if (isTableOccupiedElsewhere(selectedTable) || isTableOccupiedElsewhere(targetTable)) {
          showToast('Masa(lar) artık kilitli, birleştirilemedi');
          return;
        }
        const finalItems = [...(orders[targetTable] || []), ...currentOrder];
        setOrderItemsRemote(targetTable, finalItems, {
          note: tableNotes[selectedTable]
            ? `${tableNotes[targetTable] ? tableNotes[targetTable] + ' | ' : ''}${tableNotes[selectedTable]}`
            : tableNotes[targetTable] || '',
        });
        setOrderItemsRemote(selectedTable, [], { note: '', discount: { type: null, value: 0 }, openedAt: null });
        prevTableRef.current = targetTable;
        // Birleştirmenin GÜNCEL sonucunu (Supabase'in yankısını beklemeden) anında göster.
        skipNextDraftLoadRef.current = true;
        setSelectedTable(targetTable);
        setDraftItems(finalItems);
      },
    });
  }

  // ---- Ödemeden önce: bu ürünler başka kasada kapatılmış mı? ----
  const [kapanmisUyari, setKapanmisUyari] = useState(null); // { masa, bitti, yerelVar }
  const odemeKontrolde = useRef(false); // cevap beklerken ikinci basış ikinci satış yazmasın
  async function kontrolluOde(devam) {
    if (odemeKontrolde.current) return;
    odemeKontrolde.current = true;
    try {
      const masa = selectedTable;
      const payable = currentOrder.filter((i) => !i.note);
      const secili = payable.filter((i) => i.selected);
      const bilinen = yuklenenRef.current || [];
      const sonuc = masa === QUICK_SALE || !data.odemeOncesiKontrol
        ? null
        : await data.odemeOncesiKontrol(masa, secili.length > 0 ? secili : payable, bilinen);
      if (selectedTableRef.current !== masa) return; // beklerken başka masaya geçildi
      if (!sonuc) { devam(); return; }
      // Sunucudaki hali al; bu kasada yeni eklenmiş (henüz gönderilmemiş) ürünler korunur.
      const bilinenIdler = new Set(bilinen.map((i) => String(i.id)));
      const yerel = draftItemsRef.current.filter((i) => !i.note && !bilinenIdler.has(String(i.id)));
      taslagiYukle(sonuc.items);
      setTableNoteDraft(sonuc.not);
      if (yerel.length > 0) setDraftItems([...sonuc.items, ...yerel]);
      setPayMode(false);
      setCariPickerOpen(false);
      setCariConfirm(null);
      setCariWaPhoneEntry(false);
      setTutarTeyit(null);
      setKapanmisUyari({ masa, bitti: sonuc.bitti, yerelVar: yerel.length > 0 });
    } finally {
      odemeKontrolde.current = false;
    }
  }

  // ---- Ödeme / yazdırma / boşaltma ----
  function handlePay(method) {
    const payable = currentOrder.filter((i) => !i.note);
    if (payable.length === 0) return;
    const selected = payable.filter((i) => i.selected);
    const toClose = selected.length > 0 ? selected : payable;
    const closedIds = new Set(toClose.map((i) => i.id));
    const totalPay = toClose.reduce((s, i) => s + i.fiyat, 0);

    // Satış kimliği ürün kalemlerine de geçiyor — fiş bağı bu.
    const satisId = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    setSalesHistory((prev) => [
      { id: satisId, ts: Date.now(), table: selectedTable, amount: totalPay, method, itemsCount: toClose.length, date: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) },
      ...prev,
    ]);
    logSoldItems(toClose, selectedTable, satisId);

    const remaining = currentOrder.filter((i) => !closedIds.has(i.id) && !i.note);
    setDraftItems(remaining);
    if (remaining.length === 0) {
      setTableDiscounts((prev) => ({ ...prev, [selectedTable]: { type: null, value: 0 } }));
      updateTableNote(selectedTable, '');
      setTableNoteDraft('');
      if (selectedTable.startsWith('Paket ')) data.removePackageRecord(selectedTable);
      if (selectedTable.startsWith('Tezgah ')) data.tezgah?.adisyonBitti(selectedTable, 'odendi');
      if (selectedTable !== QUICK_SALE) setMasayaDon(true);
    }
    showToast(`${method} ile ödeme alındı`);
    setPayMode(false);
  }

  function handleOnOdemeKalanOde(method, kalaniCariId) {
    if (!onOdemeKalan) return;
    const { tutar, toClose, closedIds, cariAdi, cariPay, totalPayIskontoSonrasi, mutfakNotu } = onOdemeKalan;

    if (kalaniCariId) {
      // Kalan tutar da cariye atılıyor
      addCariHareket(kalaniCariId, {
        urunler: [],
        toplam: tutar,
        mutfakNotu: 'Ön ödeme kalanı',
      });
    }

    // Şimdi siparişi kapat
    // Satış kimliği ürün kalemlerine de geçiyor — fiş bağı bu.
    const satisId = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    setSalesHistory((prev) => [
      { id: satisId, ts: Date.now(), table: selectedTable, amount: totalPayIskontoSonrasi, method: `CARİ + ${method}`, cariTutar: cariPay, itemsCount: toClose.length, date: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) },
      ...prev,
    ]);
    logSoldItems(toClose, selectedTable, satisId);

    const remaining = currentOrder.filter((i) => !closedIds.has(i.id) && !i.note);
    setDraftItems(remaining);
    if (remaining.length === 0) {
      setTableDiscounts((prev) => ({ ...prev, [selectedTable]: { type: null, value: 0 } }));
      updateTableNote(selectedTable, '');
      setTableNoteDraft('');
      if (selectedTable.startsWith('Paket ')) data.removePackageRecord(selectedTable);
      if (selectedTable.startsWith('Tezgah ')) data.tezgah?.adisyonBitti(selectedTable, 'odendi');
      if (selectedTable !== QUICK_SALE) setMasayaDon(true);
    }
    setOnOdemeKalan(null);
    showToast(`${TL(cariPay)} cariye + ${TL(tutar)} ${method} ile alındı`);
  }

  async function handleSend() {
    if (selectedTable !== QUICK_SALE) {
      const result = await saveTableNoteNow(selectedTable, tableNoteDraft);
      if (!result.success) {
        showToast('Not kaydedilemedi, tekrar deneyin');
        return;
      }
    }
    onNavigate('tables');
  }

  // ---- Cariye gönder ----
  const [cariPickerOpen, setCariPickerOpen] = useState(false);
  const [cariSearch, setCariSearch] = useState('');
  const [cariYeniForm, setCariYeniForm] = useState(null); // { ad, telefon, adres }
  const [cariConfirm, setCariConfirm] = useState(null); // { cari }
  const [tutarTeyit, setTutarTeyit] = useState(null); // { cari, yk } — online siparişte cariye göndermeden önce platform tutarı teyidi
  const [onOdemeKalan, setOnOdemeKalan] = useState(null); // { tutar, cariId, ... }
  const [kalanCariOnay, setKalanCariOnay] = useState(null); // kalan tutar cariye yazılmadan önce onay: seçilen cari
  const [cariPickerMod, setCariPickerMod] = useState('normal'); // 'normal' | 'onOdemeKalan'
  const [personelSecModal, setPersonelSecModal] = useState(null); // { cariId, cariAd } — bekleyen sipariş
  const [personelSecimAdi, setPersonelSecimAdi] = useState(''); // satış sayfasında yeni personel adı
  const [cariEditRowId, setCariEditRowId] = useState(null); // bireysel listede "Düzenle" açık olan satır
  const [cariEditDraft, setCariEditDraft] = useState({ telefon: '', adres: '' });
  const [cariWaPhoneEntry, setCariWaPhoneEntry] = useState(false);
  const [cariWaPhoneDraft, setCariWaPhoneDraft] = useState('');
  // Bireysel cariye gönderirken ödeme tarihi: ya bir gün seçilir ya "belirsiz" — ikisi birden olmaz, biri şart.
  const [cariOdemeSecim, setCariOdemeSecim] = useState({ tarih: null, belirsiz: false });
  const cariOdemeGecerli = !cariConfirm || cariConfirm.cari.tip !== 'bireysel' || odemeSecimiGecerli(cariOdemeSecim);
  useEffect(() => {
    if (!cariConfirm) return;
    // Paket ekranında paketçi "Cari" seçip ödeme tarihi girdiyse, kasiyer için başlangıç değeri o olur.
    const pt = (paketTeslimatlari || [])
      .filter((h) => h.paketAdi === selectedTable && h.odemeYontemi === 'Cari' && h.durum !== 'reddedildi' && (h.odemeTarihi || h.odemeTarihiBelirsiz))
      .sort((a, b) => b.ts - a.ts)[0];
    if (pt) {
      setCariOdemeSecim({
        tarih: pt.odemeTarihi && pt.odemeTarihi >= bugunAnahtar() ? pt.odemeTarihi : null,
        belirsiz: !!pt.odemeTarihiBelirsiz,
      });
    } else {
      setCariOdemeSecim({ tarih: null, belirsiz: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cariConfirm?.cari?.id]);

  function normalizeTrPhone(phone) {
    let digits = (phone || '').replace(/[^0-9]/g, '');
    if (digits.startsWith('0')) digits = digits.slice(1);
    if (!digits.startsWith('90')) digits = '90' + digits;
    return digits;
  }
  function waShare(text, phone) {
    // Telefonda WhatsApp'a yönlendirilmez: mesaj panoya kopyalanır, istenen telefondan yapıştırılır.
    if (mobil) {
      panoyaKopyala(text).then((ok) => showToast(ok ? 'Mesaj kopyalandı — WhatsApp\'a yapıştırabilirsin' : 'Mesaj kopyalanamadı'));
      return;
    }
    const digits = normalizeTrPhone(phone);
    if (!digits || digits === '90') {
      showToast('Kayıtlı numara yok');
      return;
    }
    const win = window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank');
    if (!win) showToast('Tarayıcı pencereyi engelledi — popup iznini kontrol et');
  }

  function openCariPicker(mod = 'normal') {
    setCariSearch('');
    setCariYeniForm(null);
    setCariConfirm(null);
    setCariEditRowId(null);
    setCariWaPhoneEntry(false);
    setCariWaPhoneDraft('');
    const m = mod === 'onOdemeKalan' ? 'onOdemeKalan' : 'normal';
    setCariPickerMod(m);
    // Web siparişinin numarası tek bir cariyle eşleşiyorsa o cari doğrudan seçili gelir (onay yine istenir)
    if (m === 'normal' && telEslesenCariler.length === 1) {
      if (cariTikla(telEslesenCariler[0], { otomatik: true, mod: m })) return;
    }
    setCariPickerOpen(true);
  }

  // Listeden cari seçimi (firma personeli varsa önce personel sorulur). Personel penceresi açıldıysa true döner.
  function cariTikla(c, { otomatik = false, mod = cariPickerMod } = {}) {
    if (mod === 'onOdemeKalan') {
      setCariPickerOpen(false);
      setKalanCariOnay(c);
      return true;
    }
    const personeller = c.tip === 'firma' ? (cariPersonel || []).filter((p) => p.cariId === c.id) : [];
    if (personeller.length > 0) {
      setCariPickerOpen(false);
      setPayMode(false);
      setPersonelSecModal({ cariId: c.id, cariAd: c.ad, cari: c });
      setPersonelSecimAdi('');
      return true;
    }
    setPersonelSecimAdi('');
    setCariConfirm({ cari: c, otomatik });
    setCariPickerOpen(true);
    return false;
  }

  // ykMarka: online siparişi müşteri platformda YEMEK KARTIYLA ödediyse markası (Multinet, Edenred…).
  // O zaman parayı yemek kartı şirketi öder: Günsonu'nda yemek kartına müşteri tutarı, platform carisine yalnız komisyon borcu (eksi) yazılır.
  function handlePayToCari(cariId, ykMarka = null) {
    const payable = currentOrder.filter((i) => !i.note);
    if (payable.length === 0) return;
    const selected = payable.filter((i) => i.selected);
    const toClose = selected.length > 0 ? selected : payable;
    const closedIds = new Set(toClose.map((i) => i.id));
    // Online sipariş kalemleri cariye müşteri tutarıyla değil, platformun hesabımıza YATIRACAĞI tutarla yazılır
    // (komisyonlar düşülmüş). Aynı tutar satış kaydına, yani Günsonu'na da işlenir.
    const onl = onlineOzet(toClose);
    const yk = ykMarka && onl.adet > 0 && toClose.every((i) => i.online) ? { marka: ykMarka, ...yemekKartiOzet(toClose) } : null;
    const totalPayHam = yk ? -yk.borc : kurus(toClose.reduce((s, i) => s + (i.online ? 0 : i.fiyat), 0) + onl.net);
    const netPaylari = yk ? yk.paylar : netDagit(toClose);
    const toCloseKayit = toClose.map((i) => (i.online ? { ...i, fiyat: netPaylari.get(i.id) ?? i.fiyat } : i));
    const cariObj = (cariler || []).find((c) => c.id === cariId);
    const cariIskonto = cariObj?.iskonto || 0;
    const cariOnOdeme = cariObj?.onOdeme || 0;
    const totalPayIskontoSonrasi = !yk && cariIskonto > 0 ? Math.round(totalPayHam * (1 - cariIskonto / 100)) : totalPayHam;
    const cariPay = !yk && cariOnOdeme > 0 ? Math.min(totalPayIskontoSonrasi, cariOnOdeme) : totalPayIskontoSonrasi;
    const kalan = totalPayIskontoSonrasi - cariPay;
    const sipNo = siparisNoBul(toClose);
    const mutfakNotu = [
      ...currentOrder.filter((i) => i.note).map((i) => i.ad),
      ...(onl.adet > 0 ? [`Online sipariş${sipNo ? ` no: ${sipNo}` : ''}`] : []),
      ...(yk ? [`${yk.marka} yemek kartı: ${TL(yk.musteri)} yemek kartından gelir, platforma komisyon ${TL(yk.borc)}`] : []),
    ].join(' · ');
    const cariAdi = cariObj?.ad || 'Cari';

    // Bireysel cari: seçilen ödeme tarihini cariye yaz (en son girilen geçerli; "belirsiz" eski tarihi siler)
    if (cariObj?.tip === 'bireysel' && cariConfirm && odemeSecimiGecerli(cariOdemeSecim)) {
      updateCari(cariId, {
        odemeTarihi: cariOdemeSecim.belirsiz ? null : cariOdemeSecim.tarih,
        odemeTarihiBelirsiz: !!cariOdemeSecim.belirsiz,
      });
    }

    // Cariye hareketi yaz
    const hareketId = addCariHareket(cariId, {
      // Yemek kartı: ürünler müşteri tutarıyla, altında "yemek kartıyla ödendi" ve komisyon satırı — toplam = eksi komisyon
      urunler: yk
        ? [
          ...toClose.map((i) => ({ ad: i.ad, fiyat: kurus(musteriTutariKalem(i)) })),
          { ad: `${yk.marka} yemek kartıyla ödendi (yemek kartı şirketinden gelir)`, fiyat: -yk.musteri },
          { ad: 'Platform komisyonu (borç)', fiyat: -yk.borc },
        ]
        : toCloseKayit.map((i) => ({ ad: i.ad, fiyat: i.fiyat })),
      toplam: cariPay,
      mutfakNotu,
      personelAd: personelSecimAdi.trim() || null,
      yemekKarti: yk ? { marka: yk.marka, brut: yk.musteri, komisyon: yk.borc } : null,
    });

    setCariPickerOpen(false);
    setCariConfirm(null);
    setPayMode(false);

    if (kalan > 0) {
      // Sipariş açık kalır, kalan tutar modalı çıkar
      // toClose ve hareketId saklanır — iptal edilirse geri alınır
      setOnOdemeKalan({ tutar: kalan, cariId, cariAdi, cariPay, toClose: [...toCloseKayit], closedIds, mutfakNotu, hareketId, totalPayIskontoSonrasi });
      showToast(`${cariAdi}'ya ${TL(cariPay)} yazıldı — ${TL(kalan)} kaldı`);
    } else {
      // Kalan yok — normal kapat
      // Satış kimliği ürün kalemlerine de geçiyor — fiş bağı bu.
      const satisId = Date.now() * 1000 + Math.floor(Math.random() * 1000);
      const saat = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      setSalesHistory((prev) => (yk
        // Yemek kartı: Günsonu'nda yemek kartına müşteri tutarı, cariye eksi komisyon — ikisinin toplamı net kazanç
        ? [
          { id: satisId, ts: Date.now(), table: selectedTable, amount: yk.musteri, method: 'YEMEK KARTI', itemsCount: toClose.length, date: saat },
          { id: satisId + 1, ts: Date.now(), table: selectedTable, amount: -yk.borc, method: 'CARİ', itemsCount: 0, date: saat },
          ...prev,
        ]
        : [
          { id: satisId, ts: Date.now(), table: selectedTable, amount: totalPayIskontoSonrasi, method: 'CARİ', itemsCount: toClose.length, date: saat },
          ...prev,
        ]));
      logSoldItems(toCloseKayit, selectedTable, satisId);
      const remaining = currentOrder.filter((i) => !closedIds.has(i.id) && !i.note);
      setDraftItems(remaining);
      if (remaining.length === 0) {
        setTableDiscounts((prev) => ({ ...prev, [selectedTable]: { type: null, value: 0 } }));
        updateTableNote(selectedTable, '');
        setTableNoteDraft('');
        if (selectedTable.startsWith('Paket ')) data.removePackageRecord(selectedTable);
        if (selectedTable.startsWith('Tezgah ')) data.tezgah?.adisyonBitti(selectedTable, 'odendi');
        if (selectedTable !== QUICK_SALE) setMasayaDon(true);
      }
      showToast(yk ? `${yk.marka} yemek kartı: ${TL(yk.musteri)} Günsonu'na, ${cariAdi} carisine ${TL(yk.borc)} komisyon borcu yazıldı` : onl.adet > 0 ? `${cariAdi} carisine ${TL(cariPay)} yazıldı` : 'Cariye gönderildi');
    }
  }

  // Onayla — sadece cariye işler, WhatsApp'a hiç dokunmaz
  function confirmSendPlain() {
    if (!cariConfirm) return;
    // Online siparişte önce platformdaki tutarla son bir teyit
    if (onlineOdeme.adet > 0) {
      setTutarTeyit({ cari: cariConfirm.cari, yk: odemeYemekMarkasi(currentOrder) });
      setCariConfirm(null);
      return;
    }
    handlePayToCari(cariConfirm.cari.id);
  }

  // WhatsApp'tan İlet — cariye işler VE müşteriye WhatsApp'tan (hazır mesajla) iletir.
  // Numara yoksa önce numara girme ekranını açar, kaydedince otomatik gönderir.
  function confirmSendWithWhatsapp() {
    if (!cariConfirm) return;
    const cari = cariConfirm.cari;
    if (!cari.telefon && !mobil) {
      setCariWaPhoneEntry(true);
      setCariWaPhoneDraft('');
      return;
    }
    const payable = currentOrder.filter((i) => !i.note);
    const selected = payable.filter((i) => i.selected);
    const toClose = selected.length > 0 ? selected : payable;
    const totalPay = toClose.reduce((s, i) => s + i.fiyat, 0);
    const cariIskonto2 = cari.iskonto || 0;
    const totalPayHam2 = toClose.reduce((s, i) => s + i.fiyat, 0);
    const totalPay2 = cariIskonto2 > 0 ? Math.round(totalPayHam2 * (1 - cariIskonto2 / 100)) : totalPayHam2;
    const iskontoSatir = cariIskonto2 > 0 ? `\n🏷️ %${cariIskonto2} İskonto: -${TL(Math.round(totalPayHam2 * cariIskonto2 / 100))}` : '';
    handlePayToCari(cari.id, odemeYemekMarkasi(currentOrder));
    const simdi = new Date();
    const tarihSaat = `${simdi.toLocaleDateString('tr-TR')} · ${simdi.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
     const oncekiBakiye = getCariBakiye(cari.id);
    const yeniBakiye = oncekiBakiye + totalPay2;
    // Önceki bakiye eksi (avans) ise sipariş önce avanstan düşer
    const avansDusulen = oncekiBakiye < 0 ? Math.min(totalPay2, -oncekiBakiye) : 0;
    const mesaj = [
      `\u2B50 ${cari.ad}`,
      `\uD83D\uDCC5 ${tarihSaat}`,
      '',
      '\uD83D\uDED2 Sipari\u015finiz',
      '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
      ...toClose.map((i) => `${i.ad} .. ${TL(i.fiyat)}`),
      '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
      ...(iskontoSatir ? [`\uD83C\uDFF7\uFE0F %${cariIskonto2} \u0130skonto: -${TL(Math.round(totalPayHam2 * cariIskonto2 / 100))}`] : []),
      `\uD83D\uDCB0 Bug\u00FCnk\u00FC Toplam: ${TL(totalPay2)}`,
      ...(avansDusulen > 0 ? [`\u2796 Avanstan D\u00FC\u015F\u00FClen: ${TL(avansDusulen)}`] : []),
      '',
      `\uD83D\uDCCA G\u00FCncel Cari Bakiye: ${bakiyeYazi(yeniBakiye)}`,
      ...(yeniBakiye < 0 ? ['(Bir sonraki sipari\u015flerinizden d\u00FC\u015F\u00FClecektir)'] : []),      '',
      ...(cariOdemeSecim.tarih ? [`\uD83D\uDDD3\uFE0F ${trTarih(cariOdemeSecim.tarih)} tarihinde \u00F6deme yapaca\u011F\u0131n\u0131z\u0131 s\u00F6ylemi\u015Ftiniz, te\u015Fekk\u00FCr ederiz \uD83D\uDE0A\uD83D\uDE4F`, ''] : []),
      'Afiyet olsun, iyi g\u00FCnler! \uD83D\uDE07\uD83C\uDF7D\uFE0F\u2728',
    ].join('\n');
    waShare(mesaj, cari.telefon);
  }

  function saveWaPhoneAndSend() {
    if (!cariConfirm || !cariWaPhoneDraft.trim()) return;
    const cari = cariConfirm.cari;
    updateCari(cari.id, { telefon: cariWaPhoneDraft.trim() });
    const payable = currentOrder.filter((i) => !i.note);
    const selected = payable.filter((i) => i.selected);
    const toClose = selected.length > 0 ? selected : payable;
    const cariIskonto3 = cari.iskonto || 0;
    const totalPayHam3 = toClose.reduce((s, i) => s + i.fiyat, 0);
    const totalPay3 = cariIskonto3 > 0 ? Math.round(totalPayHam3 * (1 - cariIskonto3 / 100)) : totalPayHam3;
    const iskontoSatir3 = cariIskonto3 > 0 ? `\n🏷️ %${cariIskonto3} İskonto: -${TL(Math.round(totalPayHam3 * cariIskonto3 / 100))}` : '';
    handlePayToCari(cari.id, odemeYemekMarkasi(currentOrder));
    const simdi2 = new Date();
    const tarihSaat2 = `${simdi2.toLocaleDateString('tr-TR')} · ${simdi2.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
    const oncekiBakiye2 = getCariBakiye(cari.id);
    const yeniBakiye2 = oncekiBakiye2 + totalPay3;
    const avansDusulen2 = oncekiBakiye2 < 0 ? Math.min(totalPay3, -oncekiBakiye2) : 0;    const mesaj = [
      `\u2B50 ${cari.ad}`,
      `\uD83D\uDCC5 ${tarihSaat2}`,
      '',
      '\uD83D\uDED2 Sipari\u015finiz',
      '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
      ...toClose.map((i) => `${i.ad} .. ${TL(i.fiyat)}`),
      '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
      ...(cariIskonto3 > 0 ? [`\uD83C\uDFF7\uFE0F %${cariIskonto3} \u0130skonto: -${TL(Math.round(totalPayHam3 * cariIskonto3 / 100))}`] : []),
      `\uD83D\uDCB0 Bug\u00FCnk\u00FC Toplam: ${TL(totalPay3)}`,
      ...(avansDusulen2 > 0 ? [`\u2796 Avanstan D\u00FC\u015F\u00FClen: ${TL(avansDusulen2)}`] : []),
      '',
      `\uD83D\uDCCA G\u00FCncel Cari Bakiye: ${bakiyeYazi(yeniBakiye2)}`,
      ...(yeniBakiye2 < 0 ? ['(Bir sonraki sipari\u015flerinizden d\u00FC\u015F\u00FClecektir)'] : []),      '',
      ...(cariOdemeSecim.tarih ? [`\uD83D\uDDD3\uFE0F ${trTarih(cariOdemeSecim.tarih)} tarihinde \u00F6deme yapaca\u011F\u0131n\u0131z\u0131 s\u00F6ylemi\u015Ftiniz, te\u015Fekk\u00FCr ederiz \uD83D\uDE0A\uD83D\uDE4F`, ''] : []),
      'Afiyet olsun, iyi g\u00FCnler! \uD83D\uDE07\uD83C\uDF7D\uFE0F\u2728',
    ].join('\n');
    waShare(mesaj, cariWaPhoneDraft.trim());
  }

  async function pasteIntoWaPhoneDraft() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setCariWaPhoneDraft(text.trim());
    } catch {
      /* pano izni yoksa sessizce geç */
    }
  }

  function openCariEditRow(c) {
    setCariEditRowId(c.id);
    setCariEditDraft({ telefon: c.telefon || '', adres: c.adres || '' });
  }
  function saveCariEditRow(cariId) {
    updateCari(cariId, { telefon: cariEditDraft.telefon, adres: cariEditDraft.adres });
    setCariEditRowId(null);
    showToast('Cari bilgileri güncellendi');
  }

  function submitYeniCariFromPos() {
    if (!cariYeniForm || !cariYeniForm.ad.trim()) return;
    const ad = cariYeniForm.ad.trim();
    const telefon = cariYeniForm.telefon || '';
    const adres = cariYeniForm.adres || '';
    const id = addCari({ tip: 'bireysel', ad, telefon, adres, not: '' });
    // Yeni oluşturulan cari henüz `cariler` listesine (Supabase senkronu asenkron)
    // yansımamış olabilir — onay ekranına kendi nesnesini doğrudan veriyoruz.
    setCariYeniForm(null);
    setCariConfirm({ cari: { id, ad, telefon, adres, tip: 'bireysel' } });
  }

  const firmaCariler = (cariler || []).filter((c) => c.tip === 'firma').sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
  const bireyselCariler = (cariler || []).filter((c) => c.tip === 'bireysel');
  const filteredCariler = bireyselCariler.filter(

    (c) => !cariSearch.trim() || c.ad.toLowerCase().includes(cariSearch.trim().toLowerCase())
  );

  function handleClearTable() {
    if (currentOrder.length === 0) return;
    setGenericModal({
      title: `${selectedTable} masasındaki tüm siparişleri silmek istiyor musunuz?`,
      showInput: false,
      onConfirm: async () => {
        const silinenler = draftItemsRef.current;
        const result = await setOrderItemsRemote(selectedTable, [], { discount: { type: null, value: 0 } });
        if (!result.success) {
          showToast('Boşaltma kaydedilemedi, tekrar deneyin');
          return;
        }
        stokGeriVer(silinenler);
        if (selectedTable !== QUICK_SALE) clearViewingTable();
        setDraftItems([]);
        setTableDiscounts((prev) => ({ ...prev, [selectedTable]: { type: null, value: 0 } }));
      },
    });
  }

  useEffect(() => {
    setPayMode(false);
  }, [selectedTable]);

  // Ödenecek kalemlerdeki online sipariş özeti (müşteri tutarı + platformun yatıracağı tutar)
  const platformLogolari = usePlatformLogolari();
  const onlineTeyitKalemleri = useMemo(() => {
    const payable = currentOrder.filter((i) => !i.note);
    const secili = payable.filter((i) => i.selected);
    return secili.length > 0 ? secili : payable;
  }, [currentOrder]);
  const onlineOdeme = useMemo(() => onlineOzet(onlineTeyitKalemleri), [onlineTeyitKalemleri]);
  // Online siparişin platformu (Yemeksepeti / Uber Eats) → ödemede o platformun firma carisi tek tuşla seçilir.
  const onlinePlatformCari = onlineOdeme.platform?.cariId ? (cariler || []).find((c) => c.id === onlineOdeme.platform.cariId) || null : null;
  const sepetPlatform = currentOrder.find((i) => i.online?.platform)?.online.platform || null;
  // Sepet şeridinde ve tutar teyidinde Yemeksepeti'nin Sipariş Geçmişi'ndeki "Ara Toplam" (indirimsiz) görünür: iki ekran aynıysa içerik doğru girilmiştir.
  // Diğer platformlarda ekranda indirim satırı yok, orada ara toplam = müşterinin ödediği tutar.
  const araToplamMi = (pl) => pl?.anahtar === 'yemeksepeti';
  const sepetOnline = useMemo(() => onlineOzet(currentOrder), [currentOrder]);
  const fisSiparisNo = siparisNoBul(currentOrder);
  const fisOnline = currentOrder.some((i) => i.online);
  // Siteden gelen sipariş: kutulu fiş, telefon numarası basılmaz, sipariş notu ayrı kutuda
  const fisWeb = !fisOnline && webFisMi(currentOrder);
  // Paket notu boşalmış/değişmişse müşteri bilgisi kalemlerde saklanan nottan alınır
  const webNot = fisWeb ? (webNotunuAyir(tableNoteDraft) || webNotunuAyir(currentOrder.find((i) => i.web?.m)?.web.m)) : null;
  // Siteden gelen siparişin müşterisi: bilgi kartı, sipariş sayıları ve numarayla cari eşleştirme
  const webMusteri = fisWeb ? (webMusteriBilgisi(tableNoteDraft) || webMusteriBilgisi(currentOrder.find((i) => i.web?.m)?.web.m)) : null;
  const webMusteriTel = telAnahtar(webMusteri?.telefon);
  const webMusteriOzetleri = useMusteriOzet(webMusteriTel ? [webMusteriTel] : []);
  const telEslesenCariler = webMusteriTel ? (cariler || []).filter((c) => telAnahtar(c.telefon) === webMusteriTel) : [];

  // Web siparişi onaylandıysa fiş kendiliğinden basılır (Yazdır'daki fişin aynısı), sipariş ekranında kalınır
  useEffect(() => {
    const dene = () => {
      // Sadece ekrandaki ürünler onaylanan siparişe aitse basar (önceki paketten kalanlar basılmaz)
      if (!yazdirAl(selectedTable, currentOrder)) return;
      setTimeout(() => window.print(), 400);
    };
    dene();
    window.addEventListener(OTO_YAZDIR_OLAY, dene);
    return () => window.removeEventListener(OTO_YAZDIR_OLAY, dene);
  }, [selectedTable, currentOrder]);

  const printRef = useRef(null);
  const orderListRef = useRef(null);

  useEffect(() => {
    if (orderListRef.current) {
      // Bir sandviçe malzeme ekleniyorsa listenin sonuna değil o sandviçin son ekstrasına kaydır
      const odakta = orderListRef.current.querySelectorAll('.os-odakta');
      if (odakta.length) odakta[odakta.length - 1].scrollIntoView({ block: 'nearest' });
      else orderListRef.current.scrollTop = orderListRef.current.scrollHeight;
    }
  }, [currentOrder.length, selectedTable]);

  async function handlePrint() {
    if (currentOrder.length === 0) return;
    if (selectedTable !== QUICK_SALE) {
      // Web paketinde not boş görünüyorsa (bilgi henüz gelmediyse) boş notu kaydedip müşteri bilgisini silme
      const webMusteri = currentOrder.find((i) => i.web?.m)?.web.m;
      const kaydedilecek = !tableNoteDraft.trim() && webMusteri ? webMusteri : tableNoteDraft;
      const result = await saveTableNoteNow(selectedTable, kaydedilecek);
      if (!result.success) {
        showToast('Not kaydedilemedi, tekrar deneyin');
        return;
      }
      window.print();
      onNavigate('tables');
    } else {
      setTimeout(() => window.print(), 0);
    }
  }

  // ---- Ürün listesi filtreleme ----
  const { filteredProducts, groupedProducts, headerTitle, productCount } = useMemo(() => {
    const activeProducts = products.filter((p) => p.durum !== 'PASIF');
    const q = searchQuery.toLowerCase();
    let filtered;
    let title;
    if (q) {
      title = `Arama: "${searchQuery}"`;
      filtered = activeProducts.filter((p) => p.ad.toLowerCase().includes(q));
    } else {
      title = activeCategory;
      filtered = activeProducts.filter((p) => p.kategori === activeCategory);
    }
    const subOrderMap = new Map(subcategories.map((s) => [`${s.kategori}|${s.name}`, s.menuSirasi]));
    const subOrder = (p) => subOrderMap.get(`${p.kategori}|${p.altKategori}`) ?? 50;
    // "Az X" varyantı, kendi menuSirasi'si ne olursa olsun (Sheet'ten toplu içe aktarımda
    // parent'la eşleşmemiş olabilir), her zaman PARENT'ının sırasını VE adını kullanır —
    // böylece normal ürün ve Az'ı her durumda yan yana durur (aynı menuSirasi'yi paylaşan
    // başka ürün aileleri araya girip karıştırmasın diye isim de sıralamaya katılıyor).
    const byId = new Map(products.map((p) => [p.id, p]));
    function effectiveOrder(p) {
      if (p.isAzVariant && p.parentId != null) {
        const parent = byId.get(p.parentId);
        if (parent) return { sirasi: parent.menuSirasi ?? 50, baseAd: parent.ad, isAz: 1 };
      }
      return { sirasi: p.menuSirasi ?? 50, baseAd: p.ad, isAz: 0 };
    }
    filtered = [...filtered].sort((a, b) => {
      const oa = effectiveOrder(a);
      const ob = effectiveOrder(b);
      return subOrder(a) - subOrder(b)
        || oa.sirasi - ob.sirasi
        || oa.baseAd.localeCompare(ob.baseAd, 'tr')
        || oa.isAz - ob.isAz
        || a.ad.localeCompare(b.ad, 'tr');
    });
    const groups = {};
    filtered.forEach((p) => {
      const sub = p.altKategori || p.kategori || 'Genel';
      (groups[sub] = groups[sub] || []).push(p);
    });
    return { filteredProducts: filtered, groupedProducts: groups, headerTitle: title, productCount: filtered.length };
  }, [products, searchQuery, activeCategory, subcategories]);

  const favoriteProducts = products.filter((p) => favorites.includes(p.id) && p.durum !== 'PASIF');

  // Sadece paket ekranında: paketçiden gelen bildirimler (en yeni önce).
  const isPaketEkrani = selectedTable.startsWith('Paket ');
  const paketciHareketleri = isPaketEkrani
    ? paketTeslimatlari.filter((h) => h.paketAdi === selectedTable).sort((a, b) => b.ts - a.ts)
    : [];
  const bekleyenHareket = paketciHareketleri.find((h) => h.durum === 'bekliyor');
  // Üstte butonlarıyla gösterilen bekleyen bildirim alttaki listede tekrar yazılmaz.
  const digerHareketler = paketciHareketleri.filter((h) => h.id !== bekleyenHareket?.id);
  // Foto penceresinde eskiden yeniye: paketçinin attığı sıra.
  const paketciFotolari = paketciHareketleri.filter((h) => h.fotoUrl).reverse();

  function fotolariAc() {
    kismiOnaylandi.current = false;
    setFotolarAcik(true);
  }

  // Foto penceresindeki onay: son bekleyen de onaylanınca ödeme penceresi açılır.
  // Ödeme burada ALINMAZ; yöntemi yine kasiyer seçer.
  function fotolariOnayla(ids) {
    const bekleyenler = paketciFotolari.filter((f) => f.durum === 'bekliyor');
    const onaylanan = bekleyenler.filter((f) => ids.includes(f.id));
    if (onaylanan.length === 0) return;
    onaylanan.forEach((f) => onaylaPaketTeslimat(f.id));
    // Kısmi ödemede açılmaz: paketin tamamı yanlışlıkla tahsil edilmesin.
    if (onaylanan.some((f) => f.tip !== 'teslim_edildi')) kismiOnaylandi.current = true;
    if (onaylanan.length < bekleyenler.length || kismiOnaylandi.current) return;
    setFotolarAcik(false);
    onaydanSonraOdemeAc();
  }

  function onaydanSonraOdemeAc() {
    if (isOrderEmpty) return;
    if (tableBosvars[selectedTable]) { showToast('Önce Boş Var tikini kaldır'); return; }
    odemeOtoAcildi.current = Date.now();
    setMSepetAcik(false);
    setShowChangeCalc(false);
    setReceivedAmount('');
    setPayMode(true);
  }

  // Masalar'da tezgah siparişinin "Ödeme Al" düğmesiyle gelindi: ürünler yüklenince ödeme penceresi açılır
  useEffect(() => {
    if (isOrderEmpty || !odemeAcBekliyor(selectedTable)) return;
    odemeAcBitir();
    onaydanSonraOdemeAc();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTable, isOrderEmpty]);

  // Satış ekranındaki karttan onay: teslimat onaylanınca ödeme penceresi açılır.
  // Kısmi ödemede veya başka bekleyen bildirim varken açılmaz.
  function bildirimOnayla(h) {
    onaylaPaketTeslimat(h.id);
    if (h.tip !== 'teslim_edildi') return;
    if (paketciHareketleri.some((x) => x.id !== h.id && x.durum === 'bekliyor')) return;
    onaydanSonraOdemeAc();
  }

  // Paketçinin bildirdiği yöntem ödeme penceresinde işaretlenir; seçimi yine kasiyer yapar.
  const bildirilenYontem = paketciHareketleri.find((h) => h.tip === 'teslim_edildi' && h.durum !== 'reddedildi')?.odemeYontemi || null;
  const bildirilenSinif = (ad) => (bildirilenYontem === ad ? ' bildirilen' : '');
  const bildirilenEtiket = (ad) => (bildirilenYontem === ad ? <span className="ds-pay-bildirilen">Paketçi bildirdi</span> : null);

  function openBosvarPrompt() {
    setGenericModal({
      title: 'Boş Var',
      placeholder: 'Adres...',
      showInput: true,
      showSecondInput: true,
      secondPlaceholder: 'Not (opsiyonel)...',
      onConfirm: async (adres, not) => {
        if (!adres.trim()) return;
        const adresNot = not.trim() ? `${adres.trim()} — ${not.trim()}` : adres.trim();
        const result = await submitBosvarKaydi(adresNot);
        if (!result?.success) showToast('Kaydedilemedi, tekrar dene');
      },
    });
  }

  function openRejectPrompt(hareketId) {
    setGenericModal({
      title: 'Teslimatı reddet — sebep yaz',
      placeholder: 'Örn: Adres yanlış, tekrar gönder',
      showInput: true,
      onConfirm: (text) => {
        if (!text.trim()) return;
        reddetPaketTeslimat(hareketId, text.trim());
      },
    });
  }

  return (
    <div className={`ds-shell${onlineDuzen?.bugu ? ' os-bugulu' : ''}`}>
      <div className="ds-body">
        {/* ANA GÖVDE */}
        <main className="ds-main">
          <WebSiparisSerit web={data.web} paket={selectedTable} cikis={() => onNavigate('tables')} />
          <header className={`ds-header${webMusteri && !mobil ? ' ds-header-web' : ''}`}>
            <div className="ds-header-actions">
              {isPaketEkrani ? (
                <button className="ds-header-send-btn" onClick={handleSend}>
                  <Send size={16} /> Gönder
                </button>
              ) : (
                <button className="ds-header-send-btn" onClick={handleSend}>
                  <ArrowLeft size={16} /> {selectedTable === QUICK_SALE ? 'Geri Dön' : 'Masa'}
                </button>
              )}
              <button disabled={isOrderEmpty} className="ds-header-print-btn" onClick={handlePrint}>
                <Printer size={16} /> Yazdır
              </button>
              <button
                disabled={isOrderEmpty || (isPaketEkrani && !!tableBosvars[selectedTable])}
                className="ds-header-pay-btn"
                onClick={() => { setShowChangeCalc(false); setReceivedAmount(''); setPayMode(true); }}
                title={isPaketEkrani && !!tableBosvars[selectedTable] ? 'Boş Var tiki kaldırılmadan ödeme alınamaz' : undefined}
              >
                <span className="pay-icon-block"><Wallet size={17} /></span>
                <span className="pay-text-block">Ödeme Al</span>
              </button>
            </div>
            <div className="ds-header-table">
              <button
                className="ds-table-select-mini"
                onClick={() => { setOccupiedConfirmTable(null); setTablePickerOpen((v) => !v); }}
              >
                <span>
                  {selectedTable} {currentOrder.length > 0 ? `(${TL(getCurrentDraftTotal())})` : '[Boş]'}
                </span>
                <ChevronDown size={14} />
              </button>
              {tablePickerOpen && (
                <div className="ds-modal-overlay" onClick={() => setTablePickerOpen(false)}>
                  <div className="ds-modal ds-table-picker-modal" onClick={(e) => e.stopPropagation()}>
                    {occupiedConfirmTable ? (
                      <>
                        <div className="ds-modal-head">
                          <h3><AlertTriangle size={15} /> Dikkat</h3>
                          <button className="ds-modal-x" onClick={() => setOccupiedConfirmTable(null)}><X size={16} /></button>
                        </div>
                        <p style={{ fontSize: '13px', color: 'var(--ink-muted)', lineHeight: 1.5, margin: '0 0 16px' }}>
                          <strong>{occupiedConfirmTable}</strong> şu an başka bir cihazda açık görünüyor. Aynı anda iki cihazdan
                          düzenlemek çakışmaya yol açabilir. Yine de girmek istiyor musun?
                        </p>
                        <div className="ds-modal-footer two">
                          <button className="ds-secondary-btn" onClick={() => setOccupiedConfirmTable(null)}>Vazgeç</button>
                          <button
                            className="ds-primary-btn"
                            onClick={() => {
                              setSelectedTable(occupiedConfirmTable);
                              setOccupiedConfirmTable(null);
                              setTablePickerOpen(false);
                            }}
                          >
                            Yine de Gir
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="ds-modal-head">
                          <h3>Masa Seç</h3>
                          <button className="ds-modal-x" onClick={() => setTablePickerOpen(false)}><X size={16} /></button>
                        </div>
                        <div className="ds-picker-islemler">
                          <button onClick={() => { setTablePickerOpen(false); handleTableTransfer(); }}><ArrowLeftRight size={17} /> {selectedTable} Taşı</button>
                          <button onClick={() => { setTablePickerOpen(false); handleTableMerge(); }}><Link2 size={17} /> Birleştir</button>
                        </div>
                        <div className="ds-table-picker-list" ref={tablePickerListRef}>
                          {allTables.map((t) => {
                            const isCurrent = t === selectedTable;
                            const tot = isCurrent ? getCurrentDraftTotal() : getTableTotal(t);
                            const hasOrder = isCurrent ? currentOrder.length > 0 : orders[t] && orders[t].length > 0;
                            const note = tableNotes[t];
                            const occupied = isTableOccupiedElsewhere(t);
                            return (
                              <button
                                key={t}
                                className={t === selectedTable ? 'active' : ''}
                                onClick={() => {
                                  if (occupied) setOccupiedConfirmTable(t);
                                  else { setSelectedTable(t); setTablePickerOpen(false); }
                                }}
                              >
                                <span className="name">
                                  {t}
                                  {occupied && <span className="ds-occupied-dot" title="Başka cihazda açık" />}
                                </span>
                                <span className="meta">
                                  {hasOrder ? TL(tot) : 'Boş'}
                                  {note ? ` — ${note}` : ''}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="ds-table-picker-scrollbtns">
                          <button onClick={() => scrollByPage(tablePickerListRef, -1)}><ChevronUp size={16} /></button>
                          <button onClick={() => scrollByPage(tablePickerListRef, 1)}><ChevronDown size={16} /></button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
              <HizliMenuDugmesi data={data} className="ds-hm" />
            </div>
            <div className="ds-header-note">
              {webMusteri ? (
                // Web siparişi: not kutusu yerine müşteri bilgisi (not, paket notu olarak arka planda aynen duruyor)
                <MusteriKutusu
                  mobil={mobil}
                  bilgi={webMusteri}
                  ozet={webMusteriOzetleri[webMusteriTel]}
                  cari={telEslesenCariler[0] || null}
                  cariAc={() => { cariAcIste(telEslesenCariler[0]); onNavigate('cariler'); }}
                />
              ) : (
                <>
                  <button className="ds-paste-btn" onClick={pasteToTableNote} title="Panodan yapıştır"><ClipboardPaste size={14} /></button>
                  <input
                    type="text"
                    placeholder="Masa notu..."
                    value={tableNoteDraft}
                    onChange={(e) => setTableNoteDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && sendTableNote()}
                  />
                </>
              )}
              {isPaketEkrani && (
                <BosVarPanel
                  paketAdi={selectedTable}
                  bosvarTik={!!tableBosvars[selectedTable]}
                  onTikDegis={(val) => setBosvarTik(selectedTable, val)}
                />
              )}
              {!isPaketEkrani && (
                <button className="bv-tik-btn" onClick={openBosvarPrompt} title="Boş var — adres/not gir">
                  <PackageOpen size={16} /> Boş Var!
                </button>
              )}
            </div>
          </header>

          {/* KATEGORİ ŞERİDİ */}
          <div className="ds-category-strip">
            {categories.map((cat) => {
              const isActive = cat === activeCategory && !searchQuery;
              return (
                <button
                  key={cat}
                  className={`ds-cat-card ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    setActiveCategory(cat);
                    setSearchQuery('');
                  }}
                >
                  {cat}
                </button>
              );
            })}
            <button
              className={`ds-cat-card os-kategori ${onlineAktif ? 'active' : ''}`}
              onClick={() => { setActiveCategory(ONLINE_KATEGORI); setSearchQuery(''); }}
            >
              {ONLINE_ETIKET}
            </button>
          </div>

          {/* FAVORİLER */}
          <section className="ds-favorites">
            <button className="ds-edit-fav-btn" onClick={() => setFavModalOpen(true)} title="Favorileri Düzenle">
              <Star size={16} />
            </button>
            <div className="ds-favorites-row">
              {favoriteProducts.length === 0 && (
                <span className="ds-favorites-empty">Favori yok — düzenlemek için yıldıza dokun</span>
              )}
              {favoriteProducts.map((product) => (
                <button key={product.id} className="ds-fav-chip" onClick={() => addProductToOrder(product)}>
                  <span className="ds-fav-chip-name">{product.ad}</span>
                  <span className="ds-fav-chip-price">{TL(product.fiyat)}</span>
                </button>
              ))}
            </div>
          </section>

          {/* ÜRÜN GRID */}
          <div className="ds-products-wrap">
            <div className={`ds-products ${(activeCategory === 'SOĞUK SANDVİÇ' && !searchQuery) || onlineAktif ? 'split-active' : ''}`} ref={productsScrollRef}>
              {onlineAktif && (
                <OnlineSatis data={data} draftItems={currentOrder} onEkle={onlineEkle} onSiparisNo={onlineSiparisNo} bildir={showToast} sekmeIstegi={onlineSekmeIstegi} duzen={onlineDuzen} onDuzen={setOnlineDuzen} onKalemGuncelle={onlineKalemGuncelle} />
              )}
              {!onlineAktif && Object.keys(groupedProducts).length === 0 && (
                <div className="ds-empty">Aradığınız kriterde ürün bulunamadı.</div>
              )}

              {/* SOĞUK SANDVİÇ: Büyük/Küçük alt kategorileri (ve "Menü Sandviç Büyük/Küçük" gibi
                  isminde büyük/küçük geçen her alt kategori) sol/sağ iki ayrı panelde gösterilir. */}
              {onlineAktif ? null : activeCategory === 'SOĞUK SANDVİÇ' && !searchQuery ? (
                <div className="ds-split-cols">
                  {['büyük', 'küçük'].map((yon) => (
                    <div className={`ds-split-col ${yon}`} key={yon} ref={yon === 'büyük' ? bigColScrollRef : smallColScrollRef}>
                      <div className="ds-split-col-head">
                        <h3 className="ds-split-col-title">
                          <button
                            className={`ds-default-cat-star ${defaultCategory === activeCategory ? 'active' : ''}`}
                            onClick={(e) => { e.stopPropagation(); setDefaultCategory(activeCategory); }}
                            title="Bu kategoriyi açılış kategorisi yap"
                          >
                            <Star size={14} fill={defaultCategory === activeCategory ? 'currentColor' : 'none'} />
                          </button>
                          {yon === 'büyük' ? 'BÜYÜK SANDVİÇ' : 'KÜÇÜK SANDVİÇ'}
                        </h3>
                        <div className="ds-split-col-scrollbtns">
                          <button onClick={() => scrollByPage(yon === 'büyük' ? bigColScrollRef : smallColScrollRef, -1)}><ChevronUp size={22} /></button>
                          <button onClick={() => scrollByPage(yon === 'büyük' ? bigColScrollRef : smallColScrollRef, 1)}><ChevronDown size={22} /></button>
                        </div>
                      </div>
                      {Object.entries(groupedProducts)
                        .filter(([subCat]) => (subCat || '').toLocaleLowerCase('tr-TR').includes(yon))
                        .map(([subCat, items]) => (
                          <div key={subCat} className="ds-product-group">
                            {subCat.toLocaleLowerCase('tr-TR') !== `${yon} sandviç` && (
                              <h3 className="ds-subcat-label">{subCat}</h3>
                            )}
                            <div className="ds-product-grid">
                              {items.map((product) => (
                                <ProductButton
                                  key={product.id}
                                  product={product}
                                  tukendi={webTk(product)}
                                  onTukendi={webTkDegis}
                                  onSure={webSure(product)}
                                  kalanDk={webKalan(product)}
                                  stokKalan={webStok(product)}
                                  onStokSec={webStokSec}
                                  category={getCategoryFor(product)}
                                  isFav={favorites.includes(product.id)}
                                  onAdd={addProductToOrder}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                    </div>
                  ))}
                </div>
              ) : (
                Object.entries(groupedProducts).map(([subCat, items]) => (
                <div key={subCat} className="ds-product-group">
                  {subCat && subCat !== 'Genel' && (
                    <h3 className="ds-subcat-label">
                      <button
                        className={`ds-default-cat-star ${defaultCategory === activeCategory ? 'active' : ''}`}
                        onClick={(e) => { e.stopPropagation(); setDefaultCategory(activeCategory); }}
                        title="Bu kategoriyi açılış kategorisi yap"
                      >
                        <Star size={14} fill={defaultCategory === activeCategory ? 'currentColor' : 'none'} />
                      </button>
                      {subCat}
                    </h3>
                  )}
                  <div className={`ds-product-grid ${activeCategory === 'KAHVALTI' ? 'kahvalti-grid' : ''} ${activeCategory === 'YEMEKLER' ? 'yemekler-grid' : ''}`}>
                    {items.map((product, idx) => {
                      // "Az X" varyantı her zaman kendi ana ürününün hemen ardından geliyor
                      // (yukarıdaki sıralama zaten garanti ediyor). Az varyantını AYRI bir grid
                      // hücresi olarak render ETMİYORUZ (aşağıda gizleniyor) — bunun yerine ana
                      // ürünle birlikte TEK bir wrapper'a sarıp, o wrapper tek grid hücresi kaplıyor,
                      // içinde flex ile %75 (ana) / %25 (az) bölünüyor.
                      const isAz = product.isAzVariant;
                      const nextIsAzPair = !isAz && items[idx + 1]?.isAzVariant && items[idx + 1]?.parentId === product.id;
                      const prevIsAzPair = isAz && items[idx - 1] && product.parentId === items[idx - 1].id;

                      // Az varyantı, ana ürünün render'ı sırasında wrapper içine zaten çizildi — tekrar çizme.
                      if (prevIsAzPair) return null;

                      if (nextIsAzPair) {
                        const azProduct = items[idx + 1];
                        const pairColor = resolveButtonStyle(product, getCategoryFor(product)).backgroundColor;
                        return (
                          <div key={product.id} className="pb-pair-wrapper">
                            <ProductButton
                              product={product}
                              tukendi={webTk(product)}
                              onTukendi={webTkDegis}
                              onSure={webSure(product)}
                              kalanDk={webKalan(product)}
                                  stokKalan={webStok(product)}
                                  onStokSec={webStokSec}
                              category={getCategoryFor(product)}
                              isFav={favorites.includes(product.id)}
                              onAdd={addProductToOrder}
                              pairPosition="main"
                            />
                            <ProductButton
                              product={azProduct}
                              tukendi={webTk(azProduct)}
                              onTukendi={webTkDegis}
                              stokKalan={webStok(azProduct)}
                              onStokSec={webStokSec}
                              category={getCategoryFor(azProduct)}
                              isFav={favorites.includes(azProduct.id)}
                              onAdd={addProductToOrder}
                              pairPosition="az"
                              pairColor={pairColor}
                            />
                          </div>
                        );
                      }

                      return (
                        <ProductButton
                          key={product.id}
                          product={product}
                                  tukendi={webTk(product)}
                                  onTukendi={webTkDegis}
                                  onSure={webSure(product)}
                                  kalanDk={webKalan(product)}
                                  stokKalan={webStok(product)}
                                  onStokSec={webStokSec}
                          category={getCategoryFor(product)}
                          isFav={favorites.includes(product.id)}
                          onAdd={addProductToOrder}
                          pairPosition={null}
                          pairColor={null}
                        />
                      );
                    })}
                  </div>
                </div>
                ))
              )}
            </div>
            {!(activeCategory === 'SOĞUK SANDVİÇ' && !searchQuery) && !onlineAktif && (
              <div className="ds-products-scrollbtns">
                <button onClick={() => scrollByPage(productsScrollRef, -1)}><ChevronUp size={26} /></button>
                <button onClick={() => scrollByPage(productsScrollRef, 1)}><ChevronDown size={26} /></button>
              </div>
            )}
          </div>
        </main>

        {/* SİPARİŞ / SEPET PANELİ */}
        {mobil && mSepetAcik && <div className="ds-msepet-ortu" onClick={() => setMSepetAcik(false)} />}
        <aside className={mobil ? `ds-order-panel ds-msepet ${mSepetAcik ? 'acik' : ''}` : 'ds-order-panel'}>
          {mobil && (
            <div className="ds-msepet-bas">
              <span>{selectedTable} siparişi</span>
              <button onClick={() => setMSepetAcik(false)} aria-label="Sepeti kapat"><X size={20} /></button>
            </div>
          )}
          <div
            ref={orderListRef}
            className={`ds-order-list ${currentOrder.length > 14 ? 'ultra-compact' : currentOrder.length > 7 ? 'compact' : ''}`}
          >
            {currentOrder.length === 0 && <div className="ds-empty">Sipariş boş — ürüne dokunarak ekleyin</div>}
            {sepetPlatform && (
              <div className="os-sepet-platform" style={{ '--pl-bg': sepetPlatform.renk || '#444', '--pl-fg': sepetPlatform.yazi || '#fff' }}>
                <span>{platformLogolari[sepetPlatform.anahtar] && <img className="os-pl-logo" src={platformLogolari[sepetPlatform.anahtar]} alt="" />}{sepetPlatform.ad} siparişi</span>
                {sepetOnline.adet > 0 && <span className="os-sepet-tutar">{araToplamMi(sepetPlatform) ? 'Ara Toplam' : sepetPlatform.ad}: {TL(sepetOnline.ara)}</span>}
              </div>
            )}
            {currentOrder.map((item, index) => {
              if (item.note) {
                return (
                  <div key={item.id} className="ds-order-line note">
                    <button className="ds-remove-btn" onClick={() => removeItem(item.id)}><X size={16} /></button>
                    <span className="note-mid">"{item.ad}"</span>
                    <button className="ds-note-edit-btn" onClick={() => editNoteItem(item)} title="Notu Düzenle"><Pencil size={14} /></button>
                  </div>
                );
              }
              const isDup = isConsecutiveDuplicate(currentOrder, index);
              const styleClass = item.selected ? 'selected' : isDup ? 'duplicate' : '';
              return (
                <div key={item.id} className={`ds-order-line ${styleClass} ${item.online?.ustId ? 'os-bagli' : ''} ${onlineDuzen && (item.id === onlineDuzen.id || item.online?.ustId === onlineDuzen.id) ? 'os-odakta' : ''}`}>
                  <button className="ds-remove-btn" onClick={() => removeItem(item.id)}><X size={16} /></button>
                  <div className={`ds-order-line-mid ${item.online && (item.online.tur === 'menu' || item.online.tur === 'bufe') ? 'os-satir' : ''}`} onClick={() => toggleSelectItem(item.id)}>
                    <span className="ds-order-line-name">
                      {item.bicakGerekli && <span className="ds-bicak-mark" title="Bıçak gerekli">🔪</span>}
                      {item.ekmekGerekli && <span className="ds-ekmek-mark" title="Ekmek gerekli">🥖</span>}
                      {getDisplayName(item)}
                    </span>
                    {item.online && (item.online.tur === 'menu' || item.online.tur === 'bufe') && (
                      <>
                        <span className="os-satir-alt">
                          {item.online.ekmek} · Alt. ekmek {item.online.altEkmek ? '✓ Kabul ediyor' : '✗ Kabul etmiyor'}{item.online.secim ? ` · ${item.online.secim}` : ''}
                        </span>
                        {item.online.not && <span className="os-satir-alt not">Not: {item.online.not}</span>}
                        {(item.online.kalemler || []).some((k) => k.cikar) && (
                          <span className="os-satir-alt not">Çıkar: {item.online.kalemler.filter((k) => k.cikar).map((k) => k.ad).join(', ')}</span>
                        )}
                        {onlineDuzen?.bugu && onlineDuzen.id === item.id ? (
                          <button className="os-duzenle-btn bitti" onClick={(e) => { e.stopPropagation(); setOnlineDuzen(null); }}><Check size={14} /> Bitti</button>
                        ) : (
                          <button className="os-duzenle-btn" onClick={(e) => { e.stopPropagation(); onlineDuzenle(item); }}><Pencil size={13} /> Düzenle</button>
                        )}
                      </>
                    )}
                    {item.selected && <span className="ds-tag selected"><Check size={10} /> SEÇİLİ</span>}                    {!item.selected && isDup && <span className="ds-tag duplicate"><AlertTriangle size={10} /> İKAZ</span>}
                  </div>
                    <span className="ds-order-line-price" onClick={() => openPriceModal(item)}>
                    {(item.online ? kurus(item.fiyat) : Math.round(item.fiyat || 0)).toLocaleString('tr-TR')} ₺
                  </span>
                </div>
              );
            })}
          </div>

          <div className="ds-order-tools">
            <div className="ds-order-tools-row">
              <button className="ds-paste-btn ds-paste-btn-lg" onClick={pasteKitchenNote} title="Panodan not olarak yapıştır"><ClipboardPaste size={22} /></button>
              <button className="ds-note-btn" onClick={openKitchenNoteModal}><StickyNote size={13} /> + Mutfağa Not Ekle</button>
              <button className="ds-numpad-toggle" onClick={() => setNumpadOpen(true)}><Percent size={13} /> İndirim Tuşluğu</button>
            </div>
          </div>

          {selectedItems.length > 0 && (
            <div className="ds-selection-bar">
              <span>{selectedItems.length} ürün seçili — <b>{TL(selectedTotal)}</b></span>
              <button onClick={handleClearSelection}>Seçimi kaldır</button>
            </div>
          )}

          <div className="ds-total-box">
            {discountAmount > 0 && (
              <div className="ds-discount-row">
                <span>Uygulanan İndirim:</span>
                <span>-{TL(discountAmount)}</span>
              </div>
            )}
            <div className="ds-total-row">
              <span>TOPLAM</span>
              <span className={finalTotal >= 1000 ? 'uzun' : undefined}>{TL(finalTotal)}</span>
            </div>
            {(selectedItems.length > 0 || currentOrder.length > 0) && (
              <div className="ds-payment-hint">
                {selectedItems.length > 0
                  ? `Ödeme yalnızca seçili ${selectedItems.length} ürüne uygulanacak`
                  : 'Ödeme tüm siparişe uygulanacak'}
              </div>
            )}
            {isPaketEkrani && bosvarBildirimleri.some((b) => b.paketAdi === selectedTable) && (
              <div className="bv-bildirim" style={{ marginTop: 6 }}>
                {(() => {
                  const b = bosvarBildirimleri.filter((x) => x.paketAdi === selectedTable).sort((a, c) => c.ts - a.ts)[0];
                  return <><PackageOpen size={11} /> {b.paketciAdi} — Boşu Aldım dedi <span className="bv-bildirim-saat">{new Date(b.ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span></>;
                })()}
              </div>
            )}
            {mobil && (
              <button
                className="ds-msepet-ode"
                disabled={isOrderEmpty || (isPaketEkrani && !!tableBosvars[selectedTable])}
                onClick={() => { setMSepetAcik(false); setShowChangeCalc(false); setReceivedAmount(''); setPayMode(true); }}
              >
                <Wallet size={18} /> Ödeme Al
              </button>
            )}
          </div>
          {isPaketEkrani && paketciHareketleri.length > 0 && (
            <div className="ds-courier-panel">
              {!bekleyenHareket && <h4><Package size={13} /> Paketçi Bildirimi</h4>}
              {bekleyenHareket && (
                <div className="ds-courier-pending">
                  <div className="ds-courier-row">
                    <span className="ds-courier-tag wait">Onay bekliyor</span>
                    <span className="ds-courier-kim">{bekleyenHareket.paketciAdi} · {new Date(bekleyenHareket.ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <div className="ds-courier-vurgu">{bekleyenHareket.tip === 'teslim_edildi' ? `Teslim Edildi${bekleyenHareket.odemeYontemi ? ` (${bekleyenHareket.odemeYontemi})` : ''}` : `Kısmi Ödeme: ${TL(bekleyenHareket.tutar)} (${bekleyenHareket.odemeYontemi})`}</div>
                  {bekleyenHareket.notMetni && <div className="ds-courier-note">"{bekleyenHareket.notMetni}"</div>}
                  {bekleyenHareket.odemeYontemi === 'Cari' && (bekleyenHareket.odemeTarihi || bekleyenHareket.odemeTarihiBelirsiz) && (
                    <div className="ds-courier-note">📅 Ödeme tarihi: {bekleyenHareket.odemeTarihi ? trTarih(bekleyenHareket.odemeTarihi) : 'Belirsiz'}</div>
                  )}
                  <div className="ds-courier-actions">
                    {paketciFotolari.length > 0 && (
                      <button onClick={fotolariAc} className="ds-courier-foto-link">
                        {paketciFotolari.length > 1 ? `Foto (${paketciFotolari.length})` : 'Foto'}
                      </button>
                    )}
                    <button className="ds-courier-approve" onClick={() => bildirimOnayla(bekleyenHareket)}>
                      <Check size={14} /> Onayla
                    </button>
                    <button className="ds-courier-reject" onClick={() => openRejectPrompt(bekleyenHareket.id)}>
                      <X size={14} /> Reddet
                    </button>
                  </div>
                </div>
              )}
              {digerHareketler.length > 0 && (
                <div className="ds-courier-history">
                  {digerHareketler.map((h) => (
                    <div key={h.id} className="ds-courier-history-row">
                      <span className={`ds-courier-tag ${h.durum}`}>
                        {h.durum === 'bekliyor' ? 'Bekliyor' : h.durum === 'onaylandi' ? 'Onaylandı' : 'Reddedildi'}
                      </span>
                      <span>{h.tip === 'teslim_edildi' ? `Teslim Edildi${h.odemeYontemi ? ` (${h.odemeYontemi})` : ''}` : `Kısmi: ${TL(h.tutar)}`} — {h.paketciAdi}</span>
                      {h.fotoUrl && (
                        <button className="ds-courier-history-foto" onClick={fotolariAc}>Foto</button>
                      )}
                      {h.onayNotu && <span className="ds-courier-reject-note">({h.onayNotu})</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {mobil && (
        <div className="ds-mserit">
          <button className="ds-mserit-sepet" onClick={() => setMSepetAcik(true)}>
            <span className="sol"><ReceiptText size={18} /> {currentOrder.filter((i) => !i.note).length} ürün{selectedItems.length > 0 ? ` · ${selectedItems.length} seçili` : ''}</span>
            <span className="sag">{TL(selectedItems.length > 0 ? selectedTotal : finalTotal)} <ChevronUp size={18} /></span>
          </button>
          <button
            className="ds-mserit-ode"
            disabled={isOrderEmpty || (isPaketEkrani && !!tableBosvars[selectedTable])}
            onClick={() => { setMSepetAcik(false); setShowChangeCalc(false); setReceivedAmount(''); setPayMode(true); }}
          >
            Ödeme Al
          </button>
        </div>
      )}

      {toast && <div className="ds-toast">{toast}</div>}

      {/* FAVORİLERİ DÜZENLE MODALI */}
      {favModalOpen && (
        <div className="ds-modal-overlay" onClick={() => setFavModalOpen(false)}>
          <div className="ds-modal ds-fav-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ds-modal-head">
              <h3><Star size={14} /> Hızlı Favorileri Düzenle</h3>
              <button className="ds-modal-x" onClick={() => setFavModalOpen(false)}><X size={16} /></button>
            </div>
            <input
              type="text"
              className="ds-modal-search"
              placeholder="Modalda ürün ara..."
              value={favModalSearch}
              onChange={(e) => setFavModalSearch(e.target.value.toLowerCase())}
            />
            <div className="ds-modal-cat-pills">
              {['Tümü', ...categories.filter((c) => c !== 'TÜMÜ')].map((cat) => (
                <button
                  key={cat}
                  className={favModalCategory === cat ? 'active' : ''}
                  onClick={() => setFavModalCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
            <p className="ds-modal-hint">Favori paneline eklemek veya çıkarmak istediğiniz ürünlerin butonuna dokunun:</p>
            <div className="ds-fav-modal-list">
              {products
                .filter((p) => favModalCategory === 'Tümü' || p.kategori === favModalCategory)
                .filter((p) => !favModalSearch || p.ad.toLowerCase().includes(favModalSearch))
                .map((prod) => {
                  const isFav = favorites.includes(prod.id);
                  return (
                    <div key={prod.id} className={`ds-fav-modal-item ${isFav ? 'active' : ''}`} onClick={() => toggleFavorite(prod.id)}>
                      <div className="ds-fav-modal-item-left">
                        <Star size={14} fill={isFav ? 'currentColor' : 'none'} />
                        <div>
                          <p className="name">{prod.ad}</p>
                          <p className="cat">{prod.kategori}{prod.altKategori ? ` • ${prod.altKategori}` : ''}</p>
                        </div>
                      </div>
                      <button className={isFav ? 'remove' : 'add'}>{isFav ? 'Çıkar' : '+ Favori Yap'}</button>
                    </div>
                  );
                })}
            </div>
            <div className="ds-modal-footer">
              <button className="ds-primary-btn" onClick={() => setFavModalOpen(false)}>Tamam ve Kaydet</button>
            </div>
          </div>
        </div>
      )}

      {/* FİYAT DEĞİŞTİRME MODALI */}
      {priceModal && (
        <div className="ds-modal-overlay" onClick={() => setPriceModal(null)}>
          <div className="ds-modal ds-price-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ds-modal-head">
              <h3>{priceModal.item.ad} - Fiyat Değiştir</h3>
              <button className="ds-modal-x" onClick={() => setPriceModal(null)}><X size={16} /></button>
            </div>
            <div className="ds-price-display">
              <span className="label">YENİ FİYAT (₺):</span>
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                className="value-input"
                value={priceModal.value}
                onChange={(e) => setPriceModal((pm) => ({ ...pm, value: e.target.value.replace(/[^0-9,]/g, '') }))}
                placeholder="0"
              />
            </div>
            <div className="ds-price-numgrid">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0'].map((n) => (
                <button key={n} onClick={() => pressPriceNum(n)}>{n}</button>
              ))}
              <button className="clear" onClick={() => setPriceModal((pm) => ({ ...pm, value: '' }))}>C</button>
            </div>
            <div className="ds-modal-footer two">
              <button className="ds-secondary-btn" onClick={() => setPriceModal(null)}>Vazgeç</button>
              <button className="ds-primary-btn" onClick={confirmPriceModal}>Onayla</button>
            </div>
          </div>
        </div>
      )}

      {/* İNDİRİM TUŞLUĞU MODALI */}
      {numpadOpen && (
        <div className="ds-modal-overlay" onClick={() => setNumpadOpen(false)}>
          <div className="ds-modal ds-numpad-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ds-modal-head">
              <h3><Percent size={16} /> İndirim Tuşluğu</h3>
              <button className="ds-modal-x" onClick={() => setNumpadOpen(false)}><X size={16} /></button>
            </div>
            <div className="ds-numpad-box">
              <div className="ds-numpad-display-row">
                <span>GİRİLEN DEĞER:</span>
                <input
                  ref={numpadInputRef}
                  type="text"
                  inputMode="decimal"
                  value={numpadValue}
                  onChange={(e) => setNumpadValue(e.target.value.replace(/[^0-9.,]/g, ''))}
                  placeholder="0"
                />
              </div>
              <div className="ds-numpad-grid">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((n) => (
                  <button key={n} onClick={() => pressNumpad(n)}>{n}</button>
                ))}
              </div>
              <div className="ds-numpad-actions">
                <button className="blue" onClick={() => applyDiscount('percent')}>% İndirim Yap</button>
                <button className="green" onClick={() => applyDiscount('amount')}>₺ İndirim Yap</button>
                <button className="red" onClick={() => setNumpadValue('')}>C</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ÖDEME YÖNTEMİ MODALI */}
      {personelSecModal && (
        <div className="ds-modal-overlay" onClick={(e) => e.stopPropagation()}>
          <div className="ds-pay-modal-wrap" onClick={(e) => e.stopPropagation()}>
            <div className="ds-modal ds-pay-modal">
              <div className="ds-modal-head">
                <h3>Kim yiyor? — {personelSecModal.cariAd}</h3>
              </div>
              <div className="ds-personel-listesi">
                {(cariPersonel || []).filter((p) => p.cariId === personelSecModal.cariId).map((p) => (
                  <button key={p.id} className="ds-personel-btn" onClick={() => {
                    setPersonelSecimAdi(p.ad);
                    setCariConfirm({ cari: personelSecModal.cari });
                    setPersonelSecModal(null);
                  }}>
                    {p.ad}
                  </button>
                ))}
                <button className="ds-personel-btn misafir" onClick={() => {
                  setPersonelSecimAdi('Misafir');
                  setCariConfirm({ cari: personelSecModal.cari });
                  setPersonelSecModal(null);
                }}>
                  Misafir
                </button>
              </div>
              <div className="ds-personel-yeni">
                <input
                  placeholder="Yeni isim gir..."
                  value={personelSecimAdi}
                  onChange={(e) => setPersonelSecimAdi(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && personelSecimAdi.trim()) {
                      setCariConfirm({ cari: personelSecModal.cari });
                      setPersonelSecModal(null);
                    }
                  }}
                />
                <button
                  className="ds-personel-ekle-btn"
                  disabled={!personelSecimAdi.trim()}
                  onClick={() => {
                    setCariConfirm({ cari: personelSecModal.cari });
                    setPersonelSecModal(null);
                  }}
                >Devam</button>
              </div>
              <button className="ds-personel-geri-btn" onClick={() => { setPersonelSecModal(null); setPersonelSecimAdi(''); }}>
                Geri
              </button>
            </div>
          </div>
        </div>
      )}

      {onOdemeKalan && (
        <div className="ds-modal-overlay" onClick={(e) => e.stopPropagation()}>
          <div className="ds-pay-modal-wrap" onClick={(e) => e.stopPropagation()}>
            <div className="ds-modal ds-pay-modal">
              <div className="ds-modal-head">
                <h3>Kalan Tutar — {onOdemeKalan.cariAdi}</h3>
              </div>
              <div className="ds-pay-modal-total">
                <span>Personelden Alınacak</span>
                <strong>{TL(onOdemeKalan.tutar)}</strong>
              </div>
              <div className="ds-pay-grid">
                <button className="cash" onClick={() => handleOnOdemeKalanOde('NAKİT')}>
                  <Banknote size={36} /><span className="lbl">Nakit</span>
                </button>
                <button className="card" onClick={() => handleOnOdemeKalanOde('KREDİ KARTI')}>
                  <CreditCard size={36} /><span className="lbl">Kredi Kartı</span>
                </button>
                <button className="meal" onClick={() => handleOnOdemeKalanOde('YEMEK KARTI')}>
                  <UtensilsCrossed size={36} /><span className="lbl">Yemek Kartı</span>
                </button>
                <button className="credit" onClick={() => openCariPicker('onOdemeKalan')}>
                  <BookOpen size={36} /><span className="lbl">Cari</span>
                </button>
              </div>
              <button className="ds-pay-back-btn" onClick={() => {
                // İptal — cariye yazılan hareketi sil, sipariş olduğu gibi kalır
                if (onOdemeKalan.hareketId) {
                  data.deleteCariHareketler([onOdemeKalan.hareketId]);
                }
                setOnOdemeKalan(null);
                showToast('İptal edildi');
              }}>
                <Undo2 size={28} /> Geri (İptal)
              </button>
            </div>
          </div>
        </div>
      )}

      {kapanmisUyari && (
        <div className="ds-modal-overlay" onClick={(e) => e.stopPropagation()}>
          <div className="ds-modal ds-kapanmis">
            <h3><AlertTriangle size={26} /> {kapanmisUyari.bitti ? `${kapanmisUyari.masa} diğer kasada kapatıldı` : `${kapanmisUyari.masa} diğer kasada değişti`}</h3>
            <p>
              {kapanmisUyari.bitti
                ? 'Bu siparişin ödemesi alınmış ya da masa boşaltılmış. Buradan ikinci kez satış yazılmadı.'
                : 'Bazı ürünler diğer kasada ödenmiş ya da silinmiş. Satış yazılmadı; adisyon güncellendi, kontrol edip tekrar ödeme al.'}
              {kapanmisUyari.yerelVar && ' Bu kasada yeni eklediğin ürünler adisyonda duruyor.'}
            </p>
            <button
              className="ds-primary-btn"
              onClick={() => {
                const don = kapanmisUyari.bitti && !kapanmisUyari.yerelVar;
                setKapanmisUyari(null);
                if (don) onNavigate('tables');
              }}
            >{kapanmisUyari.bitti && !kapanmisUyari.yerelVar ? 'Masalara dön' : 'Tamam'}</button>
          </div>
        </div>
      )}

      {kalanCariOnay && onOdemeKalan && (
        <div className="ds-modal-overlay" onClick={(e) => e.stopPropagation()}>
          <div className="ds-pay-modal-wrap" onClick={(e) => e.stopPropagation()}>
            <div className="ds-modal ds-pay-modal">
              <div className="ds-modal-head">
                <h3>Kalan Tutar Cariye Yazılsın mı?</h3>
              </div>
              <div className="ds-pay-modal-total">
                <span>{kalanCariOnay.ad} carisine yazılacak</span>
                <strong>{TL(onOdemeKalan.tutar)}</strong>
              </div>
              <div className="ds-pay-grid">
                <button className="credit" onClick={() => { const c = kalanCariOnay; setKalanCariOnay(null); handleOnOdemeKalanOde('CARİ', c.id); }}>
                  <BookOpen size={36} /><span className="lbl">Evet, cariye yaz</span>
                </button>
              </div>
              <button className="ds-pay-back-btn" onClick={() => setKalanCariOnay(null)}>
                <Undo2 size={28} /> Vazgeç (ödeme yöntemine dön)
              </button>
            </div>
          </div>
        </div>
      )}

      {payMode && (
        <div
          className="ds-modal-overlay"
          // Onayla'ya çift tıklanırsa ikinci tık alttaki ödeme yöntemine gitmesin.
          onClickCapture={(e) => { if (Date.now() - odemeOtoAcildi.current < 500) e.stopPropagation(); }}
          onClick={() => setPayMode(false)}
        >
          <div className="ds-pay-modal-wrap" onClick={(e) => e.stopPropagation()}>
            <div className="ds-modal ds-pay-modal">
              <div className="ds-modal-head">
                <h3>Ödeme Yöntemi Seç</h3>
                <button className="ds-modal-x" onClick={() => setPayMode(false)}><X size={16} /></button>
              </div>
              <div className="ds-pay-modal-total">
                <span>Ödenecek Tutar</span>
                <strong>{TL(selectedItems.length > 0 ? selectedTotal : finalTotal)}</strong>
              </div>
              {onlineOdeme.adet > 0 && onlinePlatformCari && (
                <button
                  className="os-platform-cari"
                  style={{ '--pl-bg': onlineOdeme.platform.renk || '#444', '--pl-fg': onlineOdeme.platform.yazi || '#fff' }}
                  onClick={() => setTutarTeyit({ cari: onlinePlatformCari, yk: odemeYemekMarkasi(currentOrder) })}
                >
                  <span>{platformLogolari[onlineOdeme.platform.anahtar] && <img className="os-pl-logo" src={platformLogolari[onlineOdeme.platform.anahtar]} alt="" />}{onlineOdeme.platform.ad} carisine yaz</span>
                  <small>Cariye ve Günsonu'na hesabına yatacak <b>{TL(onlineOdeme.net)}</b> yazılır</small>
                </button>
              )}
              {onlineOdeme.adet > 0 && !onlinePlatformCari && (
                <div className="os-odeme-bilgi">
                  Online sipariş: <b>Cari</b> ile kapat; cariye ve Günsonu'na hesabına yatacak <b>{TL(onlineOdeme.net)}</b> yazılır.
                </div>
              )}

              <button className="ds-change-calc-toggle" onClick={() => setShowChangeCalc((v) => !v)}>
                <Calculator size={15} /> Para Üstü Hesapla {showChangeCalc ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              <div className="ds-pay-grid">
                <button className={`cash${bildirilenSinif('Nakit')}`} onClick={() => kontrolluOde(() => handlePay('NAKİT'))}>
                  <Banknote size={36} /><span className="lbl">Nakit</span>{bildirilenEtiket('Nakit')}
                </button>
                <button className={`card${bildirilenSinif('Kredi Kartı')}`} onClick={() => kontrolluOde(() => handlePay('KREDİ KARTI'))}>
                  <CreditCard size={36} /><span className="lbl">Kredi Kartı</span>{bildirilenEtiket('Kredi Kartı')}
                </button>
                <button className={`meal${bildirilenSinif('Yemek Kartı')}`} onClick={() => kontrolluOde(() => handlePay('YEMEK KARTI'))}>
                  <UtensilsCrossed size={36} /><span className="lbl">Yemek Kartı</span>{bildirilenEtiket('Yemek Kartı')}
                </button>
                <button className={`credit${bildirilenSinif('Cari')}`} onClick={openCariPicker}>
                  <BookOpen size={36} /><span className="lbl">Cari</span>{bildirilenEtiket('Cari')}
                </button>
              </div>
              <button className="ds-pay-back-btn" onClick={() => setPayMode(false)}>
                <Undo2 size={28} /> Geri
              </button>
            </div>

            {showChangeCalc && (() => {
              const odenecek = selectedItems.length > 0 ? selectedTotal : finalTotal;
              const alinan = Number(receivedAmount) || 0;
              const paraUstu = Math.max(0, alinan - odenecek);
              return (
                <div className="ds-modal ds-change-calc-panel">
                  <div className="ds-modal-head">
                    <h3>Para Üstü Hesapla</h3>
                    <button className="ds-modal-x" onClick={() => setShowChangeCalc(false)}><X size={16} /></button>
                  </div>
                  <div className="ds-change-calc">
                    <div className="ds-change-quick-grid">
                      {[50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800].map((amt) => (
                        <button key={amt} onClick={() => setReceivedAmount(String(amt))}>{amt}</button>
                      ))}
                    </div>
                    <div className="ds-change-manual">
                      <span>Alınan Tutar</span>
                      <div className="ds-change-manual-input">{receivedAmount || '0'} ₺</div>
                    </div>
                    <div className="ds-change-result">
                      <span>Para Üstü</span>
                      <strong>{TL(paraUstu)}</strong>
                    </div>
                    <div className="ds-change-numpad">
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => (
                        <button key={k} onClick={() => setReceivedAmount((prev) => (prev === '0' ? k : prev + k))}>{k}</button>
                      ))}
                      <button className="clear" onClick={() => setReceivedAmount('')}><Delete size={16} /></button>
                      <button onClick={() => setReceivedAmount((prev) => (prev === '0' ? '0' : prev + '0'))}>0</button>
                      <button className="clear" onClick={() => setReceivedAmount((prev) => prev.slice(0, -1))}>⌫</button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ONLINE SİPARİŞ UYARISI — online siparişli masaya Soğuk Sandviç'ten ürün eklenirken */}
      {onlineUyari && (
        <div className="ds-modal-overlay" onClick={() => setOnlineUyari(null)}>
          <div className="ds-modal os-uyari-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ds-modal-head">
              <h3>Online siparişe dükkân ürünü eklenemez</h3>
              <button className="ds-modal-x" onClick={() => setOnlineUyari(null)}><X size={16} /></button>
            </div>
            <p className="os-uyari-metin">
              Bu masada online sipariş var. <b>{getDisplayName(onlineUyari)}</b> dükkân fiyatıyla eklenemez; platform siparişindeki ürünler
              platform fiyatıyla <b>Online sipariş</b> sayfasından (Ekstralar / İçecekler) eklenmeli. Yoksa cariye yazılacak tutar platformun yatıracağıyla tutmaz.
            </p>
            <div className="os-uyari-dugmeler">
              <button className="os-uyari-evet" onClick={() => setOnlineUyari(null)}>
                Vazgeç
              </button>
              <button
                className="os-uyari-git"
                onClick={() => {
                  const sekme = onlineUyari.kategori === 'SOĞUK SANDVİÇ' ? 'ekstralar' : 'icecekler';
                  setOnlineUyari(null);
                  setSearchQuery('');
                  setActiveCategory(ONLINE_KATEGORI);
                  setOnlineSekmeIstegi((x) => ({ sekme, n: (x?.n || 0) + 1 }));
                }}
              >
                Online sipariş › {onlineUyari.kategori === 'SOĞUK SANDVİÇ' ? 'Ekstralar' : 'İçecekler'} sayfasına git <ArrowRight size={18} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ONLINE SİPARİŞ TUTAR TEYİDİ — cariye yazmadan önce platform ekranındaki tutarla karşılaştırma */}
      {tutarTeyit && (
        <div className="ds-modal-overlay" onClick={() => setTutarTeyit(null)}>
          <div className="ds-modal os-teyit-modal" onClick={(e) => e.stopPropagation()} style={{ '--pl-bg': onlineOdeme.platform?.renk || '#E94F37', '--pl-fg': onlineOdeme.platform?.yazi || '#fff' }}>
            <div className="os-teyit-bas">{platformLogolari[onlineOdeme.platform?.anahtar] && <img className="os-pl-logo" src={platformLogolari[onlineOdeme.platform?.anahtar]} alt="" />}{onlineOdeme.platform?.ad || tutarTeyit.cari.ad} siparişi</div>
            <div className="os-teyit-govde">
              <div className="os-teyit-etiket">{araToplamMi(onlineOdeme.platform) ? 'Ara Toplam' : 'Müşterinin ödediği'}</div>
              <div className="os-teyit-tutar">{TL(onlineOdeme.ara)}</div>
              {araToplamMi(onlineOdeme.platform) && <div className="os-teyit-kazanc">Müşterinin ödediği: <b>{TL(onlineOdeme.musteri)}</b></div>}
              <div className="os-teyit-soru">{onlineOdeme.platform?.ad || 'Platform'} ekranındaki tutar bu mu?</div>
              <div className="os-teyit-odeme">
                <div className="os-teyit-etiket">Müşteri nasıl ödedi?</div>
                <div className="os-teyit-secenek">
                  <button type="button" className={!tutarTeyit.yk ? 'secili' : ''} onClick={() => setTutarTeyit((t) => ({ ...t, yk: null }))}>Kart / Online</button>
                  {YEMEK_KARTLARI.map((m) => (
                    <button key={m} type="button" className={tutarTeyit.yk === m ? 'secili' : ''} onClick={() => setTutarTeyit((t) => ({ ...t, yk: m }))}>{m}</button>
                  ))}
                </div>
              </div>
              {tutarTeyit.yk ? (() => {
                const y = yemekKartiOzet(onlineTeyitKalemleri);
                return (
                  <div className="os-teyit-kazanc">
                    {tutarTeyit.yk} yemek kartından gelecek: <b>{TL(y.musteri)}</b> · {onlineOdeme.platform?.ad || 'Platform'}'a komisyon borcu: <b>{TL(y.borc)}</b>
                  </div>
                );
              })() : (
                <div className="os-teyit-kazanc">Tahmini kazanç: <b>{TL(onlineOdeme.net)}</b></div>
              )}
            </div>
            <div className="os-teyit-dugmeler">
              <button className="os-teyit-geri" onClick={() => { setTutarTeyit(null); setPayMode(false); }}>
                <ArrowLeft size={18} /> Geri Dön
              </button>
              <button className="os-teyit-evet" onClick={() => kontrolluOde(() => { const c = tutarTeyit.cari; const m = tutarTeyit.yk || null; setTutarTeyit(null); handlePayToCari(c.id, m); })}>
                <Check size={18} /> Evet, Cariye Gönder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CARİ ONAY MODALI — picker'dan bağımsız */}
      {!cariPickerOpen && cariConfirm && (
        <div className="ds-modal-overlay" onClick={() => setCariConfirm(null)}>
          <div className={`ds-modal ds-table-picker-modal ds-cari-modal${cariConfirm.cari.tip === 'bireysel' && !cariWaPhoneEntry ? ' tarihli' : ''}`} onClick={(e) => e.stopPropagation()}>
            <>
              <div className="ds-modal-head">
                <h3>{cariWaPhoneEntry ? 'Numara Kaydet' : 'Cariye Gönder'}</h3>
                <button className="ds-modal-x" onClick={() => { setCariConfirm(null); setCariWaPhoneEntry(false); }}><X size={16} /></button>
              </div>
              {!cariWaPhoneEntry ? (
                <>
                  <div className="ds-cari-confirm-name">{cariConfirm.cari.ad.toLocaleUpperCase('tr-TR')}</div>
                  {onlineOdeme.adet > 0 && (
                    <div className="os-odeme-bilgi dar">Cariye yazılacak (hesabına yatacak): <b>{TL(onlineOdeme.net)}</b></div>
                  )}
                  {personelSecimAdi && (
                    <div className="ds-cari-confirm-personel">👤 {personelSecimAdi}</div>
                  )}
                  {cariConfirm.cari.tip === 'bireysel' && (
                    <div className="ds-odeme-tarih-blok"><OdemeTarihiSecici value={cariOdemeSecim} onChange={setCariOdemeSecim} /></div>
                  )}
                  <div className="ds-cari-confirm-actions">
                    <button className="ds-secondary-btn" onClick={() => setCariConfirm(null)}>İptal</button>
                    <button className="ds-primary-btn" disabled={!cariOdemeGecerli} onClick={() => kontrolluOde(confirmSendPlain)}>Onayla</button>
                  </div>
                  <button className="ds-cari-wa-btn" disabled={!cariOdemeGecerli} onClick={() => kontrolluOde(confirmSendWithWhatsapp)}>
                    <MessageCircle size={15} />
                    {mobil ? 'Onayla ve mesajı kopyala' : cariConfirm.cari.telefon ? 'WhatsApp\'tan İlet' : 'Kayıtlı Numarası Yok'}
                  </button>
                </>
              ) : (
                <>
                  <div className="ds-cari-confirm-name small">{cariConfirm.cari.ad.toLocaleUpperCase('tr-TR')}</div>
                  <div className="ds-cari-phone-entry">
                    <input
                      autoFocus
                      type="tel"
                      placeholder="0532 123 45 67"
                      value={cariWaPhoneDraft}
                      onChange={(e) => setCariWaPhoneDraft(e.target.value)}
                    />
                    <button onClick={pasteIntoWaPhoneDraft} title="Panodan yapıştır"><ClipboardPaste size={15} /></button>
                  </div>
                  <div className="ds-cari-confirm-actions">
                    <button className="ds-secondary-btn" onClick={() => setCariWaPhoneEntry(false)}>Geri</button>
                    <button className="ds-primary-btn" disabled={!cariWaPhoneDraft.trim()} onClick={() => kontrolluOde(saveWaPhoneAndSend)}>Kaydet ve Gönder</button>
                  </div>
                </>
              )}
            </>
          </div>
        </div>
      )}

      {/* CARİ SEÇ MODALI */}
      {cariPickerOpen && (
        <div className="ds-modal-overlay" onClick={() => setCariPickerOpen(false)}>
          <div className={`ds-modal ds-table-picker-modal ds-cari-modal${cariConfirm && cariConfirm.cari.tip === 'bireysel' && !cariWaPhoneEntry ? ' tarihli' : ''}`} onClick={(e) => e.stopPropagation()}>

            {cariConfirm ? (
              <>
                <div className="ds-modal-head">
                  <h3>{cariWaPhoneEntry ? 'Numara Kaydet' : 'Cariye Gönder'}</h3>
                  <button className="ds-modal-x" onClick={() => { setCariConfirm(null); setCariWaPhoneEntry(false); }}><X size={16} /></button>
                </div>

                {!cariWaPhoneEntry ? (
                  <>
                    {cariConfirm.otomatik && <div className="ds-cari-oto">📞 Web siparişindeki numarayla bulundu</div>}
                    <div className="ds-cari-confirm-name">{cariConfirm.cari.ad.toLocaleUpperCase('tr-TR')}</div>
                    {onlineOdeme.adet > 0 && (
                      <div className="os-odeme-bilgi dar">Cariye yazılacak (hesabına yatacak): <b>{TL(onlineOdeme.net)}</b></div>
                    )}
                    {cariConfirm.cari.tip === 'bireysel' && (
                      <div className="ds-odeme-tarih-blok"><OdemeTarihiSecici value={cariOdemeSecim} onChange={setCariOdemeSecim} /></div>
                    )}
                    <div className="ds-cari-confirm-actions">
                      <button className="ds-secondary-btn" onClick={() => setCariConfirm(null)}>{cariConfirm.otomatik ? 'Başka Cari Seç' : 'İptal'}</button>
                      <button className="ds-primary-btn" disabled={!cariOdemeGecerli} onClick={() => kontrolluOde(confirmSendPlain)}>Onayla</button>
                    </div>
                    {cariConfirm.cari.tip === 'bireysel' && (
                      <button className="ds-cari-wa-btn" disabled={!cariOdemeGecerli} onClick={() => kontrolluOde(confirmSendWithWhatsapp)}>
                        <MessageCircle size={15} />
                        {mobil ? 'Onayla ve mesajı kopyala' : cariConfirm.cari.telefon ? 'WhatsApp\'tan İlet' : 'Kayıtlı Numarası Yok'}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <div className="ds-cari-confirm-name small">{cariConfirm.cari.ad.toLocaleUpperCase('tr-TR')}</div>
                    <div className="ds-cari-phone-entry">
                      <input
                        autoFocus
                        type="tel"
                        placeholder="0532 123 45 67"
                        value={cariWaPhoneDraft}
                        onChange={(e) => setCariWaPhoneDraft(e.target.value)}
                      />
                      <button onClick={pasteIntoWaPhoneDraft} title="Panodan yapıştır"><ClipboardPaste size={15} /></button>
                    </div>
                    <div className="ds-cari-confirm-actions">
                      <button className="ds-secondary-btn" onClick={() => setCariWaPhoneEntry(false)}>Geri</button>
                      <button className="ds-primary-btn" disabled={!cariWaPhoneDraft.trim()} onClick={() => kontrolluOde(saveWaPhoneAndSend)}>Kaydet ve Gönder</button>
                    </div>
                  </>
                )}
              </>
            ) : cariYeniForm ? (
              <>
                <div className="ds-modal-head">
                  <h3>Yeni Cari</h3>
                  <button className="ds-modal-x" onClick={() => setCariPickerOpen(false)}><X size={16} /></button>
                </div>
                <input
                  autoFocus
                  className="ds-modal-search"
                  placeholder="Ad Soyad"
                  value={cariYeniForm.ad}
                  onChange={(e) => setCariYeniForm((f) => ({ ...f, ad: e.target.value }))}
                />
                <input
                  className="ds-modal-search"
                  placeholder="Telefon (opsiyonel)"
                  value={cariYeniForm.telefon}
                  onChange={(e) => setCariYeniForm((f) => ({ ...f, telefon: e.target.value }))}
                />
                <input
                  className="ds-modal-search"
                  placeholder="Adres (opsiyonel)"
                  value={cariYeniForm.adres}
                  onChange={(e) => setCariYeniForm((f) => ({ ...f, adres: e.target.value }))}
                />
                <div className="ds-modal-footer two">
                  <button className="ds-secondary-btn" onClick={() => setCariYeniForm(null)}>Geri</button>
                  <button className="ds-primary-btn" onClick={submitYeniCariFromPos}>Oluştur</button>
                </div>
              </>
            ) : (
              <>
                <div className="ds-modal-head">
                  <h3>Cariye Gönder</h3>
                  <button className="ds-modal-x" onClick={() => setCariPickerOpen(false)}><X size={16} /></button>
                </div>

                {cariPickerMod !== 'onOdemeKalan' && webMusteriTel && telEslesenCariler.length > 1 && (
                  <div className="ds-cari-tel-eslesen">
                    <span className="ds-cari-section-label">📞 Bu numarayla eşleşen cariler</span>
                    {telEslesenCariler.map((c) => (
                      <button key={c.id} className="ds-cari-tel-btn" onClick={() => cariTikla(c, { otomatik: true })}>
                        {c.ad} <small>{c.tip === 'firma' ? 'Firma' : 'Bireysel'}</small>
                      </button>
                    ))}
                  </div>
                )}
                {cariPickerMod !== 'onOdemeKalan' && webMusteriTel && telEslesenCariler.length === 0 && (
                  <button
                    className="ds-cari-tel-yeni"
                    onClick={() => setCariYeniForm({ ad: webMusteri.ad || '', telefon: `0${webMusteriTel}`, adres: webMusteri.adres || '' })}
                  >
                    + Bu numarayla yeni cari aç
                    <small>{[webMusteri.ad, `0${webMusteriTel}`, webMusteri.adres].filter(Boolean).join(' · ')}</small>
                  </button>
                )}

                {firmaCariler.length > 0 && (
                  <div className="ds-cari-firma-section">
                    <span className="ds-cari-section-label"><Building2 size={11} /> Firmalar</span>
                    <div className="ds-cari-firma-grid">
                      {firmaCariler.map((c) => (
                        <button key={c.id} className="ds-cari-firma-btn" onClick={() => cariTikla(c)}>
                          {c.ad}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <span className="ds-cari-section-label"><User size={11} /> Bireysel</span>
                <input
                  className="ds-modal-search"
                  placeholder="Cari ara..."
                  value={cariSearch}
                  onChange={(e) => setCariSearch(e.target.value)}
                />
                <div className="ds-table-picker-list ds-cari-bireysel-list">
                  {filteredCariler.map((c) => (
                    <div key={c.id} className="ds-cari-bireysel-row">
                      {cariEditRowId === c.id ? (
                        <div className="ds-cari-edit-row">
                          <input
                            placeholder="Telefon"
                            value={cariEditDraft.telefon}
                            onChange={(e) => setCariEditDraft((d) => ({ ...d, telefon: e.target.value }))}
                          />
                          <input
                            placeholder="Adres"
                            value={cariEditDraft.adres}
                            onChange={(e) => setCariEditDraft((d) => ({ ...d, adres: e.target.value }))}
                          />
                          <div className="ds-cari-edit-row-actions">
                            <button onClick={() => setCariEditRowId(null)}>Vazgeç</button>
                            <button className="save" onClick={() => saveCariEditRow(c.id)}>Kaydet</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button className="ds-cari-bireysel-main" onClick={() => {
                            if (cariPickerMod === 'onOdemeKalan') {
                              setCariPickerOpen(false);
                              setKalanCariOnay(c);
                            } else {
                              setCariConfirm({ cari: c });
                            }
                          }}>
                            <span className="name">{c.ad}</span>
                            <span className="meta">{c.telefon || 'Numara yok'}</span>
                          </button>
                          <button className="ds-cari-edit-btn" onClick={(e) => { e.stopPropagation(); openCariEditRow(c); }} title="Düzenle"><Pencil size={16} /></button>
                        </>
                      )}
                    </div>
                  ))}
                  {filteredCariler.length === 0 && (
                    <p style={{ fontSize: '12px', color: 'var(--ink-soft)', fontStyle: 'italic', padding: '8px 4px' }}>
                      Sonuç yok
                    </p>
                  )}
                </div>
                <button className="ds-primary-btn" style={{ width: '100%', marginTop: '10px', color: '#F3F1E6' }} onClick={() => setCariYeniForm({ ad: '', telefon: '', adres: '' })}>
                  + Yeni Cari
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* MUTFAĞA NOT MODALI */}
      {kitchenNoteModal && (
        <div className="ds-modal-overlay" onClick={() => setKitchenNoteModal(false)}>
          <div className="ds-modal ds-kitchen-note-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ds-modal-head">
              <h3>Mutfağa Not Ekle (Fiyatsız Satır)</h3>
              <button className="ds-modal-x" onClick={() => setKitchenNoteModal(false)}><X size={16} /></button>
            </div>
            <textarea
              autoFocus
              rows={3}
              className="ds-kitchen-note-textarea"
              placeholder="Örn: Acısız olsun / Paket saat 13:00"
              value={kitchenNoteText}
              onChange={(e) => setKitchenNoteText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); confirmKitchenNote(); } }}
            />
            <button
              type="button"
              className="ds-kitchen-paste"
              onClick={async () => {
                try {
                  const text = (await navigator.clipboard.readText()).trim();
                  if (text) setKitchenNoteText((c) => (c.trim() ? `${c.trim()} ${text}` : text));
                } catch { showToast('Panoya erişilemedi'); }
              }}
            >
              <ClipboardPaste size={18} /> Panodan yapıştır
            </button>
            {kitchenQuickNotes.length > 0 && (
              <div className="ds-kitchen-quick-list">
                {kitchenQuickNotes.map((n) => (
                  <div key={n.id} className="ds-kitchen-quick-item">
                    <button className="ds-kitchen-quick-btn" onClick={() => setKitchenNoteText(n.note)}>{n.note}</button>
                    <button className="ds-kitchen-quick-del" onClick={() => deleteKitchenQuickNote(n.id)}><X size={11} /></button>
                  </div>
                ))}
              </div>
            )}
            <button className="ds-kitchen-save-quick" onClick={saveKitchenQuickNote}>+ Bu notu kaydet</button>
            <div className="ds-modal-footer two">
              <button className="ds-secondary-btn" onClick={() => setKitchenNoteModal(false)}>Vazgeç</button>
              <button className="ds-primary-btn" onClick={confirmKitchenNote}>Onayla</button>
            </div>
          </div>
        </div>
      )}

      {/* GENEL DİYALOG MODALI */}
      {genericModal && (
        <GenericModal modal={genericModal} onClose={() => setGenericModal(null)} />
      )}

      {fotolarAcik && paketciFotolari.length > 0 && (
        <PaketFotolari
          key={selectedTable}
          paket={selectedTable}
          fotolar={paketciFotolari}
          tutar={finalTotal}
          klavyeKapali={!!genericModal}
          onOnayla={fotolariOnayla}
          onReddet={openRejectPrompt}
          onKapat={() => setFotolarAcik(false)}
        />
      )}

      {/* YAZDIRMA ŞABLONU */}
      <FisSablonu masa={selectedTable} items={currentOrder} not={tableNoteDraft} indirim={discountObj} fisRef={printRef} />
    </div>
  );
}

function GenericModal({ modal, onClose }) {
  const [inputVal, setInputVal] = useState(modal.defaultValue || '');
  const [secondInputVal, setSecondInputVal] = useState('');
  const [selectVal, setSelectVal] = useState(modal.selectOptions?.[0]?.value || '');

  function confirm() {
    if (modal.onConfirm) modal.onConfirm(inputVal, modal.showSecondInput ? secondInputVal : selectVal);
    onClose();
  }

  return (
    <div className="ds-modal-overlay" onClick={onClose}>
      <div className="ds-modal ds-generic-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{modal.title}</h3>
        {modal.showInput && (
          <textarea
            autoFocus
            rows={2}
            placeholder={modal.placeholder || 'Metin yazın...'}
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !modal.showSecondInput) {
                e.preventDefault();
                confirm();
              }
            }}
          />
        )}
        {modal.showSecondInput && (
          <textarea
            rows={2}
            placeholder={modal.secondPlaceholder || 'Not (opsiyonel)...'}
            value={secondInputVal}
            onChange={(e) => setSecondInputVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                confirm();
              }
            }}
          />
        )}
        {modal.showSelect && (
          <div className="ds-modal-select-wrap">
            <label>Hedef Masa Seçin:</label>
            <select value={selectVal} onChange={(e) => setSelectVal(e.target.value)}>
              {modal.selectOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
        )}
        <div className="ds-modal-footer two">
          <button className="ds-secondary-btn" onClick={onClose}>Vazgeç</button>
          <button className="ds-primary-btn" onClick={confirm}>Onayla</button>
        </div>
      </div>
    </div>
  );
}