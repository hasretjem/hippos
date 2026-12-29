// Platform carileri (Yemeksepeti, Trendyol Go, Migros Yemek…): ayarları cariler.platform alanında durur.
// Tek sefer okunur, sayfalar arasında paylaşılır. Logo sepet kalemlerine yazılmaz (masa durumunu şişirmesin),
// gösterirken anahtarla buradan bulunur.
import { useEffect, useState } from 'react';
import { supabase } from '../services/supabase';

let onbellek = null; // { cariler: { cariId: platform }, logolar: { anahtar: dataUrl } }
let bekleyen = null;
const dinleyiciler = new Set();
const BOS = { cariler: {}, logolar: {} };

export function platformLogolariYenile() {
  bekleyen = supabase.from('cariler').select('id, platform').not('platform', 'is', null).then(({ data, error }) => {
    if (error) return onbellek || BOS;
    const cariler = {};
    const logolar = {};
    (data || []).forEach((r) => {
      if (!r.platform) return;
      cariler[r.id] = r.platform;
      if (r.platform.anahtar && r.platform.logo) logolar[r.platform.anahtar] = r.platform.logo;
    });
    onbellek = { cariler, logolar };
    dinleyiciler.forEach((f) => f(onbellek));
    return onbellek;
  });
  return bekleyen;
}

function usePlatformVerisi() {
  const [v, setV] = useState(onbellek || BOS);
  useEffect(() => {
    dinleyiciler.add(setV);
    if (onbellek) setV(onbellek);
    else if (!bekleyen) platformLogolariYenile();
    return () => { dinleyiciler.delete(setV); };
  }, []);
  return v;
}

export default function usePlatformLogolari() {
  return usePlatformVerisi().logolar;
}
export function usePlatformCariler() {
  return usePlatformVerisi().cariler;
}
