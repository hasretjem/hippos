import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronRight, Download, Image as ImageIcon, RefreshCw, Search, X } from 'lucide-react';
import { maliyetMotoru, maliyetSerisiGetir, bayrakYazi, adNorm } from '../maliyetMotoru';
import { aralikHesapla, bugunIso, satisOzeti, satilmayanlar, malzemeTuketimi, kullanimHaritasi, zamGecmisi, csvYap, katAdi, KATEGORI_SIRA, KANAL_ADI, tarihKisa, gunEkle, gunAdi } from './satisHesap';
import './UrunSatislari.css';

// Kasa & Rapor > Ürün Satışları: seçilen günlerde ne sattık, ne kazandık. Sade tek liste; ayrıntı ürüne dokununca.
const TL0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const TL2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tl = (n) => `${TL0.format(Math.round(Number(n) || 0))} ₺`;
const tl2 = (n) => `${TL2.format(Number(n) || 0)} ₺`;
const adetY = (n) => TL0.format(Math.round(Number(n) || 0));
const yuzdeY = (n) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : `%${Math.round(n * 100)}`);
const miktarY = (x) => (x.birim === 'adet' ? `${TL0.format(Math.round(x.miktar))} adet` : `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(x.miktar)} ${x.birim}`);

const HAZIR = [
  ['bugun', 'Bugün'],
  ['dun', 'Dün'],
  ['hafta', 'Bu Hafta'],
  ['ay', 'Bu Ay'],
];
const YENILE_MS = 60000;

function Fark({ simdi, once, ters }) {
  if (!once || !(once > 0)) return null;
  const d = (simdi - once) / once;
  if (Math.abs(d) < 0.005) return <span className="us-fark us-notr">aynı</span>;
  const iyi = ters ? d < 0 : d > 0;
  return <span className={`us-fark ${iyi ? 'us-iyi' : 'us-kotu'}`}>{d > 0 ? '▲' : '▼'} %{Math.round(Math.abs(d) * 100)}</span>;
}

function aralikYazi(ar) {
  if (ar.bas === ar.bit) return `${tarihKisa(ar.bas)} ${gunAdi(ar.bas)}`;
  return `${tarihKisa(ar.bas)} – ${tarihKisa(ar.bit)}`;
}

function UrunPenceresi({ aile, ar, motor, satirlar, degisiklikler, onKapat }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onKapat(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onKapat]);
  const gunler = useMemo(() => {
    const l = [];
    for (let g = ar.bas; g <= ar.bit && l.length < 92; g = gunEkle(g, 1)) l.push(g);
    return l;
  }, [ar.bas, ar.bit]);
  const enCok = Math.max(1, ...gunler.map((g) => aile.gunluk.get(g)?.a || 0));
  const zamlar = useMemo(() => zamGecmisi(aile, degisiklikler, satirlar, motor), [aile, degisiklikler, satirlar, motor]);
  const indirim = aile.liste - aile.ciro;
  const ekmekAilesi = aile.key.startsWith('sandvic:');
  const kanallar = [...aile.kanal.entries()].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);

  return createPortal(
    <div className="us-arka" onClick={onKapat} role="presentation">
      <div className="us-pencere" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={aile.ad}>
        <header>
          <h2>{aile.ad}</h2>
          <button type="button" className="us-kapat" onClick={onKapat} aria-label="Kapat"><X size={22} /></button>
        </header>
        <div className="us-pencere-govde">
          <p className="us-alt">{aralikYazi(ar)}</p>
          <div className="us-kutular us-kucuk">
            <div className="us-kutu"><span>Satılan</span><b>{adetY(aile.adet)} adet</b></div>
            <div className="us-kutu"><span>Ciro</span><b>{tl(aile.ciro)}</b></div>
            <div className="us-kutu"><span>Kâr</span><b>{aile.mc ? tl(aile.kar) : '—'}</b><small>{aile.mc ? `${yuzdeY(aile.marj)} kâr oranı` : 'reçetesi yok'}</small></div>
          </div>
          {ekmekAilesi && <p className="us-not">Her ekmek = 1 sandviç. Ciro sadece ekmeğin tutarıdır; içine konan peynir, domates gibi malzemeler kendi satırlarında sayılır.</p>}

          <h3>Nereden satıldı</h3>
          <div className="us-tablo-kap">
            <table className="us-tablo">
              <thead>
                <tr><th>Ürün</th><th className="sag">Adet</th><th className="sag">Ciro</th><th className="sag">Ort. fiyat</th><th className="sag">Maliyet</th><th className="sag">Kâr</th></tr>
              </thead>
              <tbody>
                {aile.uyeler.map((u) => {
                  const b = motor ? motor.bugunkuBirim(u.ad) : null;
                  return (
                    <tr key={u.ad}>
                      <td>
                        <b>{u.ad}</b>
                        <small>{katAdi(u.k)}{u.liste > u.ciro + 0.5 ? ` · Hippos fiyatı ${tl2(u.liste / u.adet)}` : ''}</small>
                      </td>
                      <td className="sag">{adetY(u.adet)}</td>
                      <td className="sag">{tl(u.ciro)}</td>
                      <td className="sag">{u.adet ? tl2(u.ciro / u.adet) : '—'}</td>
                      <td className="sag">
                        {b ? tl2(b.birim) : <span className="us-soluk">reçete yok</span>}
                        {b && b.bayrak ? <small className="us-rozet" title={bayrakYazi(b.bayrak)}>{b.bayrak & 1 ? 'faturasız' : 'tahmini'}</small> : null}
                      </td>
                      <td className="sag">{u.mc ? <><b>{yuzdeY(u.marj)}</b><small>{tl(u.kar)}</small></> : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="us-not">Maliyet sütunu bugünkü fatura fiyatıyla birim maliyettir. Kâr ise her satışın kendi günündeki fatura fiyatıyla hesaplanır.</p>

          <div className="us-ikili">
            <div>
              <h3>İskonto ve ikram</h3>
              <p className="us-buyuk-yazi">{indirim > 0.5 ? `${tl(indirim)} indirim yapıldı` : 'İndirim yok'}</p>
              <small className="us-soluk">Hippos fiyatıyla {tl(aile.liste)}, tahsil edilen {tl(aile.ciro)}</small>
            </div>
            <div>
              <h3>Nereye satıldı</h3>
              {kanallar.map(([k, c]) => (
                <p key={k} className="us-kanal-satir"><span>{KANAL_ADI[k] || k}</span><b>{tl(c)}</b><small>%{Math.round((c / (aile.ciro || 1)) * 100)}</small></p>
              ))}
            </div>
          </div>

          {gunler.length > 1 && (
            <>
              <h3>Günlük satış adedi</h3>
              <div className="us-grafik">
                {gunler.map((g) => {
                  const a = aile.gunluk.get(g)?.a || 0;
                  return (
                    <div key={g} className="us-cubuk" title={`${tarihKisa(g)} ${gunAdi(g)}: ${a} adet`}>
                      <b>{a || ''}</b>
                      <i style={{ height: `${Math.max(a ? 4 : 0, (a / enCok) * 100)}%` }} />
                      <span>{gunler.length <= 14 ? `${g.slice(8, 10)}` : g.slice(8, 10) === '01' || g === gunler[0] ? `${g.slice(8, 10)}.${g.slice(5, 7)}` : ''}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <h3>Fiyat değişiklikleri (zam geçmişi)</h3>
          {zamlar.length === 0 ? (
            <p className="us-soluk">Kayıtlı fiyat değişikliği yok.</p>
          ) : (
            <div className="us-tablo-kap">
              <table className="us-tablo">
                <thead><tr><th>Tarih</th><th>Ürün</th><th className="sag">Eski → Yeni</th><th className="sag">Günlük satış (önce → sonra)</th></tr></thead>
                <tbody>
                  {zamlar.map((z, i) => (
                    <tr key={`${z.gun}-${z.ad}-${i}`}>
                      <td>{tarihKisa(z.gun)}</td>
                      <td>{z.ad}</td>
                      <td className="sag"><b>{tl2(z.eski)} → {tl2(z.yeni)}</b>{z.yuzde !== null && <small className={z.yuzde > 0 ? 'us-kotu' : 'us-iyi'}>{z.yuzde > 0 ? '+' : ''}{Math.round(z.yuzde * 100)}%</small>}</td>
                      <td className="sag">{z.onceOrt !== null && z.sonraOrt !== null ? `${z.onceOrt.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} → ${z.sonraOrt.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} adet/gün` : <span className="us-soluk">yeterli gün yok</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="us-not">Günlük satış, zamdan önceki ve sonraki en fazla 14 günün ortalamasıdır (bu ailedeki tüm ürünler).</p>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Acilir({ baslik, alt, children, acik, setAcik }) {
  return (
    <section className="us-blok us-acilir">
      <button type="button" className="us-acilir-bas" onClick={() => setAcik(!acik)} aria-expanded={acik}>
        {acik ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
        <h2>{baslik}</h2>
        {alt && <small>{alt}</small>}
      </button>
      {acik && <div className="us-acilir-govde">{children}</div>}
    </section>
  );
}

export default function UrunSatislari() {
  const bugun = bugunIso();
  const [tur, setTur] = useState('bugun');
  const [ozel, setOzel] = useState({ bas: gunEkle(bugun, -6), bit: bugun });
  const [secili, setSecili] = useState(() => new Set());
  const [seri, setSeri] = useState(null);
  const [satirlar, setSatirlar] = useState(null);
  const [yuklenenAralik, setYuklenenAralik] = useState('');
  const [degisiklikler, setDegisiklikler] = useState([]);
  const [hata, setHata] = useState('');
  const [yukleniyor, setYukleniyor] = useState(false);
  const [arama, setArama] = useState('');
  // Varsayılan: bütün ürünler kasadaki adıyla tek tek. "Gruplu": küçük/büyük ve kahvaltı/sandviç aynı satırda.
  const [gruplu, setGruplu] = useState(() => {
    try {
      return localStorage.getItem('hippos-us-gruplu') === '1';
    } catch {
      return false;
    }
  });
  const grupluDegistir = (v) => {
    setGruplu(v);
    try {
      localStorage.setItem('hippos-us-gruplu', v ? '1' : '0');
    } catch {
      // önemli değil
    }
  };
  const [acikAile, setAcikAile] = useState(null);
  const [ekAcik, setEkAcik] = useState(false);
  const [olmayanAcik, setOlmayanAcik] = useState(false);
  const [malzAcik, setMalzAcik] = useState(false);
  const [pngHazirlaniyor, setPngHazirlaniyor] = useState(false);
  const raporRef = useRef(null);

  const ar = useMemo(() => aralikHesapla(tur, bugun, ozel), [tur, bugun, ozel]);
  // Kıyas dönemi + zam etkisi için 14 gün öncesi de çekilir
  const cekBas = useMemo(() => [ar.oBas, gunEkle(ar.bas, -14)].sort()[0], [ar]);

  useEffect(() => {
    maliyetSerisiGetir().then(setSeri).catch((e) => setHata(e.message));
    fetch('/api/recete?resource=fiyatDegisiklikleri').then((r) => r.json()).then((j) => setDegisiklikler(j.satirlar || [])).catch(() => {});
  }, []);

  const yukle = useCallback(async () => {
    setYukleniyor(true);
    try {
      const r = await fetch(`/api/recete?resource=urunSatislari&bas=${cekBas}&bit=${ar.bit}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Satışlar yüklenemedi');
      setSatirlar(j.satirlar || []);
      setYuklenenAralik(`${cekBas}|${ar.bit}`);
      setHata('');
    } catch (e) {
      setHata(e.message);
    } finally {
      setYukleniyor(false);
    }
  }, [cekBas, ar.bit]);
  useEffect(() => { yukle(); }, [yukle]);
  // Bugün dahilse dakikada bir tazele
  useEffect(() => {
    if (!ar.bugunDahil) return undefined;
    const t = setInterval(() => { if (!document.hidden) yukle(); }, YENILE_MS);
    return () => clearInterval(t);
  }, [ar.bugunDahil, yukle]);

  const motor = useMemo(() => (seri ? maliyetMotoru(seri) : null), [seri]);
  const kullanim = useMemo(() => (seri ? kullanimHaritasi(seri) : new Map()), [seri]);
  const veriHazir = satirlar && yuklenenAralik === `${cekBas}|${ar.bit}`;
  const s = satirlar || [];
  const oz = useMemo(() => satisOzeti(s, motor, { bas: ar.bas, bit: ar.bit, secili, gruplu }), [s, motor, ar, secili, gruplu]);
  const onc = useMemo(() => satisOzeti(s, motor, { bas: ar.oBas, bit: ar.oBit, secili, gruplu }), [s, motor, ar, secili, gruplu]);
  const oncMap = useMemo(() => new Map(onc.aileler.map((x) => [x.key, x])), [onc]);
  const olmayanlar = useMemo(() => satilmayanlar(oz, motor, secili, gruplu), [oz, motor, secili, gruplu]);
  const malz = useMemo(() => malzemeTuketimi(s, kullanim, { bas: ar.bas, bit: ar.bit, secili }), [s, kullanim, ar, secili]);

  // Kategoriler her zaman görünür (o gün satışı olmasa da); yanında seçilen günlerdeki adet
  const katAdet = useMemo(() => {
    const m = new Map(KATEGORI_SIRA.map((k) => [k, 0]));
    for (const r of s) if (r[0] >= ar.bas && r[0] <= ar.bit && r[2] !== 'Hazır Notlar') m.set(r[2], (m.get(r[2]) || 0) + Number(r[5] || 0));
    return m;
  }, [s, ar]);
  const kategoriler = useMemo(() => [...katAdet.keys()].sort((a, b) => (KATEGORI_SIRA.indexOf(a) + 1 || 99) - (KATEGORI_SIRA.indexOf(b) + 1 || 99)), [katAdet]);
  const katDegistir = (k) => setSecili((o) => { const y = new Set(o); if (y.has(k)) y.delete(k); else y.add(k); return y; });

  const q = adNorm(arama);
  const eslesir = (x) => !q || adNorm(x.ad).includes(q) || x.uyeler.some((u) => adNorm(u.ad).includes(q));
  const anaListe = oz.aileler.filter((x) => !x.ek && eslesir(x));
  // Yönetim Paneli'ndeki gibi: kategori kategori, her bölümde en çok satılan üstte, hepsi görünür
  const bolumler = useMemo(() => {
    const m = new Map();
    for (const x of anaListe) {
      const k = x.kategoriler[0] || 'Diğer';
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    return [...m.entries()]
      .sort((a, b) => (KATEGORI_SIRA.indexOf(a[0]) + 1 || 99) - (KATEGORI_SIRA.indexOf(b[0]) + 1 || 99))
      .map(([k, l]) => ({ k, liste: [...l].sort((p, r) => r.adet - p.adet || r.ciro - p.ciro), adet: l.reduce((t, x) => t + x.adet, 0), ciro: l.reduce((t, x) => t + x.ciro, 0) }));
  }, [anaListe]);
  const ekListe = oz.aileler.filter((x) => x.ek && eslesir(x));
  const acik = acikAile ? oz.aileler.find((x) => x.key === acikAile) : null;
  const t = oz.toplam;
  const ot = onc.toplam;
  const baslik = `Ürün Satışları · ${aralikYazi(ar)}${secili.size ? ` · ${[...secili].map(katAdi).join(', ')}` : ''}`;

  const excel = () => {
    const blob = new Blob([csvYap(oz, baslik)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `urun-satislari-${ar.bas}${ar.bit !== ar.bas ? `_${ar.bit}` : ''}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const png = async () => {
    if (!raporRef.current) return;
    setPngHazirlaniyor(true);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const c = await html2canvas(raporRef.current, { backgroundColor: '#f8f9fa', scale: 2, ignoreElements: (el) => el.classList && el.classList.contains('us-png-yok') });
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const dosya = new File([blob], `urun-satislari-${ar.bas}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [dosya] })) {
        await navigator.share({ files: [dosya], title: baslik }).catch(() => {});
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = dosya.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }
    } catch (e) {
      setHata(`PNG hazırlanamadı: ${e.message}`);
    } finally {
      setPngHazirlaniyor(false);
    }
  };

  return (
    <div className="us-govde">
      <section className="us-ust">
        <div className="us-tarihler">
          {HAZIR.map(([k, ad]) => (
            <button key={k} type="button" className={tur === k ? 'on' : ''} onClick={() => setTur(k)}>{ad}</button>
          ))}
          <button type="button" className={tur === 'ozel' ? 'on' : ''} onClick={() => setTur('ozel')}><CalendarDays size={18} /> Tarih Seç</button>
          {tur === 'ozel' && (
            <span className="us-ozel">
              <input type="date" value={ozel.bas} max={bugun} onChange={(e) => e.target.value && setOzel((o) => ({ ...o, bas: e.target.value }))} />
              <span>–</span>
              <input type="date" value={ozel.bit} max={bugun} onChange={(e) => e.target.value && setOzel((o) => ({ ...o, bit: e.target.value }))} />
            </span>
          )}
          <span className="us-bosluk" />
          <button type="button" className="us-ikon" onClick={yukle} disabled={yukleniyor} aria-label="Yenile"><RefreshCw size={18} className={yukleniyor ? 'us-don' : ''} /></button>
        </div>
        <div className="us-kategoriler">
          <button type="button" className={secili.size === 0 ? 'on' : ''} onClick={() => setSecili(new Set())}>Tümü</button>
          {kategoriler.map((k) => (
            <button key={k} type="button" className={`${secili.has(k) ? 'on' : ''} ${katAdet.get(k) ? '' : 'us-sifir'}`} onClick={() => katDegistir(k)}>
              {katAdi(k)} <small>{adetY(katAdet.get(k) || 0)}</small>
            </button>
          ))}
        </div>
      </section>

      {hata && <div className="us-hata">{hata}</div>}
      {!veriHazir && !hata && <div className="us-bos">Yükleniyor…</div>}

      {veriHazir && (
        <div ref={raporRef} className="us-rapor">
          <p className="us-donem">
            <b>{aralikYazi(ar)}</b>
            {secili.size ? ` · ${[...secili].map(katAdi).join(', ')}` : ''}
            <span> · oklar {ar.oEtiket}{ar.bugunDahil ? ' (bugün henüz bitmedi)' : ''}</span>
          </p>

          <section className="us-kutular">
            <div className="us-kutu us-koyu">
              <span>Ciro</span>
              <b>{tl(t.ciro)}</b>
              <small><Fark simdi={t.ciro} once={ot.ciro} /> {t.indirim > 0.5 ? `· iskonto/ikram ${tl(t.indirim)}` : ''}</small>
            </div>
            <div className="us-kutu us-koyu">
              <span>Kâr</span>
              <b>{tl(t.kar)} <em>{yuzdeY(t.marj)}</em></b>
              <small><Fark simdi={t.kar} once={ot.kar} /> · reçetesi olan satışlardan (cironun {yuzdeY(t.kapsam)}'i)</small>
            </div>
            <div className="us-kutu us-koyu">
              <span>Satılan adet</span>
              <b>{adetY(t.adet)}</b>
              <small><Fark simdi={t.adet} once={ot.adet} /></small>
            </div>
          </section>

          {oz.kanallar.length > 1 && (
            <p className="us-kanallar">
              {oz.kanallar.map((k) => (
                <span key={k.kanal}><b>{KANAL_ADI[k.kanal] || k.kanal}</b> {tl(k.ciro)}{k.marj !== null ? <small> · kâr {yuzdeY(k.marj)}</small> : null}</span>
              ))}
            </p>
          )}

          <section className="us-blok">
            <div className="us-liste-bas">
              <h2>Satılan ürünler <small>{anaListe.length} ürün · her bölümde en çok satılan üstte · dokun: ayrıntı</small></h2>
              <div className="us-anahtar us-png-yok" role="group" aria-label="Görünüm">
                <button type="button" className={!gruplu ? 'on' : ''} onClick={() => grupluDegistir(false)}>Tek tek</button>
                <button type="button" className={gruplu ? 'on' : ''} onClick={() => grupluDegistir(true)}>Gruplu</button>
              </div>
              <label className="us-ara us-png-yok">
                <Search size={17} />
                <input type="search" placeholder="Ürün ara…" value={arama} onChange={(e) => setArama(e.target.value)} />
              </label>
              <button type="button" className="us-btn us-png-yok" onClick={png} disabled={pngHazirlaniyor}><ImageIcon size={17} /> {pngHazirlaniyor ? '…' : 'PNG'}</button>
              <button type="button" className="us-btn us-png-yok" onClick={excel}><Download size={17} /> Excel</button>
            </div>
            <div className="us-tablo-kap">
              <table className="us-tablo us-ana">
                <thead>
                  <tr><th>Ürün</th><th className="sag">Adet</th><th className="sag">Ciro</th><th className="sag">Kâr</th></tr>
                </thead>
                <tbody>
                  {anaListe.length === 0 && <tr><td colSpan={4} className="us-bos">Bu seçimde satış yok</td></tr>}
                  {bolumler.map((b) => (
                    <Fragment key={b.k}>
                      <tr className="us-bolum">
                        <td colSpan={4}>
                          <div className="us-bolum-ic">
                            <b>{katAdi(b.k)} — en çok satılanlar</b>
                            <small>{adetY(b.adet)} adet · {tl(b.ciro)}</small>
                          </div>
                        </td>
                      </tr>
                      {b.liste.map((x, i) => {
                        const o = oncMap.get(x.key);
                        return (
                          <tr key={x.key} className={`${x.azSatan ? 'us-az' : ''}`} onClick={() => setAcikAile(x.key)}>
                            <td>
                              <div className="us-sirali">
                                <span className="us-sira">{i + 1}</span>
                                <div>
                                  <b>{x.cokSatan && <i className="us-nokta" title="Cironun %80'ini getiren ürünlerden" />}{x.ad}</b>
                                  <small>{x.uyeler.length > 1 ? `${x.uyeler.length} çeşit · ${x.kategoriler.map(katAdi).join(', ')}` : x.uyeler[0]?.ak || ''}</small>
                                </div>
                              </div>
                            </td>
                            <td className="sag"><b>{adetY(x.adet)} adet</b><Fark simdi={x.adet} once={o ? o.adet : 0} /></td>
                            <td className="sag">{tl(x.ciro)}</td>
                            <td className="sag">
                              {x.mc ? <><b>{yuzdeY(x.marj)}</b><small>{tl(x.kar)}{x.kapsam < 0.98 ? ' · kısmi' : ''}</small></> : <span className="us-soluk">reçete yok</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="us-not us-png-yok"><i className="us-nokta" /> Cironun %80'ini getiren ürünler · soluk satırlar çok az satanlar · "faturasız" fiyatlar Reçeteler'de elle girilmiştir.</p>
          </section>

          {ekListe.length > 0 && (
            <Acilir baslik="Ekler" alt={`${ekListe.length} kalem · ${tl(ekListe.reduce((a, x) => a + x.ciro, 0))} · toplamlara dahil`} acik={ekAcik} setAcik={setEkAcik}>
              <table className="us-tablo us-ana">
                <tbody>
                  {ekListe.map((x) => (
                    <tr key={x.key} onClick={() => setAcikAile(x.key)}>
                      <td><b>{x.ad}</b></td>
                      <td className="sag">{adetY(x.adet)}</td>
                      <td className="sag">{tl(x.ciro)}</td>
                      <td className="sag">{x.mc ? yuzdeY(x.marj) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Acilir>
          )}

          <Acilir baslik="Tahmini malzeme tüketimi" alt={`satılan ürünlerin reçetelerinden · satışların %${Math.round(malz.kapsam * 100)}'i hesapta`} acik={malzAcik} setAcik={setMalzAcik}>
            {malz.liste.length === 0 ? <p className="us-soluk">Reçetesi olan satış yok.</p> : (
              <div className="us-malz">
                {malz.liste.map((x) => (
                  <div key={x.ad}><span>{x.ad}</span><b>{miktarY(x)}</b></div>
                ))}
              </div>
            )}
            <p className="us-not">Reçetesi olmayan ürünler (çoğu yemek) bu hesaba girmez. Fire dahil değildir.</p>
          </Acilir>

          {olmayanlar.length > 0 && (
            <Acilir baslik="Bu dönemde hiç satılmayanlar" alt={`${olmayanlar.length} ürün satışta ama hiç satılmadı`} acik={olmayanAcik} setAcik={setOlmayanAcik}>
              <div className="us-olmayan">
                {olmayanlar.map((x) => <span key={x.ad}>{x.ad} <small>{katAdi(x.k)}</small></span>)}
              </div>
            </Acilir>
          )}
        </div>
      )}

      {acik && <UrunPenceresi aile={acik} ar={ar} motor={motor} satirlar={s} degisiklikler={degisiklikler} onKapat={() => setAcikAile(null)} />}
    </div>
  );
}
