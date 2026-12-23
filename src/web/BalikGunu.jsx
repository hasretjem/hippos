import { useEffect, useState } from 'react';
import { Pencil, Upload } from 'lucide-react';
import { fotoYukle } from './webApi';
import { BALIK_GUNLERI, BALIK_VARSAYILAN, balikAyari, balikHali, balikHaliYaz, balikUrunIdleri, balikYemekleri, siradakiBalikGunu } from './balikAyar';

const HALLER = [
  { id: 'acik', ad: 'Yayında', not: 'Müşteri görür ve ayırtabilir' },
  { id: 'dolu', ad: 'Ayırtmalar doldu', not: 'Bu hafta ayırtma kapanır' },
  { id: 'yok', ad: 'Bu hafta balık yok', not: 'Haftaya kendiliğinden açılır' },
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
      <p className="wm-aciklama">Sıradaki: <b>{tarih}</b>. Banner sitede bir gün önce “Yarın”, o gün “Bugün” diye sabahtan çıkar. Ayırtmalar WhatsApp'a mesaj olarak gelir.</p>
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
  async function yukle(dosya) {
    if (!dosya) return;
    setIs('foto'); setHata('');
    try { const yol = await fotoYukle(dosya, 1600); set('foto', yol); } catch (e) { setHata(e.message); } finally { setIs(''); }
  }
  // Kopyalanan fotoğraf doğrudan yapıştırılabilir (Ctrl+V / Cmd+V)
  useEffect(() => {
    const f = (e) => {
      const g = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
      if (g) { e.preventDefault(); yukle(g); }
    };
    window.addEventListener('paste', f);
    return () => window.removeEventListener('paste', f);
  }, []);
  async function bitir() {
    setIs('kayit'); setHata('');
    const y = { ...d };
    ['yarinBaslik', 'yarinAlt', 'bugunBaslik', 'bugunAlt', 'saatBas', 'saatSon'].forEach((k) => { y[k] = String(y[k] || '').trim() || BALIK_VARSAYILAN[k]; });
    if (y.gun !== a.gun) y.hafta = null; // gün değişince eski haftanın "dolu / yok" bilgisi geçersiz
    try { await kaydet(y); kapat(); } catch (e) { setHata(e?.message || 'Kaydedilemedi, tekrar dene.'); setIs(''); }
  }
  const saatHatali = d.saatBas && d.saatSon && d.saatBas >= d.saatSon;
  return (
    <div className="wm-ort" onClick={kapat}>
      <div className="wm-pencere" onClick={(e) => e.stopPropagation()}>
        <h3>Balık Günü</h3>
        {d.foto ? <img className="bgn-foto" src={fotoAdres(d.foto)} alt="Balık Günü fotoğrafı" /> : <p className="wm-aciklama">Henüz fotoğraf yok; banner düz renkli görünür.</p>}
        <label className="wm-kucuk-btn bgn-yukle"><Upload size={16} /> {is === 'foto' ? 'Yükleniyor…' : 'Fotoğrafı değiştir'}
          <input type="file" accept="image/*" hidden disabled={!!is} onChange={(e) => { yukle(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <label>Balık günü hangi gün?<select value={d.gun} onChange={(e) => set('gun', Number(e.target.value))}>{BALIK_GUNLERI.map((g, i) => <option key={g} value={i}>{g}</option>)}</select></label>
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
