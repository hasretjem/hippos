import { useEffect, useRef } from 'react';

// Telefonun geri tuşu (ve tarayıcının geri butonu) için yönetici.
// Sıra: 1) açık pencere varsa onu kapat  2) sayfa içi detaydaysa listeye dön
// 3) önceki sayfaya dön  4) ana sayfadaysa
// "Çıkmak için tekrar basın" uyarısı ver, 2 sn içinde tekrar basılırsa uygulamadan çık.
// Hiçbir veriye dokunmaz; sadece ekrandaki gezinmeyi yönetir.

const PENCERE_SECICI = '[class*="overlay"],[class*="modal-bg"],[class*="perde"],[class*="backdrop"],[class*="panel-arka"],.m2-xc';
// Pencere olmayan ama adında "overlay" geçen öğeler (masa kartındaki kilit katmanı)
const HARIC_SINIFLAR = ['tb-locked-overlay'];
const KAPAT_SECICI = '[class*="modal-x"],[class*="-close"],[class*="kapat"],[aria-label="Kapat"]';
const KORUMA = { hipposGeri: true };

function gorunurMu(el) {
  if (!el.isConnected) return false;
  if (!el.getClientRects().length) return false;
  const st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden';
}

// Ekranda en üstte duran açık pencereyi bul (en yüksek z-index, eşitse DOM'da en sonda olan)
function acikPencereBul() {
  const adaylar = Array.from(document.querySelectorAll(PENCERE_SECICI)).filter((el) => {
    const sinif = typeof el.className === 'string' ? el.className : '';
    if (HARIC_SINIFLAR.some((h) => sinif.split(/\s+/).includes(h))) return false;
    return gorunurMu(el);
  });
  if (!adaylar.length) return null;
  let enUst = null;
  let enUstZ = -Infinity;
  adaylar.forEach((el) => {
    const z = parseInt(window.getComputedStyle(el).zIndex, 10);
    const zz = Number.isNaN(z) ? 0 : z;
    if (zz >= enUstZ) { enUstZ = zz; enUst = el; }
  });
  return enUst;
}

// Pencerenin boş alanına dokunulmuş gibi davran; kapanmazsa içindeki kapat (X) butonuna bas.
// Ödeme gibi zorunlu seçim pencereleri boşluğa dokununca kapanmadığı için onlar açık kalır.
function pencereyiKapat(el) {
  el.click();
  setTimeout(() => {
    if (!gorunurMu(el)) return;
    const kapatBtn = el.querySelector(KAPAT_SECICI);
    if (kapatBtn && gorunurMu(kapatBtn)) kapatBtn.click();
  }, 60);
}

// Sayfa içindeki "detaydan listeye dön" butonları (cari kartı → cari listesi gibi).
// Yazı şartı olanlarda buton sadece o yazıyı taşıyorsa (detaydayken) basılır;
// "Geri" yazıyorsa zaten sayfadan çıkar, onu sayfa geçmişi yönetir.
const ALT_GERI_BUTONLARI = [
  { secici: '.cr-mgeri' },                                  // Cariler: cari kartı → cari listesi (telefon)
  { secici: '.pk-back-btn' },                               // Paketçi: paket/cari/boş var detayı → liste
  { secici: '.m2-back', yazi: 'Personel listesi' },         // Personel Klasörü: personel → liste
  { secici: '.us-geri' },                                   // Ürün Satışları: bölüm → tüm bölümler
  { secici: '.tt-geri' },                                   // Tezgah tableti: sandviç/içecek/kasaya yaz → ana ekran
  { secici: '.vr-geri', yazi: 'Tablolar' },                 // Veri: tablo → tablolar listesi
];

function altGeriButonuBul() {
  for (const { secici, yazi } of ALT_GERI_BUTONLARI) {
    const adaylar = Array.from(document.querySelectorAll(secici)).filter(gorunurMu);
    const btn = adaylar.find((b) => !yazi || (b.textContent || '').trim() === yazi);
    if (btn && !btn.disabled) return btn;
  }
  return null;
}

function korumaVarMi() {
  return !!(window.history.state && window.history.state.hipposGeri);
}

function korumaKur() {
  if (!korumaVarMi()) window.history.pushState(KORUMA, '');
}

// Geri basıldıktan sonra koruma kaydına dön. Yeni kayıt EKLEMEK yerine ileri gidiyoruz:
// Chrome, dokunuş olmadan eklenen kayıtları "atlanabilir" işaretliyor ve bir sonraki
// geri basışta uygulamayı direkt kapatıyordu. İleri gitmek yeni kayıt eklemediği için bu olmaz.
function korumayaDon() {
  window.history.go(1);
  // İleride koruma kaydı yoksa (hiç dokunulmadıysa) mecburen yenisini ekle
  setTimeout(() => { if (!korumaVarMi()) korumaKur(); }, 300);
}

let uyariEl = null;
let uyariZamanlayici = null;
function cikisUyarisiGoster() {
  if (!uyariEl) {
    uyariEl = document.createElement('div');
    uyariEl.textContent = 'Çıkmak için tekrar basın';
    const s = uyariEl.style;
    s.setProperty('position', 'fixed', 'important');
    s.setProperty('left', '50%', 'important');
    s.setProperty('bottom', '90px', 'important');
    s.setProperty('transform', 'translateX(-50%)', 'important');
    s.setProperty('background', 'rgba(20,20,24,0.92)', 'important');
    s.setProperty('color', '#ffffff', 'important');
    s.setProperty('padding', '10px 18px', 'important');
    s.setProperty('border-radius', '999px', 'important');
    s.setProperty('font-size', '14px', 'important');
    s.setProperty('font-weight', '600', 'important');
    s.setProperty('z-index', '99999', 'important');
    s.setProperty('pointer-events', 'none', 'important');
    s.setProperty('box-shadow', '0 4px 16px rgba(0,0,0,0.35)', 'important');
    s.setProperty('transition', 'opacity .2s', 'important');
  }
  if (!uyariEl.isConnected) document.body.appendChild(uyariEl);
  uyariEl.style.setProperty('opacity', '1', 'important');
  clearTimeout(uyariZamanlayici);
  uyariZamanlayici = setTimeout(() => {
    if (uyariEl) uyariEl.style.setProperty('opacity', '0', 'important');
    setTimeout(() => { if (uyariEl && uyariEl.isConnected) uyariEl.remove(); }, 250);
  }, 2000);
}

// geriGit: önceki sayfaya dönebildiyse true, ana sayfadaysa false döndürmeli.
export function useGeriTusu(geriGit) {
  const geriRef = useRef(geriGit);
  geriRef.current = geriGit;

  useEffect(() => {
    let cikisBekleniyor = false;
    let korumaZamanlayici = null;

    // Chrome, kullanıcı ekrana dokunmadan eklenen geçmiş kayıtlarını geri tuşunda atlıyor;
    // bu yüzden koruma kaydı ilk dokunuşta kuruluyor.
    const ilkDokunus = () => {
      if (!cikisBekleniyor) korumaKur();
    };
    window.addEventListener('pointerdown', ilkDokunus, true);
    window.addEventListener('keydown', ilkDokunus, true);

    const geriBasildi = (e) => {
      // korumayaDon()'un kendi ileri gidişi — geri basışı değil, yok say
      if (e.state && e.state.hipposGeri) return;
      // 1) Açık pencere
      const pencere = acikPencereBul();
      if (pencere) {
        pencereyiKapat(pencere);
        korumayaDon();
        return;
      }
      // 2) Sayfa içindeki detay ekranından listeye dön
      const altGeri = altGeriButonuBul();
      if (altGeri) {
        altGeri.click();
        korumayaDon();
        return;
      }
      // 3) Önceki sayfa
      if (geriRef.current && geriRef.current()) {
        korumayaDon();
        return;
      }
      // 4) Ana sayfa: ilk basışta uyar, koruma kaydını 2 sn kurma → bu sürede tekrar basılırsa uygulama kapanır
      cikisBekleniyor = true;
      cikisUyarisiGoster();
      clearTimeout(korumaZamanlayici);
      korumaZamanlayici = setTimeout(() => {
        cikisBekleniyor = false;
        korumayaDon();
      }, 2000);
    };
    window.addEventListener('popstate', geriBasildi);

    return () => {
      window.removeEventListener('pointerdown', ilkDokunus, true);
      window.removeEventListener('keydown', ilkDokunus, true);
      window.removeEventListener('popstate', geriBasildi);
      clearTimeout(korumaZamanlayici);
    };
  }, []);
}
