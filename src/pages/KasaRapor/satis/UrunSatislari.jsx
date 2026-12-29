import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, CalendarDays, ChevronDown, ChevronRight, Download, Image as ImageIcon, RefreshCw, Search, X } from 'lucide-react';
import { maliyetMotoru, maliyetSerisiGetir, bayrakYazi, adNorm } from '../maliyetMotoru';
import { olcutSirala, aralikHesapla, bugunIso, satisOzeti, satilmayanlar, malzemeTuketimi, kullanimHaritasi, zamGecmisi, csvYap, katAdi, BOLUMLER, bolumSuzgeci, KANAL_ADI, tarihKisa, gunEkle, gunAdi } from './satisHesap';
import './UrunSatislari.css';

// Kasa & Rapor > Ürün Satışları: seçilen günlerde ne sattık, ne kazandık. Önce telefon için tasarlandı:
// üstte ciro, altında beş bölüm kartı; bölüme dokununca o bölümün ürünleri, ürüne dokununca ayrıntı.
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
// Liste sıralaması: hangi düğmeye basılırsa sayfadaki bütün listeler birlikte değişir
const OLCUTLER = [
  ['adet', 'Adet', 'En çok satanlar'],
  ['ciro', 'Ciro', 'En çok ciro yapanlar'],
  ['kar', 'Kâr', 'En çok kâr edenler'],
];
const YENILE_MS = 60000;
const GUN_KISA = { Pazartesi: 'Pzt', Salı: 'Sal', Çarşamba: 'Çar', Perşembe: 'Per', Cuma: 'Cum', Cumartesi: 'Cmt', Pazar: 'Paz' };

function Fark({ simdi, once, ters }) {
  if (!once || !(once > 0)) return null;
  const d = (simdi - once) / once;
  if (Math.abs(d) < 0.005) return <span className="us-fark us-notr">aynı</span>;
  const iyi = ters ? d < 0 : d > 0;
  return <span className={`us-fark ${iyi ? 'us-iyi' : 'us-kotu'}`}>{d > 0 ? '▲' : '▼'} %{Math.round(Math.abs(d) * 100)}</span>;
}

// Kaymalı üçlü düğme: dokununca ya da parmağı üstünde kaydırınca seçim değişir
function OlcutDugmesi({ deger, degistir }) {
  const sira = Math.max(0, OLCUTLER.findIndex((o) => o[0] === deger));
  const kaydir = (e) => {
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return;
    const k = e.currentTarget.getBoundingClientRect();
    const i = Math.min(2, Math.max(0, Math.floor(((e.clientX - k.left) / k.width) * 3)));
    if (OLCUTLER[i][0] !== deger) degistir(OLCUTLER[i][0]);
  };
  return (
    <div className="us-olcut us-png-yok" role="group" aria-label="Sıralama" onPointerMove={kaydir}>
      <i className="us-olcut-kayan" style={{ transform: `translateX(${sira * 100}%)` }} aria-hidden="true" />
      {OLCUTLER.map(([id, ad, uzun]) => (
        <button key={id} type="button" className={deger === id ? 'on' : ''} aria-pressed={deger === id} aria-label={uzun} onClick={() => degistir(id)}>{ad}</button>
      ))}
    </div>
  );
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
  const grafikRef = useRef(null);
  useEffect(() => { if (grafikRef.current) grafikRef.current.scrollLeft = grafikRef.current.scrollWidth; }, [gunler.length]);
  const zamlar = useMemo(() => zamGecmisi(aile, degisiklikler, satirlar, motor), [aile, degisiklikler, satirlar, motor]);
  const indirim = aile.liste - aile.ciro;
  const ekmekAilesi = aile.key.startsWith('sandvic:');
  const kanallar = [...aile.kanal.entries()].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);

  return createPortal(
    <div className="us-perde us-arka" onClick={onKapat} role="presentation">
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
          <div className="us-uyeler">
            {aile.uyeler.map((u) => {
              const b = motor ? motor.bugunkuBirim(u.ad) : null;
              return (
                <div key={u.ad} className="us-uye">
                  <p><b>{u.ad}</b> <small>{katAdi(u.k)}{u.liste > u.ciro + 0.5 ? ` · Hippos fiyatı ${tl2(u.liste / u.adet)}` : ''}</small></p>
                  <div><span>Adet</span><b>{adetY(u.adet)}</b></div>
                  <div><span>Ciro</span><b>{tl(u.ciro)}</b></div>
                  <div><span>Ort. fiyat</span><b>{u.adet ? tl2(u.ciro / u.adet) : '—'}</b></div>
                  <div><span>Maliyet</span><b>{b ? tl2(b.birim) : 'reçete yok'}</b>{b && b.bayrak ? <small className="us-rozet" title={bayrakYazi(b.bayrak)}>{b.bayrak & 1 ? 'faturasız' : 'tahmini'}</small> : null}</div>
                  <div><span>Kâr</span><b>{u.mc ? tl(u.kar) : '—'}</b></div>
                  <div><span>Kâr oranı</span><b>{u.mc ? yuzdeY(u.marj) : '—'}</b></div>
                </div>
              );
            })}
          </div>
          <p className="us-not">Maliyet bugünkü fatura fiyatıyla birim maliyettir. Kâr ise her satışın kendi günündeki fatura fiyatıyla hesaplanır.</p>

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
              <div className="us-grafik" ref={grafikRef}>
                {gunler.map((g) => {
                  const a = aile.gunluk.get(g)?.a || 0;
                  return (
                    <div key={g} className="us-cubuk" title={`${tarihKisa(g)} ${gunAdi(g)}: ${a} adet`}>
                      <b>{a}</b>
                      <div><i style={{ height: `${(a / enCok) * 100}%` }} /></div>
                      <span>{tarihKisa(g)}</span>
                      <small>{GUN_KISA[gunAdi(g)]}</small>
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
            <div className="us-zamlar">
              {zamlar.map((z, i) => (
                <div key={`${z.gun}-${z.ad}-${i}`} className="us-zam">
                  <p><b>{tl2(z.eski)} → {tl2(z.yeni)}</b>{z.yuzde !== null && <em className={z.yuzde > 0 ? 'us-kotu' : 'us-iyi'}>{z.yuzde > 0 ? '+' : ''}{Math.round(z.yuzde * 100)}%</em>}<span>{tarihKisa(z.gun)}</span></p>
                  <small>{z.ad}</small>
                  <small>{z.onceOrt !== null && z.sonraOrt !== null ? `Günde ${z.onceOrt.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} adetten ${z.sonraOrt.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} adede` : 'Öncesi/sonrası kıyası için yeterli gün yok'}</small>
                </div>
              ))}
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
  const [bolum, setBolum] = useState(null); // açık bölüm (null = genel bakış)
  const [alt, setAlt] = useState(null); // bölüm içi süzgeç
  const ustRef = useRef(null);
  const [seri, setSeri] = useState(null);
  const [satirlar, setSatirlar] = useState(null);
  const [yuklenenAralik, setYuklenenAralik] = useState('');
  const [degisiklikler, setDegisiklikler] = useState([]);
  const [hata, setHata] = useState('');
  const [yukleniyor, setYukleniyor] = useState(false);
  const [arama, setArama] = useState('');
  const [olcut, setOlcut] = useState('adet'); // adet | ciro | kar — bütün listelerde ortak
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
  // Bölüm bölüm özetler: kartlar ve listeler aynı hesaptan gelir
  const bolumler = useMemo(() => {
    const hepsi = BOLUMLER.map((b) => {
      const suz = bolumSuzgeci(motor, b.id);
      return { ...b, oz: satisOzeti(s, motor, { bas: ar.bas, bit: ar.bit, suz, gruplu }), onc: satisOzeti(s, motor, { bas: ar.oBas, bit: ar.oBit, suz, gruplu }) };
    });
    return hepsi.filter((b) => b.id !== 'diger' || b.oz.toplam.ciro > 0 || b.id === bolum);
  }, [s, motor, ar, gruplu, bolum]);
  const secili = bolum ? bolumler.find((b) => b.id === bolum) : null;
  const suz = useMemo(() => (bolum ? bolumSuzgeci(motor, bolum, alt) : null), [motor, bolum, alt]);
  const oz = useMemo(() => satisOzeti(s, motor, { bas: ar.bas, bit: ar.bit, suz, gruplu }), [s, motor, ar, suz, gruplu]);
  const onc = useMemo(() => satisOzeti(s, motor, { bas: ar.oBas, bit: ar.oBit, suz, gruplu }), [s, motor, ar, suz, gruplu]);
  const olmayanlar = useMemo(() => satilmayanlar(oz, motor, suz, gruplu), [oz, motor, suz, gruplu]);
  const malz = useMemo(() => malzemeTuketimi(s, kullanim, { bas: ar.bas, bit: ar.bit, suz }), [s, kullanim, ar, suz]);
  const altAdet = (a) => satisOzeti(s, motor, { bas: ar.bas, bit: ar.bit, suz: bolumSuzgeci(motor, bolum, a), gruplu: false }).toplam;

  const bolumAc = (id) => {
    setBolum(id);
    setAlt(null);
    setArama('');
    setTimeout(() => ustRef.current && ustRef.current.scrollIntoView({ block: 'start' }), 0);
  };

  const q = adNorm(arama);
  const eslesir = (x) => !q || adNorm(x.ad).includes(q) || x.uyeler.some((u) => adNorm(u.ad).includes(q));
  const sirala = (o) => olcutSirala(o.aileler.filter((x) => !x.ek && eslesir(x)), olcut);
  const olcutBaslik = OLCUTLER.find((o) => o[0] === olcut)[2];
  const ekListe = oz.aileler.filter((x) => x.ek && eslesir(x));
  const acik = acikAile ? ((bolum ? oz : (bolumler.find((b) => b.id === acikAile.bolum) || {}).oz)?.aileler.find((x) => x.key === acikAile.key) || null) : null;
  const t = oz.toplam;
  const ot = onc.toplam;
  const toplamCiro = bolumler.reduce((a, b) => a + b.oz.toplam.ciro, 0) || 1;
  const bolumAdi = secili ? `${secili.ad}${alt ? ` › ${(secili.altlar.find((x) => x[0] === alt) || [])[1]}` : ''}` : '';
  const sandvicte = bolum === 'sandvic';
  const adetYaz = (id, x) => (id === 'sandvic' ? `${adetY(x.sandvic)} sandviç` : `${adetY(x.adet)} adet`);
  const baslik = `Ürün Satışları · ${aralikYazi(ar)}${bolumAdi ? ` · ${bolumAdi}` : ''}`;

  // Bir bölümün ürünleri, seçilen ölçüte (adet/ciro/kâr) göre sıralı. sinir verilirse ilk N ürün.
  const urunListesi = (kaynakOz, oncekiOz, bolumId, sinir) => {
    const hepsi = sirala(kaynakOz);
    const oncMap = new Map(oncekiOz.aileler.map((x) => [x.key, x]));
    const enCok = Math.max(1, ...hepsi.map((x) => x[olcut]));
    const liste = sinir && !q ? hepsi.slice(0, sinir) : hepsi;
    if (!hepsi.length) return <p className="us-bos">{q ? 'Aramaya uyan ürün yok' : 'Bu seçimde satış yok'}</p>;
    return (
      <>
        <div className="us-urunler">
          {liste.map((x, i) => {
            const o = oncMap.get(x.key);
            const karYok = olcut === 'kar' && !x.mc;
            const altYazi = [
              olcut !== 'adet' && `${adetY(x.adet)} adet`,
              olcut !== 'ciro' && tl(x.ciro),
              x.mc ? `kâr ${yuzdeY(x.marj)}` : 'reçete yok',
              x.uyeler.length > 1 && `${x.uyeler.length} çeşit`,
            ].filter(Boolean).join(' · ');
            return (
              <button key={x.key} type="button" className="us-urun" onClick={() => setAcikAile({ key: x.key, bolum: bolumId })}>
                <span className="us-sira">{i + 1}</span>
                <span className="us-urun-orta">
                  <b>{x.ad}</b>
                  <span className="us-urun-alt">{altYazi}</span>
                  <i className="us-cizgi"><i style={{ width: `${karYok ? 0 : Math.max(1, (x[olcut] / enCok) * 100)}%` }} /></i>
                </span>
                <span className="us-urun-sag">
                  <b className={olcut === 'adet' ? '' : 'us-tutar'}>{olcut === 'adet' ? adetY(x.adet) : karYok ? '—' : tl(x[olcut])}</b>
                  <span>{OLCUTLER.find((k) => k[0] === olcut)[1].toLocaleLowerCase('tr')}</span>
                  {!karYok && <Fark simdi={x[olcut]} once={o ? o[olcut] : 0} />}
                </span>
              </button>
            );
          })}
        </div>
        {liste.length < hepsi.length && (
          <button type="button" className="us-hepsi us-png-yok" onClick={() => bolumAc(bolumId)}>Hepsini gör ({hepsi.length} ürün) <ChevronRight size={18} /></button>
        )}
      </>
    );
  };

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
    <div className="us-govde" ref={ustRef}>
      <section className="us-ust">
        <div className="us-tarihler">
          {HAZIR.map(([k, ad]) => (
            <button key={k} type="button" className={tur === k ? 'on' : ''} onClick={() => setTur(k)}>{ad}</button>
          ))}
          <button type="button" className={`us-tarih-sec ${tur === 'ozel' ? 'on' : ''}`} onClick={() => setTur('ozel')}><CalendarDays size={18} /> Tarih seç</button>
          <button type="button" className="us-ikon" onClick={yukle} disabled={yukleniyor} aria-label="Yenile"><RefreshCw size={18} className={yukleniyor ? 'us-don' : ''} /></button>
          {tur === 'ozel' && (
            <span className="us-ozel">
              <input type="date" aria-label="Başlangıç" value={ozel.bas} max={bugun} onChange={(e) => e.target.value && setOzel((o) => ({ ...o, bas: e.target.value }))} />
              <span>–</span>
              <input type="date" aria-label="Bitiş" value={ozel.bit} max={bugun} onChange={(e) => e.target.value && setOzel((o) => ({ ...o, bit: e.target.value }))} />
            </span>
          )}
        </div>
      </section>

      {hata && <div className="us-hata">{hata}</div>}
      {!veriHazir && !hata && <div className="us-bos">Yükleniyor…</div>}

      {veriHazir && (
        <div ref={raporRef} className="us-rapor">
          {secili && (
            <div className="us-bolum-ust">
              <div className="us-bolum-bas">
                <button type="button" className="us-geri us-png-yok" aria-label="Tüm bölümlere dön" onClick={() => bolumAc(null)}><ArrowLeft size={22} /> <span>Tümü</span></button>
                <h2>{secili.simge} {secili.ad}</h2>
              </div>
              {secili.altlar.length > 0 && (
                <div className="us-altlar" role="group" aria-label="Bölüm içi süzgeç">
                  {[[null, 'Hepsi'], ...secili.altlar].map(([id, ad]) => (
                    <button key={ad} type="button" className={alt === id ? 'on' : ''} onClick={() => setAlt(id)}>{ad} <small>{tl(altAdet(id).ciro)}</small></button>
                  ))}
                </div>
              )}
            </div>
          )}

          <section className="us-ana-kutu">
            <p className="us-ana-donem">{aralikYazi(ar)}{ar.bugunDahil ? ' · sürüyor' : ''}</p>
            <div className="us-ana-ciro">
              <span>Ciro</span>
              <b>{tl(t.ciro)}</b>
              <p>{ot.ciro > 0 ? <><Fark simdi={t.ciro} once={ot.ciro} /> {ar.oEtiket}</> : 'Kıyaslanacak önceki satış yok'}{t.indirim > 0.5 ? ` · ${tl(t.indirim)} iskonto` : ''}</p>
            </div>
            <div className="us-ana-iki">
              <div>
                <span>Kâr</span>
                <b>{t.mc ? tl(t.kar) : '—'}</b>
                <p>{t.mc ? <>oran <strong>{yuzdeY(t.marj)}</strong><br />reçeteli satış {yuzdeY(t.kapsam)}</> : 'reçetesi olan satış yok'}</p>
              </div>
              <div>
                <span>{sandvicte ? 'Satılan sandviç' : 'Satılan adet'}</span>
                <b>{adetY(sandvicte ? t.sandvic : t.adet)}</b>
                <p><Fark simdi={sandvicte ? t.sandvic : t.adet} once={sandvicte ? ot.sandvic : ot.adet} /></p>
                {sandvicte && <p>malzemelerle {adetY(t.adet)} kalem</p>}
              </div>
            </div>
          </section>

          {!secili && (
            <section className="us-bolumler">
              {bolumler.map((b) => {
                const pay = b.oz.toplam.ciro / toplamCiro;
                return (
                  <button key={b.id} type="button" className="us-bkart" onClick={() => bolumAc(b.id)}>
                    <span className="us-simge" aria-hidden="true">{b.simge}</span>
                    <span className="us-bkart-orta">
                      <b>{b.ad}</b>
                      <span>{adetYaz(b.id, b.oz.toplam)}</span>
                    </span>
                    <span className="us-bkart-sag">
                      <b>{tl(b.oz.toplam.ciro)}</b>
                      <Fark simdi={b.oz.toplam.ciro} once={b.onc.toplam.ciro} />
                    </span>
                    <ChevronRight size={22} className="us-ok" />
                    <span className="us-pay"><i className="us-cizgi"><i style={{ width: `${pay * 100}%` }} /></i><span>pay {yuzdeY(pay)}</span></span>
                  </button>
                );
              })}
            </section>
          )}

          <div className="us-arac us-png-yok">
            <label className="us-ara">
              <Search size={18} />
              <input type="search" placeholder="Ürün ara…" value={arama} onChange={(e) => setArama(e.target.value)} />
            </label>
            <div className="us-anahtar" role="group" aria-label="Görünüm">
              <button type="button" className={!gruplu ? 'on' : ''} onClick={() => grupluDegistir(false)}>Tek tek</button>
              <button type="button" className={gruplu ? 'on' : ''} onClick={() => grupluDegistir(true)}>Gruplu</button>
            </div>
          </div>

          {secili ? (
            <section className="us-blok">
              <div className="us-liste-bas">
                <h2>{olcutBaslik}</h2>
                <OlcutDugmesi deger={olcut} degistir={setOlcut} />
              </div>
              {urunListesi(oz, onc, bolum)}
            </section>
          ) : (
            <div className="us-izgara">
              {bolumler.filter((b) => b.oz.toplam.adet > 0 && (!q || sirala(b.oz).length)).map((b) => (
                <section key={b.id} className="us-blok">
                  <div className="us-liste-bas">
                    <h2>{b.simge} {b.ad} <small>{olcutBaslik.toLocaleLowerCase('tr')}</small></h2>
                    <OlcutDugmesi deger={olcut} degistir={setOlcut} />
                  </div>
                  {urunListesi(b.oz, b.onc, b.id, 5)}
                </section>
              ))}
            </div>
          )}

          {ekListe.length > 0 && (
            <Acilir baslik="Ekler" alt={`${ekListe.length} kalem · ${tl(ekListe.reduce((a, x) => a + x.ciro, 0))} · toplamlara dahil`} acik={ekAcik} setAcik={setEkAcik}>
              <table className="us-tablo us-ana">
                <tbody>
                  {ekListe.map((x) => (
                    <tr key={x.key} onClick={() => setAcikAile({ key: x.key, bolum })}>
                      <td><b>{x.ad}</b></td>
                      <td className="sag">{adetY(x.adet)} adet</td>
                      <td className="sag">{tl(x.ciro)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Acilir>
          )}

          <Acilir baslik="Tahmini malzeme tüketimi" alt={`satılan ürünlerin reçetelerinden · satışların %${Math.round(malz.kapsam * 100)} kadarı hesapta`} acik={malzAcik} setAcik={setMalzAcik}>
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

          {oz.kanallar.length > 1 && (
            <section className="us-blok us-kanallar">
              <h2>Nereye satıldı</h2>
              {oz.kanallar.map((k) => (
                <p key={k.kanal} className="us-kanal-satir"><span>{KANAL_ADI[k.kanal] || k.kanal}</span><b>{tl(k.ciro)}</b><small>{yuzdeY(k.ciro / (t.ciro || 1))}</small></p>
              ))}
            </section>
          )}

          <div className="us-paylas us-png-yok">
            <button type="button" className="us-btn" onClick={png} disabled={pngHazirlaniyor}><ImageIcon size={18} /> {pngHazirlaniyor ? 'Hazırlanıyor…' : 'Resim olarak paylaş'}</button>
            <button type="button" className="us-btn" onClick={excel}><Download size={18} /> Excel</button>
          </div>
        </div>
      )}

      {acik && <UrunPenceresi aile={acik} ar={ar} motor={motor} satirlar={s} degisiklikler={degisiklikler} onKapat={() => setAcikAile(null)} />}
    </div>
  );
}
