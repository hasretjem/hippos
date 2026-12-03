import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ekstraKaydet, ekstraSil, icecekKaydet, icecekSil } from './olVeri';

// Satış ekranındaki "Online sipariş" kategorisinin Ekstralar ve İçecekler listeleri (platform liste fiyatlarıyla).
const TANIM = {
  ekstra: {
    anahtar: 'ekstralar',
    kaydet: ekstraKaydet,
    sil: ekstraSil,
    bos: { ad: '', sira: '', fiyat_kucuk: '', fiyat_buyuk: '', adet_kucuk: '1', adet_buyuk: '1', surulebilir: false, aktif: true },
    sutunlar: [
      ['sira', 'Sıra', 'sayi'],
      ['ad', 'Ürün', 'metin'],
      ['fiyat_kucuk', 'Küçük fiyat', 'sayi'],
      ['fiyat_buyuk', 'Büyük fiyat', 'sayi'],
      ['adet_kucuk', 'Küçük adet', 'sayi'],
      ['adet_buyuk', 'Büyük adet', 'sayi'],
      ['surulebilir', 'Sürülebilir', 'onay'],
      ['aktif', 'Açık', 'onay'],
    ],
    ipucu: 'Sıra = satış ekranındaki düğmenin yeri (Soğuk Sandviç ile aynı); atlanan numaralar boş düğme olur. Fiyatlar platformdaki liste fiyatıdır (indirimden önce). Adet: açık büfede bir seçimde sandviçe konan porsiyon (mutfak fişinde bu adet yazar).',
  },
  icecek: {
    anahtar: 'icecekler',
    kaydet: icecekKaydet,
    sil: icecekSil,
    bos: { ad: '', sira: '', fiyat: '', aktif: true },
    sutunlar: [
      ['sira', 'Sıra', 'sayi'],
      ['ad', 'İçecek', 'metin'],
      ['fiyat', 'Fiyat', 'sayi'],
      ['aktif', 'Açık', 'onay'],
    ],
    ipucu: 'Fiyatlar platformdaki liste fiyatıdır (indirimden önce). Satış ekranında bu sırayla listelenir.',
  },
};

const yaz = (v) => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', ','));
const sayiOku = (v) => Number(String(v ?? '').replace(',', '.')) || 0;
// Liste fiyatları Yemeksepeti'nin fiyatıdır; diğer platformların (Uber Eats…) fiyatı satırın platform_fiyat alanında durur.
const ANA_PLATFORM = 'yemeksepeti';
// Diğer platformun fiyat alanları: ekstrada pf_<anahtar>_kucuk / _buyuk, içecekte pf_<anahtar>
const pfAlan = (a, boy) => (boy ? `pf_${a}_${boy}` : `pf_${a}`);
const metne = (r, sutunlar, digerleri) => {
  const o = { ...r };
  sutunlar.forEach(([k, , tip]) => {
    if (tip === 'sayi') o[k] = yaz(r[k]);
  });
  digerleri.forEach((a) => {
    const x = r.platform_fiyat?.[a];
    if (x && typeof x === 'object') {
      o[pfAlan(a, 'kucuk')] = yaz(x.kucuk);
      o[pfAlan(a, 'buyuk')] = yaz(x.buyuk);
    } else o[pfAlan(a)] = yaz(x);
  });
  return o;
};
// Kaydederken diğer platform alanlarından platform_fiyat yeniden kurulur (boş = otomatik: liste × (1 − indirim)).
function platformFiyatiKur(r, tur, digerleri) {
  const pf = { ...(r.platform_fiyat || {}) };
  digerleri.forEach((a) => {
    if (tur === 'ekstra') {
      const k = sayiOku(r[pfAlan(a, 'kucuk')]);
      const b = sayiOku(r[pfAlan(a, 'buyuk')]);
      if (k > 0 || b > 0) pf[a] = { ...(k > 0 ? { kucuk: k } : {}), ...(b > 0 ? { buyuk: b } : {}) };
      else delete pf[a];
    } else {
      const v = sayiOku(r[pfAlan(a)]);
      if (v > 0) pf[a] = v;
      else delete pf[a];
    }
  });
  return pf;
}

export default function ListeSekmesi({ tur, veri, onYenile, bildir }) {
  const t = TANIM[tur];
  const platformlar = useMemo(() => veri.platformlar || [], [veri]);
  const digerleri = useMemo(() => platformlar.map((x) => x.anahtar).filter((a) => a !== ANA_PLATFORM), [platformlar]);
  const [platform, setPlatform] = useState(ANA_PLATFORM);
  const aktif = platformlar.find((x) => x.anahtar === platform) || null;
  const anaMi = !aktif || platform === ANA_PLATFORM;
  const [satirlar, setSatirlar] = useState(() => veri[t.anahtar].map((r) => metne(r, t.sutunlar, digerleri)));
  const [degisen, setDegisen] = useState(() => new Set());
  const [bekliyor, setBekliyor] = useState(false);
  useEffect(() => {
    setSatirlar(veri[t.anahtar].map((r) => metne(r, t.sutunlar, digerleri)));
    setDegisen(new Set());
  }, [veri, t, digerleri]);

  // Seçilen platformun sütunları: Yemeksepeti'de liste fiyatı, diğerinde o platformun müşteri fiyatı (iki fiyat aynı anda görünmez).
  const sutunlar = useMemo(() => {
    if (anaMi) return t.sutunlar;
    return t.sutunlar.map(([k, e, tip]) => {
      if (k === 'fiyat_kucuk') return [pfAlan(platform, 'kucuk'), `Küçük fiyat (${aktif.ad})`, tip, 'fiyat_kucuk'];
      if (k === 'fiyat_buyuk') return [pfAlan(platform, 'buyuk'), `Büyük fiyat (${aktif.ad})`, tip, 'fiyat_buyuk'];
      if (k === 'fiyat') return [pfAlan(platform), `Fiyat (${aktif.ad})`, tip, 'fiyat'];
      return [k, e, tip];
    });
  }, [anaMi, t, platform, aktif]);
  // Platform fiyatı boşsa satışta kullanılacak otomatik fiyat (liste × (1 − indirim)) silik yazılır.
  const otomatik = (r, listeAlan) => {
    if (!listeAlan || !aktif) return undefined;
    const v = Math.round(sayiOku(r[listeAlan]) * (1 - Number(aktif.indirim || 0)) * 100) / 100;
    return v > 0 ? yaz(v) : undefined;
  };

  const guncelle = (i, alan, deger) => {
    setSatirlar((p) => p.map((r, j) => (j === i ? { ...r, [alan]: deger } : r)));
    setDegisen((p) => new Set(p).add(i));
  };
  const ekle = () => {
    const sonSira = satirlar.reduce((m, r) => Math.max(m, Number(String(r.sira).replace(',', '.')) || 0), 0);
    setSatirlar((p) => [...p, { ...t.bos, sira: String(sonSira + 1) }]);
    setDegisen((p) => new Set(p).add(satirlar.length));
  };

  async function kaydet() {
    const idler = [...degisen].filter((i) => satirlar[i]);
    if (idler.some((i) => !String(satirlar[i].ad || '').trim())) return bildir('Adı boş satır var.', true);
    setBekliyor(true);
    try {
      for (const i of idler) await t.kaydet({ ...satirlar[i], ...(digerleri.length ? { platform_fiyat: platformFiyatiKur(satirlar[i], tur, digerleri) } : {}) });
      bildir('Liste kaydedildi');
      onYenile();
    } catch (e) {
      bildir(e.message, true);
    }
    setBekliyor(false);
  }
  async function sil(i) {
    const r = satirlar[i];
    if (!r.id) {
      setSatirlar((p) => p.filter((_, j) => j !== i));
      setDegisen(new Set());
      return;
    }
    if (!window.confirm(`"${r.ad}" silinsin mi?`)) return;
    try {
      await t.sil(r.id);
      bildir('Silindi');
      onYenile();
    } catch (e) {
      bildir(e.message, true);
    }
  }

  return (
    <div className="m2-card ol-kart">
      {platformlar.length > 1 && (
        <div className="ol-platform-sec">
          {platformlar.map((x) => (
            <button
              key={x.anahtar}
              type="button"
              className={platform === x.anahtar ? 'on' : ''}
              style={{ '--pl-bg': x.renk || '#444', '--pl-fg': x.yazi || '#fff' }}
              onClick={() => setPlatform(x.anahtar)}
            >
              {x.ad}
            </button>
          ))}
        </div>
      )}
      <div className="rc-arac">
        <p className="m2-hint ol-liste-ipucu">
          {anaMi ? t.ipucu : `${aktif.ad} fiyatları: müşterinin ${aktif.ad}'ta ödediği fiyat. Boş bırakılan satırda Yemeksepeti liste fiyatının %${Math.round(Number(aktif.indirim || 0) * 100)} eksiği (silik yazan) kullanılır.`}
        </p>
        <span className="rc-bosluk" />
        <button className="m2-btn sec" onClick={ekle}><Plus size={15} /> Yeni satır</button>
        <button className="m2-btn" disabled={bekliyor || degisen.size === 0} onClick={kaydet}>{bekliyor ? '…' : 'Kaydet'}</button>
      </div>
      <div className="m2-table-wrap">
        <table className="m2-table ol-kalem-tablo ol-liste-tablo">
          <thead>
            <tr>
              {sutunlar.map(([k, e]) => <th key={k}>{e}</th>)}
              <th />
            </tr>
          </thead>
          <tbody>
            {satirlar.map((r, i) => (
              <tr key={r.id || `yeni-${i}`} className={degisen.has(i) ? 'ol-degisti' : ''}>
                {sutunlar.map(([k, , tip, listeAlan]) => (
                  <td key={k} className={tip === 'metin' ? 'ol-liste-ad' : ''}>
                    {tip === 'onay' ? (
                      <input type="checkbox" checked={!!r[k]} onChange={(e) => guncelle(i, k, e.target.checked)} />
                    ) : (
                      <input className={`m2-input ${tip === 'sayi' ? 'ol-adet' : ''}`} inputMode={tip === 'sayi' ? 'decimal' : undefined} placeholder={otomatik(r, listeAlan)} value={r[k] ?? ''} onChange={(e) => guncelle(i, k, e.target.value)} />
                    )}
                  </td>
                ))}
                <td><button className="rc-ikon-btn" onClick={() => sil(i)} aria-label="Sil"><Trash2 size={16} /></button></td>
              </tr>
            ))}
            {satirlar.length === 0 && <tr><td colSpan={sutunlar.length + 1} className="ol-bos">Liste boş</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
