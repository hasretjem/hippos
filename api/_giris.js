// Hippos sunucusunun kapısı: /api/... isteklerini giriş yapan kullanıcının anahtarıyla veritabanına bağlar.
//  - Veritabanı kilitlenince (RLS) sunucu da herkese açık anahtarla okuyamaz; her sorgu isteği yapan kullanıcının yetkisiyle gider.
//  - giris_ayar.zorunlu = true iken girişsiz ya da kapatılmış kullanıcıyla gelen istek 401 alır (boş liste DÖNMEZ).
//  - Geçiş döneminde (zorunlu = false) girişsiz istek eskisi gibi çalışır.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createClient } from '@supabase/supabase-js';

const istek = new AsyncLocalStorage();
const URL_ = process.env.SUPABASE_URL;
const ANAHTAR = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

// Sorguyu, o an işlenen isteğin sahibinin anahtarıyla gönderir. Paralel istekler birbirine karışmaz.
export function kullaniciFetch(girdi, ayar) {
  const jeton = istek.getStore()?.jeton;
  if (!jeton) return fetch(girdi, ayar);
  const headers = new Headers(ayar?.headers);
  headers.set('Authorization', `Bearer ${jeton}`);
  return fetch(girdi, { ...ayar, headers });
}
const yeniIstemci = (f) => createClient(URL_, ANAHTAR, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: f } });

let ortak = null;
export function dbAl() {
  if (!URL_ || !ANAHTAR) throw new Error('SUPABASE_URL / SUPABASE_ANON_KEY tanımlı değil');
  if (!ortak) ortak = yeniIstemci(kullaniciFetch);
  return ortak;
}

const SAKLA_MS = 60 * 1000;
let ayar = { zaman: 0, zorunlu: true };
async function zorunluMu() {
  if (Date.now() - ayar.zaman < SAKLA_MS) return ayar.zorunlu;
  const { data, error } = await dbAl().from('giris_ayar').select('zorunlu').eq('id', 1).maybeSingle();
  if (error || !data) throw new Error(error?.message || 'giriş ayarı okunamadı');
  ayar = { zaman: Date.now(), zorunlu: data.zorunlu !== false };
  return ayar.zorunlu;
}

// jeton -> { zaman }: art arda gelen isteklerde kullanıcı her seferinde yeniden sorulmaz
const gecerliler = new Map();
async function kullaniciGecerli(jeton) {
  const s = gecerliler.get(jeton);
  if (s && Date.now() - s < SAKLA_MS) return true;
  const { data, error } = await dbAl().auth.getUser(jeton);
  if (error) {
    if (error.status === 401 || error.status === 403 || error.status === 400) return false;
    throw new Error(error.message);
  }
  if (!data?.user) return false;
  const { data: kisi, error: e2 } = await istek.run({ jeton }, async () => dbAl().from('kullanicilar').select('aktif').eq('id', data.user.id).maybeSingle());
  if (e2) throw new Error(e2.message);
  if (!kisi?.aktif) return false;
  if (gecerliler.size > 200) gecerliler.clear();
  gecerliler.set(jeton, Date.now());
  return true;
}

export function girisli(isle) {
  return async function kapi(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    let jeton = null;
    try {
      const gelen = /^Bearer\s+(\S+)$/i.exec(String(req.headers?.authorization || ''))?.[1] || null;
      if (gelen && (await kullaniciGecerli(gelen))) jeton = gelen;
      else if (await zorunluMu()) return res.status(401).json({ error: 'Önce Hippos’a giriş yap' });
    } catch (e) {
      console.error('giriş kontrolü:', e?.message);
      return res.status(503).json({ error: 'Giriş kontrol edilemedi, tekrar dene' });
    }
    return istek.run({ jeton }, () => isle(req, res));
  };
}
