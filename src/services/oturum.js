// Hippos girişi: kim girdi, giriş ekranı mı gösterilsin, şifresiz geçiş dönemi açık mı.
//  - Cihaz kullanıcıyı hatırlar; internet yokken de son giren kullanıcıyla açılır.
//  - Geçiş dönemi (giris_ayar.zorunlu = false) boyunca giriş ekranında "Şimdilik şifresiz devam et" vardır.
import { girisIstemcisi, supabase, jetonAl } from './supabase';

const KULLANICI = 'hippos-kullanici';
const SON_GIRENLER = 'hippos-son-girenler';
const ZORUNLU = 'hippos-giris-zorunlu';
const SIFRESIZ = 'hippos-sifresiz-oturum';
const ALAN = 'kullanici.perpasandvic.com';

const oku = (depo, k) => { try { return JSON.parse(depo.getItem(k) || 'null'); } catch { return null; } };
const yaz = (depo, k, v) => { try { if (v == null) depo.removeItem(k); else depo.setItem(k, JSON.stringify(v)); } catch { /* saklanamazsa bu açılışta geçerli */ } };

// durum: 'bakiliyor' | 'giris' | 'acik'
let durum = { durum: 'bakiliyor', kullanici: null, zorunlu: oku(localStorage, ZORUNLU) === true, uyari: '' };
const aboneler = new Set();
function ayarla(parca) { durum = { ...durum, ...parca }; aboneler.forEach((f) => f()); }
export const oturumAbone = (f) => { aboneler.add(f); return () => aboneler.delete(f); };
export const oturumDurumu = () => durum;

// "Kasa 1" -> "kasa1" (supabase/functions/kullanici ile aynı kural)
export function kodYap(ad) {
  return String(ad || '').toLocaleLowerCase('tr-TR').normalize('NFC')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');
}

export const sonGirenler = () => oku(localStorage, SON_GIRENLER) || [];
function sonGireneEkle(ad) {
  yaz(localStorage, SON_GIRENLER, [ad, ...sonGirenler().filter((a) => kodYap(a) !== kodYap(ad))].slice(0, 6));
}
export function sonGirendenCikar(ad) {
  yaz(localStorage, SON_GIRENLER, sonGirenler().filter((a) => a !== ad));
}

function sureli(soz, ms) {
  return Promise.race([soz, new Promise((_, red) => { setTimeout(() => red(new Error('zaman aşımı')), ms); })]);
}

async function kaydiGetir(id) {
  const { data, error } = await sureli(supabase.from('kullanicilar').select('id, ad, rol, aktif').eq('id', id).maybeSingle(), 8000);
  if (error) throw new Error(error.message);
  return data;
}

async function zorunluBak() {
  try {
    const { data, error } = await sureli(supabase.from('giris_ayar').select('zorunlu').eq('id', 1).maybeSingle(), 6000);
    if (error || !data) return;
    yaz(localStorage, ZORUNLU, data.zorunlu);
    ayarla({ zorunlu: data.zorunlu });
    // Giriş zorunlu oldu: şifresiz devam eden ekran giriş ister
    if (data.zorunlu && durum.durum === 'acik' && !durum.kullanici) { yaz(sessionStorage, SIFRESIZ, null); ayarla({ durum: 'giris' }); }
  } catch { /* internet yok: son bilinen geçerli */ }
}

function giriseDon(uyari = '') {
  yaz(localStorage, KULLANICI, null);
  ayarla({ durum: 'giris', kullanici: null, uyari });
}

// Yetkisi değişen / kapatılan kullanıcı açılışta ve arada bir fark edilsin
async function kullaniciTazele() {
  const k = durum.kullanici;
  if (!k) return;
  try {
    const kayit = await kaydiGetir(k.id);
    if (durum.kullanici?.id !== k.id) return;
    if (!kayit || !kayit.aktif) {
      giriseDon('Bu kullanıcı kapatılmış. Yöneticiye sor.');
      await girisIstemcisi.auth.signOut({ scope: 'local' }).catch(() => {});
      return;
    }
    if (kayit.ad !== k.ad || kayit.rol !== k.rol) {
      const yeni = { id: kayit.id, ad: kayit.ad, rol: kayit.rol };
      yaz(localStorage, KULLANICI, yeni);
      ayarla({ kullanici: yeni });
    }
  } catch { /* internet yok: bildiğimiz kullanıcıyla devam */ }
}

let basladi = false;
export function oturumBaslat() {
  if (basladi) return;
  basladi = true;
  apiJetonuBagla();
  const sakli = oku(localStorage, KULLANICI);
  const oturumVar = !!oku(localStorage, 'hippos-oturum');
  if (sakli && oturumVar) {
    ayarla({ durum: 'acik', kullanici: sakli });
    kullaniciTazele();
  } else if (oku(sessionStorage, SIFRESIZ) && !durum.zorunlu) {
    ayarla({ durum: 'acik', kullanici: null });
  } else {
    ayarla({ durum: 'giris', kullanici: null });
  }
  zorunluBak();
  // Oturum sunucuda kapatıldıysa (şifre değişti, kullanıcı silindi) giriş ekranına dön
  girisIstemcisi.auth.onAuthStateChange((olay) => {
    if (olay === 'SIGNED_OUT' && durum.durum === 'acik' && durum.kullanici) giriseDon('Oturum kapandı, tekrar giriş yap.');
  });
  setInterval(() => { if (document.visibilityState === 'visible') { kullaniciTazele(); zorunluBak(); } }, 15 * 60 * 1000);
}

export async function girisYap(ad, sifre) {
  const kod = kodYap(ad);
  if (!kod || !sifre) throw new Error('Kullanıcı adını ve şifreyi yaz');
  const { data, error } = await girisIstemcisi.auth.signInWithPassword({ email: `${kod}@${ALAN}`, password: sifre });
  if (error) {
    if (error.name === 'AuthRetryableFetchError') throw new Error('İnternete ulaşılamadı, tekrar dene');
    if (error.status === 429) throw new Error('Çok fazla deneme yapıldı. Birkaç dakika bekle');
    if (error.code === 'user_banned') throw new Error('Bu kullanıcı kapatılmış. Yöneticiye sor');
    throw new Error('Kullanıcı adı ya da şifre yanlış');
  }
  let kayit;
  try {
    kayit = await kaydiGetir(data.user.id);
  } catch {
    await girisIstemcisi.auth.signOut({ scope: 'local' }).catch(() => {});
    throw new Error('Bilgiler okunamadı, tekrar dene');
  }
  if (!kayit || !kayit.aktif) {
    await girisIstemcisi.auth.signOut({ scope: 'local' }).catch(() => {});
    throw new Error('Bu kullanıcı kapatılmış. Yöneticiye sor');
  }
  const kullanici = { id: kayit.id, ad: kayit.ad, rol: kayit.rol };
  yaz(localStorage, KULLANICI, kullanici);
  yaz(sessionStorage, SIFRESIZ, null);
  sonGireneEkle(kayit.ad);
  ayarla({ durum: 'acik', kullanici, uyari: '' });
}

// Giren kullanıcı kendi şifresini değiştirir: önce şimdiki şifre doğrulanır
export async function sifreDegistir(eski, yeni) {
  const { data } = await girisIstemcisi.auth.getSession();
  const email = data?.session?.user?.email;
  if (!email) throw new Error('Oturum bulunamadı, çıkıp tekrar gir');
  const enAz = durum.kullanici?.rol === 'yonetici' ? 8 : 6;
  if (yeni.length < enAz) throw new Error(`Yeni şifre en az ${enAz} karakter olmalı`);
  if (/^(.)\1+$/.test(yeni) || ['123456', '1234567', '12345678', '654321', '87654321'].includes(yeni)) throw new Error('Bu şifre çok kolay, başka bir şifre seç');
  const hataCevir = (e, yanlis) => new Error(e.name === 'AuthRetryableFetchError' ? 'İnternete ulaşılamadı, tekrar dene' : e.status === 429 ? 'Çok fazla deneme yapıldı. Birkaç dakika bekle' : e.code === 'same_password' ? 'Yeni şifre eskisiyle aynı' : yanlis);
  const { error: e1 } = await girisIstemcisi.auth.signInWithPassword({ email, password: eski });
  if (e1) throw hataCevir(e1, 'Şimdiki şifre yanlış');
  const { error: e2 } = await girisIstemcisi.auth.updateUser({ password: yeni });
  if (e2) throw hataCevir(e2, 'Şifre değiştirilemedi, tekrar dene');
}

export async function kullaniciDegistir() {
  yaz(sessionStorage, SIFRESIZ, null);
  giriseDon();
  await girisIstemcisi.auth.signOut({ scope: 'local' }).catch(() => {});
  // Önceki kullanıcının canlı bağlantısı ve bellekteki verisi kalmasın
  setTimeout(() => window.location.reload(), 300);
}

export function sifresizDevam() {
  if (durum.zorunlu) return;
  yaz(sessionStorage, SIFRESIZ, true);
  ayarla({ durum: 'acik', kullanici: null, uyari: '' });
}

// Hippos'un kendi sunucu adreslerine (/api/...) giden isteklere kullanıcının anahtarını ekler.
function apiJetonuBagla() {
  const asil = window.fetch.bind(window);
  window.fetch = async (girdi, ayar) => {
    if (typeof girdi !== 'string' || !girdi.startsWith('/api/')) return asil(girdi, ayar);
    const jeton = await jetonAl();
    if (!jeton) return asil(girdi, ayar);
    const basliklar = new Headers(ayar?.headers);
    if (!basliklar.has('Authorization')) basliklar.set('Authorization', `Bearer ${jeton}`);
    return asil(girdi, { ...ayar, headers: basliklar });
  };
}
