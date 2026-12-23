import { useEffect, useRef, useState } from 'react';
import { Pencil, Upload } from 'lucide-react';
import { fotoYukle } from './webApi';
import { BALIK_GUNLERI, BALIK_VARSAYILAN, GRUP_VARSAYILAN, balikAyari, balikHali, balikHaliYaz, balikUrunIdleri, balikYemekleri, grupAyari, siradakiBalikGunu } from './balikAyar';

const HALLER = [
  { id: 'acik', ad: 'Yayında', not: 'Müşteri banner\'ı görür' },
  { id: 'dolu', ad: 'Ayırtmalar doldu', not: 'Bu hafta ayırtma kapanır' },
  { id: 'yok', ad: 'Bu hafta balık yok', not: 'O gün geçene kadar görünmez' },
  { id: 'kapali', ad: 'Kapalı', not: 'Sen açana kadar görünmez' },
];

// Site Ayarları'nın en üstündeki "Balık Günü" kutusu
export default function BalikGunu({ ayarlar, products, kaydet, fotoAdres }) {
  const a = balikAyari(ayarlar);
  const hal = balikHali(a);
  const [duzen, setDuzen] = useState(false);
  const [kayitta, setKayitta] = useState(null);
  const [hata, setHata] = useState('');
  const tarih = new Date(`${siradakiBalikGunu(a.gun)}T12:00:00Z`).toLocaleDateString('tr-TR', { timeZone: 'UTC', day: 'numeric', month: 'long', weekday: 'long' });
  async function halSec(id) {
    if (kayitta || id === hal) return;
    setKayitta(id); setHata('');
    try { await kaydet(balikHaliYaz(a, id)); } catch (e) { setHata(e?.message || 'Kaydedilemedi, tekrar dene.'); } finally { setKayitta(null); }
  }
  return (
    <section className="wm-bolum bgn" id="wm-balik">
      <div className="wm-bolum-ust">
        <h2>🐟 Balık Günü</h2>
        <button type="button" className="wm-kucuk-btn" onClick={() => setDuzen(true)}><Pencil size={16} /> Yazı, fotoğraf, saat</button>
      </div>
      <p className="wm-aciklama">Sıradaki: <b>{tarih}</b>. Banner her gün görünür. Müşteri sadece bir gün önce ({BALIK_GUNLERI[(Number(a.gun) + 6) % 7]}) ayırtabilir, ayırtmalar WhatsApp'a mesaj olarak gelir. Balık günü sipariş menüden verilir.</p>
      <div className="bgn-haller" role="radiogroup" aria-label="Balık Günü durumu">
        {HALLER.map((h) => (
          <button key={h.id} type="button" role="radio" aria-checked={hal === h.id} disabled={!!kayitta} className={`bgn-hal ${h.id} ${hal === h.id ? 'on' : ''}`} onClick={() => halSec(h.id)}>
            <b>{kayitta === h.id ? 'Kaydediliyor…' : h.ad}</b><small>{h.not}</small>
          </button>
        ))}
      </div>
      {hata && <p className="bgn-hata" role="alert">{hata}</p>}
      {duzen && <Duzenle a={a} products={products} kaydet={kaydet} kapat={() => setDuzen(false)} fotoAdres={fotoAdres} />}
    </section>
  );
}

function Duzenle({ a, products, kaydet, kapat, fotoAdres }) {
  const [d, setD] = useState(() => ({ ...a, urunler: balikUrunIdleri(a, products) }));
  const [is, setIs] = useState('');
  const [hata, setHata] = useState('');
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const yemekler = balikYemekleri(products);
  async function bitir() {
    setIs('kayit'); setHata('');
    const y = { ...d };
    ['herBaslik', 'herAlt', 'yarinBaslik', 'yarinAlt', 'bugunBaslik', 'bugunAlt', 'saatBas', 'saatSon'].forEach((k) => { y[k] = String(y[k] || '').trim() || BALIK_VARSAYILAN[k]; });
    if (y.gun !== a.gun) y.hafta = null; // gün değişince eski haftanın "dolu / yok" bilgisi geçersiz
    try { await kaydet(y); kapat(); } catch (e) { setHata(e?.message || 'Kaydedilemedi, tekrar dene.'); setIs(''); }
  }
  const saatHatali = d.saatBas && d.saatSon && d.saatBas >= d.saatSon;
  return (
    <div className="wm-ort" onClick={kapat}>
      <div className="wm-pencere" onClick={(e) => e.stopPropagation()}>
        <h3>Balık Günü</h3>
        <FotoAlani foto={d.foto} fotoAdres={fotoAdres} is={is} setIs={setIs} setHata={setHata} sec={(yol) => set('foto', yol)} />
        <label>Balık günü hangi gün?<select value={d.gun} onChange={(e) => set('gun', Number(e.target.value))}>{BALIK_GUNLERI.map((g, i) => <option key={g} value={i}>{g}</option>)}</select></label>
        <span className="wm-etiket">Diğer günler görünen yazı</span>
        <input aria-label="Diğer günler başlık" maxLength={26} value={d.herBaslik} onChange={(e) => set('herBaslik', e.target.value)} />
        <input aria-label="Diğer günler alt yazı" maxLength={52} value={d.herAlt} onChange={(e) => set('herAlt', e.target.value)} />
        <span className="wm-etiket">Bir gün önce görünen yazı</span>
        <input aria-label="Bir gün önce başlık" maxLength={24} value={d.yarinBaslik} onChange={(e) => set('yarinBaslik', e.target.value)} />
        <input aria-label="Bir gün önce alt yazı" maxLength={60} value={d.yarinAlt} onChange={(e) => set('yarinAlt', e.target.value)} />
        <span className="wm-etiket">Balık günü görünen yazı</span>
        <input aria-label="O gün başlık" maxLength={24} value={d.bugunBaslik} onChange={(e) => set('bugunBaslik', e.target.value)} />
        <input aria-label="O gün alt yazı" maxLength={60} value={d.bugunAlt} onChange={(e) => set('bugunAlt', e.target.value)} />
        <small className="wm-aciklama">Kasada “N adet kaldı” ya da “Tükendi” yaparsan bu yazının yerine kendiliğinden “Son 3 porsiyon kaldı” ya da “Bugünlük tükendi” çıkar.</small>
        <span className="wm-etiket">Müşteri hangi saatlere ayırtabilir?</span>
        <div className="bgn-saat">
          <input type="time" aria-label="İlk saat" value={d.saatBas} onChange={(e) => set('saatBas', e.target.value)} /><span>ile</span>
          <input type="time" aria-label="Son saat" value={d.saatSon} onChange={(e) => set('saatSon', e.target.value)} /><span>arası</span>
        </div>
        {saatHatali && <p className="bgn-hata">İlk saat, son saatten önce olmalı.</p>}
        <span className="wm-etiket">Hangi yemekler? (fiyat kasadan gelir)</span>
        <div className="bgn-yemekler">
          {d.urunler.map((id) => { const p = products.find((x) => String(x.id) === id); return p && <span key={id} className="wm-cip">{p.ad} · {p.fiyat} ₺ <button type="button" aria-label={`${p.ad} çıkar`} onClick={() => set('urunler', d.urunler.filter((x) => x !== id))}>✕</button></span>; })}
        </div>
        <select aria-label="Yemek ekle" value="" onChange={(e) => e.target.value && set('urunler', [...d.urunler, e.target.value])}>
          <option value="">+ Yemek ekle…</option>
          {yemekler.filter((p) => !d.urunler.includes(String(p.id))).map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
        </select>
        {hata && <p className="bgn-hata" role="alert">{hata}</p>}
        <div className="wm-alt">
          <button type="button" onClick={kapat}>Vazgeç</button>
          <button type="button" className="wm-kaydet" disabled={!!is || saatHatali || !d.urunler.length} onClick={bitir}>{is === 'kayit' ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </div>
    </div>
  );
}

// Fotoğraf: dosyadan seçilir ya da pencere açıkken yapıştırılır (Ctrl+V / Cmd+V)
function FotoAlani({ foto, fotoAdres, is, setIs, setHata, sec }) {
  const yukleRef = useRef(null);
  async function yukle(dosya) {
    if (!dosya || is) return;
    setIs('foto'); setHata('');
    try { sec(await fotoYukle(dosya, 1600)); } catch (e) { setHata(e.message); } finally { setIs(''); }
  }
  useEffect(() => { yukleRef.current = yukle; });
  useEffect(() => {
    const f = (e) => {
      const g = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
      if (g) { e.preventDefault(); yukleRef.current(g); }
    };
    window.addEventListener('paste', f);
    return () => window.removeEventListener('paste', f);
  }, []);
  return (
    <>
      {foto ? <img className="bgn-foto" src={fotoAdres(foto)} alt="Banner fotoğrafı" /> : <p className="wm-aciklama">Henüz fotoğraf yok; banner düz renkli görünür.</p>}
      <label className="wm-kucuk-btn bgn-yukle"><Upload size={16} /> {is === 'foto' ? 'Yükleniyor…' : 'Fotoğrafı değiştir'}
        <input type="file" accept="image/*" hidden disabled={!!is} onChange={(e) => { yukle(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      <small className="wm-aciklama">Yazı fotoğrafın üst kısmına gelir; üstü boş ve koyu, yemekleri altta olan yatay fotoğraf en iyi görünür.</small>
    </>
  );
}

// Site Ayarları › Grup siparişi banner'ı (fotoğraf + yazı)
export function GrupBannerAyari({ ayarlar, acik, kaydet, fotoAdres }) {
  const a = grupAyari(ayarlar);
  const [d, setD] = useState(null);
  const [is, setIs] = useState('');
  const [hata, setHata] = useState('');
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  async function bitir() {
    setIs('kayit'); setHata('');
    try {
      await kaydet({ ...d, baslik: d.baslik.trim() || GRUP_VARSAYILAN.baslik, alt: d.alt.trim() || GRUP_VARSAYILAN.alt });
      setD(null);
    } catch (e) { setHata(e?.message || 'Kaydedilemedi, tekrar dene.'); } finally { setIs(''); }
  }
  return (
    <section className="wm-bolum bgn" id="wm-grup">
      <div className="wm-bolum-ust">
        <h2>Grup Siparişi Banner'ı</h2>
        <button type="button" className="wm-kucuk-btn" onClick={() => { setHata(''); setD({ ...a }); }}><Pencil size={16} /> Yazı ve fotoğraf</button>
      </div>
      <p className="wm-aciklama">“{a.baslik}” · {acik ? 'Sitede görünüyor.' : 'Şu an kapalı.'} Açıp kapatmak için yukarıdaki “Site ayarları” düğmesinde “Ana sayfa bannerları”na bak.</p>
      {d && (
        <div className="wm-ort" onClick={() => setD(null)}>
          <div className="wm-pencere" onClick={(e) => e.stopPropagation()}>
            <h3>Grup siparişi banner'ı</h3>
            <FotoAlani foto={d.foto} fotoAdres={fotoAdres} is={is} setIs={setIs} setHata={setHata} sec={(yol) => set('foto', yol)} />
            <label>Başlık<input maxLength={24} value={d.baslik} onChange={(e) => set('baslik', e.target.value)} /></label>
            <label>Alt yazı<input maxLength={52} value={d.alt} onChange={(e) => set('alt', e.target.value)} /></label>
            {hata && <p className="bgn-hata" role="alert">{hata}</p>}
            <div className="wm-alt">
              <button type="button" onClick={() => setD(null)}>Vazgeç</button>
              <button type="button" className="wm-kaydet" disabled={!!is} onClick={bitir}>{is === 'kayit' ? 'Kaydediliyor…' : 'Kaydet'}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
