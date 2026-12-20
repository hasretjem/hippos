// Web müşterisinin sipariş sayıları (Perpa sitesi veritabanından, telefon numarasına göre).
// Aynı numara için 60 sn içinde tekrar sorulmaz; birden fazla numara tek istekte sorulur.
import { useEffect, useState } from 'react';
import { webAktif, webMusteriOzet } from './webApi';

const ONBELLEK = new Map(); // tel → { veri, zaman }
const SURE = 60000;
let kapali = false; // sunucuda fonksiyon yoksa (SQL çalıştırılmadıysa) tekrar tekrar sorma

async function getir(teller) {
  const simdi = Date.now();
  const eksik = teller.filter((t) => !ONBELLEK.has(t) || simdi - ONBELLEK.get(t).zaman > SURE);
  if (eksik.length && !kapali && webAktif) {
    try {
      const sonuc = (await webMusteriOzet(eksik)) || {};
      eksik.forEach((t) => ONBELLEK.set(t, { veri: sonuc[t] || { toplam: 0, buAy: 0, gecenAy: 0 }, zaman: simdi }));
    } catch (e) {
      if (/kasa_musteri_ozet|function|404/i.test(e.message || '')) kapali = true;
      console.error('müşteri özeti alınamadı:', e.message);
    }
  }
  const m = {};
  teller.forEach((t) => { if (ONBELLEK.has(t)) m[t] = ONBELLEK.get(t).veri; });
  return m;
}

export default function useMusteriOzet(telefonlar) {
  const anahtar = [...new Set((telefonlar || []).filter(Boolean))].sort().join(',');
  const [ozet, setOzet] = useState({});
  useEffect(() => {
    if (!anahtar) return undefined;
    let iptal = false;
    const yukle = () => getir(anahtar.split(',')).then((m) => { if (!iptal) setOzet(m); });
    yukle();
    const t = setInterval(yukle, SURE);
    return () => { iptal = true; clearInterval(t); };
  }, [anahtar]);
  return ozet;
}
