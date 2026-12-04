import { useEffect, useRef } from 'react';

// Telefonun geri tuşu (ve tarayıcının geri butonu) için yönetici.
// Sıra: 1) açık pencere varsa onu kapat  2) önceki sayfaya dön  3) ana sayfadaysa
// "Çıkmak için tekrar basın" uyarısı ver, 2 sn içinde tekrar basılırsa uygulamadan çık.
// Hiçbir veriye dokunmaz; sadece ekrandaki gezinmeyi yönetir.

const PENCERE_SECICI = '[class*="overlay"],[class*="modal-bg"],[class*="perde"],[class*="backdrop"],[class*="panel-arka"]';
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

function korumaVarMi() {
  return !!(window.history.state && window.history.state.hipposGeri);
}

function korumaKur() {
  if (!korumaVarMi()) window.history.pushState(KORUMA, '');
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

    const geriBasildi = () => {
      // 1) Açık pencere
      const pencere = acikPencereBul();
      if (pencere) {
        pencereyiKapat(pencere);
        korumaKur();
        return;
      }
      // 2) Önceki sayfa
      if (geriRef.current && geriRef.current()) {
        korumaKur();
        return;
      }
      // 3) Ana sayfa: ilk basışta uyar, koruma kaydını 2 sn kurma → bu sürede tekrar basılırsa uygulama kapanır
      cikisBekleniyor = true;
      cikisUyarisiGoster();
      clearTimeout(korumaZamanlayici);
      korumaZamanlayici = setTimeout(() => {
        cikisBekleniyor = false;
        korumaKur();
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
