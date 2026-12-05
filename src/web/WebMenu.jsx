import { useMemo, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Image as ImageIcon } from 'lucide-react';
import '../pages/Muhasebe2/Muhasebe2.css';
import './webMenu.css';
import { webAktif, webAyarKaydet } from './webApi';
import { WEB_KATEGORILER, byoOlustur, noktaTemizle, tabakOlustur, varsayilanYer } from './webMenu';

const TL = (n) => `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(Number(n) || 0)} ₺`;

// Ayarlar › Web Menü: web sitesinde hangi ürün nerede, nasıl görünecek.
export default function WebMenu({ data, onNavigate }) {
  const web = data.web;
  const ayarlar = web?.ayarlar || {};
  const [secili, setSecili] = useState(null); // { key, ad, tur:'urun'|'malzeme'|'kat' }
  const [filtre, setFiltre] = useState('');

  const satirlar = useMemo(() => {
    const liste = [];
    (data.products || []).forEach((p) => {
      if (p.isAzVariant || String(p.durum).toUpperCase() !== 'AKTIF' || !(Number(p.fiyat) > 0)) return;
      const key = `p:${p.id}`;
      const ay = ayarlar[key] || {};
      const yer = ay.kat ? [ay.kat, ay.alt || null] : varsayilanYer(p);
      if (!yer) return;
      liste.push({ key, p, ay, kat: yer[0], alt: yer[1], ad: ay.ad || noktaTemizle(p.ad) });
    });
    return liste;
  }, [data.products, ayarlar]);

  const byoHam = useMemo(() => byoOlustur(data.products || [], {}), [data.products]);
  const malzemeler = [...byoHam.ekmekler, ...byoHam.malzemeler];
  const tabakHam = useMemo(() => tabakOlustur(data.products || [], {}), [data.products]);

  if (!webAktif) {
    return (
      <div className="m2-shell wm-shell">
        <button className="m2-back" onClick={() => onNavigate('settings')}><ArrowLeft size={16} /> Ayarlar</button>
        <h1 className="m2-title">Web Menü</h1>
        <p className="wm-uyari">Web sipariş bağlantısı kurulmamış (VITE_WEB_KASA_ANAHTARI eksik).</p>
      </div>
    );
  }

  const ara = filtre.trim().toLocaleLowerCase('tr-TR');
  const uyar = (ad) => !ara || ad.toLocaleLowerCase('tr-TR').includes(ara);

  async function kaydet(key, ayar) {
    await webAyarKaydet(key, ayar);
    await web.ayarlariYenile();
  }

  return (
    <div className="m2-shell wm-shell">
      <button className="m2-back" onClick={() => onNavigate('settings')}><ArrowLeft size={16} /> Ayarlar</button>
      <h1 className="m2-title">
        Web Menü
        <small>Müşteri sipariş sitesinde görünen ürünler · değişiklikler birkaç saniyede siteye geçer</small>
      </h1>
      <input className="wm-ara" placeholder="Ürün ara…" value={filtre} onChange={(e) => setFiltre(e.target.value)} />

      <section className="wm-bolum">
        <h2>Ana sayfa kategori fotoğrafları</h2>
        <div className="wm-kat-satir">
          {WEB_KATEGORILER.map((k) => (
            <button key={k.key} className="wm-kat" onClick={() => setSecili({ key: `kat:${k.key}`, ad: k.ad, tur: 'kat' })}>
              {ayarlar[`kat:${k.key}`]?.foto ? <img src={fotoAdres(ayarlar[`kat:${k.key}`].foto)} alt="" /> : <ImageIcon size={20} />}
              <span>{k.ad}</span>
            </button>
          ))}
        </div>
      </section>

      {WEB_KATEGORILER.map((k) => {
        const kendi = satirlar.filter((s) => s.kat === k.key && uyar(s.ad));
        if (!kendi.length) return null;
        const altlar = k.altlar.length ? k.altlar.filter(([a]) => a !== 'yap') : [[null, '']];
        return (
          <section key={k.key} className="wm-bolum">
            <h2>{k.ad}</h2>
            {altlar.map(([a, ad]) => {
              const grup = kendi.filter((s) => (k.altlar.length ? s.alt === a : true));
              if (!grup.length) return null;
              return (
                <div key={a || '_'}>
                  {ad && <h3>{ad}</h3>}
                  {grup.map((s) => (
                    <button key={s.key} className={`wm-satir ${s.ay.gizli ? 'gizli' : ''}`} onClick={() => setSecili({ key: s.key, ad: s.ad, tur: 'urun', p: s.p, kat: s.kat, alt: s.alt })}>
                      <span className="wm-foto">{s.ay.foto ? <img src={fotoAdres(s.ay.foto)} alt="" /> : <ImageIcon size={18} />}</span>
                      <span className="wm-ad">{s.ad}{s.ay.icerik ? '' : <em> · içerik yok</em>}</span>
                      <span className="wm-fiyat">{TL(s.p.fiyat)}{s.p.azPorsiyon && s.p.azFiyat ? ` / az ${TL(s.p.azFiyat)}` : ''}</span>
                      {s.ay.gizli ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  ))}
                </div>
              );
            })}
          </section>
        );
      })}

      <section className="wm-bolum">
        <h2>Kendi Sandviçini Yap — ekmek ve malzemeler</h2>
        {malzemeler.filter((m) => uyar(m.ad)).map((m) => {
          const ay = ayarlar[m.key] || {};
          return (
            <button key={m.key} className={`wm-satir ${ay.gizli ? 'gizli' : ''}`} onClick={() => setSecili({ key: m.key, ad: ay.ad || m.ad, tur: 'malzeme', varsayilanAd: m.ad })}>
              <span className="wm-foto yuvarlak">{ay.foto ? <img src={fotoAdres(ay.foto)} alt="" /> : <ImageIcon size={18} />}</span>
              <span className="wm-ad">{ay.ad || m.ad}</span>
              <span className="wm-fiyat">B {m.fiyat.buyuk != null ? TL(m.fiyat.buyuk) : '—'} · K {m.fiyat.normal != null ? TL(m.fiyat.normal) : '—'}</span>
              {ay.gizli ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          );
        })}
      </section>

      <section className="wm-bolum">
        <h2>Kendi Tabağını Yap — kahvaltı çeşitleri</h2>
        {tabakHam.malzemeler.filter((m) => uyar(m.ad)).map((m) => {
          const ay = ayarlar[m.key] || {};
          return (
            <button key={m.key} className={`wm-satir ${ay.gizli ? 'gizli' : ''}`} onClick={() => setSecili({ key: m.key, ad: ay.ad || m.ad, tur: 'malzeme', varsayilanAd: m.ad })}>
              <span className="wm-foto yuvarlak">{ay.foto ? <img src={fotoAdres(ay.foto)} alt="" /> : <ImageIcon size={18} />}</span>
              <span className="wm-ad">{ay.ad || m.ad}</span>
              <span className="wm-fiyat">{TL(m.fiyat)}</span>
              {ay.gizli ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          );
        })}
      </section>

      {secili && (
        <Duzenle
          key={secili.key}
          secili={secili}
          ayar={ayarlar[secili.key] || {}}
          tumUrunler={satirlar}
          kapat={() => setSecili(null)}
          kaydet={kaydet}
        />
      )}
    </div>
  );
}

// Fotoğraflar sipariş sitesinin /foto klasöründen gelir; tam adres de yazılabilir.
const SITE = 'https://perpasandvic.hasretcem23.workers.dev';
export const fotoAdres = (f) => (/^https?:\/\//.test(f) ? f : `${SITE}${f.startsWith('/') ? '' : '/foto/'}${f}`);

function Duzenle({ secili, ayar, tumUrunler, kapat, kaydet }) {
  const [a, setA] = useState({ ...ayar });
  const [kayitta, setKayitta] = useState(false);
  const [hata, setHata] = useState('');
  const set = (k, v) => setA((x) => ({ ...x, [k]: v }));
  const kat = WEB_KATEGORILER.find((k) => k.key === (a.kat || secili.kat));

  async function tamam() {
    setKayitta(true);
    setHata('');
    try {
      const temiz = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length) && v !== false));
      await kaydet(secili.key, temiz);
      kapat();
    } catch (e) {
      setHata(e.message || 'Kaydedilemedi');
    } finally {
      setKayitta(false);
    }
  }

  return (
    <div className="wm-ort" onClick={kapat}>
      <div className="wm-pencere" onClick={(e) => e.stopPropagation()}>
        <h3>{secili.ad}</h3>
        {secili.tur !== 'kat' && (
          <label className="wm-onay">
            <input type="checkbox" checked={!a.gizli} onChange={(e) => set('gizli', !e.target.checked)} /> Sitede görünsün
          </label>
        )}
        {secili.tur !== 'kat' && (
          <label>Sitedeki adı<input value={a.ad || ''} placeholder={secili.varsayilanAd || secili.ad} onChange={(e) => set('ad', e.target.value)} /></label>
        )}
        <label>
          Fotoğraf
          <input value={a.foto || ''} placeholder="ör. kasarli-omlet.webp" onChange={(e) => set('foto', e.target.value.trim())} />
          {a.foto && <img className="wm-onizleme" src={fotoAdres(a.foto)} alt="" />}
        </label>
        {secili.tur === 'urun' && (
          <>
            <label>İçerik yazısı<textarea rows={3} value={a.icerik || ''} onChange={(e) => set('icerik', e.target.value)} placeholder="Yemeksepeti'ndeki açıklama" /></label>
            <label>Kart altındaki kısa yazı<input value={a.kisa || ''} onChange={(e) => set('kisa', e.target.value)} placeholder="ör. Sucuk, kaşar, domates" /></label>
            <label>Malzeme hapları (virgülle)<input value={(a.malzemeler || []).join(', ')} onChange={(e) => set('malzemeler', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} placeholder="Kaşar, Domates, Marul" /></label>
            <div className="wm-iki">
              <label>Kategori
                <select value={a.kat || ''} onChange={(e) => setA((x) => ({ ...x, kat: e.target.value || undefined, alt: undefined }))}>
                  <option value="">Varsayılan ({WEB_KATEGORILER.find((k) => k.key === secili.kat)?.ad})</option>
                  {WEB_KATEGORILER.map((k) => <option key={k.key} value={k.key}>{k.ad}</option>)}
                </select>
              </label>
              {a.kat && kat?.altlar.length > 0 && (
                <label>Alt kategori
                  <select value={a.alt || ''} onChange={(e) => set('alt', e.target.value)}>
                    <option value="">Seçin</option>
                    {kat.altlar.filter(([k]) => k !== 'yap').map(([k, ad]) => <option key={k} value={k}>{ad}</option>)}
                  </select>
                </label>
              )}
            </div>
            <label>Yanına iyi gider (en çok 2)
              <div className="wm-iyi">
                {[0, 1].map((i) => (
                  <select key={i} value={(a.iyiGider || [])[i] || ''} onChange={(e) => {
                    const l = [...(a.iyiGider || [])];
                    l[i] = e.target.value;
                    set('iyiGider', l.filter(Boolean));
                  }}>
                    <option value="">—</option>
                    {tumUrunler.filter((u) => u.key !== secili.key).map((u) => <option key={u.key} value={u.key}>{u.ad}</option>)}
                  </select>
                ))}
              </div>
            </label>
          </>
        )}
        {hata && <p className="wm-uyari">{hata}</p>}
        <div className="wm-alt">
          <button onClick={kapat}>Vazgeç</button>
          <button className="wm-kaydet" disabled={kayitta} onClick={tamam}>{kayitta ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </div>
    </div>
  );
}
