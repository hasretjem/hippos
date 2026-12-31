import { useState } from 'react';
import { komisyonToplam, onerilenCarpan, yuzde } from './olHesap';
import { parametreKaydet, platformKaydet } from './olVeri';
import { sayi } from '../Muhasebe2/m2Ortak';

const YUZDE_ALANLARI = [
  ['indirim', 'Yemeksepeti indirimi', 'Hızlı Büyüme Paketi: %20. İndirimi değiştirirsen çarpanı da güncelle.'],
  ['kom_iletim', 'Komisyon', 'Yemeksepeti ekranında %20'],
  ['kom_dagitim', 'Vale dağıtım', 'Yemeksepeti kuryesiyle teslimatta %12'],
  ['kom_kdv', 'Komisyon üzerindeki KDV', 'Komisyon KDV hariç ise %20. Faturadaki KDV indirilebiliyorsa 0 yazılabilir; muhasebecinle doğrula.'],
  ['satis_kdv', 'Satış KDV oranı', 'Varsayım %10; muhasebecinle doğrula.'],
];

export default function ParametreSekmesi({ veri, onYenile, bildir }) {
  const p0 = veri.p;
  const [f, setF] = useState(() => ({
    carpan: String(p0.carpan).replace('.', ','),
    ambalaj_normal: String(p0.ambalaj_normal).replace('.', ','),
    ambalaj_buyuk: String(p0.ambalaj_buyuk).replace('.', ','),
    ekmek_fiyat_kucuk: String(p0.ekmek_fiyat_kucuk ?? 95).replace('.', ','),
    ekmek_fiyat_buyuk: String(p0.ekmek_fiyat_buyuk ?? 130).replace('.', ','),
    ...Object.fromEntries(YUZDE_ALANLARI.map(([k]) => [k, String(Math.round(p0[k] * 10000) / 100).replace('.', ',')])),
  }));
  // Yemeksepeti dışındaki platformlarda açık büfe ekmeğinin müşteri fiyatı (boş = liste × (1 − indirim))
  const digerleri = (veri.platformlar || []).filter((x) => x.anahtar !== 'yemeksepeti');
  const [ekmekPl, setEkmekPl] = useState(() => Object.fromEntries(digerleri.map((x) => {
    const e = p0.ekmek_platform?.[x.anahtar] || {};
    return [x.anahtar, { kucuk: String(e.kucuk ?? '').replace('.', ','), buyuk: String(e.buyuk ?? '').replace('.', ',') }];
  })));
  const [bekliyor, setBekliyor] = useState(false);

  function ekmekPlatformKur() {
    const o = { ...(p0.ekmek_platform || {}) };
    Object.entries(ekmekPl).forEach(([a, v]) => {
      const kucuk = sayi(v.kucuk);
      const buyuk = sayi(v.buyuk);
      if (kucuk > 0 || buyuk > 0) o[a] = { ...(kucuk > 0 ? { kucuk } : {}), ...(buyuk > 0 ? { buyuk } : {}) };
      else delete o[a];
    });
    return o;
  }

  const taslak = {
    carpan: sayi(f.carpan),
    ambalaj_normal: sayi(f.ambalaj_normal),
    ambalaj_buyuk: sayi(f.ambalaj_buyuk),
    ekmek_fiyat_kucuk: sayi(f.ekmek_fiyat_kucuk),
    ekmek_fiyat_buyuk: sayi(f.ekmek_fiyat_buyuk),
    ...Object.fromEntries(YUZDE_ALANLARI.map(([k]) => [k, sayi(f[k]) / 100])),
  };
  const toplamKom = komisyonToplam(taslak);
  const oneri = onerilenCarpan(taslak);

  async function kaydet() {
    if (taslak.carpan <= 0) return bildir('Çarpan 0\'dan büyük olmalı', true);
    setBekliyor(true);
    try {
      await parametreKaydet({ ...taslak, ekmek_platform: ekmekPlatformKur() });
      bildir('Parametreler kaydedildi');
      onYenile();
    } catch (e) {
      bildir(e.message, true);
    }
    setBekliyor(false);
  }

  return (
    <>
    <div className="m2-card ol-kart">
      <div className="ol-form ol-param">
        <label>
          <span className="rc-etiket">Çarpan (dükkân fiyatı × çarpan)</span>
          <input className="m2-input" inputMode="decimal" value={f.carpan} onChange={(e) => setF({ ...f, carpan: e.target.value })} />
        </label>
        {YUZDE_ALANLARI.map(([k, etiket, not]) => (
          <label key={k} title={not}>
            <span className="rc-etiket">{etiket} (%)</span>
            <input className="m2-input" inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            <small className="ol-sonuk">{not}</small>
          </label>
        ))}
        <label>
          <span className="rc-etiket">Ambalaj maliyeti – normal boy (TL)</span>
          <input className="m2-input" inputMode="decimal" value={f.ambalaj_normal} onChange={(e) => setF({ ...f, ambalaj_normal: e.target.value })} />
          <small className="ol-sonuk">Şimdilik 0; sandviç maliyetine eklenir.</small>
        </label>
        <label>
          <span className="rc-etiket">Ambalaj maliyeti – büyük boy (TL)</span>
          <input className="m2-input" inputMode="decimal" value={f.ambalaj_buyuk} onChange={(e) => setF({ ...f, ambalaj_buyuk: e.target.value })} />
        </label>
        <label>
          <span className="rc-etiket">Kendi Sandviçini Oluştur – küçük ekmek (TL)</span>
          <input className="m2-input" inputMode="decimal" value={f.ekmek_fiyat_kucuk} onChange={(e) => setF({ ...f, ekmek_fiyat_kucuk: e.target.value })} />
          <small className="ol-sonuk">Platformdaki liste fiyatı (indirimden önce).</small>
        </label>
        <label>
          <span className="rc-etiket">Kendi Sandviçini Oluştur – büyük ekmek (TL)</span>
          <input className="m2-input" inputMode="decimal" value={f.ekmek_fiyat_buyuk} onChange={(e) => setF({ ...f, ekmek_fiyat_buyuk: e.target.value })} />
        </label>
        {digerleri.flatMap((x) => [['kucuk', 'küçük'], ['buyuk', 'büyük']].map(([boy, ad]) => (
          <label key={`${x.anahtar}-${boy}`}>
            <span className="rc-etiket">{x.ad} – {ad} ekmek (TL)</span>
            <input
              className="m2-input"
              inputMode="decimal"
              placeholder="otomatik"
              value={ekmekPl[x.anahtar]?.[boy] ?? ''}
              onChange={(e) => setEkmekPl({ ...ekmekPl, [x.anahtar]: { ...ekmekPl[x.anahtar], [boy]: e.target.value } })}
            />
            <small className="ol-sonuk">Müşterinin ödediği fiyat. Boşsa liste fiyatından indirim düşülür.</small>
          </label>
        )))}
      </div>

      <div className="ol-ozet-kutu">
        <div><span>Toplam komisyon (KDV dahil)</span><b>{yuzde(toplamKom)}</b></div>
        <div>
          <span>Dükkândaki tutarı koruyan çarpan</span>
          <b>{oneri ? new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(oneri) : '—'}</b>
          {oneri && (
            <button className="rc-link" onClick={() => setF({ ...f, carpan: String(Math.round(oneri * 100) / 100).replace('.', ',') })}>
              Çarpana yaz
            </button>
          )}
        </div>
      </div>
      <p className="m2-hint">Platform fiyatı = dükkân fiyatı × çarpan (yukarı yuvarlanır). Yemeksepeti'nin yatıracağı tutar = menü fiyatı × (1 − indirim) × (1 − toplam komisyon). Kâr KDV dahil gösterilir (yatan tutar − maliyet).</p>
      <div className="m2-modal-actions">
        <button className="m2-btn" disabled={bekliyor} onClick={kaydet}>{bekliyor ? '…' : 'Kaydet'}</button>
      </div>
    </div>
    {(veri.platformlar || []).map((pl) => <PlatformOranlari key={pl.anahtar} pl={pl} onYenile={onYenile} bildir={bildir} />)}
    </>
  );
}

// Platform oranları: ilgili firma carisinin "platform" alanına yazılır; satış ekranı ve cari kaydı bunlarla hesaplanır.
const PLATFORM_ALANLARI = [
  ['indirim', 'Fiyat indirimi', 'Yemeksepeti liste fiyatından düşülen oran (Uber Eats\'te fiyatlar Yemeksepeti listesinin %20 altında).'],
  ['kom', 'Komisyon', ''],
  ['vale', 'Kurye / dağıtım', ''],
  ['kdv', 'Komisyon KDV', ''],
  ['stopaj', 'Stopaj', 'KDV hariç tutar üzerinden (Uber Eats %1).'],
];
function PlatformOranlari({ pl, onYenile, bildir }) {
  const [f, setF] = useState(() => ({
    renk: pl.renk || '#444444',
    yazi: pl.yazi || '#ffffff',
    ...Object.fromEntries(PLATFORM_ALANLARI.map(([k]) => [k, String(Math.round(Number(pl[k] || 0) * 100000) / 1000).replace('.', ',')])),
  }));
  const [bekliyor, setBekliyor] = useState(false);
  async function kaydet() {
    setBekliyor(true);
    try {
      await platformKaydet(pl.cariId, { ...pl, renk: f.renk, yazi: f.yazi, ...Object.fromEntries(PLATFORM_ALANLARI.map(([k]) => [k, sayi(f[k]) / 100])) });
      bildir(`${pl.ad} oranları kaydedildi`);
      onYenile();
    } catch (e) {
      bildir(e.message, true);
    }
    setBekliyor(false);
  }
  return (
    <div className="m2-card ol-kart">
      <h3 className="ol-platform-baslik" style={{ '--pl-bg': f.renk, '--pl-fg': f.yazi }}>{pl.ad} <small>· {pl.cariAd} carisi</small></h3>
      <div className="ol-form ol-param">
        {PLATFORM_ALANLARI.map(([k, etiket, not]) => (
          <label key={k} title={not}>
            <span className="rc-etiket">{etiket} (%)</span>
            <input className="m2-input" inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            {not && <small className="ol-sonuk">{not}</small>}
          </label>
        ))}
        <label>
          <span className="rc-etiket">Düğme rengi</span>
          <input type="color" value={f.renk} onChange={(e) => setF({ ...f, renk: e.target.value })} />
        </label>
        <label>
          <span className="rc-etiket">Yazı rengi</span>
          <input type="color" value={f.yazi} onChange={(e) => setF({ ...f, yazi: e.target.value })} />
        </label>
      </div>
      <p className="m2-hint">Hesabına yatan = sipariş tutarı − komisyon − dağıtım − ikisinin KDV'si − stopaj. Cariye ve Günsonu'na yalnızca bu net tutar yazılır.</p>
      <div className="m2-modal-actions">
        <button className="m2-btn" disabled={bekliyor} onClick={kaydet}>{bekliyor ? '…' : 'Kaydet'}</button>
      </div>
    </div>
  );
}
