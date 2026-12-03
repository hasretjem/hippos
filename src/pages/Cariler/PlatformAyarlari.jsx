import React, { useEffect, useState } from 'react';
import { TL } from '../../hooks/useHipposData';
import { platformKaydet } from '../OnlineSiparis/olVeri';
import { yatanDetay } from '../OnlineSiparis/olHesap';
import { supabase } from '../../services/supabase';

// Online Sipariş › Parametreler'deki platform kartıyla aynı veri (carinin "platform" alanı): iki yerden de düzenlenir.
const ALANLAR = [
  ['indirim', 'Fiyat indirimi (%)'],
  ['kom', 'Komisyon (%)'],
  ['vale', 'Kurye / dağıtım (%)'],
  ['kdv', 'Komisyon KDV (%)'],
  ['stopaj', 'Stopaj (%)'],
];
const yuzdeYaz = (v) => String(Math.round(Number(v || 0) * 100000) / 1000).replace('.', ',');
const sayi = (s) => {
  const n = Number(String(s ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const anahtarYap = (ad) =>
  String(ad || 'platform')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 20) || 'platform';
// Otomatik dönem faturası: alan hiç kaydedilmemişse Yemeksepeti'nde açık sayılır.
export const otoFaturaAcik = (pl) => !!pl && (pl.otoFatura ?? pl.anahtar === 'yemeksepeti');

function formdan(pl) {
  return {
    renk: pl?.renk || '#444444',
    yazi: pl?.yazi || '#ffffff',
    otoFatura: otoFaturaAcik(pl),
    ...Object.fromEntries(ALANLAR.map(([k]) => [k, yuzdeYaz(pl?.[k])])),
  };
}

export default function PlatformAyarlari({ cari, platform, tumPlatformlar, onDegisti }) {
  const [f, setF] = useState(() => formdan(platform));
  const [acik, setAcik] = useState(!!platform);
  const [durum, setDurum] = useState(''); // '', 'kaydediliyor', 'kaydedildi', hata metni
  const [kaldirOnay, setKaldirOnay] = useState(false);
  useEffect(() => { setF(formdan(platform)); setAcik(!!platform); setDurum(''); setKaldirOnay(false); }, [cari.id, platform]);

  const oran = { kom: sayi(f.kom) / 100, vale: sayi(f.vale) / 100, kdv: sayi(f.kdv) / 100, stopaj: sayi(f.stopaj) / 100, satis_kdv: Number(platform?.satis_kdv ?? 0.1) };
  const ornek = yatanDetay(100, oran);
  const kesinti = Math.round((100 - ornek.yatan) * 100) / 100;

  async function kaydet() {
    setDurum('kaydediliyor');
    try {
      const mevcutlar = Object.values(tumPlatformlar || {});
      let anahtar = platform?.anahtar;
      if (!anahtar) {
        const kok = anahtarYap(cari.ad);
        anahtar = kok;
        let n = 2;
        while (mevcutlar.some((p) => p.anahtar === anahtar)) { anahtar = `${kok}${n}`; n += 1; }
      }
      const yeni = {
        ...(platform || {}),
        anahtar,
        ad: platform?.ad || cari.ad,
        sira: platform?.sira ?? mevcutlar.length + 1,
        satis_kdv: platform?.satis_kdv ?? 0.1,
        renk: f.renk,
        yazi: f.yazi,
        otoFatura: !!f.otoFatura,
        ...Object.fromEntries(ALANLAR.map(([k]) => [k, sayi(f[k]) / 100])),
      };
      await platformKaydet(cari.id, yeni);
      onDegisti(cari.id, yeni);
      setDurum('kaydedildi');
    } catch (e) {
      setDurum(e.message || 'Kaydedilemedi');
    }
  }

  async function kaldir() {
    setDurum('kaydediliyor');
    const { error } = await supabase.from('cariler').update({ platform: null }).eq('id', cari.id);
    if (error) { setDurum(error.message); return; }
    onDegisti(cari.id, null);
    setAcik(false);
    setKaldirOnay(false);
    setDurum('');
  }

  if (!acik) {
    return (
      <div className="cr-pa-kutu">
        <label className="cr-pa-anahtar">
          <input type="checkbox" checked={false} onChange={() => setAcik(true)} />
          <span>Bu cari bir online platform (Yemeksepeti, Uber Eats, Getir…)</span>
        </label>
      </div>
    );
  }

  return (
    <div className="cr-pa-kutu" style={{ '--pl-bg': f.renk, '--pl-fg': f.yazi }}>
      <div className="cr-pa-baslik">Platform Ayarları</div>
      <p className="cr-pa-not">Online Sipariş › Parametreler'deki kartla aynı ayarlar; ikisinden de değiştirebilirsin.</p>
      <div className="cr-pa-grid">
        {ALANLAR.map(([k, etiket]) => (
          <div key={k} className="cr-pa-alan">
            <span>{etiket}</span>
            <input inputMode="decimal" value={f[k]} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setDurum(''); }} />
          </div>
        ))}
        <div className="cr-pa-alan">
          <span>Düğme rengi</span>
          <input type="color" value={f.renk} onChange={(e) => { setF({ ...f, renk: e.target.value }); setDurum(''); }} />
        </div>
        <div className="cr-pa-alan">
          <span>Yazı rengi</span>
          <input type="color" value={f.yazi} onChange={(e) => { setF({ ...f, yazi: e.target.value }); setDurum(''); }} />
        </div>
      </div>
      <div className="cr-pa-ozet">
        Toplam kesinti <b>%{String(kesinti).replace('.', ',')}</b> · müşterinin ödediği 100 ₺'den hesabına yatan <b>{TL(ornek.yatan)}</b>
      </div>
      <label className="cr-pa-anahtar">
        <input type="checkbox" checked={!!f.otoFatura} onChange={(e) => { setF({ ...f, otoFatura: e.target.checked }); setDurum(''); }} />
        <span>Otomatik dönem faturası (Pzt–Paz haftalık, ayın 15'inde ve sonunda bölünür; tahmini ödeme dönem bitişi + 2 gün)</span>
      </label>
      <div className="cr-pa-butonlar">
        <button className="cr-pa-kaydet" disabled={durum === 'kaydediliyor'} onClick={kaydet}>
          {durum === 'kaydediliyor' ? 'Kaydediliyor…' : 'Platform Ayarlarını Kaydet'}
        </button>
        {platform && !kaldirOnay && <button className="cr-pa-kaldir" onClick={() => setKaldirOnay(true)}>Platformluktan çıkar</button>}
        {platform && kaldirOnay && <button className="cr-pa-kaldir onay" onClick={kaldir}>Emin misin? Evet, çıkar</button>}
        {!platform && <button className="cr-pa-kaldir" onClick={() => setAcik(false)}>Vazgeç</button>}
      </div>
      {durum === 'kaydedildi' && <p className="cr-pa-ok">Kaydedildi</p>}
      {durum && durum !== 'kaydedildi' && durum !== 'kaydediliyor' && <p className="cr-havale-hata">{durum}</p>}
    </div>
  );
}
