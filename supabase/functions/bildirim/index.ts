// Telefon kilit ekranı bildirimi (web push, ücretsiz). Tezgahtan gelen "lazım" haberi paketçiye gider.
//  - anahtar: telefonun abone olması için gereken açık anahtar (ilk çağrıda üretilir, gizlisi veritabanında kalır)
//  - abone:   telefonu kaydeder
//  - yolla:   haberin numarası gelir; metni ve kime gideceğini SUNUCU veritabanından okur, her haber bir kez gider
// verify_jwt kapalı: şifresiz geçiş döneminde oturumsuz da çalışır; giriş zorunlu olunca oturum ister.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
class Hata extends Error {
  durum: number;
  constructor(durum: number, mesaj: string) { super(mesaj); this.durum = durum; }
}
const cevap = (durum: number, govde: unknown) =>
  new Response(JSON.stringify(govde), { status: durum, headers: { ...CORS, 'Content-Type': 'application/json' } });
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const ROLLER = ['paketci', 'mutfak'];
// Yalnız tarayıcıların kendi bildirim sunucularına istek atılır
const GECERLI = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)\//;

async function yetki(req: Request) {
  const { data } = await db.from('giris_ayar').select('zorunlu').eq('id', 1).maybeSingle();
  if (data && data.zorunlu === false) return;
  const jeton = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: k } = await db.auth.getUser(jeton);
  if (!k?.user) throw new Hata(401, 'Önce giriş yap');
  const { data: kisi } = await db.from('kullanicilar').select('aktif').eq('id', k.user.id).maybeSingle();
  if (!kisi?.aktif) throw new Hata(403, 'Bu kullanıcı kapalı');
}

async function anahtar() {
  const oku = async () => (await db.from('bildirim_anahtar').select('acik, gizli').eq('id', 1).maybeSingle()).data;
  let a = await oku();
  if (!a) {
    const y = webpush.generateVAPIDKeys();
    await db.from('bildirim_anahtar').upsert({ id: 1, acik: y.publicKey, gizli: y.privateKey }, { onConflict: 'id', ignoreDuplicates: true });
    a = await oku();
  }
  if (!a) throw new Hata(500, 'Bildirim anahtarı hazırlanamadı');
  return a;
}

async function yolla(id: string) {
  // Tek seferlik ve taze: aynı haber iki kez, eski haber sonradan gitmez
  const { data: h } = await db.from('tezgah_haber').update({ bildirildi: new Date().toISOString() })
    .eq('id', id).eq('durum', 'acik').is('bildirildi', null).in('tip', ['lazim', 'masa']).gt('ts', Date.now() - 10 * 60 * 1000)
    .select('id, tip, kim, masa, maddeler, icecekler').maybeSingle();
  if (!h) return { gonderilen: 0 };
  const { data: ayar } = await db.from('tezgah_ayar').select('deger').eq('anahtar', 'yon').maybeSingle();
  const yon = ayar?.deger?.[h.tip === 'lazim' ? 'lazim' : 'sicak'] || {};
  const roller = ROLLER.filter((r) => yon[r]);
  if (!roller.length) return { gonderilen: 0 };
  const { data: aboneler } = await db.from('bildirim_abonelik').select('*').in('rol', roller);
  // deno-lint-ignore no-explicit-any
  const icecek = (h.icecekler || []).filter((x: any) => x.t !== 's').map((x: any) => `${x.n}× ${x.t === 'b' ? 'büyük çay' : x.t === 'k' ? 'küçük çay' : x.tur} ${x.ad}`);
  const metin = h.tip === 'lazim' ? (h.maddeler || []).join(', ') : icecek.join(', ');
  if (!metin || !aboneler?.length) return { gonderilen: 0 };
  const a = await anahtar();
  const secenek = { vapidDetails: { subject: 'https://perpasandvic.com', publicKey: a.acik, privateKey: a.gizli }, TTL: 1800, urgency: 'high' as const };
  let gonderilen = 0;
  await Promise.all(aboneler.map(async (x) => {
    try {
      await webpush.sendNotification({ endpoint: x.endpoint, keys: { p256dh: x.p256dh, auth: x.auth } }, JSON.stringify({
        id: h.id, baslik: h.tip === 'lazim' ? `Lazım · ${h.kim || 'Tezgah'}` : String(h.masa || 'Masa'), metin, yol: x.rol === 'mutfak' ? '/mutfak' : '/paketci',
      }), secenek);
      gonderilen += 1;
    } catch (e) {
      const st = (e as { statusCode?: number }).statusCode;
      if (st === 404 || st === 410) await db.from('bildirim_abonelik').delete().eq('endpoint', x.endpoint); // telefon aboneliği bırakmış
      else console.error('bildirim gitmedi', st, (e as Error).message);
    }
  }));
  return { gonderilen };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return cevap(405, { hata: 'Sadece POST' });
  try {
    const g = await req.json().catch(() => ({}));
    await yetki(req);
    if (g.islem === 'anahtar') return cevap(200, { acik: (await anahtar()).acik });
    if (g.islem === 'abone') {
      const e = String(g.abone?.endpoint || ''), p = String(g.abone?.keys?.p256dh || ''), au = String(g.abone?.keys?.auth || '');
      if (!GECERLI.test(e) || e.length > 1000 || !/^[\w-]{80,100}=*$/.test(p) || !/^[\w-]{16,32}=*$/.test(au) || !ROLLER.includes(g.rol)) throw new Hata(400, 'Telefon kaydedilemedi');
      const { error } = await db.from('bildirim_abonelik').upsert({ endpoint: e, p256dh: p, auth: au, rol: g.rol, ad: String(g.ad || '').slice(0, 40) }, { onConflict: 'endpoint' });
      if (error) throw new Hata(500, 'Telefon kaydedilemedi');
      return cevap(200, { tamam: true });
    }
    if (g.islem === 'yolla') return cevap(200, await yolla(String(g.id || '')));
    throw new Hata(400, 'Bilinmeyen işlem');
  } catch (e) {
    if (e instanceof Hata) return cevap(e.durum, { hata: e.message });
    console.error(e);
    return cevap(500, { hata: 'Bildirim ayarlanamadı, tekrar dene' });
  }
});
