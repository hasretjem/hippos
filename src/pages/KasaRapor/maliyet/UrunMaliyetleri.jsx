import { createPortal } from 'react-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import { bugunIso, kisaFirma, malzemeDetayi, maliyetSatirlari, tarihGeriIso } from './maliyetHesap';
import { supabase } from '../../../services/supabase';
import { FaturaAsliPenceresi } from '../../Receteler/FaturaAsli';
import './UrunMaliyetleri.css';

// Raporlar > Ürün Maliyetleri: Fatura Girişi'nden gelen alış fiyatları (iskonto düşülmüş, KDV dahil, kg/lt/adet başına).
const KIYASLAR = [
  ['ilk', 'İlk alış'],
  ['onceki', 'Önceki alış'],
  ['30', '30 gün önce'],
  ['90', '90 gün önce'],
  ['365', '1 yıl önce'],
  ['zam', 'Son zamdan beri'],
  ['tarih', 'Tarih seç'],
];
// Satış fiyatı değişikliklerinin günleri (Toplu Fiyat Güncelleme + tek ürün değişiklikleri): fiyat_gecmisi'nden
function zamGunleri(kayitlar) {
  const m = new Map();
  (kayitlar || []).forEach((r) => {
    const g = new Date(r.zaman).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
    const x = m.get(g) || { gun: g, n: 0, toplu: false };
    x.n += 1;
    if (r.paket_id) x.toplu = true;
    m.set(g, x);
  });
  return [...m.values()].sort((a, b) => (a.gun < b.gun ? 1 : -1));
}
// Firma renkleri: sabit sıra (en çok alım yapılan firma ilk renk)
const RENKLER = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

const para = (n, k = 2) => (n == null ? '—' : new Intl.NumberFormat('tr-TR', { minimumFractionDigits: k, maximumFractionDigits: k }).format(n));
const fiyat = (n) => (n == null ? '—' : new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 }).format(n));
const miktarFmt = (n) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(n || 0);
const tarih = (t) => (t ? `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}` : '—');
const trNorm = (s) => String(s || '').toLocaleLowerCase('tr').normalize('NFC');

function Yuzde({ v, kucuk }) {
  if (v == null) return <span className="um-yz um-yz-yok">—</span>;
  const sinif = Math.abs(v) < 0.5 ? 'sabit' : v > 0 ? 'artti' : 'azaldi';
  const ok = sinif === 'sabit' ? '=' : v > 0 ? '▲' : '▼';
  return (
    <span className={`um-yz um-yz-${sinif} ${kucuk ? 'kucuk' : ''}`}>
      {ok} %{para(Math.abs(v), 1)}
    </span>
  );
}

export default function UrunMaliyetleri() {
  const [veri, setVeri] = useState(null);
  const [hata, setHata] = useState('');
  const [yukleniyor, setYukleniyor] = useState(false);
  const [kiyas, setKiyas] = useState('ilk');
  const [ozelTarih, setOzelTarih] = useState('');
  const [arama, setArama] = useState('');
  const [siralama, setSiralama] = useState({ kolon: 'yuzde', azalan: true });
  const [detay, setDetay] = useState(null);

  async function yukle() {
    setYukleniyor(true);
    try {
      const r = await fetch('/api/recete?resource=maliyetTablosu');
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Sunucu hatası (${r.status})`);
      setVeri(j);
      setHata('');
    } catch (e) {
      setHata(e.message);
    } finally {
      setYukleniyor(false);
    }
  }
  useEffect(() => {
    yukle();
  }, []);

  // "Son zamdan beri": zam gününden ÖNCEKİ son alışla kıyaslanır. Tarih fatura tarihidir — zamdan sonra girilen
  // eski tarihli fatura, zam öncesine sayılır, filtreyi bozmaz.
  const [zamlar, setZamlar] = useState([]);
  const [zamGun, setZamGun] = useState('');
  useEffect(() => {
    supabase.from('fiyat_gecmisi').select('zaman, paket_id').order('zaman', { ascending: false }).limit(3000)
      .then(({ data }) => {
        const l = zamGunleri(data);
        setZamlar(l);
        const sonToplu = l.find((x) => x.toplu) || l[0];
        if (sonToplu) setZamGun(sonToplu.gun);
      });
  }, []);
  const kiyasGercek = kiyas === 'zam' ? 'tarih' : kiyas;
  const tarihGercek = kiyas === 'zam' ? (zamGun ? tarihGeriIso(1, zamGun) : null) : ozelTarih || null;
  const { satirlar, alissiz } = useMemo(() => maliyetSatirlari(veri, { kiyas: kiyasGercek, ozelTarih: tarihGercek }), [veri, kiyasGercek, tarihGercek]);

  const gorunen = useMemo(() => {
    const q = trNorm(arama);
    const l = q ? satirlar.filter((s) => trNorm(s.ad).includes(q) || s.liste.some((a) => trNorm(a.fi).includes(q))) : satirlar.slice();
    const deger = {
      ad: (s) => s.ad,
      son: (s) => s.son.f,
      tarih: (s) => s.son.t,
      firma: (s) => s.son.fi,
      kiyas: (s) => (s.kiyas ? s.kiyas.f : null),
      yuzde: (s) => s.yuzde,
      ucuz: (s) => (s.enUcuz ? s.enUcuz.f : null),
      ort: (s) => s.ortalama,
      adet: (s) => s.alisSayisi,
      tutar: (s) => s.toplamTutar,
    }[siralama.kolon];
    l.sort((a, b) => {
      const x = deger(a);
      const y = deger(b);
      if (x == null && y == null) return a.ad.localeCompare(b.ad, 'tr');
      if (x == null) return 1;
      if (y == null) return -1;
      const c = typeof x === 'string' ? x.localeCompare(y, 'tr') : x - y;
      return siralama.azalan ? -c : c;
    });
    return l;
  }, [satirlar, arama, siralama]);

  const kpi = useMemo(() => {
    const sinir30 = new Date(Date.now() - 30 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
    let tutar30 = 0;
    (veri?.alislar || []).forEach((a) => {
      if (a.t >= sinir30 && a.tt > 0) tutar30 += a.tt;
    });
    const artan = satirlar.filter((s) => s.yuzde != null && s.yuzde >= 0.5).length;
    const azalan = satirlar.filter((s) => s.yuzde != null && s.yuzde <= -0.5).length;
    const enCok = satirlar.filter((s) => s.yuzde != null).sort((a, b) => b.yuzde - a.yuzde)[0];
    return { tutar30, artan, azalan, enCok };
  }, [veri, satirlar]);

  const basKolon = (kolon, etiket, sinif = '') => (
    <th
      className={`${sinif} um-sirala ${siralama.kolon === kolon ? 'on' : ''}`}
      onClick={() => setSiralama((o) => ({ kolon, azalan: o.kolon === kolon ? !o.azalan : kolon !== 'ad' && kolon !== 'firma' }))}
    >
      {etiket}
      {siralama.kolon === kolon ? (siralama.azalan ? ' ↓' : ' ↑') : ''}
    </th>
  );

  const kiyasEtiket = kiyas === 'tarih' ? (ozelTarih ? tarih(ozelTarih) : 'seçilen tarih') : kiyas === 'zam' ? (zamGun ? `${tarih(zamGun)} zammı öncesi` : 'zam kaydı yok') : KIYASLAR.find((k) => k[0] === kiyas)[1].toLocaleLowerCase('tr');

  return (
    <main className="um-govde">
      <section className="um-ust">
        <div className="um-kpiler">
          <div className="um-kpi">
            <span>Takip edilen malzeme</span>
            <b>{satirlar.length}</b>
            <small>{alissiz.length ? `${alissiz.length} malzemenin henüz alışı yok` : 'tümünün alışı var'}</small>
          </div>
          <div className="um-kpi">
            <span>Son 30 gün alış</span>
            <b>{para(kpi.tutar30, 0)} ₺</b>
            <small>eşlenmiş kalemler, KDV dahil</small>
          </div>
          <div className="um-kpi">
            <span>Kıyas: {kiyasEtiket}</span>
            <b>
              <em className="um-k-artti">▲ {kpi.artan}</em> <em className="um-k-azaldi">▼ {kpi.azalan}</em>
            </b>
            <small>fiyatı artan / düşen malzeme</small>
          </div>
          <div className="um-kpi">
            <span>En çok artan</span>
            <b>{kpi.enCok && kpi.enCok.yuzde > 0 ? kpi.enCok.ad : '—'}</b>
            <small>{kpi.enCok && kpi.enCok.yuzde > 0 ? `%${para(kpi.enCok.yuzde, 1)} · ${fiyat(kpi.enCok.kiyas.f)} → ${fiyat(kpi.enCok.son.f)} ₺/${kpi.enCok.birim}` : 'artış yok'}</small>
          </div>
        </div>
        <div className="um-filtre">
          <span className="um-etiket">Karşılaştır:</span>
          {KIYASLAR.map(([k, e]) => (
            <button key={k} type="button" className={`um-chip ${kiyas === k ? 'on' : ''}`} onClick={() => setKiyas(k)}>
              {e}
            </button>
          ))}
          {kiyas === 'tarih' && <input type="date" className="um-tarih" value={ozelTarih} max={bugunIso()} onChange={(e) => setOzelTarih(e.target.value)} />}
          {kiyas === 'zam' && (
            zamlar.length ? (
              <select className="um-tarih" value={zamGun} onChange={(e) => setZamGun(e.target.value)} title="Satış fiyatlarının değiştiği günler">
                {zamlar.map((z) => <option key={z.gun} value={z.gun}>{tarih(z.gun)} · {z.toplu ? 'toplu zam' : 'tek ürün'} ({z.n} ürün)</option>)}
              </select>
            ) : <span className="um-etiket">Henüz fiyat değişikliği kaydı yok</span>
          )}
          <span className="um-bosluk" />
          <label className="um-ara">
            <Search size={16} />
            <input value={arama} onChange={(e) => setArama(e.target.value)} placeholder="Malzeme veya firma ara" />
            {arama && (
              <button type="button" onClick={() => setArama('')} aria-label="Temizle">
                <X size={14} />
              </button>
            )}
          </label>
          <button type="button" className="um-btn" onClick={yukle} disabled={yukleniyor}>
            <RefreshCw size={16} className={yukleniyor ? 'um-don' : ''} /> Yenile
          </button>
        </div>
      </section>

      {hata && <div className="um-hata">{hata}</div>}
      {!veri && !hata && <div className="um-bos">Yükleniyor…</div>}
      {veri && satirlar.length === 0 && (
        <div className="um-bos">Henüz alış fiyatı yok. Ayarlar › Fatura Girişi'nden fatura zip'ini yükleyip kalemleri eşleyin.</div>
      )}

      {veri && satirlar.length > 0 && (
        <div className="um-tablo-kap">
          <table className="um-tablo um-t-ana">
            <thead>
              <tr>
                {basKolon('ad', 'Malzeme')}
                {basKolon('tarih', 'Son alış')}
                {basKolon('firma', 'Firma')}
                {basKolon('son', 'Son fiyat', 'sayi')}
                {basKolon('kiyas', `Fiyat (${kiyasEtiket})`, 'sayi')}
                {basKolon('yuzde', 'Değişim', 'sayi')}
                {basKolon('ucuz', 'En ucuz (90 gün)', 'sayi')}
                {basKolon('ort', 'Ort. fiyat', 'sayi')}
                {basKolon('adet', 'Alış', 'sayi')}
                {basKolon('tutar', 'Toplam', 'sayi')}
              </tr>
            </thead>
            <tbody>
              {gorunen.map((s) => (
                <tr key={s.id} onClick={() => setDetay(s)}>
                  <td>
                    <b>{s.ad}</b>
                    <small>{s.birim}</small>
                  </td>
                  <td>{tarih(s.son.t)}</td>
                  <td className="um-firma" title={s.son.fi}>{kisaFirma(s.son.fi) || '—'}</td>
                  <td className="sayi">
                    <b>{fiyat(s.son.f)} ₺</b>
                    <small>/{s.birim}</small>
                  </td>
                  <td className="sayi">
                    {s.kiyas ? (
                      <>
                        {fiyat(s.kiyas.f)} ₺<small>{tarih(s.kiyas.t)}</small>
                      </>
                    ) : (
                      <span className="um-soluk">—</span>
                    )}
                  </td>
                  <td className="sayi">
                    <Yuzde v={s.yuzde} />
                  </td>
                  <td className="sayi">
                    {s.enUcuz ? (
                      <>
                        {fiyat(s.enUcuz.f)} ₺<small className="um-firma" title={s.enUcuz.fi}>{kisaFirma(s.enUcuz.fi)}</small>
                      </>
                    ) : (
                      <span className="um-soluk">—</span>
                    )}
                  </td>
                  <td className="sayi">{s.ortalama != null ? `${fiyat(s.ortalama)} ₺` : '—'}</td>
                  <td className="sayi">{s.alisSayisi}</td>
                  <td className="sayi">{para(s.toplamTutar, 0)} ₺</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="um-not">
            Fiyatlar faturadaki kalem tutarından hesaplanır: iskontolar düşülmüş, KDV dahil, {`kg / lt / adet`} başına. Satıra tıklayınca fiyat geçmişi açılır.
          </p>
        </div>
      )}

      {detay && <MalzemeDetay satir={detay} onKapat={() => setDetay(null)} />}
    </main>
  );
}

function MalzemeDetay({ satir, onKapat }) {
  const d = useMemo(() => malzemeDetayi(satir), [satir]);
  const renk = useMemo(() => new Map(d.firmalar.map((f, i) => [f.ad, i < RENKLER.length ? RENKLER[i] : '#868e96'])), [d]);
  const ilkSon = satir.liste.length > 1 ? ((satir.son.f - satir.ilk.f) / satir.ilk.f) * 100 : null;
  const [asli, setAsli] = useState(null);

  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onKapat();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onKapat]);

  // Pencere body'ye taşınır: sayfa kabuğu (kr-shell) kendi katmanında olduğu için alt menünün üstüne çıkamıyordu
  return createPortal(
    <div className="um-perde" onClick={onKapat}>
      <div className="um-modal" onClick={(e) => e.stopPropagation()}>
        <header className="um-m-bas">
          <div>
            <h2>{satir.ad}</h2>
            <small>
              {satir.alisSayisi} alış · {satir.firmaSayisi} firma · {tarih(satir.ilk.t)} – {tarih(satir.son.t)}
              {satir.kullanan.length ? ` · kullanıldığı ürünler: ${satir.kullanan.join(', ')}` : ''}
            </small>
          </div>
          <button type="button" className="um-kapat" onClick={onKapat} aria-label="Kapat">
            <X size={20} />
          </button>
        </header>

        <div className="um-m-kpiler">
          <div>
            <span>Son fiyat</span>
            <b>{fiyat(satir.son.f)} ₺/{satir.birim}</b>
            <small title={satir.son.fi}>{kisaFirma(satir.son.fi)} · {tarih(satir.son.t)}</small>
          </div>
          <div>
            <span>İlk alıştan bu yana</span>
            <b>
              <Yuzde v={ilkSon} />
            </b>
            <small>{fiyat(satir.ilk.f)} ₺ · {tarih(satir.ilk.t)}</small>
          </div>
          <div>
            <span>En düşük / en yüksek</span>
            <b>
              {fiyat(d.min)} / {fiyat(d.maks)} ₺
            </b>
            <small>tüm alışlar</small>
          </div>
          <div>
            <span>Ortalama (miktar ağırlıklı)</span>
            <b>{satir.ortalama != null ? `${fiyat(satir.ortalama)} ₺` : '—'}</b>
            <small>
              {miktarFmt(satir.toplamMiktar)} {satir.birim} · {para(satir.toplamTutar, 0)} ₺
            </small>
          </div>
        </div>

        <FiyatGrafigi liste={satir.liste} birim={satir.birim} renk={renk} firmalar={d.firmalar} />

        <h3 className="um-m-alt">Firma karşılaştırması</h3>
        <div className="um-tablo-kap kucuk">
          <table className="um-tablo um-t-firma">
            <thead>
              <tr>
                <th>Firma</th>
                <th>Faturadaki ürün adı</th>
                <th className="sayi">Alış</th>
                <th className="sayi">Son fiyat</th>
                <th className="sayi">Ortalama</th>
                <th className="sayi">En düşük</th>
                <th className="sayi">En yüksek</th>
                <th>Son alış</th>
              </tr>
            </thead>
            <tbody>
              {d.firmalar
                .slice()
                .sort((a, b) => (a.son.f || 0) - (b.son.f || 0))
                .map((f) => (
                  <tr key={f.ad} className="durgun">
                    <td title={f.ad}>
                      <i className="um-nokta" style={{ background: renk.get(f.ad) }} />
                      {kisaFirma(f.ad)}
                    </td>
                    <td className="um-urunadi">{f.urunAdlari.length ? f.urunAdlari.join(' · ') : '—'}</td>
                    <td className="sayi">{f.adet}</td>
                    <td className="sayi">
                      <b>{fiyat(f.son.f)} ₺</b>
                    </td>
                    <td className="sayi">{f.ortalama != null ? `${fiyat(f.ortalama)} ₺` : '—'}</td>
                    <td className="sayi">{fiyat(f.min)} ₺</td>
                    <td className="sayi">{fiyat(f.maks)} ₺</td>
                    <td>{tarih(f.son.t)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        <h3 className="um-m-alt">Tüm alışlar</h3>
        <div className="um-tablo-kap kucuk">
          <table className="um-tablo um-t-alis">
            <thead>
              <tr>
                <th>Tarih</th>
                <th>Firma</th>
                <th>Faturadaki ürün adı</th>
                <th>Fatura no</th>
                <th className="sayi">Miktar</th>
                <th className="sayi">Tutar</th>
                <th className="sayi">Liste</th>
                <th className="sayi">İndirim</th>
                <th className="sayi">Ödenen</th>
                <th className="sayi">Değişim</th>
              </tr>
            </thead>
            <tbody>
              {d.alimlar.map((a) => (
                <tr key={a.id} className="durgun">
                  <td>{tarih(a.t)}</td>
                  <td title={a.fi}>
                    <i className="um-nokta" style={{ background: renk.get(a.fi || '(firma yok)') }} />
                    {kisaFirma(a.fi) || '—'}
                  </td>
                  <td className="um-urunadi">{a.ua || (a.k === 'elle' ? 'elle girildi' : '—')}</td>
                  <td className="um-faturano">{a.e ? <button type="button" className="um-fatura-ac" onClick={() => setAsli(a)} title="Faturanın aslını aç">📄 {a.no || 'fatura'}</button> : a.no || '—'}</td>
                  <td className="sayi">{a.q != null ? `${miktarFmt(a.q)} ${satir.birim}` : '—'}</td>
                  <td className="sayi">{a.tt != null ? `${para(a.tt)} ₺` : '—'}</td>
                  <td className="sayi um-soluk-yazi">{a.lf > 0 ? `${fiyat(a.lf)} ₺` : '—'}</td>
                  <td className="sayi">{a.io > 0 ? <span className="um-indirim">%{para(a.io, 1)}</span> : <span className="um-soluk">—</span>}</td>
                  <td className="sayi">
                    <b>{fiyat(a.f)} ₺</b>
                  </td>
                  <td className="sayi">
                    <Yuzde v={a.degisim} kucuk />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {asli && <FaturaAsliPenceresi ettn={asli.e} siraNo={asli.sn} onKapat={() => setAsli(null)} />}
      </div>
    </div>,
    document.body,
  );
}

// Tek eksenli fiyat-zaman grafiği: gri çizgi tüm alışları sırayla bağlar, noktalar firmaya göre renkli.
function FiyatGrafigi({ liste, birim, renk, firmalar }) {
  const [hover, setHover] = useState(null);
  const svgRef = useRef(null);
  const G = 760;
  const Y = 260;
  const P = { sol: 64, sag: 18, ust: 16, alt: 34 };
  const gun = (t) => Date.parse(`${t}T00:00:00Z`) / 86400000;
  const xs = liste.map((a) => gun(a.t));
  let x0 = Math.min(...xs);
  let x1 = Math.max(...xs);
  if (x1 - x0 < 1) {
    x0 -= 3;
    x1 += 3;
  }
  const fiyatlar = liste.map((a) => a.f);
  const yMin = Math.min(...fiyatlar);
  const yMax = Math.max(...fiyatlar);
  const pay = (yMax - yMin) * 0.15 || yMax * 0.1 || 1;
  const a0 = Math.max(0, yMin - pay);
  const a1 = yMax + pay;
  const px = (v) => P.sol + ((v - x0) / (x1 - x0)) * (G - P.sol - P.sag);
  const py = (v) => Y - P.alt - ((v - a0) / (a1 - a0)) * (Y - P.ust - P.alt);
  const noktalar = liste.map((a) => ({ a, x: px(gun(a.t)), y: py(a.f) }));
  const yTik = [0, 1, 2, 3, 4].map((i) => a0 + ((a1 - a0) * i) / 4);
  const xTik = [0, 1, 2, 3].map((i) => x0 + ((x1 - x0) * i) / 3);
  const gunTarih = (g) => {
    const d = new Date(g * 86400000);
    return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCFullYear()).slice(2)}`;
  };

  function fareHareket(e) {
    const r = svgRef.current.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * G;
    let en = null;
    noktalar.forEach((n) => {
      const d = Math.abs(n.x - mx);
      if (!en || d < en.d) en = { ...n, d };
    });
    setHover(en);
  }

  return (
    <div className="um-grafik">
      {firmalar.length > 1 && (
        <div className="um-lejant">
          {firmalar.map((f) => (
            <span key={f.ad} title={f.ad}>
              <i className="um-nokta" style={{ background: renk.get(f.ad) }} />
              {kisaFirma(f.ad)}
            </span>
          ))}
        </div>
      )}
      <div className="um-svg-kap">
        <svg ref={svgRef} viewBox={`0 0 ${G} ${Y}`} onMouseMove={fareHareket} onMouseLeave={() => setHover(null)} role="img" aria-label={`Fiyat geçmişi (₺/${birim})`}>
          {yTik.map((v, i) => (
            <g key={i}>
              <line x1={P.sol} x2={G - P.sag} y1={py(v)} y2={py(v)} stroke="#e9ecef" strokeWidth="1" />
              <text x={P.sol - 8} y={py(v) + 4} textAnchor="end" className="um-eksen">
                {fiyat(v)}
              </text>
            </g>
          ))}
          {xTik.map((v, i) => (
            <text key={i} x={px(v)} y={Y - 10} textAnchor={i === 0 ? 'start' : i === 3 ? 'end' : 'middle'} className="um-eksen">
              {gunTarih(v)}
            </text>
          ))}
          <text x={6} y={12} className="um-eksen">₺/{birim}</text>
          {noktalar.length > 1 && <polyline points={noktalar.map((n) => `${n.x},${n.y}`).join(' ')} fill="none" stroke="#adb5bd" strokeWidth="2" strokeLinejoin="round" />}
          {hover && <line x1={hover.x} x2={hover.x} y1={P.ust} y2={Y - P.alt} stroke="#495057" strokeWidth="1" strokeDasharray="3 3" />}
          {noktalar.map((n) => (
            <circle key={n.a.id} cx={n.x} cy={n.y} r={hover && hover.a.id === n.a.id ? 7 : 5} fill={renk.get(n.a.fi || '(firma yok)')} stroke="#fff" strokeWidth="2" />
          ))}
        </svg>
        {hover && (
          <div
            className="um-ipucu"
            style={{
              left: `${(hover.x / G) * 100}%`,
              top: `${(hover.y / Y) * 100}%`,
              transform: `translate(${hover.x / G < 0.25 ? '-8%' : hover.x / G > 0.75 ? '-92%' : '-50%'}, ${hover.y / Y < 0.35 ? '14px' : 'calc(-100% - 12px)'})`,
            }}
          >
            <b>
              {fiyat(hover.a.f)} ₺/{birim}
            </b>
            <span>{tarih(hover.a.t)} · {kisaFirma(hover.a.fi) || '—'}</span>
            {hover.a.ua && <span className="um-ipucu-ad">{hover.a.ua}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
