import { createClient } from '@supabase/supabase-js';
import { supabaseFetchOlustur, jetonKaynagiAyarla } from './baglanti';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Supabase URL veya Anon Key eksik! .env dosyanızı kontrol edin.');
}

// Giriş/şifre işleri ayrı bir istemcide durur: oturum yenilenirken internet yoksa veri istekleri beklemez.
export const girisIstemcisi = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'hippos-oturum' },
});

// Giriş yapan kullanıcının anahtarı. Giriş yoksa null (geçiş döneminde eskisi gibi şifresiz çalışır).
// Oturum yenilenemezse (internet yok) eldeki son anahtar döner: ASLA şifresize düşmez, çünkü kilit açıldığında
// şifresiz istek hata değil BOŞ liste getirir ve ekran boşalmış görünür.
let sonJeton = null;
girisIstemcisi.auth.onAuthStateChange((olay, oturum) => {
  if (oturum) sonJeton = oturum.access_token;
  else if (olay === 'SIGNED_OUT') sonJeton = null;
});
export async function jetonAl() {
  const bekle = new Promise((coz) => { setTimeout(() => coz(undefined), 2500); });
  const oku = girisIstemcisi.auth.getSession()
    .then(({ data }) => data?.session?.access_token)
    .catch(() => undefined);
  const jeton = await Promise.race([oku, bekle]);
  if (jeton) sonJeton = jeton;
  return jeton || sonJeton || sakliJeton();
}
// Sayfa internetsiz açıldıysa: cihazda saklı (süresi geçmiş olabilir) anahtar
function sakliJeton() {
  try { return JSON.parse(localStorage.getItem('hippos-oturum') || 'null')?.access_token || null; } catch { return null; }
}
jetonKaynagiAyarla(jetonAl);

// Supabase'e ulaşılamazsa kayıtlar bilgisayarda kuyruğa alınır ve Supabase gelince aktarılır (services/baglanti.js).
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  accessToken: jetonAl,
  global: { fetch: supabaseFetchOlustur(supabaseUrl) },
});

// Canlı bağlantı da yenilenen anahtarı kullansın. Kütüphane açılışta setAuth(anahtar) çağırıp o anahtarı SABİTLİYOR:
// 1 saat sonra süresi dolunca canlı bağlantı kopup geri gelmiyordu (28 Aralık: paketçi bildirimi kasaya düşmedi).
// Parametresiz çağrı sabitlemez; anahtar her nabızda (25 sn) ve yenilendiği an jetonAl'dan taze okunur.
const canliAnahtarAyarla = supabase.realtime.setAuth.bind(supabase.realtime);
supabase.realtime.setAuth = () => canliAnahtarAyarla();
girisIstemcisi.auth.onAuthStateChange((olay) => {
  if (olay !== 'TOKEN_REFRESHED' && olay !== 'SIGNED_IN') return;
  // Oturum kilidi bırakılsın diye bir sonraki adımda
  setTimeout(() => { supabase.realtime.setAuth().catch(() => { /* sonraki nabızda */ }); }, 0);
});

// Kullanıcı yönetimi (Supabase'deki "kullanici" fonksiyonu)
export async function kullaniciIslemi(govde) {
  const jeton = (await jetonAl()) || supabaseAnonKey;
  let r;
  try {
    r = await fetch(`${supabaseUrl}/functions/v1/kullanici`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: supabaseAnonKey, Authorization: `Bearer ${jeton}` },
      body: JSON.stringify(govde),
    });
  } catch {
    throw new Error('İnternete ulaşılamadı, tekrar dene');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.hata || 'İşlem yapılamadı, tekrar dene');
  return j;
}
