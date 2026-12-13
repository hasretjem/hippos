import { useState } from 'react';
import { dekupeYukle, fotoYukle, webAyarKaydet } from './webApi';
import { EKMEK_KARTLARI } from './webMenu';

// Sandviç sayfasındaki ve Kendi Sandviçini Yap'taki 4 ekmek kartı: fotoğraf, ad, kısa ad (sadece site).
// Fiyat ekmek boyundan gelir; müşteri kepekli seçerse kasaya beyaz ekmek yerine kepekli ekmek ürünü girer.
export default function EkmekKartlari({ web, adres }) {
  const kayitli = web?.ayarlar?.ekmekKartlari || {};
  const [durum, setDurum] = useState({});
  const [hata, setHata] = useState('');
  async function kaydet(kod, yama) {
    const yeni = { ...kayitli, [kod]: { ...(kayitli[kod] || {}), ...yama } };
    Object.keys(yeni[kod]).forEach((k) => { if (yeni[kod][k] === '' || yeni[kod][k] == null) delete yeni[kod][k]; });
    await webAyarKaydet('ekmekKartlari', yeni);
    await web.ayarlariYenile();
  }
  async function yukle(kod, dosya, dekupe) {
    setHata('');
    setDurum((d) => ({ ...d, [kod]: 'Yükleniyor…' }));
    try {
      const yol = dekupe
        ? await dekupeYukle(dosya, (m) => setDurum((d) => ({ ...d, [kod]: m })), 800)
        : await fotoYukle(dosya, 800);
      await kaydet(kod, { foto: yol });
    } catch (e) {
      setHata(e.message || 'Yüklenemedi');
    } finally {
      setDurum((d) => ({ ...d, [kod]: '' }));
    }
  }
  return (
    <>
      <div className="pr-ekmek-kartlar">
        {EKMEK_KARTLARI.map((k) => {
          const a = kayitli[k.kod] || {};
          const d = durum[k.kod];
          return (
            <div key={k.kod} className="pr-ekmek-kart">
              <span className="wm-onizleme-kap">
                {a.foto ? <img src={adres(a.foto)} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <span style={{ fontSize: 11, color: '#8A7A6A' }}>Fotoğraf yok</span>}
              </span>
              <div className="pr-ekmek-kart-sag">
                <b>{k.boy === 'buyuk' ? 'Büyük' : 'Küçük'} · {k.tur === 'kepek' ? 'Kepekli / Tam tahıllı' : 'Beyaz'}</b>
                <input defaultValue={a.ad || ''} placeholder={k.ad} title="Tam ad (ekmek seçilince görünür)" onBlur={(e) => { if (e.target.value.trim() !== (a.ad || '')) kaydet(k.kod, { ad: e.target.value.trim() }).catch((er) => setHata(er.message)); }} />
                <input defaultValue={a.kisa || ''} placeholder={k.kisa} title="Kısa ad (kartın üstünde)" maxLength={22} onBlur={(e) => { if (e.target.value.trim() !== (a.kisa || '')) kaydet(k.kod, { kisa: e.target.value.trim() }).catch((er) => setHata(er.message)); }} />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <label className="wm-kucuk-btn" title="Beyaz zeminli fotoğrafın arka planını silip yükler (önerilen)">
                    {d || 'Arka planı silerek yükle'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={!!d} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) yukle(k.kod, f, true); }} />
                  </label>
                  <label className="wm-kucuk-btn">
                    {a.foto ? 'Olduğu gibi değiştir' : 'Olduğu gibi yükle'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={!!d} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) yukle(k.kod, f, false); }} />
                  </label>
                  {a.foto && <button type="button" className="wm-kucuk-btn" onClick={() => kaydet(k.kod, { foto: '' }).catch((er) => setHata(er.message))}>Kaldır</button>}
                </div>
                <small>1. kutu tam ad, 2. kutu kısa ad. Boş bırakılırsa gri yazan ad kullanılır.</small>
              </div>
            </div>
          );
        })}
      </div>
      {hata && <p className="wm-uyari">{hata}</p>}
    </>
  );
}
