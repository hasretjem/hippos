import React, { useState, useEffect, useMemo, useRef } from 'react';
import './Products.css';
import { TL } from '../../hooks/useHipposData';
import {
  ArrowLeft, Search, Plus, Trash2, Pin, ChevronUp, ChevronDown,
  Check, X, RefreshCw, Save, Lock, Delete, Palette, Tag, ChevronRight, Globe, BookOpen,
} 
from 'lucide-react';
import { SiteDuzenle, fotoAdres } from '../../web/WebMenu';
import { boyAyari, boyCiftleri, boyFiyati, olIcecekleri, siraliKategoriler, urunSiteDurumu, urunTekrarlari } from '../../web/webMenu';
import '../../web/webMenu.css';
import { DEFAULT_BTN_BG, DEFAULT_BTN_TEXT, DEFAULT_ICON_SIZE } from '../../constants/themeDefaults';
// Türkçe karakter duyarsız arama için normalize eder (İ/I, ı/i, ş/s, ğ/g, ü/u, ö/o, ç/c)
function normalizeTr(s) {
  return (s || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

// Bu sayfadaki her değişiklik ARTIK ANINDA Supabase'e yazılır ve tüm cihazlara
// gerçek zamanlı yansır — "Kaydet/Vazgeç" ile bekletilen bir taslak kalmadı
// (Masalar/Cari sayfalarıyla aynı canlı çalışma mantığı).
// Sheet'ten Çek, Sheet'te toplu değişiklik yapılıp geri aktarılması gereken az sayıda,
// dikkatli kullanılması gereken bir işlem — yanlışlıkla basılmasın diye PIN korumalı.
const PULL_PIN = '0594';

export default function Products({ data, onNavigate }) {
  const [toast, setToast] = useState('');
  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 1800);
  }

  // ---- Sitedeki hâli (Perpa Sandviç sitesi): her ürün satırında "Sitede…" düğmesi, ayarlar Web Menü ile ortak ----
  const web = data.web;
  const webAcik = !!web?.aktif;
  const [siteSecili, setSiteSecili] = useState(null);
  const esler = useMemo(() => boyCiftleri(data.products || []), [data.products]);
  const siteKategorileri = useMemo(() => siraliKategoriler(web?.ayarlar || {}), [web?.ayarlar]);
  const platformIcecekleri = useMemo(() => (webAcik ? olIcecekleri(web.ol, data.products || [], web.ayarlar || {}) : []), [webAcik, web?.ol, data.products, web?.ayarlar]);
  function siteBilgi(p) {
    if (!webAcik || !web.ayarlar) return null;
    return urunSiteDurumu(p, web.ayarlar, siteKategorileri, esler, web.ol);
  }
  function siteAc(p) {
    const d = siteBilgi(p);
    if (!d) return;
    if (d.durum === 'platform') {
      const ic = platformIcecekleri.find((x) => String(x.p?.id) === String(p.id));
      if (ic) { setSiteSecili({ key: ic.key, ad: ic.ad, tur: 'icecek', varsayilanAd: ic.x.ad, urunId: ic.urunId }); return; }
    }
    setSiteSecili({ key: d.key, ad: d.ad, tur: 'urun', p: d.p, kat: d.kat, alt: d.alt, yeniKat: d.durum === 'yok' ? undefined : undefined });
  }
  // Reçete düğmesi Reçeteler sayfasını bu ürünün reçetesi açık olarak açar (az porsiyon ana ürünün reçetesini kullanır);
  // oradaki "geri" düğmesi Menü Düzenleme'ye döner
  const receteAc = (p) => {
    try {
      sessionStorage.setItem('rc_ac_urun', String(p.isAzVariant && p.parentId != null ? p.parentId : p.id));
      sessionStorage.setItem('rc_geri', 'products');
    } catch {
      /* depolama yoksa sadece sayfa açılır */
    }
    onNavigate('receteler');
  };
  const satirEk = (p) => ({ siteBilgi: siteBilgi(p), onSite: () => siteAc(p), onRecete: () => receteAc(p), onKategori: () => setKategoriSecili(p) });

  // ---- Kategori değiştir: var olan ürünü satış sayfalarında başka kategori / alt kategoriye taşır ----
  // Az porsiyon eşi (ayrı satır, parentId = ürün) de aynı yere taşınır.
  const [kategoriSecili, setKategoriSecili] = useState(null);
  function urunuTasi(p, kategori, altKategori) {
    const patch = { kategori, altKategori: altKategori || '' };
    data.updateProduct(p.id, patch);
    (data.products || []).filter((x) => x.parentId === p.id).forEach((x) => data.updateProduct(x.id, patch));
    setKategoriSecili(null);
    showToast(`${p.ad} → ${kategori}${altKategori ? ' › ' + altKategori : ''}`);
  }

  // İsimler render bölümüyle uyumlu kalsın diye aynı bırakıldı, artık doğrudan canlı veriye yazıyor.
  const localToggleProductStatus = data.toggleProductStatus;
  const localBulkSetCategoryStatus = data.bulkSetCategoryStatus;
  const localUpdateProduct = data.updateProduct;
  const localDeleteProduct = data.deleteProduct;
  const localSetAzPorsiyon = data.setAzPorsiyon;
  const localAddCategory = data.addCategory;
  const localUpdateCategoryMeta = data.updateCategoryMeta;
  const localUpdateSubcategoryMeta = data.updateSubcategoryMeta;

  function localAddProduct(kategori, ad, fiyat, menuSirasi) {
    data.addProduct({ kategori, altKategori: '', ad, fiyat, menuSirasi });
  }

  // ---- Kaydet — o an ekrandaki (Supabase'teki canlı) tüm kategori/alt kategori/ürün
  // durumunu Google Sheets'e YAZAR. Sheet'i, buradaki her şeyin bir kopyası haline getirir.
  const [pushLoading, setPushLoading] = useState(false);
  async function pushToSheets() {
    setPushLoading(true);
    try {
      const res = await fetch('/api/sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categories: data.categories,
          subcategories: data.subcategories,
          products: data.products,
        }),
      });
      if (!res.ok) throw new Error('push failed');
      showToast('Sheet güncellendi');
    } catch {
      showToast('Sheet\'e yazılamadı — bağlantıyı kontrol et');
    } finally {
      setPushLoading(false);
    }
  }

  // ---- Sheet'ten Çek (tek yönlü, manuel — Sheet'te toplu fiyat değiştirdiysen kullan) ----
  const [pullConfirmOpen, setPullConfirmOpen] = useState(false);
  const [pullPinModalOpen, setPullPinModalOpen] = useState(false);
  const [pullPinValue, setPullPinValue] = useState('');
  const [pullPinError, setPullPinError] = useState(false);
  const pullPinInputRef = useRef(null);

  useEffect(() => {
    if (pullPinModalOpen) {
      const t = setTimeout(() => pullPinInputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [pullPinModalOpen]);

  function openPullPinModal() {
    setPullPinValue('');
    setPullPinError(false);
    setPullPinModalOpen(true);
  }
  function checkPullPin(digits) {
    if (digits === PULL_PIN) {
      setPullPinModalOpen(false);
      setPullPinValue('');
      setPullPinError(false);
      setPullConfirmOpen(true);
    } else {
      setPullPinError(true);
      setTimeout(() => {
        setPullPinValue('');
        setPullPinError(false);
      }, 550);
    }
  }
  function pressPullPinDigit(d) {
    setPullPinValue((prev) => {
      if (prev.length >= 4) return prev;
      const next = prev + d;
      if (next.length === 4) setTimeout(() => checkPullPin(next), 100);
      return next;
    });
  }
  function pullPinBackspace() {
    setPullPinValue((prev) => prev.slice(0, -1));
  }

  async function confirmPull() {
    setPullConfirmOpen(false);
    showToast('Sheet\'ten çekiliyor, birkaç saniye sürebilir...');
    try {
      const res = await fetch('/api/sheets');
      if (!res.ok) throw new Error('pull failed');
      const json = await res.json();

      // Kategoriler — sıra/sabit bilgisini Sheet'ten uygula. Değişen kategoriler TEK bir
      // toplu istekte gönderiliyor (eskiden her biri ayrı bir istekti — 40 kategori değiştiyse
      // 40 ayrı ağ isteği demekti).
      const categoryPatches = [];
      (json.categories || []).forEach((c) => {
        const existing = data.categories.find((dc) => dc.name === c.name);
        if (existing) {
          if (existing.menuSirasi !== c.menuSirasi || existing.sabit !== c.sabit) {
            categoryPatches.push({ name: c.name, patch: { menuSirasi: c.menuSirasi, sabit: c.sabit } });
          }
        } else {
          data.addCategory(c.name);
          categoryPatches.push({ name: c.name, patch: { menuSirasi: c.menuSirasi, sabit: c.sabit } });
        }
      });
      data.bulkUpdateCategories(categoryPatches);

      // Alt kategoriler — aynı şekilde tek toplu istekte.
      const subcategoryPatches = [];
      (json.subcategories || []).forEach((s) => {
        const existing = data.subcategories.find((ds) => ds.kategori === s.kategori && ds.name === s.name);
        if (existing) {
          if (existing.menuSirasi !== s.menuSirasi) {
            subcategoryPatches.push({ kategori: s.kategori, name: s.name, patch: { menuSirasi: s.menuSirasi } });
          }
        } else {
          data.addSubcategory(s.kategori, s.name);
          subcategoryPatches.push({ kategori: s.kategori, name: s.name, patch: { menuSirasi: s.menuSirasi } });
        }
      });
      data.bulkUpdateSubcategories(subcategoryPatches);

      // Ürünler — yüzlerce ürün değişmiş olabilir, hepsi TEK toplu istekte gidiyor.
      const sheetProducts = (json.products || []).filter((p) => !p.isAzVariant);
      const productPatches = [];
      sheetProducts.forEach((p) => {
        const existing = data.products.find((dp) => dp.ad === p.ad && dp.kategori === p.kategori);
        if (existing) {
          productPatches.push({ id: existing.id, patch: { fiyat: p.fiyat, durum: p.durum, menuSirasi: p.menuSirasi, sabit: p.sabit } });
          if (p.azPorsiyon) data.setAzPorsiyon(existing.id, true, p.azFiyat);
        } else {
          data.addProduct({ kategori: p.kategori, altKategori: p.altKategori, ad: p.ad, fiyat: p.fiyat, menuSirasi: p.menuSirasi });
        }
      });
      data.bulkUpdateProducts(productPatches);
      showToast('Sheet\'ten güncellendi (kategoriler, alt kategoriler ve ürünler)');
    } catch {
      showToast('Sheet\'ten çekilemedi — bağlantıyı kontrol et');
    }
  }

  // ---- Yeni kategori / yeni ürün modalları ----
  const [newCategoryModal, setNewCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newProductModal, setNewProductModal] = useState(null); // { kategori }
  const [newProductForm, setNewProductForm] = useState({ ad: '', fiyat: '', menuSirasi: '', altKategori: '' });

  function openNewProduct(kategori) {
    const subs = data.subcategories.filter((s) => s.kategori === kategori).sort((a, b) => a.menuSirasi - b.menuSirasi || a.name.localeCompare(b.name, 'tr'));
    const ilkAlt = subs.length === 1 ? subs[0].name : '';
    setNewProductForm({ ad: '', fiyat: '', menuSirasi: '', altKategori: ilkAlt });
    setNewProductModal({ kategori, subs });
  }
  function submitNewProduct() {
    if (!newProductForm.ad.trim()) return;
    data.addProduct({
      kategori: newProductModal.kategori,
      altKategori: newProductForm.altKategori || '',
      ad: newProductForm.ad.trim(),
      fiyat: parseFloat(newProductForm.fiyat.replace(',', '.')) || 0,
      menuSirasi: newProductForm.menuSirasi ? parseInt(newProductForm.menuSirasi, 10) : undefined,
    });
    setNewProductModal(null);
  }

  // ---- Arama: 2. harften itibaren başta eşleşenler önce; sayfa açıkken direkt yazınca arama kutusuna girer ----
  const [searchQuery, setSearchQuery] = useState('');
  const searchRef = useRef(null);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key.length === 1 && /[a-zçğıöşüA-ZÇĞİÖŞÜ0-9]/.test(e.key)) {
        searchRef.current?.focus();
        setSearchQuery((q) => q + e.key);
      } else if (e.key === 'Backspace') {
        setSearchQuery((q) => q.slice(0, -1));
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return null;
    const matches = data.products.filter((p) => !p.isAzVariant && normalizeTr(p.ad).includes(normalizeTr(q)));
matches.sort((a, b) => {
  const nq = normalizeTr(q);
  const aStarts = normalizeTr(a.ad).startsWith(nq) ? 0 : 1;
  const bStarts = normalizeTr(b.ad).startsWith(nq) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return a.ad.localeCompare(b.ad, 'tr');
    });
    return matches;
  }, [searchQuery, data.products]);

  // ---- Kategori/ürün sıralaması: menü sırası, eşitse alfabetik ----
  const sortedCategories = useMemo(
    () => [...data.categories].sort((a, b) => a.menuSirasi - b.menuSirasi || a.name.localeCompare(b.name, 'tr')),
    [data.categories]
  );

  function productsForCategory(kategori) {
    return data.products
      .filter((p) => p.kategori === kategori && !p.isAzVariant)
      .sort((a, b) => a.menuSirasi - b.menuSirasi || a.ad.localeCompare(b.ad, 'tr'));
  }

  function subcategoriesForCategory(kategori) {
    return data.subcategories
      .filter((s) => s.kategori === kategori)
      .sort((a, b) => a.menuSirasi - b.menuSirasi || a.name.localeCompare(b.name, 'tr'));
  }

  function groupedByAlt(kategori) {
    const items = productsForCategory(kategori);
    const subs = subcategoriesForCategory(kategori);
    const map = {};
    items.forEach((p) => {
      const alt = p.altKategori || '';
      (map[alt] = map[alt] || []).push(p);
    });
    const ordered = subs.filter((s) => map[s.name]).map((s) => s.name);
    Object.keys(map).forEach((k) => { if (!ordered.includes(k)) ordered.push(k); });
    return ordered.map((alt) => ({ alt, items: map[alt], sub: subs.find((s) => s.name === alt) }));
  }

  // ---- Scroll yardımcı okları ----
  const listRef = useRef(null);
  function scrollList(direction) {
    listRef.current?.scrollBy({ top: direction * 240, behavior: 'smooth' });
  }

  function categoryFor(name) {
    return data.categories.find((c) => c.name === name);
  }

  return (
    <div className="pr-shell">
      <header className="pr-header">
        <button className="pr-back" onClick={() => onNavigate('settings')}><ArrowLeft size={16} /> Yönetim Paneli</button>
        <h1>Menü Düzenleme</h1>
        <div className="pr-search">
          <Search size={15} />
          <input
            ref={searchRef}
            type="text"
            placeholder="Ürün ara..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            lang="tr"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck="false"
          />
          {searchQuery && (
            <button className="pr-search-clear" onClick={() => setSearchQuery('')}><X size={13} /></button>
          )}
        </div>
        <button className="pr-new-cat-btn" onClick={() => { setNewCategoryName(''); setNewCategoryModal(true); }}>
          <Plus size={14} /> Yeni Kategori
        </button>
      </header>

      <div className="pr-body">
        <div className="pr-list-wrap">
          <div className="pr-list" ref={listRef}>
            {searchResults ? (
              <div className="pr-search-results">
                {searchResults.length === 0 && <p className="pr-empty">Sonuç bulunamadı</p>}
                {searchResults.map((p) => (
                  <ProductRow
                    key={p.id}
                    product={p}
                    onToggle={() => localToggleProductStatus(p.id)}
                    onUpdate={(patch) => localUpdateProduct(p.id, patch)}
                    onDelete={() => localDeleteProduct(p.id)}
                    onSetAz={(enabled, fiyat) => localSetAzPorsiyon(p.id, enabled, fiyat)}
                    tag={p.kategori}
                    {...satirEk(p)}
                  />
                ))}
              </div>
            ) : (
              <>
              <details className="wm-yardim pr-yardim">
                <summary>Bu sayfa ne işe yarar?</summary>
                <ul>
                  <li><b>Menünün tek kaynağı burası.</b> Kasadaki satış ekranı, Perpa Sandviç sitesi ve Günün Menüsü buradaki ürünleri kullanır.</li>
                  <li><span className="etk etk-kasa">Kasa + site</span> Ürün adı, fiyat, açık/kapalı anahtarı, az porsiyon, menü sırası. Değişince kasada da sitede de hemen değişir.</li>
                  <li><span className="etk etk-site">Sadece site</span> Her ürünün altındaki <b>“Sitede…”</b> düğmesi: fotoğraf, açıklama, sitedeki kategori, sitede gizleme, seçenekler (ekstralar). Kasa etkilenmez.</li>
                  <li><span className="etk etk-platform">Platformlar</span> Online sandviçlerin reçete ve gramajları <b>Online Sipariş</b> sayfasında; Yemeksepeti ve diğer platformlar da onu kullanıyor.</li>
                  <li><b>🎨 Görünüm:</b> kasadaki düğmenin rengi, ikonu ve satış ekranında görünen adı (sadece kasa). <b>📌 Sabit:</b> “Hepsini Pasife Al” ile kapanmaz. <b>🔪 / 🥖:</b> fişte bıçak / ekmek işareti.</li>
                  <li><b>Reçete / maliyet:</b> her ürünün altındaki <b>“Reçete / maliyet”</b> düğmesi o ürünün reçetesini açar: içindeki malzemeler ve miktarları (gram ya da “1 dilim”, “1 ölçek” gibi ölçülerle). Malzeme fiyatları yüklediğin faturalardan (son alış) gelir; faturası olmayanların (domates, yumurta…) fiyatını orada elle yazarsın. Maliyet, kâr ve Toplu Fiyat Güncelleme'deki maliyet sütunu buradan hesaplanır. Tüm ürünler için <button type="button" className="pr-link" onClick={() => { try { sessionStorage.setItem('rc_geri', 'products'); } catch { /* */ } onNavigate('receteler'); }}>Reçeteler</button> sayfası.</li>
                  <li><span className="etk etk-kasa">Kasa + site</span> Her ürünün altındaki <b>“Kategori”</b> düğmesi: ürünü satış sayfalarında başka bir kategoriye / alt kategoriye taşır (az porsiyonu da birlikte taşınır).</li>
                  <li><b>Kaydet:</b> her değişiklik zaten anında kaydolur; bu düğme sadece Google Sheets yedeğini günceller.</li>
                  <li>Sitenin genel görünümü (ana sayfa, banner, kategori kartları, seçenek şablonları, sitedeki sıra) <button type="button" className="pr-link" onClick={() => onNavigate('webmenu')}>Site Ayarları</button> sayfasında.</li>
                </ul>
              </details>
              {webAcik && <OnlineSandvicBlok data={data} onSite={setSiteSecili} onNavigate={onNavigate} />}
              {sortedCategories.map((cat) => (
                <CategoryBlock
                  key={cat.name}
                  cat={cat}
                  onUpdateCategoryMeta={localUpdateCategoryMeta}
                  onBulkSetStatus={localBulkSetCategoryStatus}
                  onOpenNewProduct={openNewProduct}
                  groupedByAlt={groupedByAlt}
                  localUpdateSubcategoryMeta={localUpdateSubcategoryMeta}
                  localToggleProductStatus={localToggleProductStatus}
                  localUpdateProduct={localUpdateProduct}
                  localDeleteProduct={localDeleteProduct}
                  localSetAzPorsiyon={localSetAzPorsiyon}
                  satirEk={satirEk}
                />
              ))}
              </>
            )}
          </div>
          <div className="pr-scroll-btns">
            <button onClick={() => scrollList(-1)}><ChevronUp size={16} /></button>
            <button onClick={() => scrollList(1)}><ChevronDown size={16} /></button>
          </div>
        </div>
      </div>

      <div className="pr-bottom-actions">
        <button className="pr-save-btn" onClick={pushToSheets} disabled={pushLoading}>
          <Save size={14} /> {pushLoading ? 'Kaydediliyor...' : 'Kaydet'}
        </button>
        <button className="pr-pull-btn" onClick={openPullPinModal}>
          <RefreshCw size={14} /> Sheet'ten Bilgi Çek
        </button>
      </div>

      {toast && <div className="pr-toast">{toast}</div>}
      {siteSecili && <SiteDuzenle data={data} secili={siteSecili} kapat={() => setSiteSecili(null)} />}

      {/* SHEET'TEN ÇEK — PIN */}
      {pullPinModalOpen && (
        <div className="pr-modal-overlay" onClick={() => setPullPinModalOpen(false)}>
          <div className={`pr-modal pr-pin-modal ${pullPinError ? 'shake' : ''}`} onClick={(e) => e.stopPropagation()}>
            <div className="pr-modal-head">
              <h3><Lock size={15} /> Sheet'ten Çek</h3>
              <button className="pr-modal-x" onClick={() => setPullPinModalOpen(false)}><X size={16} /></button>
            </div>
            <div className="pr-pin-dots" onClick={() => pullPinInputRef.current?.focus()}>
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`pr-pin-dot ${pullPinValue.length > i ? 'filled' : ''}`} />
              ))}
              <input
                ref={pullPinInputRef}
                className="pr-pin-hidden-input"
                type="tel"
                inputMode="numeric"
                maxLength={4}
                value={pullPinValue}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
                  setPullPinValue(digits);
                  if (digits.length === 4) setTimeout(() => checkPullPin(digits), 100);
                }}
              />
            </div>
            {pullPinError && <p className="pr-pin-error">Yanlış PIN, tekrar deneyin</p>}
            <div className="pr-pin-keypad">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
                <button key={n} onClick={() => pressPullPinDigit(n)}>{n}</button>
              ))}
              <div />
              <button onClick={() => pressPullPinDigit('0')}>0</button>
              <button onClick={pullPinBackspace}><Delete size={16} /></button>
            </div>
          </div>
        </div>
      )}

      {/* SHEET'TEN ÇEK ONAY */}
      {pullConfirmOpen && (
        <div className="pr-modal-overlay" onClick={() => setPullConfirmOpen(false)}>
          <div className="pr-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Sheet'ten bilgi çek</h3>
            <p className="pr-modal-hint">
              Google Sheets'teki veriler buraya aktarılacak ve mevcut kaydedilmemiş değişiklikler kaybolacak.
            </p>
            <div className="pr-modal-footer">
              <button className="pr-secondary" onClick={() => setPullConfirmOpen(false)}>Vazgeç</button>
              <button className="pr-primary" onClick={confirmPull}>Onayla</button>
            </div>
          </div>
        </div>
      )}

      {/* YENİ KATEGORİ */}
      {newCategoryModal && (
        <div className="pr-modal-overlay" onClick={() => setNewCategoryModal(false)}>
          <div className="pr-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Yeni Kategori</h3>
            <input
              autoFocus
              className="pr-modal-input"
              placeholder="Kategori adı..."
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (localAddCategory(newCategoryName), setNewCategoryModal(false))}
              lang="tr"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck="false"
            />
            <div className="pr-modal-footer">
              <button className="pr-secondary" onClick={() => setNewCategoryModal(false)}>Vazgeç</button>
              <button className="pr-primary" onClick={() => { localAddCategory(newCategoryName); setNewCategoryModal(false); }}>Ekle</button>
            </div>
          </div>
        </div>
      )}

      {kategoriSecili && (
        <KategoriDegistirModal
          urun={kategoriSecili}
          kategoriler={sortedCategories}
          altKategoriler={data.subcategories}
          onKaydet={urunuTasi}
          onClose={() => setKategoriSecili(null)}
        />
      )}

      {/* YENİ ÜRÜN */}
      {newProductModal && (
        <div className="pr-modal-overlay" onClick={() => setNewProductModal(null)}>
          <div className="pr-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Yeni Ürün — {newProductModal.kategori}</h3>
            {newProductModal.subs.length > 1 && (
              <select
                className="pr-modal-input"
                value={newProductForm.altKategori}
                onChange={(e) => setNewProductForm((f) => ({ ...f, altKategori: e.target.value }))}
              >
                <option value="">— Alt kategori seç —</option>
                {newProductModal.subs.map((s) => (
                  <option key={s.name} value={s.name}>{s.name}</option>
                ))}
              </select>
            )}
            {newProductModal.subs.length === 0 && (
              <p style={{ fontSize: 12, color: '#888', margin: '0 0 8px' }}>Bu kategoride alt kategori yok.</p>
            )}
            <input
              autoFocus
              className="pr-modal-input"
              placeholder="Ürün adı..."
              value={newProductForm.ad}
              onChange={(e) => setNewProductForm((f) => ({ ...f, ad: e.target.value }))}
              lang="tr"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck="false"
            />
            <input
              className="pr-modal-input"
              placeholder="Fiyat (₺)"
              inputMode="decimal"
              value={newProductForm.fiyat}
              onChange={(e) => setNewProductForm((f) => ({ ...f, fiyat: e.target.value.replace(/[^0-9,]/g, '') }))}
            />
            <input
              className="pr-modal-input"
              placeholder="Menü Sırası (1-100, boş bırakılabilir)"
              inputMode="numeric"
              value={newProductForm.menuSirasi}
              onChange={(e) => setNewProductForm((f) => ({ ...f, menuSirasi: e.target.value.replace(/[^0-9]/g, '') }))}
            />
            <div className="pr-modal-footer">
              <button className="pr-secondary" onClick={() => setNewProductModal(null)}>Vazgeç</button>
              <button className="pr-primary" onClick={submitNewProduct}>Ekle</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const GUNUN_MENUSU_KATEGORILER = [
  { value: '', label: '— Seçilmedi —' },
  { value: 'corba', label: 'Günün Çorbası' },
  { value: 'ana_yemek', label: 'Ana Yemekler' },
  { value: 'yardimci_yemek', label: 'Yardımcı Yemekler' },
  { value: 'zeytinyagli', label: 'Zeytinyağlılar' },
  { value: 'tatli', label: 'Tatlılar (mutfak listesi)' },
];
// Bu sınıflandırma sadece bu iki alt kategorideki ürünler için anlamlı — Günün Menüsü
// görsel oluşturma sisteminin hangi ürünü hangi bölüme koyacağını bilmesi için var.
const GUNUN_MENUSU_ALT_KATEGORILER = ['Ana Yemekler', 'Yoğurt - Z.Yağlı'];
// Kesin alt kategori adı emin olmadığım için (daha önce Zeytinyağlılar'da da böyle bir
// uyumsuzluk çıkmıştı) esnek, büyük/küçük harf duyarsız bir eşleştirme kullanıyorum.
function isSandvicUrunu(p) {
  const a = (p.altKategori || '').toLocaleLowerCase('tr-TR');
  return a.includes('küçük sandviç') || a.includes('büyük sandviç');
}

// Fare üzerine gelince açıklama gösteren, çekilince kaybolan küçük bilgi ikonu.
// Tarayıcının kendi "title" davranışını kullanıyor — ekstra state gerekmiyor.
// Fare üzerine gelince (masaüstü) VEYA dokununca (tablet/telefon) açıklamayı gösterir.
// Öncesinde sadece tarayıcının "title" davranışına dayanıyordu — bu dokunmatik
// ekranlarda (kasa tabletleri/telefonlar) hiç çalışmıyordu, çünkü dokunmatik
// cihazlarda "hover" diye bir şey yok. Şimdi tıklanabilir/dokunulabilir.
// Fare üzerine gelince açıklama gösteren, çekilince kaybolan bilgi ikonu — sadece
// masaüstü/fare için, tarayıcının kendi "title" davranışını kullanıyor.
function InfoTip({ text }) {
  return <span className="pr-info-tip" title={text}>i</span>;
}

// Görünüm şablonları Sheets'ten okunur/yazılır (/api/sablon).
// GorunumPopup mount olunca çeker, değişince kaydeder.

// Ürün VE kategori düzenlemede kullanılan ortak "Görünüm" popup'ı.
// showSaleName: ürün satırında true (Satış Sayfası Görünen İsim alanı gösterilir).
// showIconSize: kategori satırında true (ikon boyutu ayarı gösterilir).
// Kaydet'e basılana kadar hiçbir şey Supabase'e yazılmaz — tüm alanlar local taslakta tutulur.
function GorunumPopup({ target, showSaleName, showIconSize, onSave, onClose }) {
  const [saleName, setSaleName] = useState(target.satisAdi || '');
  const [btnColor, setBtnColor] = useState(target.butonRengi || '');
  const [txtColor, setTxtColor] = useState(target.butonYaziRengi || '');
  const [italic, setItalic] = useState(target.italik ?? false);
  const [iconSize, setIconSize] = useState(target.ikonBoyutu || DEFAULT_ICON_SIZE);
  const [emoji, setEmoji] = useState(target.ikon || '');
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);

  // Şablon sistemi — Sheets tabanlı
  const [sablonlar, setSablonlar] = useState([]);
  const [sablonLoading, setSablonLoading] = useState(true);
  const [sablonSaving, setSablonSaving] = useState(false);
  const [sablonAdiDraft, setSablonAdiDraft] = useState('');
  const [sablonKayitAcik, setSablonKayitAcik] = useState(false);
  const [sablonSilOnay, setSablonSilOnay] = useState(null); // index

  useEffect(() => {
    fetch('/api/sablon')
      .then((r) => r.json())
      .then((d) => setSablonlar(d.sablonlar || []))
      .catch(() => {})
      .finally(() => setSablonLoading(false));
  }, []);

  async function pushSablonlar(yeniList) {
    setSablonSaving(true);
    try {
      await fetch('/api/sablon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sablonlar: yeniList }),
      });
      setSablonlar(yeniList);
    } catch {}
    setSablonSaving(false);
  }

  function sablonUygula(s) {
    if (s.butonRengi !== undefined) setBtnColor(s.butonRengi || '');
    if (s.butonYaziRengi !== undefined) setTxtColor(s.butonYaziRengi || '');
    if (s.italik !== undefined) setItalic(!!s.italik);
    if (s.ikon !== undefined) setEmoji(s.ikon || '');
  }

  async function sablonKaydet() {
    const ad = sablonAdiDraft.trim();
    if (!ad) return;
    const yeni = { ad, butonRengi: btnColor.trim() || null, butonYaziRengi: txtColor.trim() || null, italik: italic, ikon: emoji || null };
    const guncellenmis = [...sablonlar.filter((s) => s.ad !== ad), yeni];
    await pushSablonlar(guncellenmis);
    setSablonAdiDraft('');
    setSablonKayitAcik(false);
  }

  async function sablonSil(idx) {
    const guncellenmis = sablonlar.filter((_, i) => i !== idx);
    await pushSablonlar(guncellenmis);
    setSablonSilOnay(null);
  }

  function handleSave() {
    const patch = {
      butonRengi: btnColor.trim() || null,
      butonYaziRengi: txtColor.trim() || null,
      italik: italic,
      ikon: emoji || null,
    };
    if (showSaleName) patch.satisAdi = saleName.trim() || null;
    if (showIconSize) patch.ikonBoyutu = iconSize || null;
    onSave(patch);
    onClose();
  }
  return (
    <div className="gp-overlay" onClick={onClose}>
      <div className="gp-modal" onClick={(e) => e.stopPropagation()}>
        <div className="gp-header">
          <h3>Görünüm Ayarları — {target.ad || target.name}</h3>
          <button className="gp-close" onClick={onClose}><X size={20} /></button>
        </div>
        <div className="gp-body">
          {showSaleName && (
            <div className="gp-field">
              <label>Satış Sayfası Görünen İsim</label>
              <input
                type="text"
                placeholder={target.ad}
                value={saleName}
                onChange={(e) => setSaleName(e.target.value)}
                lang="tr"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck="false"
              />
              <span className="gp-hint">Boş bırakılırsa satış ekranında ürünün normal adı ({target.ad}) görünür.</span>
            </div>
          )}
          <div className="gp-field-row">
            <div className="gp-field">
              <label>Buton Rengi (hex)</label>
              <div className="gp-color-input">
                <input
                  type="text"
                  placeholder={DEFAULT_BTN_BG}
                  value={btnColor}
                  onChange={(e) => setBtnColor(e.target.value)}
                />
                <span className="gp-swatch" style={{ background: btnColor || DEFAULT_BTN_BG }} />
              </div>
            </div>
            <div className="gp-field">
              <label>Yazı Rengi (hex)</label>
              <div className="gp-color-input">
                <input
                  type="text"
                  placeholder={DEFAULT_BTN_TEXT}
                  value={txtColor}
                  onChange={(e) => setTxtColor(e.target.value)}
                />
                <span className="gp-swatch" style={{ background: txtColor || DEFAULT_BTN_TEXT }} />
              </div>
            </div>
          </div>
         <div className="gp-field">
            <label>Emoji</label>
            <div className="gp-emoji-row">
              <button type="button" className="gp-emoji-pick-btn" onClick={() => setEmojiPickerOpen(true)}>
                <span className="gp-emoji-preview">{emoji || '—'}</span>
                <span>{emoji ? 'Değiştir' : 'Emoji Seç'}</span>
              </button>
              {emoji && (
                <button type="button" className="gp-emoji-clear-btn" onClick={() => setEmoji('')}>
                  <X size={14} /> Kaldır
                </button>
              )}
            </div>
          </div>
          <label className="gp-checkbox">
            <input type="checkbox" checked={italic} onChange={(e) => setItalic(e.target.checked)} />
            İtalik yazı
          </label>
          {showIconSize && (
            <div className="gp-field">
              <label>İkon Boyutu (px)</label>
              <input
                type="number"
                min={12}
                max={48}
                value={iconSize}
                onChange={(e) => setIconSize(parseInt(e.target.value, 10) || DEFAULT_ICON_SIZE)}
              />
            </div>
          )}

          {/* ŞABLON SİSTEMİ */}
          <div className="gp-sablon-section">
            <div className="gp-sablon-header">
              <span className="gp-sablon-title">Görünüm Şablonları {sablonLoading && <span style={{fontSize:10,opacity:0.5}}>yükleniyor...</span>}{sablonSaving && <span style={{fontSize:10,opacity:0.5}}>kaydediliyor...</span>}</span>
              <button
                autoFocus
                type="button"
                className="gp-sablon-kaydet-btn"
                onClick={() => { setSablonKayitAcik((v) => !v); setSablonAdiDraft(''); }}
              >
                <Save size={12} /> Şablon Olarak Kaydet
              </button>
            </div>

            {sablonKayitAcik && (
              <div className="gp-sablon-kayit-row">
                <input
                  autoFocus
                  type="text"
                  className="gp-sablon-ad-input"
                  placeholder="Şablon adı (örn: Kırmızı İtalik)..."
                  value={sablonAdiDraft}
                  onChange={(e) => setSablonAdiDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') sablonKaydet(); if (e.key === 'Escape') setSablonKayitAcik(false); }}
                  lang="tr"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck="false"
                />
                <button type="button" className="gp-sablon-onayla" onClick={sablonKaydet} disabled={!sablonAdiDraft.trim()}>
                  <Check size={13} /> Kaydet
                </button>
                <button type="button" className="gp-sablon-iptal" onClick={() => setSablonKayitAcik(false)}>
                  <X size={13} />
                </button>
              </div>
            )}

            {sablonlar.length > 0 && (
              <div className="gp-sablon-list">
                {sablonlar.map((s, idx) => (
                  <div key={s.ad} className="gp-sablon-item">
                    <button
                      type="button"
                      className="gp-sablon-uygula"
                      onClick={() => sablonUygula(s)}
                      title={`Uygula: Buton ${s.butonRengi || 'varsayılan'}, Yazı ${s.butonYaziRengi || 'varsayılan'}${s.italik ? ', İtalik' : ''}${s.ikon ? `, ${s.ikon}` : ''}`}
                    >
                      {s.ikon && <span>{s.ikon}</span>}
                      <span
                        style={{
                          background: s.butonRengi || '#f0f0f0',
                          color: s.butonYaziRengi || '#333',
                          fontStyle: s.italik ? 'italic' : 'normal',
                          padding: '1px 6px',
                          borderRadius: 4,
                          fontSize: 12,
                        }}
                      >
                        {s.ad}
                      </span>
                    </button>
                    {sablonSilOnay === idx ? (
                      <span className="gp-sablon-sil-onay">
                        Sil?
                        <button type="button" className="gp-sablon-sil-evet" onClick={() => sablonSil(idx)}>Evet</button>
                        <button type="button" className="gp-sablon-sil-hayir" onClick={() => setSablonSilOnay(null)}>Hayır</button>
                      </span>
                    ) : (
                      <button type="button" className="gp-sablon-sil-btn" onClick={() => setSablonSilOnay(idx)} title="Şablonu sil">
                        <X size={11} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {sablonlar.length === 0 && !sablonKayitAcik && (
              <p className="gp-sablon-bos">Henüz şablon yok. Ayarları yapıp "Şablon Olarak Kaydet"e bas.</p>
            )}
          </div>
        </div>
        <div className="gp-footer">
          <button className="gp-cancel" onClick={onClose}>Vazgeç</button>
          <button className="gp-save" onClick={handleSave}><Save size={14} /> Kaydet</button>
        </div>
      </div>
      {emojiPickerOpen && (
        <EmojiPickerModal
          current={emoji}
          onPick={(e) => { setEmoji(e); setEmojiPickerOpen(false); }}
          onClose={() => setEmojiPickerOpen(false)}
        />
      )}
    </div>
  );
}

// Sık kullanılan gıda/içecek emojileri — yaygın kasa menüsü kategorilerini kapsar.
const EMOJI_CHOICES = [
  '🍅', '🥒', '🧀', '🥚', '🫒', '🥓', '🍗', '🐟', '🍯', '🔪',
  '🥬', '🍟', '🍚', '🍞', '🥗', '🍲', '🍵', '☕', '🥤', '🥛',
  '🍮', '🥪', '🍽️', '🥩', '🍖', '🌶️', '🫑', '🥧', '🍫', '🥐',
];

// Ürün/kategori butonuna eklenecek emojiyi seçmek için ayrı, hafif popup.
// Sabit bir emoji listesi kullanır — ek dosya/network yükü yok.
function EmojiPickerModal({ current, onPick, onClose }) {
  return (
    <div className="gp-overlay" style={{ zIndex: 1200 }} onClick={onClose}>
      <div className="gp-modal gp-emoji-modal" onClick={(e) => e.stopPropagation()}>
        <div className="gp-header">
          <h3>Emoji Seç</h3>
          <button className="gp-close" onClick={onClose}><X size={20} /></button>
        </div>
        <div className="gp-body">
          <div className="gp-emoji-grid">
            {EMOJI_CHOICES.map((e) => (
              <button
                type="button"
                key={e}
                className={`gp-emoji-choice ${current === e ? 'selected' : ''}`}
                onClick={() => onPick(e)}
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// Bir kategori bloğunu (başlık + alt kategoriler + ürünler) render eder.
// Ayrı component olmasının sebebi: Görünüm popup'ının kendi state'i (useState) var,
// bu da onu inline .map() içinde değil, kendi fonksiyon bileşeninde tutmamızı gerektiriyor.
function CategoryBlock({
  cat, onUpdateCategoryMeta, onBulkSetStatus, onOpenNewProduct, groupedByAlt,
  localUpdateSubcategoryMeta, localToggleProductStatus, localUpdateProduct, localDeleteProduct, localSetAzPorsiyon, satirEk,
}) {
  const [gorunumOpen, setGorunumOpen] = useState(false);
  const [acik, setAcik] = useState(false);

  return (
    <div className="pr-category-block">
      <div className="pr-category-head" style={{ cursor: 'pointer' }} onClick={() => setAcik((v) => !v)}>
        <div className="pr-category-head-left">
          <ChevronDown size={15} style={{ transform: acik ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.18s', flexShrink: 0 }} />
          <span className="pr-category-name">{cat.name}</span>
          <input
            type="number"
            min={1}
            max={100}
            className="pr-order-input"
            value={cat.menuSirasi}
            onChange={(e) => onUpdateCategoryMeta(cat.name, { menuSirasi: parseInt(e.target.value, 10) || 1 })}
            title="Menü Sırası (1-100)"
          />
          <label className="pr-sabit-check" title="Sabit Kategori">
            <input
              type="checkbox"
              checked={cat.sabit}
              onChange={(e) => onUpdateCategoryMeta(cat.name, { sabit: e.target.checked })}
            />
            <Pin size={12} /> Sabit
          </label>
          <button className="pr-gorunum-btn" onClick={(e) => { e.stopPropagation(); setGorunumOpen(true); }} title="Görünüm Ayarları">
            <Palette size={14} />
          </button>
        </div>
        <div className="pr-category-head-actions" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => onBulkSetStatus(cat.name, 'AKTIF')}>Hepsini Aktif Yap</button>
          <button disabled={cat.sabit} title={cat.sabit ? 'Sabit kategori — önce Sabit işaretini kaldırın' : ''} onClick={() => onBulkSetStatus(cat.name, 'PASIF')}>
            Hepsini Pasife Al
          </button>
          <button className="pr-new-product-btn" onClick={() => onOpenNewProduct(cat.name)}><Plus size={13} /> Yeni Ürün</button>
        </div>
      </div>

      {acik && groupedByAlt(cat.name).length === 0 && <p className="pr-empty">Bu kategoride ürün yok</p>}
      {acik && groupedByAlt(cat.name).map(({ alt, items, sub }) => (
        <div key={alt || '_'} className="pr-subcat-block">
          {alt && (
            <div className="pr-subcat-head">
              <span>{alt}</span>
              {sub && (
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="pr-order-input small"
                  value={sub.menuSirasi}
                  onChange={(e) => localUpdateSubcategoryMeta(cat.name, alt, { menuSirasi: parseInt(e.target.value, 10) || 1 })}
                  title="Alt Kategori Menü Sırası (1-100)"
                />
              )}
            </div>
          )}
          {items.map((p) => (
            <ProductRow
              key={p.id}
              product={p}
              onToggle={() => localToggleProductStatus(p.id)}
              onUpdate={(patch) => localUpdateProduct(p.id, patch)}
              onDelete={() => localDeleteProduct(p.id)}
              onSetAz={(enabled, fiyat) => localSetAzPorsiyon(p.id, enabled, fiyat)}
              {...(satirEk ? satirEk(p) : {})}
            />
          ))}
        </div>
      ))}
      {gorunumOpen && (
        <GorunumPopup
          target={cat}
          showIconSize
          onSave={(patch) => onUpdateCategoryMeta(cat.name, patch)}
          onClose={() => setGorunumOpen(false)}
        />
      )}
    </div>
  );
}

// Ürünün satış sayfalarındaki kategori / alt kategorisini değiştirme penceresi
function KategoriDegistirModal({ urun, kategoriler, altKategoriler, onKaydet, onClose }) {
  const altlariGetir = (kat) => (altKategoriler || [])
    .filter((s) => s.kategori === kat)
    .sort((a, b) => a.menuSirasi - b.menuSirasi || a.name.localeCompare(b.name, 'tr'));
  const [kat, setKat] = useState(urun.kategori);
  const [alt, setAlt] = useState(urun.altKategori || '');
  const altlar = altlariGetir(kat);

  function kategoriSec(yeni) {
    setKat(yeni);
    const yeniAltlar = altlariGetir(yeni);
    setAlt(yeni === urun.kategori ? (urun.altKategori || '') : (yeniAltlar[0]?.name || ''));
  }

  const altGecerli = altlar.length === 0 || altlar.some((s) => s.name === alt);
  const degisti = kat !== urun.kategori || (alt || '') !== (urun.altKategori || '');

  return (
    <div className="pr-modal-overlay" onClick={onClose}>
      <div className="pr-modal pr-kat-modal" onClick={(e) => e.stopPropagation()}>
        <h3>Kategori Değiştir — {urun.ad}</h3>
        <p className="pr-modal-hint">
          Ürünün kasadaki satış sayfalarında hangi kategori ve alt kategoride görüneceğini seçersin.
          Az porsiyonu varsa o da birlikte taşınır. Geçmiş satışlar raporlarda eski kategoride kalır.
          Sitede bu ürün için ayrı bir kategori seçmediysen sitedeki yeri de buna göre değişir.
        </p>
        <label className="pr-kat-label">Kategori</label>
        <select className="pr-modal-input" value={kat} onChange={(e) => kategoriSec(e.target.value)}>
          {kategoriler.map((c) => (
            <option key={c.name} value={c.name}>{c.name}</option>
          ))}
        </select>
        <label className="pr-kat-label">Alt kategori</label>
        {altlar.length > 0 ? (
          <select className="pr-modal-input" value={alt} onChange={(e) => setAlt(e.target.value)}>
            {!altGecerli && <option value={alt}>— Alt kategori seç —</option>}
            {altlar.map((s) => (
              <option key={s.name} value={s.name}>{s.name}</option>
            ))}
          </select>
        ) : (
          <p className="pr-kat-yok">Bu kategoride alt kategori yok.</p>
        )}
        <div className="pr-modal-footer">
          <button className="pr-secondary" onClick={onClose}>Vazgeç</button>
          <button className="pr-primary" disabled={!degisti || !altGecerli} onClick={() => onKaydet(urun, kat, altlar.length > 0 ? alt : '')}>Kaydet</button>
        </div>
      </div>
    </div>
  );
}

function ProductRow({ product: p, onToggle, onUpdate, onDelete, onSetAz, tag, siteBilgi, onSite, onRecete, onKategori }) {
  const [editingAd, setEditingAd] = useState(false);
  const [adDraft, setAdDraft] = useState(p.ad);
  const [azFiyatDraft, setAzFiyatDraft] = useState(p.azFiyat ?? '');
  const [gorunumOpen, setGorunumOpen] = useState(false);

  const isActive = p.durum !== 'PASIF';
  const showGununMenusuSecim = GUNUN_MENUSU_ALT_KATEGORILER.includes(p.altKategori);
  const showBicakToggle = isSandvicUrunu(p);
  const showEkmekToggle = isSandvicUrunu(p);

  function saveAd() {
    if (adDraft.trim() && adDraft !== p.ad) onUpdate({ ad: adDraft.trim() });
    setEditingAd(false);
  }

  return (
    <div className={`pr-row ${isActive ? '' : 'inactive'}`}>
      <div className="pr-row-main">
        {!isActive && <span className="pr-pasif-tag">Pasif</span>}
        {editingAd ? (
          <input
            autoFocus
            className="pr-name-input"
            value={adDraft}
            onChange={(e) => setAdDraft(e.target.value)}
            onBlur={saveAd}
            onKeyDown={(e) => e.key === 'Enter' && saveAd()}
            lang="tr"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck="false"
          />
        ) : (
          <span className="pr-row-name" onClick={() => { setAdDraft(p.ad); setEditingAd(true); }}>{p.ad}</span>
        )}
        <InfoTip text="Ürünün adı. Tıklayıp yazarak değiştirebilirsin, tüm cihazlarda anında güncellenir." />
        {tag && <span className="pr-row-tag">{tag}</span>}

        <input
          type="text"
          inputMode="decimal"
          className="pr-price-input"
          value={p.fiyat}
          onChange={(e) => onUpdate({ fiyat: parseFloat(e.target.value.replace(',', '.')) || 0 })}
        />
        <span className="pr-price-suffix">₺</span>
        <InfoTip text="Satış fiyatı. Değiştirince tüm satış ekranlarında ve Sheets'e kaydedince orada da anında güncellenir." />

        <input
          type="number"
          min={1}
          max={100}
          className="pr-order-input small"
          value={p.menuSirasi}
          onChange={(e) => onUpdate({ menuSirasi: parseInt(e.target.value, 10) || 1 })}
          title="Menü Sırası"
        />
        <InfoTip text="Bu ürünün, aynı alt kategorideki diğer ürünlere göre satış ekranındaki sırasını belirler. Küçük sayı önce/üstte görünür." />

        <label className="pr-sabit-check" title="Sabit Ürün">
          <input type="checkbox" checked={p.sabit} onChange={(e) => onUpdate({ sabit: e.target.checked })} />
          <Pin size={12} />
        </label>
        <InfoTip text="İşaretlenirse bu ürün 'Kategoriyi Toplu Pasife Al' işleminden etkilenmez — her zaman satışta kalır, tek tek kapatman gerekir." />

        {showGununMenusuSecim && (
          <>
            <select
              className="pr-gunun-menusu-select"
              value={p.gununMenusuKategori || ''}
              onChange={(e) => onUpdate({ gununMenusuKategori: e.target.value || null })}
              title="Günün Menüsü sınıflandırması"
            >
              {GUNUN_MENUSU_KATEGORILER.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              className="pr-order-input small"
              placeholder="Sıra"
              value={p.gununMenusuSira ?? ''}
              onChange={(e) => onUpdate({ gununMenusuSira: e.target.value ? parseInt(e.target.value, 10) : null })}
              title="Günün Menüsü Sıra No"
            />
            <InfoTip text="Bu ürünün Günün Menüsü görselinde hangi bölümde (Çorba/Ana Yemek/Yardımcı Yemek/Zeytinyağlı) ve o bölüm içinde kaçıncı sırada görüneceğini belirler. Boş bırakılırsa Günün Menüsü ekranında otomatik seçilmez." />
          </>
        )}

        <button className={`pr-toggle ${isActive ? 'on' : ''}`} onClick={onToggle}>
          <span className="pr-toggle-knob" />
        </button>
        <InfoTip text="Kapatırsan bu ürün satış ekranlarında görünmez, sipariş edilemez. Açık/kapalı durumu tüm cihazlarda anında değişir." />

        {showBicakToggle && (
          <>
            <button
              className={`pr-bicak-toggle ${p.bicakGerekli ? 'on' : ''}`}
              onClick={() => onUpdate({ bicakGerekli: !p.bicakGerekli })}
              title="Bıçak gerekli"
            >
              🔪
            </button>
            <InfoTip text="İşaretlenirse bu ürün sipariş ekranında ve fişte bıçak simgesiyle işaretlenir — mutfağa/tezgaha 'kesilmesi gerekiyor' uyarısı verir." />
          </>
        )}

        {showEkmekToggle && (
          <>
            <button
              className={`pr-ekmek-toggle ${p.ekmekGerekli ? 'on' : ''}`}
              onClick={() => onUpdate({ ekmekGerekli: !p.ekmekGerekli })}
              title="Ekmek gerekli"
            >
              🥖
            </button>
            <InfoTip text="İşaretlenirse bu ürün sipariş ekranında ve fişte baget ekmek simgesiyle işaretlenir." />
          </>
        )}

        <button className="pr-gorunum-btn" onClick={() => setGorunumOpen(true)} title="Görünüm Ayarları">
          <Palette size={14} />
        </button>
        <InfoTip text="Satış sayfası görünen ismi, buton rengi, yazı rengi, italik ve ikonu buradan ayarlarsın." />

        <button className="pr-delete-btn" onClick={onDelete}><Trash2 size={14} /></button>
      </div>

      <div className="pr-row-sub">
        <label className="pr-az-check">
          <input
            type="checkbox"
            checked={p.azPorsiyon}
            onChange={(e) => {
              const enabled = e.target.checked;
              if (enabled) {
                const fiyat = parseFloat(String(azFiyatDraft).replace(',', '.')) || Math.round(p.fiyat * 0.7);
                setAzFiyatDraft(fiyat);
                onSetAz(true, fiyat);
              } else {
                onSetAz(false, null);
              }
            }}
          />
          Az Porsiyonlu
        </label>
        {p.azPorsiyon && (
          <span className="pr-az-price-wrap">
            Az Porsiyon Fiyatı:
            <input
              type="text"
              inputMode="decimal"
              className="pr-az-price-input"
              value={azFiyatDraft}
              onChange={(e) => setAzFiyatDraft(e.target.value)}
              onBlur={() => onSetAz(true, parseFloat(String(azFiyatDraft).replace(',', '.')) || 0)}
            />
            ₺
          </span>
        )}
        {siteBilgi && (
          <button type="button" className={`pr-site-btn ${siteBilgi.durum}`} onClick={onSite} title="Perpa Sandviç sitesindeki fotoğraf, açıklama, kategori ve görünürlük">
            <Globe size={13} />
            {siteBilgi.durum === 'gorunur' ? 'Sitede görünüyor' : siteBilgi.durum === 'gizli' ? 'Sitede gizli' : siteBilgi.durum === 'platform' ? 'Sitede platform adıyla' : 'Sitede yok'}
            {siteBilgi.durum === 'gorunur' && !siteBilgi.foto && <em>· fotoğraf yok</em>}
            <span className="etk etk-site">Sadece site</span>
          </button>
        )}
        {p.kategori === 'SOĞUK SANDVİÇ' && /^(BÜYÜK|Küçük) Sandviç$/i.test(p.altKategori || '') && !/ekmek|menü/i.test(p.ad) && (
          <label className="pr-tablet-yer" title="Kendi Sandviçini Yap'ta bu malzeme nerede görünsün">
            Kendin yap:
            <select value={p.tabletYeri || ''} onChange={(e) => onUpdate({ tabletYeri: e.target.value || null })}>
              <option value="">Sitede ve tablette</option>
              <option value="ilk">Sadece tablette · ilk boş kutuda</option>
              <option value="son">Sadece tablette · en sonda</option>
            </select>
          </label>
        )}
        {onKategori && (
          <button type="button" className="pr-recete-btn pr-kat-btn" onClick={onKategori} title="Satış sayfalarındaki kategori / alt kategoriyi değiştir">
            <Tag size={13} /> Kategori: {p.kategori}{p.altKategori ? ` › ${p.altKategori}` : ''}
          </button>
        )}
        {onRecete && (
          <button type="button" className="pr-recete-btn" onClick={onRecete} title="Malzeme maliyeti ve kâr — Reçeteler sayfası">
            <BookOpen size={13} /> Reçete / maliyet
          </button>
        )}
      </div>
      {gorunumOpen && (
        <GorunumPopup
          target={p}
          showSaleName
          onSave={(patch) => onUpdate(patch)}
          onClose={() => setGorunumOpen(false)}
        />
      )}
    </div>
  );
}

// Online sandviçler (Perpa sitesi + platformlar): fiyat ekmek boyunun Hippos ürün listesinden gelir; listede iki kez
// geçen ürün sitede "2×" görünür. Reçete/gramaj Online Sipariş sayfasında.
function OnlineSandvicBlok({ data, onSite, onNavigate }) {
  const [acik, setAcik] = useState(false);
  const web = data.web;
  const ayarlar = web?.ayarlar || {};
  const byId = useMemo(() => new Map((data.products || []).map((p) => [String(p.id), p])), [data.products]);
  const liste = web?.ol?.sandvicler || [];
  if (!liste.length) return null;
  return (
    <div className="pr-category-block">
      <div className="pr-category-head" style={{ cursor: 'pointer' }} onClick={() => setAcik((v) => !v)}>
        <div className="pr-category-head-left">
          <ChevronDown size={15} style={{ transform: acik ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.18s', flexShrink: 0 }} />
          <span className="pr-category-name">ONLINE SANDVİÇLER</span>
          <span className="etk etk-site">Site</span><span className="etk etk-platform">Platformlar</span>
        </div>
      </div>
      {acik && (
        <div className="pr-subcat-block">
          {/* Ekmek kartlarının fotoğrafı ve adı Site Ayarları'nda; buradan oraya götürür */}
          <button type="button" className="pr-site-btn gorunur pr-ekmek-git" onClick={() => { try { sessionStorage.setItem('wm_git', 'wm-ekmek-kartlari'); sessionStorage.setItem('wm_geri', 'products'); } catch { /* */ } onNavigate('webmenu'); }}>
            <Globe size={13} /> Ekmek kartları: 4 ekmeğin fotoğrafı ve adı → Site Ayarları <span className="etk etk-site">Sadece site</span>
          </button>
          <p className="pr-ol-not">Perpa Sandviç sitesindeki ve platformlardaki hazır sandviçler. Her ekmek boyunun fiyatı, o boy için seçtiğin Hippos ürünlerinden hesaplanır; onaylanınca kasaya bu ürünler tek tek girer. Listede iki kez geçen ürün sitede <b>2×</b> çerçevesiyle görünür.</p>
          {liste.map((s) => {
            const key = `ol:${s.id}`;
            const ay = ayarlar[key] || {};
            const boylar = ['normal', 'buyuk'].map((b) => {
              const cfg = boyAyari(ay, { ...(s[b] || {}), __boy: b });
              return { b, fiyat: boyFiyati(cfg, byId).fiyat, tekrar: urunTekrarlari(cfg.urunler, byId), bos: !cfg.urunler.length };
            });
            return (
              <div key={key} className={`pr-row ${ay.gizli ? 'inactive' : ''}`}>
                <div className="pr-row-main">
                  {ay.gizli && <span className="pr-pasif-tag">Sitede gizli</span>}
                  <span className="pr-row-name">{ay.ad || s.ad}</span>
                  {boylar.map((x) => (
                    <span key={x.b} className="pr-ol-boy">
                      {x.b === 'buyuk' ? 'Büyük' : 'Küçük'}: <b>{x.fiyat > 0 ? TL(x.fiyat) : '—'}</b>
                      {x.tekrar.map((t) => <span key={t.ad} className="pr-ol-2x">{t.adet}× {t.ad}</span>)}
                      {x.bos && <em> ürün listesi boş</em>}
                    </span>
                  ))}
                </div>
                <div className="pr-row-sub">
                  <button type="button" className="pr-site-btn gorunur" onClick={() => onSite({ key, ad: ay.ad || s.ad, tur: 'sandvic', varsayilanAd: s.ad, ol: s })}>
                    <Globe size={13} /> Fiyat, ürün listesi, fotoğraf, açıklama <span className="etk etk-site">Site + kasaya giriş</span>
                  </button>
                  <button type="button" className="pr-recete-btn" onClick={() => onNavigate('onlinesiparis')}>
                    <BookOpen size={13} /> Reçete / gramaj <span className="etk etk-platform">Platformlar</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

