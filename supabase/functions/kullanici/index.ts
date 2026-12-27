// Hippos kullanıcı yönetimi. Kullanıcı açma/şifre değiştirme yalnız burada (sunucuda) yapılır.
// verify_jwt kapalı: ilk kurulum oturumsuz çağrılır; diğer bütün işlemler aşağıda yönetici oturumu ister.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const ROLLER = ['yonetici', 'kasa', 'tezgahtar', 'paketci', 'mutfak'];
const ALAN = 'kullanici.perpasandvic.com';

class Hata extends Error {
  durum: number;
  constructor(durum: number, mesaj: string) { super(mesaj); this.durum = durum; }
}
const cevap = (durum: number, govde: unknown) =>
  new Response(JSON.stringify(govde), { status: durum, headers: { ...CORS, 'Content-Type': 'application/json' } });

// "Kasa 1" -> "kasa1" (src/services/oturum.js ile aynı kural)
function kodYap(ad: string) {
  return String(ad || '').toLocaleLowerCase('tr-TR').normalize('NFC')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');
}
async function ozet(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function adKontrol(ad: unknown) {
  const t = String(ad ?? '').trim().replace(/\s+/g, ' ');
  if (!t || t.length > 30 || !kodYap(t)) throw new Hata(400, 'Kullanıcı adı yaz (en fazla 30 harf)');
  return t;
}
function rolKontrol(rol: unknown) {
  if (!ROLLER.includes(String(rol))) throw new Hata(400, 'Yetki seç');
  return String(rol);
}
function sifreKontrol(sifre: unknown, rol: string) {
  const s = String(sifre ?? '');
  const enAz = rol === 'yonetici' ? 8 : 6;
  if (s.length < enAz) throw new Hata(400, `Şifre en az ${enAz} karakter olmalı`);
  if (s.length > 72) throw new Hata(400, 'Şifre çok uzun');
  if (/^(.)\1+$/.test(s) || ['123456', '1234567', '12345678', '654321', '87654321'].includes(s)) throw new Hata(400, 'Bu şifre çok kolay, başka bir şifre seç');
  return s;
}

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function ac(ad: string, rol: string, sifre: string) {
  const kod = kodYap(ad);
  const { data: var_ } = await db.from('kullanicilar').select('id').eq('kod', kod).maybeSingle();
  if (var_) throw new Hata(409, 'Bu isimde bir kullanıcı zaten var');
  const { data, error } = await db.auth.admin.createUser({ email: `${kod}@${ALAN}`, password: sifre, email_confirm: true });
  if (error || !data.user) throw new Hata(400, error?.message || 'Kullanıcı açılamadı');
  const { error: e2 } = await db.from('kullanicilar').insert({ id: data.user.id, kod, ad, rol });
  if (e2) {
    await db.auth.admin.deleteUser(data.user.id);
    throw new Hata(500, 'Kullanıcı kaydedilemedi, tekrar dene');
  }
  return data.user.id;
}

async function baskaYoneticiVarMi(haric: string) {
  const { count, error } = await db.from('kullanicilar').select('id', { count: 'exact', head: true }).eq('rol', 'yonetici').eq('aktif', true).neq('id', haric);
  if (error) throw new Hata(500, 'Kontrol edilemedi, tekrar dene');
  return (count || 0) > 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    if (req.method !== 'POST') throw new Hata(405, 'Geçersiz istek');
    const g = await req.json().catch(() => ({}));

    if (g.islem === 'kurulum-durum') {
      const { count, error } = await db.from('kullanicilar').select('id', { count: 'exact', head: true });
      if (error) throw new Hata(500, 'Okunamadı');
      return cevap(200, { kurulu: (count || 0) > 0 });
    }

    if (g.islem === 'kurulum') {
      const girilen = String(g.kod || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const { data: k } = await db.from('giris_kurulum').select('kod_ozet').eq('id', 1).maybeSingle();
      if (!k || k.kod_ozet !== (await ozet(girilen))) throw new Hata(403, 'Kurulum kodu yanlış ya da daha önce kullanılmış');
      const ad = adKontrol(g.ad);
      const id = await ac(ad, 'yonetici', sifreKontrol(g.sifre, 'yonetici'));
      await db.from('giris_kurulum').delete().eq('id', 1);
      return cevap(200, { id });
    }

    // ---- Buradan sonrası sadece yönetici ----
    const jeton = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: kim, error: kimHata } = await db.auth.getUser(jeton);
    if (kimHata || !kim?.user) throw new Hata(401, 'Oturum geçersiz, tekrar giriş yap');
    const benId = kim.user.id;
    const { data: ben } = await db.from('kullanicilar').select('rol, aktif').eq('id', benId).maybeSingle();
    if (!ben?.aktif || ben.rol !== 'yonetici') throw new Hata(403, 'Bu işlem için yetkin yok');

    if (g.islem === 'liste') {
      const { data, error } = await db.from('kullanicilar').select('id, ad, kod, rol, aktif, created_at').order('created_at');
      if (error) throw new Hata(500, 'Kullanıcılar okunamadı');
      return cevap(200, { kullanicilar: data });
    }
    if (g.islem === 'ekle') {
      const rol = rolKontrol(g.rol);
      return cevap(200, { id: await ac(adKontrol(g.ad), rol, sifreKontrol(g.sifre, rol)) });
    }

    const { data: hedef } = await db.from('kullanicilar').select('*').eq('id', String(g.id || '')).maybeSingle();
    if (!hedef) throw new Hata(404, 'Kullanıcı bulunamadı');

    if (g.islem === 'sifre') {
      const { error } = await db.auth.admin.updateUserById(hedef.id, { password: sifreKontrol(g.sifre, hedef.rol) });
      if (error) throw new Hata(400, error.message);
      return cevap(200, { tamam: true });
    }
    if (g.islem === 'guncelle') {
      const rol = g.rol === undefined ? hedef.rol : rolKontrol(g.rol);
      const aktif = g.aktif === undefined ? hedef.aktif : !!g.aktif;
      if (hedef.id === benId && (!aktif || rol !== 'yonetici')) throw new Hata(400, 'Kendi yetkini kapatamazsın');
      if (hedef.rol === 'yonetici' && hedef.aktif && (rol !== 'yonetici' || !aktif) && !(await baskaYoneticiVarMi(hedef.id))) throw new Hata(400, 'En az bir yönetici açık kalmalı');
      const { error } = await db.from('kullanicilar').update({ rol, aktif }).eq('id', hedef.id);
      if (error) throw new Hata(500, 'Kaydedilemedi, tekrar dene');
      if (aktif !== hedef.aktif) {
        const { error: e2 } = await db.auth.admin.updateUserById(hedef.id, { ban_duration: aktif ? 'none' : '876000h' });
        if (e2) throw new Hata(500, 'Giriş durumu değiştirilemedi, tekrar dene');
      }
      return cevap(200, { tamam: true });
    }
    if (g.islem === 'sil') {
      if (hedef.id === benId) throw new Hata(400, 'Kendini silemezsin');
      if (hedef.rol === 'yonetici' && !(await baskaYoneticiVarMi(hedef.id))) throw new Hata(400, 'En az bir yönetici kalmalı');
      const { error } = await db.auth.admin.deleteUser(hedef.id);
      if (error) throw new Hata(500, 'Silinemedi, tekrar dene');
      return cevap(200, { tamam: true });
    }
    throw new Hata(400, 'Bilinmeyen işlem');
  } catch (e) {
    if (e instanceof Hata) return cevap(e.durum, { hata: e.message });
    console.error(e);
    return cevap(500, { hata: 'Beklenmeyen hata, tekrar dene' });
  }
});
