// Telefon kilit ekranı bildirimi (paketçi). Sunucu tarafı: supabase/functions/bildirim
import { jetonAl } from '../services/supabase';

const url = import.meta.env.VITE_SUPABASE_URL;
const anahtar = import.meta.env.VITE_SUPABASE_ANON_KEY;
async function cagir(govde) {
  const jeton = (await jetonAl()) || anahtar;
  const r = await fetch(`${url}/functions/v1/bildirim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anahtar, Authorization: `Bearer ${jeton}` },
    body: JSON.stringify(govde),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.hata || 'Bildirim ayarlanamadı, tekrar dene');
  return j;
}
// Haberi telefonlara yolla; kime gideceğine sunucu Yönetim Paneli ayarına bakıp karar verir. Beklenmez.
export function bildirimYolla(haberId) {
  cagir({ islem: 'yolla', id: haberId }).catch((e) => console.error('bildirim gönderilemedi:', e.message));
}

export const bildirimVar = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const coz = (s) => Uint8Array.from(atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// 'acik' | 'kapali' | 'engelli' | 'yok'
export async function bildirimDurumu() {
  if (!bildirimVar()) return 'yok';
  if (Notification.permission === 'denied') return 'engelli';
  if (Notification.permission !== 'granted') return 'kapali';
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ? 'acik' : 'kapali';
}
export async function bildirimAc(rol, ad) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Bildirime izin verilmedi');
  const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  const { acik } = await cagir({ islem: 'anahtar' });
  const eski = await reg.pushManager.getSubscription();
  const abone = eski || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: coz(acik) }));
  await cagir({ islem: 'abone', rol, ad, abone: abone.toJSON() });
}
// Uygulama her açıldığında abonelik tazelenir (telefon adresi değişmiş ya da sunucuda silinmiş olabilir)
export async function bildirimTazele(rol, ad) {
  try {
    if ((await bildirimDurumu()) !== 'acik') return;
    const reg = await navigator.serviceWorker.getRegistration();
    const abone = await reg.pushManager.getSubscription();
    await cagir({ islem: 'abone', rol, ad, abone: abone.toJSON() });
  } catch { /* sonraki açılışta */ }
}
