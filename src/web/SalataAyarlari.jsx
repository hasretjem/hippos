import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Image as ImageIcon, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { fotoYukle } from './webApi';
import { SALATA_VARSAYILAN, hazirSalataVarsayilanFoto, menudenVarsayilan, salataAyari, varsayilanYer } from './webMenu';
import './SalataAyarlari.css';

// Site Ayarları › Kendi Salatanı Yap: sitedeki salata ekranının malzemeleri ve fotoğrafları.
// Üç liste (ücretsiz, ücretli, soslar) + hazır salataların fotoğrafları. Hepsi tek "Kaydet" ile kaydedilir.
const GRUPLAR = [
  ['ucretsiz', 'Ücretsiz malzemeler', 'Müşteri istediği kadar seçer, fiyatı yok.'],
  ['ucretli', 'Ücretli malzemeler', 'Fiyatı, tükendi ve kalan adet bağlı Hippos ürününden gelir. Sipariş de o ürünle düşer.'],
  ['soslar', 'Soslar', 'Hippos ürünü seçilirse ücretli olur, seçilmezse ücretsizdir.'],
];

export default function SalataAyarlari({ ayarlar, products, menu, adres, kaydet }) {
  const kayitli = useMemo(() => salataAyari(ayarlar), [ayarlar]);
  const [a, setA] = useState(kayitli);
  const [kayitta, setKayitta] = useState(false);
  const [durum, setDurum] = useState('');
  const [yukleniyor, setYukleniyor] = useState(null);
  useEffect(() => { setA(kayitli); }, [kayitli]);
  const degisti = JSON.stringify(a) !== JSON.stringify(kayitli);

  // Hippos ürünleri, kategoriye göre (ücretli ve sos bağlamak için)
  const urunGruplari = useMemo(() => {
    const m = new Map();
    products.filter((p) => !p.isAzVariant && Number(p.fiyat) > 0).forEach((p) => {
      const k = p.kategori || 'Diğer';
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(p);
    });
    m.forEach((l) => l.sort((x, y) => String(x.ad).localeCompare(String(y.ad), 'tr')));
    return [...m.entries()].sort((x, y) => x[0].localeCompare(y[0], 'tr'));
  }, [products]);
  const byId = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);
  const hazirlar = useMemo(() => (menu?.urunler || []).filter((u) => u.kat === 'salata'), [menu]);
  // Sıcak yemekler (Hippos › YEMEKLER): bugün menüde olanlar önce
  const [sadeceBugun, setSadeceBugun] = useState(true);
  const [ara, setAra] = useState('');
  const yemekler = useMemo(() => products
    .filter((p) => p.kategori === 'YEMEKLER' && !p.isAzVariant && Number(p.fiyat) > 0)
    .map((p) => {
      const ay = ayarlar[`p:${p.id}`] || {};
      const alt = ay.alt || varsayilanYer(p)?.[1] || null;
      const azFiyat = p.azPorsiyon && p.azFiyat ? Number(p.azFiyat) : null;
      return { p, bugun: String(p.durum || '').toUpperCase() === 'AKTIF', azFiyat, v: menudenVarsayilan(p.ad, alt, azFiyat) };
    })
    .sort((x, y) => (y.bugun - x.bugun) || String(x.p.ad).localeCompare(String(y.p.ad), 'tr')), [products, ayarlar]);
  const yemekDegis = (id, v, deg) => setA((x) => ({ ...x, menuden: { ...x.menuden, [id]: { ...v, ...(x.menuden[id] || {}), ...deg } } }));

  const satirDegis = (g, i, deg) => setA((x) => ({ ...x, [g]: x[g].map((s, j) => (j === i ? { ...s, ...deg } : s)) }));
  const tasi = (g, i, yon) => setA((x) => {
    const l = [...x[g]];
    const j = i + yon;
    if (j < 0 || j >= l.length) return x;
    [l[i], l[j]] = [l[j], l[i]];
    return { ...x, [g]: l };
  });
  const sil = (g, i) => {
    if (!window.confirm(`"${a[g][i].ad}" listeden silinsin mi? Gizlemek istersen göz düğmesini kullanabilirsin.`)) return;
    setA((x) => ({ ...x, [g]: x[g].filter((_, j) => j !== i) }));
  };
  const ekle = (g) => setA((x) => {
    const sira = Math.max(0, ...['ucretsiz', 'ucretli'].flatMap((k) => x[k].map((s) => Number(s.katSira) || 0)));
    const yeni = { key: `m${Date.now().toString(36)}`, ad: '', ...(g === 'soslar' ? {} : { katSira: g === 'ucretsiz' ? sira + 0.1 : sira + 1 }) };
    return { ...x, [g]: [...x[g], yeni] };
  });

  async function fotoSec(e, g, i, alan) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setYukleniyor(`${g}${i}${alan}`);
    setDurum('');
    try {
      // Kase görselleri şeffaf kalır (PNG yükle); seçim fotoğrafı kare görünür
      const yol = await fotoYukle(f, alan === 'secim' ? 768 : 1024);
      satirDegis(g, i, { [alan]: yol });
    } catch (err) {
      setDurum(err.message || 'Fotoğraf yüklenemedi');
    } finally {
      setYukleniyor(null);
    }
  }
  async function yemekFotoSec(e, id, v, alan) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setYukleniyor(`y${id}${alan}`);
    setDurum('');
    try {
      const yol = await fotoYukle(f, alan === 'secim' ? 768 : 1024);
      yemekDegis(id, v, { [alan]: yol });
    } catch (err) {
      setDurum(err.message || 'Fotoğraf yüklenemedi');
    } finally {
      setYukleniyor(null);
    }
  }
  async function hazirFotoSec(e, key) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setYukleniyor(`h${key}`);
    setDurum('');
    try {
      const yol = await fotoYukle(f, 1024);
      setA((x) => ({ ...x, hazirFoto: { ...x.hazirFoto, [key]: yol } }));
    } catch (err) {
      setDurum(err.message || 'Fotoğraf yüklenemedi');
    } finally {
      setYukleniyor(null);
    }
  }
  async function kaydetTik() {
    const bos = ['ucretsiz', 'ucretli', 'soslar'].flatMap((g) => a[g]).find((s) => !String(s.ad || '').trim());
    if (bos) { setDurum('Adı boş bir malzeme var. Adını yaz ya da sil.'); return; }
    const bagsiz = a.ucretli.find((s) => !s.urunId);
    if (bagsiz) { setDurum(`"${bagsiz.ad}" için bir Hippos ürünü seç.`); return; }
    setKayitta(true);
    setDurum('');
    try {
      await kaydet('salata', a);
      setDurum('Kaydedildi. Site birkaç saniye içinde güncellenir.');
    } catch (err) {
      setDurum(err.message || 'Kaydedilemedi');
    } finally {
      setKayitta(false);
    }
  }

  const Foto = ({ g, i, alan, src, etiket, yuvarlak }) => (
    <label className={`sa-foto ${yuvarlak ? 'yuvarlak' : ''}`} title={etiket}>
      {yukleniyor === `${g}${i}${alan}` ? <span className="sa-foto-bos">…</span>
        : src ? <img src={adres(src)} alt="" /> : <span className="sa-foto-bos"><ImageIcon size={18} /></span>}
      <small>{etiket}</small>
      <input type="file" accept="image/*" hidden onChange={(e) => fotoSec(e, g, i, alan)} />
    </label>
  );
  const UrunSec = ({ deger, onChange, bos }) => (
    <select className="sa-urun" value={deger ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{bos}</option>
      {urunGruplari.map(([k, l]) => (
        <optgroup key={k} label={k}>
          {l.map((p) => <option key={p.id} value={p.id}>{p.ad} · {Number(p.fiyat)} ₺</option>)}
        </optgroup>
      ))}
    </select>
  );

  return (
    <div className="sa">
      {GRUPLAR.map(([g, baslik, aciklama]) => (
        <div key={g} className="sa-grup">
          <h3>{baslik}</h3>
          <p className="wm-aciklama">{aciklama}</p>
          {a[g].map((s, i) => (
            <div key={s.key} className={`sa-satir ${s.gizli ? 'gizli' : ''}`}>
              <Foto g={g} i={i} alan="secim" src={s.secim || (s.urunId && ayarlar[`p:${s.urunId}`]?.foto)} etiket="Seçim" yuvarlak />
              <div className="sa-orta">
                <input className="sa-ad" value={s.ad} placeholder="Malzemenin adı" onChange={(e) => satirDegis(g, i, { ad: e.target.value })} />
                {g === 'ucretli' && (
                  <>
                    <UrunSec deger={s.urunId} bos="Hippos ürünü seç…" onChange={(v) => satirDegis(g, i, { urunId: v })} />
                    <UrunSec deger={s.urunIdBuyuk} bos="Büyük kasede de aynı ürün" onChange={(v) => satirDegis(g, i, { urunIdBuyuk: v })} />
                    <label className="sa-kutu"><input type="checkbox" checked={!!s.adetli} onChange={(e) => satirDegis(g, i, { adetli: e.target.checked })} /> Adetle satılır (dokundukça artar)</label>
                  </>
                )}
                {g === 'soslar' && <UrunSec deger={s.urunId} bos="Ücretsiz sos" onChange={(v) => satirDegis(g, i, { urunId: v })} />}
                {g !== 'soslar' && s.urunId && byId.get(String(s.urunId)) == null && <small className="sa-uyari">Bağlı ürün Hippos'ta bulunamadı</small>}
              </div>
              <Foto g={g} i={i} alan={s.adetli ? 'kenar' : 'kat'} src={s.adetli ? s.kenar : s.kat} etiket={s.adetli ? 'Kasede 1 adet' : 'Kasede'} />
              <div className="sa-dugmeler">
                <button type="button" title="Yukarı" onClick={() => tasi(g, i, -1)} disabled={i === 0}><ArrowUp size={16} /></button>
                <button type="button" title="Aşağı" onClick={() => tasi(g, i, 1)} disabled={i === a[g].length - 1}><ArrowDown size={16} /></button>
                <button type="button" title={s.gizli ? 'Sitede göster' : 'Sitede gizle'} onClick={() => satirDegis(g, i, { gizli: !s.gizli })}>{s.gizli ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                <button type="button" title="Sil" onClick={() => sil(g, i)}><Trash2 size={16} /></button>
              </div>
            </div>
          ))}
          <button type="button" className="wm-kucuk-btn sa-ekle" onClick={() => ekle(g)}><Plus size={16} /> Ekle</button>
        </div>
      ))}

      <div className="sa-grup">
        <h3>Menüden eklenebilen yemekler</h3>
        <p className="wm-aciklama">Tikli yemek o gün menüdeyse salatada "Lezzetini artır" bölümünde çıkar. <b>Adetle</b> tikliyse adet adet satılır, değilse az porsiyon fiyatıyla.</p>
        <div className="sa-yemek-ust">
          <label className="sa-kutu"><input type="checkbox" checked={sadeceBugun} onChange={(e) => setSadeceBugun(e.target.checked)} /> Sadece bugün menüde olanlar</label>
          <input className="sa-ara" placeholder="Yemek ara…" value={ara} onChange={(e) => setAra(e.target.value)} />
        </div>
        {yemekler.filter(({ p, bugun }) => (!sadeceBugun || bugun) && (!ara.trim() || String(p.ad).toLocaleLowerCase('tr-TR').includes(ara.trim().toLocaleLowerCase('tr-TR')))).map(({ p, bugun, azFiyat, v }) => {
          const k = { ...v, ...(a.menuden[p.id] || {}) };
          const fiyatYazi = k.adetli ? `${Number(p.fiyat)} ₺ / adet` : azFiyat ? `az porsiyon ${azFiyat} ₺` : `${Number(p.fiyat)} ₺`;
          const Yf = ({ alan, src, etiket, yuvarlak }) => (
            <label className={`sa-foto ${yuvarlak ? 'yuvarlak' : ''}`} title={etiket}>
              {yukleniyor === `y${p.id}${alan}` ? <span className="sa-foto-bos">…</span>
                : src ? <img src={adres(src)} alt="" /> : <span className="sa-foto-bos"><ImageIcon size={18} /></span>}
              <small>{etiket}</small>
              <input type="file" accept="image/*" hidden onChange={(e) => yemekFotoSec(e, p.id, v, alan)} />
            </label>
          );
          return (
            <div key={p.id} className={`sa-satir sa-yemek ${k.goster ? '' : 'gizli'}`}>
              <label className="sa-kutu sa-goster"><input type="checkbox" checked={!!k.goster} onChange={(e) => yemekDegis(p.id, v, { goster: e.target.checked })} /></label>
              <div className="sa-orta">
                <b className="sa-yemek-ad">{p.ad} {bugun && <span className="sa-rozet">Bugün menüde</span>}</b>
                <small className="sa-fiyat">{fiyatYazi}</small>
                {k.goster && <label className="sa-kutu"><input type="checkbox" checked={!!k.adetli} onChange={(e) => yemekDegis(p.id, v, { adetli: e.target.checked })} /> Adetle satılır</label>}
              </div>
              {k.goster && <Yf alan="secim" src={k.secim || ayarlar[`p:${p.id}`]?.foto} etiket="Seçim" yuvarlak />}
              {k.goster && <Yf alan={k.adetli ? 'kenar' : 'kat'} src={k.adetli ? k.kenar : k.kat} etiket={k.adetli ? 'Kasede 1 adet' : 'Kasede'} />}
            </div>
          );
        })}
      </div>

      <div className="sa-grup">
        <h3>Hazır salataların fotoğrafları</h3>
        <p className="wm-aciklama">Salatalar menüsündeki hazır salatalar. Fotoğrafa dokunup yenisini yükleyebilirsin.</p>
        <div className="sa-hazir">
          {hazirlar.map((u) => {
            const ozel = a.hazirFoto[u.key];
            const src = ozel || hazirSalataVarsayilanFoto(u.ad) || ayarlar[u.key]?.foto;
            return (
              <div key={u.key} className="sa-hazir-kart">
                <label className="sa-hazir-foto">
                  {yukleniyor === `h${u.key}` ? <span className="sa-foto-bos">…</span> : src ? <img src={adres(src)} alt="" /> : <span className="sa-foto-bos"><ImageIcon size={22} /></span>}
                  <input type="file" accept="image/*" hidden onChange={(e) => hazirFotoSec(e, u.key)} />
                </label>
                <b>{u.ad}</b>
                {ozel && (
                  <button type="button" className="sa-geri" onClick={() => setA((x) => { const h = { ...x.hazirFoto }; delete h[u.key]; return { ...x, hazirFoto: h }; })}>
                    <RotateCcw size={13} /> Eski fotoğraf
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="sa-alt">
        <button type="button" className="wm-kucuk-btn sa-kaydet" disabled={!degisti || kayitta || !!yukleniyor} onClick={kaydetTik}>{kayitta ? 'Kaydediliyor…' : 'Kaydet'}</button>
        {degisti && <button type="button" className="wm-kucuk-btn" onClick={() => { setA(kayitli); setDurum(''); }}>Vazgeç</button>}
        {!degisti && ayarlar.salata && (
          <button type="button" className="wm-kucuk-btn" onClick={() => { if (window.confirm('Malzeme listesi ilk haline dönsün mü? (Kaydet’e basınca geçerli olur)')) setA({ ...SALATA_VARSAYILAN, hazirFoto: a.hazirFoto, menuden: a.menuden }); }}>İlk haline dön</button>
        )}
        {durum && <span className="sa-durum">{durum}</span>}
      </div>
    </div>
  );
}
