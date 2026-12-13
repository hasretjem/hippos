import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, TrendingUp, TrendingDown, Plus } from 'lucide-react';
import { ModalKabuk } from '../Muhasebe2/m2Ortak';
import { bugunISO, fiyatFmt, fmt, rcApi, tarihTR, trNorm, TL } from './rcOrtak';

const DONEMLER = [
  ['ay3', '3 ay'],
  ['ay6', '6 ay'],
  ['yil1', '1 yıl'],
  ['ozel', 'Seçilen tarih'],
];

function Degisim({ d }) {
  if (!d) return <span className="rc-sonuk">—</span>;
  if (d.fark === 0 && d.yuzde === 0) return <span className="rc-sonuk">değişmedi</span>;
  const art = d.fark > 0;
  const Ikon = art ? TrendingUp : TrendingDown;
  return (
    <span className={art ? 'rc-kotu' : 'rc-iyi'} title={`${tarihTR(d.oncekiTarih)} tarihli fiyat: ${fiyatFmt(d.onceki)}${d.ilkKayit ? ' (ilk kayıt bu tarihten sonra)' : ''}`}>
      <Ikon size={13} style={{ verticalAlign: '-2px' }} /> {art ? '+' : ''}
      {fiyatFmt(d.fark)} {d.yuzde != null && <small>({art ? '+' : ''}%{fmt(d.yuzde, 1)})</small>}
      {d.ilkKayit && <small className="rc-sonuk"> *</small>}
    </span>
  );
}

export default function HamMaddeler({ onYenile, bildir }) {
  const [liste, setListe] = useState(null);
  const [ara, setAra] = useState('');
  const [ozelTarih, setOzelTarih] = useState('');
  const [sadeceZam, setSadeceZam] = useState(false);
  const [esik, setEsik] = useState(() => {
    try {
      return Number(localStorage.getItem('rc-zam-esik')) || 10;
    } catch {
      return 10;
    }
  });
  const [gecmis, setGecmis] = useState(null); // seçili malzeme
  const [duzenle, setDuzenle] = useState(null);

  const yukle = () =>
    rcApi('malzemeler', { query: ozelTarih ? { bas: ozelTarih } : {} })
      .then((j) => setListe(j.malzemeler))
      .catch((e) => bildir(e.message, true));
  useEffect(() => {
    yukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ozelTarih]);

  const gorunen = useMemo(() => {
    if (!liste) return [];
    const n = trNorm(ara);
    return liste
      .filter((m) => (!n || trNorm(m.ad).includes(n)) && (!sadeceZam || (m.degisim.ay3 && m.degisim.ay3.yuzde >= esik)))
      .sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
  }, [liste, ara, sadeceZam, esik]);

  const zamlilar = liste ? liste.filter((m) => m.degisim.ay3 && m.degisim.ay3.yuzde >= esik).length : 0;

  return (
    <div className="m2-card rc-kart">
      <div className="rc-arac">
        <div className="rc-ara">
          <Search size={15} />
          <input className="m2-input" placeholder="Malzeme ara…" value={ara} onChange={(e) => setAra(e.target.value)} />
        </div>
        <label className="rc-onay" title="Son 3 ayda bu orandan fazla zamlanan malzemeler uyarılır">
          Zam uyarısı ≥ %
          <input
            className="m2-input rc-esik"
            inputMode="numeric"
            value={esik}
            onChange={(e) => {
              const v = Number(e.target.value.replace(/\D/g, '')) || 0;
              setEsik(v);
              try {
                localStorage.setItem('rc-zam-esik', String(v));
              } catch {
                /* tarayıcı depolaması yoksa yalnızca bu oturumda geçerli */
              }
            }}
          />
        </label>
        <label className="rc-onay">
          <input type="checkbox" checked={sadeceZam} onChange={(e) => setSadeceZam(e.target.checked)} /> Yalnızca zamlananlar ({zamlilar})
        </label>
        <label className="rc-onay">
          Karşılaştırma tarihi
          <input className="m2-input rc-tarih" type="date" value={ozelTarih} max={bugunISO()} onChange={(e) => setOzelTarih(e.target.value)} />
        </label>
        <button className="m2-btn mini" onClick={() => setDuzenle({ ad: '', birim: 'kg', fire: 0, tur: 'malzeme', aktif: true })}>
          <Plus size={14} style={{ verticalAlign: '-2px' }} /> Yeni malzeme
        </button>
      </div>

      <div className="m2-table-wrap">
        <table className="m2-table rc-ham-tablo">
          <thead>
            <tr>
              <th>Malzeme</th>
              <th className="sayi">Son fiyat (KDV+iskonto dahil)</th>
              <th>Son alış</th>
              {DONEMLER.map(([k, e]) => (
                <th key={k} className="sayi">{e}{k === 'ozel' && ozelTarih ? ` (${tarihTR(ozelTarih)})` : ''}</th>
              ))}
              <th>Kullanan ürünler</th>
            </tr>
          </thead>
          <tbody>
            {liste === null && (
              <tr><td colSpan={8} className="m2-empty">Yükleniyor…</td></tr>
            )}
            {liste && gorunen.length === 0 && (
              <tr><td colSpan={8} className="m2-empty">Malzeme yok.</td></tr>
            )}
            {gorunen.map((m) => {
              const zam = m.degisim.ay3 && m.degisim.ay3.yuzde >= esik;
              return (
                <tr key={m.id} className={`${m.aktif ? '' : 'oto'} ${zam ? 'rc-zamli' : ''}`}>
                  <td>
                    <button className="rc-link-ad" onClick={() => setGecmis(m)}>{m.ad}</button>
                    {m.tur === 'ambalaj' && <span className="rc-mini-etiket">ambalaj</span>}
                    {m.fire > 0 && <span className="rc-mini-etiket">fire %{fmt(m.fire, 0)}</span>}
                    {!m.aktif && <span className="rc-mini-etiket">pasif</span>}
                  </td>
                  <td className="sayi">{m.fiyat != null ? <b>{fiyatFmt(m.fiyat)} ₺/{m.birim}</b> : <span className="rc-uyari">fiyat yok</span>}</td>
                  <td>{m.fiyatTarihi ? <>{tarihTR(m.fiyatTarihi)}<br /><small className="rc-sonuk">{[m.firma, m.faturaNo].filter(Boolean).join(' · ')}</small></> : '—'}</td>
                  {DONEMLER.map(([k]) => (
                    <td key={k} className="sayi">{k === 'ozel' && !ozelTarih ? <span className="rc-sonuk">tarih seçin</span> : <Degisim d={m.degisim[k]} />}</td>
                  ))}
                  <td title={m.kullanan.join(', ')}>
                    {m.kullanan.length ? (
                      <>
                        <b>{m.kullanan.length}</b> <small className="rc-sonuk">{m.kullanan.slice(0, 2).join(', ')}{m.kullanan.length > 2 ? '…' : ''}</small>
                        {zam && <div className="rc-uyari-metin">Zamdan etkilenir</div>}
                      </>
                    ) : (
                      <span className="rc-sonuk">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="m2-hint">
        Fiyatlar birim başınadır (kg, lt veya adet) ve KDV + iskonto dahildir. Değişim, ilgili tarihteki fiyatla son fiyat arasındadır; * işareti o tarihten önce kayıt olmadığını, ilk kayıtla kıyaslandığını gösterir.
      </p>

      {gecmis && <FiyatGecmisi malzeme={gecmis} onKapat={() => setGecmis(null)} onDegisti={() => { yukle(); onYenile(); }} onDuzenle={() => { setDuzenle({ ...gecmis }); setGecmis(null); }} bildir={bildir} />}
      {duzenle && <MalzemeFormu m={duzenle} onKapat={() => setDuzenle(null)} onKaydedildi={() => { setDuzenle(null); yukle(); onYenile(); }} bildir={bildir} />}
    </div>
  );
}

function FiyatGecmisi({ malzeme, onKapat, onDegisti, onDuzenle, bildir }) {
  const [kayitlar, setKayitlar] = useState(null);
  const [form, setForm] = useState({ fiyat: '', tarih: bugunISO(), firma: '' });
  const yukle = () => rcApi('fiyatGecmisi', { query: { malzemeId: malzeme.id } }).then((j) => setKayitlar(j.kayitlar)).catch((e) => bildir(e.message, true));
  useEffect(() => {
    yukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function ekle() {
    try {
      await rcApi('fiyatEkle', { method: 'POST', body: { malzemeId: malzeme.id, birimFiyat: form.fiyat, tarih: form.tarih, firma: form.firma } });
      setForm({ fiyat: '', tarih: bugunISO(), firma: '' });
      await yukle();
      onDegisti();
    } catch (e) {
      bildir(e.message, true);
    }
  }
  async function sil(id) {
    if (!window.confirm('Bu fiyat kaydı silinsin mi?')) return;
    try {
      await rcApi('fiyatSil', { method: 'POST', body: { id } });
      await yukle();
      onDegisti();
    } catch (e) {
      bildir(e.message, true);
    }
  }

  return (
    <ModalKabuk baslik={`${malzeme.ad} — maliyet geçmişi`} onKapat={onKapat} genis ekSinif="rc-modal">
      <div className="rc-gecmis-ust">
        <span>Birim: <b>{malzeme.birim}</b> · Fire: <b>%{fmt(malzeme.fire, 0)}</b></span>
        <button className="m2-btn sec mini" onClick={onDuzenle}>Malzemeyi düzenle</button>
      </div>
      <div className="m2-table-wrap rc-tablo-kaydir">
        <table className="m2-table rc-gecmis-tablo">
          <thead>
            <tr>
              <th>Alış tarihi</th>
              <th>Kaynak (firma / fatura)</th>
              <th className="sayi">Miktar</th>
              <th className="sayi">Toplam</th>
              <th className="sayi">Birim fiyat</th>
              <th className="sayi">Önceki alışa göre</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {kayitlar === null && <tr><td colSpan={7} className="m2-empty">Yükleniyor…</td></tr>}
            {kayitlar && kayitlar.length === 0 && <tr><td colSpan={7} className="m2-empty">Henüz fiyat yok.</td></tr>}
            {(kayitlar || []).map((k, i) => {
              const onceki = kayitlar[i + 1];
              const fark = onceki ? k.birimFiyat - onceki.birimFiyat : null;
              return (
                <tr key={k.id}>
                  <td className="nowrap">{tarihTR(k.tarih)}</td>
                  <td>{[k.firma, k.faturaNo].filter(Boolean).join(' · ') || <span className="rc-sonuk">{k.kaynak === 'elle' ? 'elle girildi' : k.kaynak === 'eski' ? 'eski kayıt' : '—'}</span>}</td>
                  <td className="sayi">{k.miktar != null ? fmt(k.miktar, 2) : '—'}</td>
                  <td className="sayi">{k.toplamTutar != null ? TL(k.toplamTutar) : '—'}</td>
                  <td className="sayi"><b>{fiyatFmt(k.birimFiyat)}</b></td>
                  <td className="sayi">
                    {fark == null ? <span className="rc-sonuk">ilk kayıt</span> : fark === 0 ? <span className="rc-sonuk">aynı</span> : (
                      <span className={fark > 0 ? 'rc-kotu' : 'rc-iyi'}>{fark > 0 ? '+' : ''}{fiyatFmt(fark)} <small>({fark > 0 ? '+' : ''}%{fmt((fark / onceki.birimFiyat) * 100, 1)})</small></span>
                    )}
                  </td>
                  <td><button className="rc-ikon-btn" onClick={() => sil(k.id)} aria-label="Sil">×</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="rc-fiyat-ekle">
        <b>Elle fiyat ekle</b>
        <input className="m2-input" type="date" value={form.tarih} max={bugunISO()} onChange={(e) => setForm({ ...form, tarih: e.target.value })} />
        <input className="m2-input" placeholder={`TL / ${malzeme.birim} (KDV+iskonto dahil)`} inputMode="decimal" value={form.fiyat} onChange={(e) => setForm({ ...form, fiyat: e.target.value })} />
        <input className="m2-input" placeholder="Firma (isteğe bağlı)" value={form.firma} onChange={(e) => setForm({ ...form, firma: e.target.value })} />
        <button className="m2-btn mini" disabled={!form.fiyat} onClick={ekle}>Ekle</button>
      </div>
    </ModalKabuk>
  );
}

const EMOJILER = ['🥩', '🍗', '🐟', '🧀', '🥚', '🥛', '🥬', '🍅', '🥔', '🧅', '🍋', '🍓', '🥖', '🍞', '🍝', '🍚', '🫒', '🧂', '🌶️', '🍯', '🥤', '☕', '🍵', '🧃', '📦', '🧻', '🧽', '🧴', '🔥', '🛒', '⭐', '🏷️'];

// "1 dilim = 22 g" gibi ölçüler. Reçetede bu malzeme için gram yerine "2 dilim" yazılabilir.
export function OlcuDuzenleyici({ birim, olculer, onDegis }) {
  const taban = { kg: 'g', lt: 'ml', adet: 'adet' }[birim] || 'g';
  const degis = (i, alan, deger) => onDegis(olculer.map((o, j) => (j === i ? { ...o, [alan]: deger } : o)));
  return (
    <div className="rc-olcu-kutu">
      <label className="m2-label">Ölçüler (isteğe bağlı) — reçetede gram yerine dilim, ölçek, tutam yazmak için</label>
      {olculer.map((o, i) => (
        <div key={i} className="rc-olcu-satir">
          <span>1</span>
          <input className="m2-input" value={o.ad} placeholder="dilim" onChange={(e) => degis(i, 'ad', e.target.value)} aria-label="Ölçü adı" />
          <span>=</span>
          <input className="m2-input rc-olcu-miktar" inputMode="decimal" value={o.miktar} placeholder="22" onChange={(e) => degis(i, 'miktar', e.target.value)} aria-label="Ölçü miktarı" />
          <span>{taban}</span>
          <button type="button" className="rc-ikon-btn" aria-label="Ölçüyü sil" onClick={() => onDegis(olculer.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button type="button" className="m2-btn sec mini" onClick={() => onDegis([...olculer, { ad: '', miktar: '' }])}>+ Ölçü ekle</button>
    </div>
  );
}

export function MalzemeFormu({ m, onKapat, onKaydedildi, bildir }) {
  const [f, setF] = useState({ ad: m.ad, birim: m.birim, fire: String(m.fire || 0).replace('.', ','), tur: m.tur, aktif: m.aktif, kategoriId: m.kategoriId || null, ilkFiyat: '' });
  // Ölçüler: "1 dilim = 22 g" — reçetede gram yerine dilim/ölçek/tutam yazabilmek için
  const [olculer, setOlculer] = useState(() => (m.olculer || []).map((o) => ({ ad: o.ad, miktar: String(o.miktar).replace('.', ',') })));
  const [hata, setHata] = useState('');
  const [kategoriler, setKategoriler] = useState(null);
  const [yeniKat, setYeniKat] = useState(null); // { ad, emoji }
  const [katDuzenle, setKatDuzenle] = useState(false);
  // Fiyat geçmişi / reçetede kullanım varsa birim kilitli (eski ₺/kg fiyatlar yanlış anlama gelmesin)
  const fiyatVar = !!m.id && (m.kayitSayisi || 0) > 0;
  const recetede = m.id && m.kullanan && m.kullanan.length ? m.kullanan : [];
  const [birimModu, setBirimModu] = useState(null); // null | 'koru' | 'yenidenEsle'
  const birimKilitli = !!m.id && (recetede.length > 0 || (fiyatVar && !birimModu));
  const [eslemeler, setEslemeler] = useState(null); // bu malzemeye bağlı sözlük eşlemeleri (çarpanlarıyla)
  useEffect(() => {
    if (!fiyatVar) return;
    rcApi('sozluk')
      .then((j) => setEslemeler((j.kayitlar || []).filter((k) => k.malzemeId === m.id && !k.yoksay)))
      .catch(() => setEslemeler([]));
  }, [fiyatVar, m.id]);
  const gecmis = useRef([]); // ad alanı için geri al
  const sonYazma = useRef(0);

  useEffect(() => {
    rcApi('kategoriler')
      .then((j) => setKategoriler(j.kategoriler || []))
      .catch(() => setKategoriler([]));
  }, []);

  const adDegistir = (yeniAd, tekAdim = false) => {
    const simdi = Date.now();
    // Art arda yazılan harfler tek adım sayılır; sil/yapıştır her zaman ayrı adım
    if (tekAdim || simdi - sonYazma.current > 800) gecmis.current.push(f.ad);
    sonYazma.current = tekAdim ? 0 : simdi;
    setF((o) => ({ ...o, ad: yeniAd }));
  };
  const geriAl = () => {
    if (!gecmis.current.length) return;
    const onceki = gecmis.current.pop();
    sonYazma.current = 0;
    setF((o) => ({ ...o, ad: onceki }));
  };
  const yapistir = async () => {
    try {
      const metin = (await navigator.clipboard.readText()).trim();
      if (metin) adDegistir(metin, true);
    } catch {
      setHata('Yapıştırma izni verilmedi. Alana basılı tutup "Yapıştır" diyebilirsiniz.');
    }
  };

  const katSec = (k) => setF((o) => ({ ...o, kategoriId: o.kategoriId === k.id ? null : k.id, tur: o.kategoriId === k.id ? 'malzeme' : k.ambalaj ? 'ambalaj' : 'malzeme' }));
  async function kategoriEkle() {
    if (!yeniKat?.ad?.trim()) return;
    try {
      const j = await rcApi('kategoriKaydet', { method: 'POST', body: { ad: yeniKat.ad, emoji: yeniKat.emoji } });
      setKategoriler((l) => [...(l || []), j.kategori]);
      setF((o) => ({ ...o, kategoriId: j.kategori.id, tur: j.kategori.ambalaj ? 'ambalaj' : 'malzeme' }));
      setYeniKat(null);
      setHata('');
    } catch (e) {
      setHata(e.message);
    }
  }
  async function kategoriSil(k) {
    if (!window.confirm(`"${k.ad}" kategorisi silinsin mi? Bu kategorideki malzemeler kategorisiz kalır, kendileri silinmez.`)) return;
    try {
      await rcApi('kategoriSil', { method: 'POST', body: { id: k.id } });
      setKategoriler((l) => l.filter((x) => x.id !== k.id));
      if (f.kategoriId === k.id) setF((o) => ({ ...o, kategoriId: null }));
    } catch (e) {
      setHata(e.message);
    }
  }

  async function kaydet() {
    try {
      const birimDegisti = m.id && f.birim !== m.birim;
      if (birimDegisti && birimModu === 'koru' && !window.confirm(`"${m.ad}" birimi ${m.birim} → ${f.birim} olacak. ${m.kayitSayisi} fiyat kaydı ve eşlemeler aynen kalacak; çarpanların ${f.birim} biriminde girildiğinden emin misiniz?`)) return;
      if (birimDegisti && birimModu === 'yenidenEsle' && !window.confirm(`"${m.ad}" birimi ${m.birim} → ${f.birim} olacak. ${m.kayitSayisi} fiyat kaydı kaldırılacak; ilgili fatura kalemleri tarih, fatura no ve tutarlarıyla "Eşleme bekleyen" listesine geri dönecek ve "${m.ad}" önerilecek. Faturalar silinmez. Devam edilsin mi?`)) return;
      const j = await rcApi('malzemeKaydet', {
        method: 'POST',
        body: {
          id: m.id, ad: f.ad, birim: f.birim, fireYuzde: f.fire, tur: f.tur, aktif: f.aktif, kategoriId: f.kategoriId,
          birimModu: birimDegisti ? birimModu : null,
          olculer: olculer.filter((o) => o.ad.trim() || o.miktar.trim()),
          ...(!m.id && f.ilkFiyat.trim() ? { ilkFiyat: f.ilkFiyat } : {}),
        },
      });
      onKaydedildi(j.id);
    } catch (e) {
      setHata(e.message);
    }
  }
  async function sil() {
    if (!window.confirm(`"${m.ad}" ve fiyat geçmişi silinsin mi?`)) return;
    try {
      await rcApi('malzemeSil', { method: 'POST', body: { id: m.id } });
      bildir('Malzeme silindi');
      onKaydedildi(null);
    } catch (e) {
      setHata(e.message);
    }
  }
  return (
    <ModalKabuk baslik={m.id ? 'Malzemeyi düzenle' : 'Yeni malzeme'} onKapat={onKapat}>
      <label className="m2-label">Ad</label>
      <div className="rc-ad-satir">
        <input className="m2-input" value={f.ad} onChange={(e) => adDegistir(e.target.value)} />
        <button type="button" className="rc-ad-btn" title="Sil" aria-label="Sil" disabled={!f.ad} onClick={() => adDegistir('', true)}>✕</button>
        <button type="button" className="rc-ad-btn" title="Geri al" aria-label="Geri al" disabled={!gecmis.current.length} onClick={geriAl}>↶</button>
        <button type="button" className="rc-ad-btn" title="Yapıştır" aria-label="Yapıştır" onClick={yapistir}>📋</button>
      </div>
      <label className="m2-label">Birim (fiyat bu birim başınadır)</label>
      <select className="m2-select" value={f.birim} disabled={birimKilitli} onChange={(e) => setF({ ...f, birim: e.target.value })}>
        <option value="kg">kg — reçetede gram</option>
        <option value="lt">lt — reçetede ml</option>
        <option value="adet">adet</option>
      </select>
      {m.id && recetede.length > 0 && (
        <div className="rc-birim-kilit">🔒 Bu malzeme reçetelerde kullanılıyor ({recetede.slice(0, 4).join(', ')}{recetede.length > 4 ? '…' : ''}). Birimi değiştirmek için önce reçetelerden çıkarın.</div>
      )}
      {m.id && !recetede.length && fiyatVar && (
        <div className="rc-birim-secim">
          <div className="rc-birim-kilit">🔒 Bu malzemenin {m.kayitSayisi} fiyat kaydı var. Eşlemeleri ve çarpanları:</div>
          <ul className="rc-birim-eslemeler">
            {eslemeler === null && <li>yükleniyor…</li>}
            {eslemeler && eslemeler.length === 0 && <li>eşleme bulunamadı</li>}
            {(eslemeler || []).map((k) => (
              <li key={k.id}>
                {k.tedarikci?.split(' ').slice(0, 2).join(' ')} · {k.urunAdi} · <b>×{String(k.carpan).replace('.', ',')}</b>
                {k.yenidenEsle && <em> (yeniden eşlenecek)</em>}
              </li>
            ))}
          </ul>
          {!birimModu ? (
            <div className="rc-birim-secenek">
              <button type="button" className="m2-btn sec mini" onClick={() => setBirimModu('koru')}>Birimi değiştir, fiyatları koru</button>
              <button type="button" className="m2-btn sec mini" onClick={() => setBirimModu('yenidenEsle')}>Birimi değiştir, kalemleri yeniden eşle</button>
            </div>
          ) : (
            <div className={`rc-birim-kilit ${birimModu === 'yenidenEsle' ? 'uyari' : ''}`}>
              {birimModu === 'koru'
                ? 'Fiyatlar ve eşlemeler aynen kalır. Yukarıdaki çarpanlar yeni birime göre girildiyse bunu seçin (ör. 2,5 kg paket → ×2,5 ise kg doğru).'
                : 'Fiyat kayıtları kaldırılır; faturalar silinmez. İlgili kalemler tarih, fatura no ve tutarlarıyla "Eşleme bekleyen" listesine döner, bu malzeme önerilir; yeni birimle çarpanı girip eşlersiniz.'}
              <button type="button" className="rc-birim-ac" onClick={() => { setBirimModu(null); setF((o) => ({ ...o, birim: m.birim })); }}>Vazgeç</button>
            </div>
          )}
        </div>
      )}
      {!m.id && (
        <>
          <label className="m2-label">Fiyat — ₺ / {f.birim} (KDV dahil, isteğe bağlı)</label>
          <input className="m2-input" inputMode="decimal" value={f.ilkFiyat} placeholder={`Faturası yoksa yazın (ör. domates ₺/${f.birim})`} onChange={(e) => setF({ ...f, ilkFiyat: e.target.value })} />
          <p className="rc-alan-not">Faturadan gelen malzemelerde boş bırakın; fiyat fatura eşlemesiyle gelir.</p>
        </>
      )}
      <OlcuDuzenleyici birim={f.birim} olculer={olculer} onDegis={setOlculer} />
      <label className="m2-label">Fire % (temizlik / pişme kaybı)</label>
      <input className="m2-input" inputMode="decimal" value={f.fire} onChange={(e) => setF({ ...f, fire: e.target.value })} />
      <label className="m2-label rc-kat-baslik">
        Kategori
        {kategoriler && kategoriler.length > 0 && (
          <button type="button" className="rc-kat-duzenle" onClick={() => setKatDuzenle(!katDuzenle)}>{katDuzenle ? 'bitti' : 'düzenle'}</button>
        )}
      </label>
      <div className="rc-kat-haplar">
        {kategoriler === null && <span className="rc-sonuk">yükleniyor…</span>}
        {(kategoriler || []).map((k) => (
          <span key={k.id} className="rc-kat-kap">
            <button type="button" className={`rc-kat ${f.kategoriId === k.id ? 'on' : ''}`} onClick={() => katSec(k)}>
              {k.emoji && <span className="rc-kat-emoji">{k.emoji}</span>}
              {k.ad}
            </button>
            {katDuzenle && (
              <button type="button" className="rc-kat-sil" aria-label={`${k.ad} sil`} onClick={() => kategoriSil(k)}>✕</button>
            )}
          </span>
        ))}
        {!yeniKat && (
          <button type="button" className="rc-kat yeni" onClick={() => setYeniKat({ ad: '', emoji: '' })}>＋ Yeni kategori</button>
        )}
      </div>
      {yeniKat && (
        <div className="rc-yeni-kat">
          <div className="rc-yeni-kat-satir">
            <input className="m2-input rc-yeni-kat-emoji" value={yeniKat.emoji} maxLength={8} placeholder="🙂" onChange={(e) => setYeniKat({ ...yeniKat, emoji: e.target.value })} aria-label="Emoji" />
            <input className="m2-input" value={yeniKat.ad} placeholder="Kategori adı" onChange={(e) => setYeniKat({ ...yeniKat, ad: e.target.value })} autoFocus />
          </div>
          <div className="rc-emoji-izgara">
            {EMOJILER.map((em) => (
              <button type="button" key={em} className={yeniKat.emoji === em ? 'on' : ''} onClick={() => setYeniKat({ ...yeniKat, emoji: em })}>{em}</button>
            ))}
          </div>
          <div className="rc-yeni-kat-btn">
            <button type="button" className="m2-btn sec mini" onClick={() => setYeniKat(null)}>Vazgeç</button>
            <button type="button" className="m2-btn mini" disabled={!yeniKat.ad.trim()} onClick={kategoriEkle}>Kategoriyi ekle</button>
          </div>
        </div>
      )}
      <label className="rc-onay" style={{ marginTop: 12 }}>
        <input type="checkbox" checked={f.aktif} onChange={(e) => setF({ ...f, aktif: e.target.checked })} /> Aktif (pasif malzeme listelerde seçilemez)
      </label>
      {hata && <div className="m2-info r">{hata}</div>}
      <div className="m2-modal-actions">
        {m.id && <button className="m2-btn sec" onClick={sil}>Sil</button>}
        <button className="m2-btn sec" onClick={onKapat}>Vazgeç</button>
        <button className="m2-btn" disabled={!f.ad.trim()} onClick={kaydet}>Kaydet</button>
      </div>
    </ModalKabuk>
  );
}
