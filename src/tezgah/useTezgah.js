// Tezgahtan gelenler: tabletin gönderdiği siparişler, masa haberleri ve "lazım" listesi.
// Kasa, tablet, mutfak ve paketçi aynı kayıtları canlı görür; bir kasada dokunulan diğerinde de değişir.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../services/supabase';

export const TEZGAH_ON = 'Tezgah ';
export const tezgahMi = (masa) => String(masa || '').startsWith(TEZGAH_ON);
export const YON_VARSAYILAN = { lazim: { kasa: true, mutfak: false, paketci: false }, sicak: { kasa: true, mutfak: false, paketci: false } };
const ARALIK = 30000;

const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
export async function tezgahAyarOku(anahtar) {
  const { data, error } = await supabase.from('tezgah_ayar').select('deger').eq('anahtar', anahtar).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.deger ?? null;
}
export async function tezgahAyarYaz(anahtar, deger) {
  const { error } = await supabase.from('tezgah_ayar').upsert({ anahtar, deger }, { onConflict: 'anahtar' });
  if (error) throw new Error(error.message);
}

export default function useTezgah() {
  const [haberler, setHaberler] = useState([]);
  const [yon, setYon] = useState(YON_VARSAYILAN);
  const dokunma = useRef({}); // bu ekranda az önce değişen kayıt: yoldaki eski cevap üstüne yazmasın

  const birlestir = useCallback((id, parca) => {
    dokunma.current[id] = Date.now();
    setHaberler((l) => l.map((x) => (x.id === id ? { ...x, ...parca } : x)));
  }, []);

  const yukle = useCallback(async () => {
    const basi = Date.now();
    const { data, error } = await supabase.from('tezgah_haber').select('*')
      .or(`durum.in.(acik,alindi),and(durum.in.(odendi,kapandi),gun.eq.${bugun()})`).order('ts', { ascending: true });
    if (error || !data) return;
    setHaberler((eski) => {
      const korunan = eski.filter((x) => (dokunma.current[x.id] || 0) >= basi - 1500);
      const ids = new Set(korunan.map((x) => x.id));
      const yeni = [...data.filter((x) => !ids.has(x.id)), ...korunan].sort((a, b) => a.ts - b.ts);
      return JSON.stringify(yeni) === JSON.stringify(eski) ? eski : yeni;
    });
  }, []);
  const yonYukle = useCallback(() => tezgahAyarOku('yon').then((d) => {
    if (d) setYon({ lazim: { ...YON_VARSAYILAN.lazim, ...d.lazim }, sicak: { ...YON_VARSAYILAN.sicak, ...d.sicak } });
  }).catch(() => { /* ağ yoksa eldeki geçerli */ }), []);

  useEffect(() => {
    yukle();
    yonYukle();
    const kanal = supabase.channel('tezgah-canli')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tezgah_haber' }, (ev) => {
        const r = ev.new;
        if (!r?.id) return;
        dokunma.current[r.id] = Date.now();
        setHaberler((l) => (l.some((x) => x.id === r.id) ? l.map((x) => (x.id === r.id ? r : x)) : [...l, r].sort((a, b) => a.ts - b.ts)));
      })
      .subscribe((d) => { if (d === 'SUBSCRIBED') yukle(); });
    const gorunur = () => { if (document.visibilityState === 'visible') { yukle(); yonYukle(); } };
    const t = setInterval(() => { if (document.visibilityState === 'visible') yukle(); }, ARALIK);
    const t2 = setInterval(yonYukle, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', gorunur);
    window.addEventListener('online', gorunur);
    window.addEventListener('focus', gorunur);
    return () => {
      supabase.removeChannel(kanal);
      clearInterval(t); clearInterval(t2);
      document.removeEventListener('visibilitychange', gorunur);
      window.removeEventListener('online', gorunur);
      window.removeEventListener('focus', gorunur);
    };
  }, [yukle, yonYukle]);

  const yaz = (id, parca) => {
    birlestir(id, parca);
    supabase.from('tezgah_haber').update(parca).eq('id', id).then(({ error }) => {
      if (error) { console.error('tezgah haberi yazılamadı:', error.message); dokunma.current[id] = 0; yukle(); }
    });
  };
  // Kart kapandı ("Tamam")
  const kapat = (h) => yaz(h.id, { durum: 'tamam' });
  // Paketçi/mutfak lazım listesini üstlendi: kasada "… aldı" yazar
  const ustlen = (h, ad) => yaz(h.id, { durum: 'alindi', alan: ad });

  // Sıcak içecek mutfağa söylendi / soğuk içecek verildi
  const icecekBitti = (h, anahtarlar) => {
    const icecekler = (h.icecekler || []).map((x) => (anahtarlar.includes(x.k) ? { ...x, bitti: true } : x));
    const hepsi = icecekler.every((x) => x.bitti);
    birlestir(h.id, { icecekler, ...((h.tip === 'masa' || h.durum === 'odendi') && hepsi ? { durum: 'tamam' } : {}) });
    supabase.rpc('tezgah_icecek_bitti', { p_id: h.id, p_k: anahtarlar }).then(({ error }) => {
      if (error) { console.error('içecek işaretlenemedi:', error.message); dokunma.current[h.id] = 0; yukle(); }
    });
  };

  // Tezgah adisyonu ödendi ya da boşaltıldı: satış ekranından çağrılır
  const haberRef = useRef(haberler);
  haberRef.current = haberler;
  const adisyonBitti = useCallback((masa, durum) => {
    haberRef.current.filter((h) => h.tip === 'siparis' && h.masa === masa && h.durum === 'acik').forEach((h) => birlestir(h.id, { durum }));
    supabase.from('tezgah_haber').update({ durum }).eq('tip', 'siparis').eq('masa', masa).in('durum', durum === 'odendi' ? ['acik', 'kapandi'] : ['acik']).then(({ error }) => {
      if (error) console.error('tezgah adisyonu kapatılamadı:', error.message);
    });
  }, [birlestir]);

  // Kasadan tezgaha kısa not ("43 çatal istiyor")
  const notYaz = async (metin, kim) => {
    const { error } = await supabase.from('tezgah_haber').insert({ id: crypto.randomUUID(), tip: 'not', kim: kim || 'Kasa', maddeler: [metin] });
    return !error;
  };

  const azOnceDegisti = (id) => Date.now() - (dokunma.current[id] || 0) < 15000;

  return { haberler, yon, azOnceDegisti, yukle, yonYukle, kapat, ustlen, icecekBitti, adisyonBitti, notYaz };
}
