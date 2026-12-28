// Tezgahtar tableti (/tezgah). Müşteri söyler, tezgahtar dokunur, sipariş numarayla kasaya düşer
// ya da oturan müşteride doğrudan masanın adisyonuna yazılır.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import './Tezgah.css';
import { supabase } from '../../services/supabase';
import { kullaniciDegistir } from '../../services/oturum';
import { mesgulAyarla } from '../../services/surum';
import { KATEGORILER, azHaritasi, fotoHaritasi, gruplar, kalemYap, okunurAd, sandvicVerisi } from '../../tezgah/urunler';
import { CAY_TURLERI, buyukMu, cayMi, icecekListesi, kahveAdi, sicakIcecekMi } from '../../tezgah/icecek';
import { BuyukCay, CAY_RENK, Fincan, KucukCay } from '../../tezgah/ikonlar';
import { SAHNE_G, ekmekKati, malzemeGorseli, sandvicDiz } from '../../tezgah/sandvic';
import { tezgahAyarOku, tezgahAyarYaz } from '../../tezgah/useTezgah';
import { bildirimYolla } from '../../tezgah/bildirim';

const TLk = (n) => `${Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ₺`;
const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const SALON = [3, 4, 5, 6, 7, 8, 9, 10, 11];
const ALT_KAT = [1, 2, 3, 4, 5, 6];
const masaKisa = (m) => String(m).replace('Alt Masa', 'Alt Kat');
const EK = { 1: 'e', 2: 'ye', 3: 'e', 4: 'e', 5: 'e', 6: 'ya', 7: 'ye', 8: 'e', 9: 'a', 10: 'a', 11: 'e' };
const masaya = (m) => `${masaKisa(m)}'${EK[Number(m.split(' ').pop())] || 'e'}`;
const SEPET = 'hippos_tezgah_sepet';
const NO = 'hippos_tezgah_no';
const VAKITLER = [['sabah', 'Sabah'], ['ogle', 'Öğle'], ['ikindi', 'İkindi']];
const simdikiVakit = () => { const s = new Date().getHours(); return s < 11 ? 'sabah' : s < 15 ? 'ogle' : 'ikindi'; };
const oku = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const yaz = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* saklanamazsa bu açılışta geçerli */ } };
const yeniId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const satirTutar = (s) => s.parcalar.reduce((t, x) => t + Number(x.p.fiyat || 0) * x.adet, 0);
const enCok = 12;

// Tasarım 1340 px genişliğe göre; tabletin ekranı kaç piksel olursa olsun orantılı büyür/küçülür.
function useOlcek() {
  const hesapla = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const o = Math.min(w / 1340, h / 720);
    return { o, w: w / o, h: h / o, dik: h > w };
  };
  const [d, setD] = useState(hesapla);
  useEffect(() => {
    const f = () => {
      if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return; // klavye açılınca küçülmesin
      setD(hesapla());
    };
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return d;
}

// İki yakın gün başlangıç favorileri: tezgahtarlar "Favorileri düzenle" ile değiştirince bunlar kullanılmaz
function varsayilanFavori(products, vakit) {
  const satilan = products.filter((p) => p.durum !== 'PASIF' && Number(p.fiyat) > 0 && !p.isAzVariant);
  const bul = (liste) => liste.map((re) => satilan.find((p) => re.test(`${p.ad} ${p.satisAdi || ''}`.toLocaleLowerCase('tr-TR').replace(/\u0307/g, '')))).filter(Boolean);
  const yemek = [...satilan.filter((p) => p.kategori === 'YEMEKLER')].sort((a, b) => (a.gununMenusuSira ?? 999) - (b.gununMenusuSira ?? 999) || (a.menuSirasi || 0) - (b.menuSirasi || 0));
  const l = vakit === 'sabah'
    ? bul([/çay küçük/, /çay büyük/, /peynirli börek/, /patatesli sigara/, /ıspanaklı/, /peynirli poğaça/, /sade poğaça/, /mini kahvaltı/, /standart kahvaltı/, /sade menemen/, /karışık menemen/, /sade omlet/])
    : vakit === 'ogle'
      ? [...bul([/pirinç pilavı/, /ev köftesi/, /şinitsel/, /kadınbudu köfte/, /fırın tavuk/]), ...yemek]
      : bul([/çay küçük/, /çay büyük/, /türk kahvesi.*sade/, /nescafe sütlü/, /peynirli poğaça/, /peynirli börek/, /patatesli sigara/, /k.sandviç ton/, /k. sandviç tavuk/, /k. sandviç karışık/, /ayran/, /^su\s/]);
  return [...new Set(l.map((p) => p.id))].slice(0, enCok);
}

function Dugme({ className = '', ...p }) { return <button type="button" className={`tt-d ${className}`} {...p} />; }

export default function Tezgah({ data, kullanici }) {
  const { products, orders, web, tezgah, dataLoaded } = data;
  const olcek = useOlcek();
  const [ekran, setEkran] = useState('ana'); // ana | kategori | sandvic | icecek | masa | lazim | gitti
  const [kategori, setKategori] = useState(null);
  const [grup, setGrup] = useState(0);
  const [sepet, setSepet] = useState(() => { const s = oku(SEPET); return s?.gun === bugun() && Array.isArray(s.l) ? s.l : []; });
  const [oturan, setOturan] = useState(false);
  const [masa, setMasa] = useState(null);
  const [no, setNo] = useState(() => { const n = oku(NO); return n?.gun === bugun() ? n.no : null; });
  const [mod, setMod] = useState(false); // tükendi işaretleme
  const [duzen, setDuzen] = useState(false); // favori düzenleme
  const [vakit, setVakit] = useState(simdikiVakit);
  const [favori, setFavori] = useState(null);
  const [gonderiyor, setGonderiyor] = useState(false);
  const [gitti, setGitti] = useState(null);
  const [toast, setToast] = useState('');
  const toastZaman = useRef(null);
  // Ekrandaki bilgi yazısı kısa süre üstte durur, düğmelerin önüne geçmez
  const soyle = useCallback((m) => { setToast(m); clearTimeout(toastZaman.current); toastZaman.current = setTimeout(() => setToast(''), 2600); }, []);
  const kim = kullanici?.ad || 'Tezgah';

  useEffect(() => { document.body.classList.add('tt-govde'); return () => document.body.classList.remove('tt-govde'); }, []);
  useEffect(() => { yaz(SEPET, sepet.length ? { gun: bugun(), l: sepet } : null); mesgulAyarla('tezgah', sepet.length > 0); }, [sepet]);
  useEffect(() => { tezgahAyarOku('favori').then((d) => { if (d) setFavori(d); }).catch(() => { /* ağ yoksa başlangıç favorileri */ }); }, []);
  // Saat ilerleyince favoriler kendiliğinden Sabah → Öğle → İkindi olur
  useEffect(() => {
    let son = simdikiVakit();
    const t = setInterval(() => { const v = simdikiVakit(); if (v !== son) { son = v; setVakit(v); } }, 60000);
    return () => clearInterval(t);
  }, []);

  const byId = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);
  const azlar = useMemo(() => azHaritasi(products), [products]);
  const fotolar = useMemo(() => fotoHaritasi(products, web), [products, web?.ayarlar, web?.ol]); // eslint-disable-line react-hooks/exhaustive-deps
  const bitti = (p) => !!(web?.aktif && web.tukendi(p));
  const kalan = (p) => (web?.aktif && web.stokKalan ? web.stokKalan(p) : null);

  // ---- Adisyon numarası: ilk ürünle birlikte alınır ki müşteriye söylenebilsin; gönderilmezse sonraki müşteride kullanılır ----
  const noIstegi = useRef(false);
  useEffect(() => {
    if (oturan || no || !sepet.length || noIstegi.current) return;
    noIstegi.current = true;
    supabase.rpc('tezgah_no_al').then(({ data: n, error }) => {
      noIstegi.current = false;
      if (error || !n) return; // gönderirken sunucu verir
      yaz(NO, { gun: bugun(), no: n });
      setNo(n);
    });
  }, [sepet.length, oturan, no]);

  // ---- Sepet ----
  const satirEkle = (s) => setSepet((l) => (l.some((x) => x.key === s.key) ? l.map((x) => (x.key === s.key ? { ...x, adet: x.adet + (s.adet || 1) } : x)) : [...l, { adet: 1, ...s }]));
  const urunEkle = (p, cay) => satirEkle({ key: `p:${p.id}:${cay || ''}`, ad: cay ? `${okunurAd(p)} (${cay})` : okunurAd(p), cay, parcalar: [{ p, adet: 1 }] });
  const adetDegis = (key, d) => setSepet((l) => l.map((x) => (x.key === key ? { ...x, adet: x.adet + d } : x)).filter((x) => x.adet > 0));
  const temizle = () => { setSepet([]); setOturan(false); setMasa(null); };
  // Fiyat kasada değiştiyse sepetteki de güncel fiyattan hesaplanır
  const guncel = (s) => ({ ...s, parcalar: s.parcalar.map((x) => ({ ...x, p: byId.get(String(x.p.id)) || x.p })) });
  const satirlar = sepet.map(guncel);
  const toplam = satirlar.reduce((t, s) => t + satirTutar(s) * s.adet, 0);

  // Bir ürüne dokunuldu: tükendi modunda işaretler, tükenmişse uyarır, değilse işi yapar
  const dokun = (p, is) => {
    if (mod) { web.tukendiDegis(p); return; }
    if (bitti(p)) { soyle(`${okunurAd(p)} tükendi`); return; }
    is();
  };
  const git = (e) => { setEkran(e); setDuzen(false); };
  const kategoriAc = (k) => {
    if (duzen || (k.key !== 'sandvic' && k.key !== 'icecek')) { setKategori(k); setGrup(0); setEkran('kategori'); return; }
    git(k.key);
  };

  // ---- Gönder ----
  const denemeId = useRef(null);
  async function gonder() {
    if (gonderiyor || !satirlar.length) return;
    if (oturan && !masa) { setEkran('masa'); return; }
    setGonderiyor(true);
    if (!denemeId.current) denemeId.current = yeniId();
    const dusen = [];
    const kalemler = [];
    satirlar.forEach((s) => {
      for (let i = 0; i < s.adet; i += 1) {
        const g = s.sandvic ? { g: yeniId().slice(0, 8), ad: s.ad } : null;
        s.parcalar.forEach((x) => {
          for (let j = 0; j < x.adet; j += 1) {
            const k = kalemYap(x.p, { cay: s.cay, grup: g });
            const sk = web?.aktif && web.stokAnahtari ? web.stokAnahtari(x.p) : null;
            if (sk != null && web.stokDus(sk)) { k.hs = sk; dusen.push(sk); }
            kalemler.push(k);
          }
        });
      }
    });
    const icecekler = icecekListesi(satirlar.filter((s) => !s.sandvic).map((s) => ({ urun: s.parcalar[0].p, cay: s.cay, adet: s.adet, ad: s.ad })));
    const id = denemeId.current;
    const istek = supabase.rpc('tezgah_gonder', { p: { id, kim, no: oturan ? null : no, masa: oturan ? masa : null, toplam, kalemler, icecekler } });
    const sonuc = await Promise.race([
      Promise.resolve(istek).catch((e) => ({ error: e })),
      new Promise((coz) => { setTimeout(() => coz({ error: { message: 'zaman aşımı' } }), 12000); }),
    ]);
    setGonderiyor(false);
    if (sonuc.error) {
      console.error('sipariş gönderilemedi:', sonuc.error.message);
      dusen.forEach((k) => web.stokArtir(k));
      soyle('Gönderilemedi. İnterneti kontrol et, tekrar bas');
      return; // aynı numarayla tekrar denenir, sipariş iki kez yazılmaz
    }
    denemeId.current = null;
    if (oturan && icecekler.some((x) => x.t !== 's') && tezgah.yon.sicak.paketci) bildirimYolla(id);
    if (!oturan) { yaz(NO, null); setNo(null); }
    setGitti({ id, no: sonuc.data?.no, masa: oturan ? masa : null, toplam, satirlar });
    temizle();
    setMod(false);
    git('gitti');
  }
  // Sepet değiştiyse yeni gönderim sayılır (önceki denemenin kaydı varsa onunla karışmasın)
  const imza = JSON.stringify(sepet.map((s) => [s.key, s.adet])) + (oturan ? masa : '');
  const sonImza = useRef(imza);
  useEffect(() => { if (sonImza.current !== imza) { sonImza.current = imza; denemeId.current = null; } }, [imza]);

  // ---- Favoriler ----
  const favIdler = (favori?.[vakit] || varsayilanFavori(products, vakit)).filter((id) => { const p = byId.get(String(id)); return p && p.durum !== 'PASIF' && Number(p.fiyat) > 0; }).slice(0, enCok);
  const favDegis = (p) => {
    const var_ = favIdler.some((x) => String(x) === String(p.id));
    if (!var_ && favIdler.length >= enCok) { soyle(`En çok ${enCok} favori olur, önce birini çıkar`); return; }
    const yeni = { ...(favori || {}), [vakit]: var_ ? favIdler.filter((x) => String(x) !== String(p.id)) : [...favIdler, p.id] };
    setFavori(yeni);
    tezgahAyarYaz('favori', yeni).catch(() => soyle('Favori kaydedilemedi'));
  };

  const urunKarosu = (p) => {
    const az = azlar.get(String(p.id));
    const foto = fotolar.get(String(p.id));
    const tk = bitti(p);
    const azTk = az ? bitti(az) : false;
    const n = kalan(p);
    const ad = okunurAd(p);
    const favMi = favIdler.some((x) => String(x) === String(p.id));
    const bardak = !foto && sicakIcecekMi(p) && <span className="tt-bardak">{cayMi(p) ? (buyukMu(p) ? <BuyukCay en={58} /> : <KucukCay en={36} />) : <Fincan en={54} />}</span>;
    const img = bardak || (foto && <img src={foto} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />);
    if (duzen) {
      return <Dugme key={p.id} className={`tt-urun ${favMi ? 'secili' : ''}`} aria-pressed={favMi} onClick={() => favDegis(p)}>{img}<span className="tt-u-ad">{ad}</span><span className="tt-u-fiyat">{favMi ? 'Çıkar' : 'Ekle'}</span></Dugme>;
    }
    if (az && !mod) {
      return (
        <div key={p.id} className={`tt-urun iki ${tk && azTk ? 'bitti' : ''}`}>
          <div className="tt-iki-ust">{img}<span className="tt-u-ad">{ad}{n > 0 ? <small>{n} kaldı</small> : null}</span></div>
          <div className="tt-iki-alt">
            <Dugme className={azTk ? 'bitti' : ''} onClick={() => dokun(az, () => urunEkle(az))}>{azTk ? 'Az bitti' : `Az ${TLk(az.fiyat)}`}</Dugme>
            <Dugme className={tk ? 'bitti' : ''} onClick={() => dokun(p, () => urunEkle(p))}>{tk ? 'Tam bitti' : `Tam ${TLk(p.fiyat)}`}</Dugme>
          </div>
        </div>
      );
    }
    return (
      <Dugme key={p.id} className={`tt-urun ${tk ? 'bitti' : ''}`} onClick={() => dokun(p, () => (cayMi(p) ? git('icecek') : urunEkle(p)))}>
        {img}<span className="tt-u-ad">{ad}{!tk && n > 0 ? <small>{n} kaldı</small> : null}</span><span className="tt-u-fiyat">{tk ? 'Tükendi' : TLk(p.fiyat)}</span>
      </Dugme>
    );
  };

  const kasaNotu = tezgah.haberler.find((h) => h.tip === 'not' && h.durum === 'acik');
  const ust = (
    <div className="tt-ust">
      <Dugme className="tt-koyu tt-kim" onClick={() => { if (sepet.length && !window.confirm('Yarım sipariş var. Yine de kullanıcı değişsin mi?')) return; kullaniciDegistir(); }}>{kim}<small>Değiştir</small></Dugme>
      {kasaNotu
        ? <Dugme className="tt-not" onClick={() => tezgah.kapat(kasaNotu)}><b>Kasa:</b><span>{(kasaNotu.maddeler || []).join(', ')}</span><em>Tamam</em></Dugme>
        : <span className="tt-bosluk" />}
      <Dugme className="tt-koyu" onClick={() => git('lazim')}>Kasaya yaz</Dugme>
      {web?.aktif && <Dugme className={mod ? 'tt-kirmizi' : 'tt-cizgili'} aria-pressed={mod} onClick={() => { setMod(!mod); setDuzen(false); }}>{mod ? 'Bitti, geri dön' : 'Tükendi işaretle'}</Dugme>}
    </div>
  );
  const kategoriler = (
    <div className="tt-katlar">
      {KATEGORILER.map((k) => (
        <Dugme key={k.key} className={`tt-kat ${(ekran === 'kategori' && kategori?.key === k.key) ? 'secili' : ''}`} onClick={() => (ekran === 'kategori' && kategori?.key === k.key ? setEkran('ana') : kategoriAc(k))}>
          <span><img src={k.img} alt="" /></span>{k.ad}
        </Dugme>
      ))}
    </div>
  );

  const panel = (
    <Siparis {...{ satirlar, toplam, oturan, masa, no, gonderiyor, adetDegis, temizle, gonder }}
      ayaktaSec={() => { setOturan(false); setMasa(null); if (ekran === 'masa') git('ana'); }}
      masaSec={() => { setOturan(true); git('masa'); }} />
  );

  let sol = null;
  let sag = panel;
  if (!dataLoaded) sol = <p className="tt-bos">Açılıyor…</p>;
  else if (ekran === 'gitti' && gitti) {
    return (
      <Kok olcek={olcek} toast={toast}>
        <Gitti gitti={gitti} haber={tezgah.haberler.find((h) => h.id === gitti.id)} fotolar={fotolar} yazAc={() => git('lazim')} bitir={() => { setGitti(null); git('ana'); setVakit(simdikiVakit()); }} />
      </Kok>
    );
  } else if (ekran === 'lazim') {
    return (
      <Kok olcek={olcek} toast={toast}>
        <Lazim kim={kim} yon={tezgah.yon} geri={() => git(gitti ? 'gitti' : 'ana')} soyle={soyle} />
      </Kok>
    );
  } else if (ekran === 'sandvic') {
    return (
      <Kok olcek={olcek} toast={toast}>
        <Sandvic {...{ products, dokun, bitti, urunEkle, urunKarosu, panel, mod }} geri={() => git('ana')}
          ekle={(s) => { satirEkle(s); git('ana'); }} />
      </Kok>
    );
  } else if (ekran === 'icecek') {
    sol = <Icecekler products={products} dokun={dokun} bitti={bitti} urunEkle={urunEkle} geri={() => git('ana')} mod={mod} />;
  } else {
    let icerik;
    if (ekran === 'masa') {
      const kare = (ad, n) => {
        const dolu = (orders[ad] || []).some((i) => !i.note);
        return <Dugme key={ad} className={`tt-masa ${masa === ad ? 'secili' : dolu ? 'dolu' : ''}`} onClick={() => { setMasa(ad); git('ana'); }}><b>{n}</b>{dolu ? 'Dolu, ekle' : 'Boş'}</Dugme>;
      };
      icerik = (
        <div className="tt-masalar">
          <h1>Hangi masa?</h1>
          <h2>Salon</h2><div>{SALON.map((n) => kare(`Masa ${n}`, n))}</div>
          <h2>Alt Kat</h2><div>{ALT_KAT.map((n) => kare(`Alt Masa ${n}`, n))}</div>
        </div>
      );
    } else if (ekran === 'kategori' && kategori) {
      const gl = kategori.kat.flatMap((k) => gruplar(products, k));
      const g = gl[Math.min(grup, gl.length - 1)];
      icerik = (
        <>
          <div className="tt-baslik">
            <h1>{duzen ? `${VAKITLER.find((v) => v[0] === vakit)[1]} favorileri` : kategori.ad}</h1>
            {duzen && <Dugme className="tt-koyu" onClick={() => git('ana')}>Bitti</Dugme>}
          </div>
          {gl.length > 1 && <div className="tt-secim tt-gruplar">{gl.map((x, i) => <Dugme key={x.key} aria-pressed={x === g} className={x === g ? 'on' : ''} onClick={() => setGrup(i)}>{x.ad}</Dugme>)}</div>}
          {g ? <div className={`tt-izgara ${g.urunler.length > 12 ? 'cok' : ''}`}>{g.urunler.map(urunKarosu)}</div> : <p className="tt-bos">Bugün bu bölümde ürün yok.</p>}
        </>
      );
    } else {
      icerik = (
        <>
          <div className="tt-baslik">
            <h1>{duzen ? 'Çıkarmak için dokun, eklemek için kategori aç' : 'Favoriler'}</h1>
            <div className="tt-secim">{VAKITLER.map(([k, ad]) => <Dugme key={k} aria-pressed={vakit === k} className={vakit === k ? 'on' : ''} onClick={() => setVakit(k)}>{ad}</Dugme>)}</div>
            {!mod && <Dugme className={duzen ? 'tt-koyu' : 'tt-cizgili'} onClick={() => setDuzen(!duzen)}>{duzen ? 'Bitti' : 'Favorileri düzenle'}</Dugme>}
          </div>
          {favIdler.length ? <div className="tt-izgara">{favIdler.map((id) => urunKarosu(byId.get(String(id))))}</div> : <p className="tt-bos">Favori yok. "Favorileri düzenle"ye dokun, sonra kategoriden ürün seç.</p>}
        </>
      );
    }
    sol = <>{ust}{mod && <p className="tt-mod"><TriangleAlert size={24} /> Biten ürüne dokun. Tekrar dokununca satışa açılır.</p>}{kategoriler}{icerik}</>;
  }
  return <Kok olcek={olcek} toast={toast}><div className="tt-sol">{sol}</div>{sag}</Kok>;
}

function Kok({ olcek, toast, children }) {
  return (
    <div className="tt-kok" style={{ width: olcek.w, height: olcek.h, zoom: olcek.o }}>
      {olcek.dik && <p className="tt-dik">Tableti yan çevir</p>}
      {children}
      {toast && <div className="tt-toast" role="status">{toast}</div>}
    </div>
  );
}

function Siparis({ satirlar, toplam, oturan, masa, no, gonderiyor, adetDegis, temizle, gonder, ayaktaSec, masaSec }) {
  const liste = useRef(null);
  const n = satirlar.length;
  useEffect(() => { if (liste.current) liste.current.scrollTop = liste.current.scrollHeight; }, [n]);
  return (
    <aside className="tt-sag">
      <div className="tt-sag-ust">
        <h2>{oturan ? (masa ? masaKisa(masa) : 'Masa seç') : no ? `Adisyon ${no}` : 'Adisyon'}</h2>
        <Dugme className="tt-acik" disabled={!n} onClick={temizle}>Temizle</Dugme>
      </div>
      <div className="tt-secim iki">
        <Dugme aria-pressed={!oturan} className={!oturan ? 'on' : ''} onClick={ayaktaSec}>Ayakta</Dugme>
        <Dugme aria-pressed={oturan} className={oturan ? 'on' : ''} onClick={masaSec}>Masa</Dugme>
      </div>
      <div className="tt-satirlar" ref={liste}>
        {satirlar.map((s) => (
          <div key={s.key} className="tt-satir">
            <div><b>{s.ad}</b><span>{s.not ? `${s.not} · ` : ''}{TLk(satirTutar(s))}</span></div>
            <Dugme className="tt-acik" aria-label={`${s.ad} azalt`} onClick={() => adetDegis(s.key, -1)}>−</Dugme>
            <strong>{s.adet}</strong>
            <Dugme className="tt-acik" aria-label={`${s.ad} artır`} onClick={() => adetDegis(s.key, 1)}>+</Dugme>
          </div>
        ))}
        {!n && <p className="tt-bos">Soldan ürüne dokun, buraya eklensin.</p>}
      </div>
      <div className="tt-toplam"><span>Toplam</span><b>{TLk(toplam)}</b></div>
      <Dugme className="tt-gonder" disabled={!n || gonderiyor} onClick={gonder}>
        {gonderiyor ? 'Gönderiliyor…' : !oturan ? 'Kasaya gönder' : masa ? `${masaya(masa)} gönder` : 'Önce masa seç'}
      </Dugme>
    </aside>
  );
}

// Karodaki malzeme resmi (sitede çekirdekli yeşil zeytinin kendi resmi yok, siyah görünmesin)
const malzemeResmi = (ad) => (/çekirdekli.*yeşil/i.test(ad) ? '/tezgah-gorsel/kat/k-kesik-yesil-zeytin.webp' : malzemeGorseli(ad, { ad: '', kucuk: true }));

function SandvicResmi({ ekmek, secim, g, h }) {
  const kat = ekmekKati(ekmek);
  const { katlar, yukseklik } = sandvicDiz(kat, secim, secim.length > 7 ? 'siki' : 'acik');
  if (!katlar.length) return null;
  const en = kat.kucuk ? 640 : 950;
  const o = Math.min(g / en, h / yukseklik);
  return (
    <div className="tt-sahne" style={{ width: g, height: yukseklik * o }}>
      {katlar.map((k) => <img key={k.key} src={k.src} alt="" style={{ left: g / 2 + (k.x - SAHNE_G / 2) * o, bottom: k.alt * o, width: k.w * o, height: k.h * o, zIndex: k.z, transform: k.ayna ? 'scaleX(-1)' : undefined }} />)}
    </div>
  );
}

function Sandvic({ products, dokun, bitti, urunEkle, urunKarosu, panel, mod, geri, ekle }) {
  const [sekme, setSekme] = useState('soguk');
  const [boy, setBoy] = useState(0);
  const v = useMemo(() => sandvicVerisi(products), [products]);
  const [ekmekId, setEkmekId] = useState(null);
  const [secim, setSecim] = useState([]); // [{ key, adet }]
  const ekmek = v.ekmekler.find((e) => e.p.id === ekmekId) || null;
  const b = ekmek?.boy || 'kucuk';
  const malz = v.malzemeler.filter((m) => m[b]);
  const secili = secim.map((s) => ({ ...s, m: v.malzemeler.find((m) => m.key === s.key) })).filter((s) => s.m?.[b]);
  const degis = (key, d) => setSecim((l) => l.map((x) => (x.key === key ? { ...x, adet: x.adet + d } : x)).filter((x) => x.adet > 0));
  const parcalar = ekmek ? [{ p: ekmek.p, adet: 1 }, ...secili.map((s) => ({ p: s.m[b], adet: s.adet }))] : [];
  const tutar = parcalar.reduce((t, x) => t + Number(x.p.fiyat) * x.adet, 0);
  const sekmeler = [['soguk', 'Soğuk sandviç'], ['sicak', 'Sıcak sandviç'], ['tatli', 'Tatlı sandviç']];
  const ust = (
    <div className="tt-ust2">
      <Dugme className="tt-cizgili tt-geri" onClick={geri}>Geri</Dugme>
      <div className="tt-secim">{sekmeler.map(([k, ad]) => <Dugme key={k} aria-pressed={sekme === k} className={sekme === k ? 'on' : ''} onClick={() => { setSekme(k); setBoy(0); }}>{ad}</Dugme>)}</div>
    </div>
  );
  if (sekme !== 'soguk') {
    const gl = gruplar(products, sekme === 'sicak' ? 'SICAK SANDVİÇ' : 'TATLI SANDVİÇ');
    const g = gl[Math.min(boy, gl.length - 1)];
    return (
      <>
        <div className="tt-sol">{ust}
          <div className="tt-secim tt-gruplar">{gl.map((x, i) => <Dugme key={x.key} aria-pressed={x === g} className={x === g ? 'on' : ''} onClick={() => setBoy(i)}>{x.ad}</Dugme>)}</div>
          {g ? <div className={`tt-izgara ${g.urunler.length > 12 ? 'cok' : ''}`}>{g.urunler.map(urunKarosu)}</div> : <p className="tt-bos">Ürün yok.</p>}
        </div>
        {panel}
      </>
    );
  }
  const satir = Math.ceil(malz.length / 6);
  return (
    <>
      <div className="tt-sol tt-sandvic">{ust}
        <div className="tt-ekmekler">
          {v.ekmekler.map((e) => {
            const tk = bitti(e.p);
            return <Dugme key={e.p.id} aria-pressed={e === ekmek} className={`${e === ekmek ? 'secili' : ''} ${tk ? 'bitti' : ''}`} onClick={() => dokun(e.p, () => setEkmekId(e.p.id))}><img src={e.img} alt="" style={{ width: e.boy === 'buyuk' ? 150 : 104 }} /><span>{e.ad} <small>{tk ? 'Tükendi' : TLk(e.p.fiyat)}</small></span></Dugme>;
          })}
        </div>
        <div className="tt-malzemeler" style={{ gridTemplateRows: `repeat(${satir}, minmax(66px, 1fr)) 62px` }}>
          {malz.map((m) => {
            const p = m[b];
            const s = secili.find((x) => x.key === m.key);
            const tk = bitti(p);
            const img = malzemeResmi(m.tam);
            return (
              <Dugme key={m.key} aria-pressed={!!s} className={`${s ? 'secili' : ''} ${tk ? 'bitti' : ''}`} onClick={() => dokun(p, () => { if (!ekmek) setEkmekId((v.ekmekler.find((e) => !bitti(e.p)) || v.ekmekler[0])?.p.id); setSecim((l) => (l.some((x) => x.key === m.key) ? l.filter((x) => x.key !== m.key) : [...l, { key: m.key, adet: 1 }])); })}>
                <i>{img && <img src={img} alt="" />}</i><b>{m.ad}</b><small>{tk ? 'Tükendi' : TLk(p.fiyat)}</small>
              </Dugme>
            );
          })}
          <div className="tt-hazir" style={{ gridTemplateColumns: `repeat(${Math.max(1, v.hazir[b].length)}, minmax(0, 1fr))` }}>
            {v.hazir[b].map((p) => { const tk = bitti(p); return <Dugme key={p.id} className={`tt-koyu ${tk ? 'bitti' : ''}`} onClick={() => dokun(p, () => { urunEkle(p); geri(); })}>{hazirAd(p)}<br />{tk ? 'Tükendi' : TLk(p.fiyat)}</Dugme>; })}
          </div>
        </div>
      </div>
      <aside className="tt-sag">
        <h2 className="tt-s-ad">{ekmek ? `${ekmek.ad} Sandviç` : 'Önce ekmek seç'}</h2>
        <div className="tt-s-resim">{ekmek ? <SandvicResmi ekmek={ekmek} g={340} h={210} secim={secili.map((s) => ({ key: s.key, ad: s.m.tam, adet: s.adet }))} /> : <p className="tt-bos">Ekmeğe, sonra malzemelere dokun.</p>}</div>
        <div className="tt-satirlar">
          {secili.map((s) => (
            <div key={s.key} className="tt-satir ince"><div><b>{s.m.ad}</b><span>{TLk(s.m[b].fiyat * s.adet)}</span></div>
              <Dugme className="tt-acik" aria-label={`${s.m.ad} azalt`} onClick={() => degis(s.key, -1)}>−</Dugme><strong>{s.adet}</strong><Dugme className="tt-acik" aria-label={`${s.m.ad} artır`} onClick={() => degis(s.key, 1)}>+</Dugme></div>
          ))}
        </div>
        <div className="tt-toplam"><span>Sandviç</span><b>{TLk(tutar)}</b></div>
        <Dugme className="tt-gonder" disabled={!ekmek || !secili.length || mod} onClick={() => {
          const imza = parcalar.map((x) => `${x.p.id}x${x.adet}`).sort().join(',');
          ekle({ key: `s:${imza}`, sandvic: true, ad: `${ekmek.ad} Sandviç`, not: secili.map((s) => (s.adet > 1 ? `${s.adet}× ${s.m.ad}` : s.m.ad)).join(', '), parcalar });
        }}>Siparişe ekle</Dugme>
      </aside>
    </>
  );
}
function hazirAd(p) {
  const a = `${p.ad} ${p.satisAdi || ''}`.toLocaleLowerCase('tr-TR');
  return `Hazır ${/karışık/.test(a) ? 'Karışık' : /ton/.test(a) ? 'Ton Balıklı' : /tavuk/.test(a) ? 'Tavuklu' : /menü/.test(a) ? 'Beyaz Peynirli' : okunurAd(p)}`;
}

function Icecekler({ products, dokun, bitti, urunEkle, geri }) {
  const gl = gruplar(products, 'İÇECEKLER');
  const hepsi = gl.flatMap((g) => g.urunler);
  const sicak = hepsi.filter(sicakIcecekMi);
  const caylar = sicak.filter(cayMi).sort((a, b) => Number(buyukMu(a)) - Number(buyukMu(b)));
  const SIRA = ['Türk Sade', 'Türk Orta', 'Türk Şekerli', 'Nescafe Sütlü', 'Nescafe Sütsüz'];
  const kahveler = sicak.filter((p) => !cayMi(p)).map((p) => ({ p, ...kahveAdi(p) })).sort((a, b) => { const s = (x) => { const i = SIRA.indexOf(`${x.tur} ${x.cins}`); return i < 0 ? 9 : i; }; return s(a) - s(b); });
  const ONCE = ['Su', 'Ayran', 'Coca Cola', 'Cola Zero', 'Fanta', 'Sprite', 'Sarıyer Kola', 'Ice Tea Limon', 'Ice Tea Şeftali', 'Ice Tea Mango'];
  const soguk = hepsi.filter((p) => !sicakIcecekMi(p)).map((p) => ({ p, ad: okunurAd(p) })).sort((a, b) => { const s = (x) => { const i = ONCE.indexOf(x.ad); return i < 0 ? 99 : i; }; return s(a) - s(b) || a.ad.split(' ')[0].localeCompare(b.ad.split(' ')[0], 'tr'); });
  return (
    <>
      <div className="tt-ust2"><Dugme className="tt-cizgili tt-geri" onClick={geri}>Geri</Dugme><h1>Sıcak</h1></div>
      <div className="tt-sicaklar">
        {caylar.flatMap((p) => CAY_TURLERI.map((c) => {
          const byk = buyukMu(p);
          const tk = bitti(p);
          return <Dugme key={`${p.id}${c}`} className={`${byk ? 'buyuk' : 'kucuk'} ${tk ? 'bitti' : ''}`} onClick={() => dokun(p, () => urunEkle(p, c))}><i>{byk ? <BuyukCay renk={CAY_RENK[c]} en={46} /> : <KucukCay renk={CAY_RENK[c]} en={28} />}</i><b>{c}</b><small>{byk ? 'Büyük' : 'Küçük'} · {tk ? 'bitti' : TLk(p.fiyat)}</small></Dugme>;
        }))}
        {kahveler.map(({ p, tur, cins }) => { const tk = bitti(p); return <Dugme key={p.id} className={`kahve ${tk ? 'bitti' : ''}`} onClick={() => dokun(p, () => urunEkle(p))}><small>{tur}</small><b>{cins}</b><small>{tk ? 'Tükendi' : TLk(p.fiyat)}</small></Dugme>; })}
      </div>
      <h1 className="tt-soguk-b">Soğuk</h1>
      <div className="tt-soguklar">
        {soguk.map(({ p, ad }) => { const tk = bitti(p); return <Dugme key={p.id} className={tk ? 'bitti' : ''} onClick={() => dokun(p, () => urunEkle(p))}><b>{ad}</b><small>{tk ? 'Tükendi' : TLk(p.fiyat)}</small></Dugme>; })}
      </div>
    </>
  );
}

function Gitti({ gitti, haber, fotolar, yazAc, bitir }) {
  const d = haber?.durum;
  const odeme = d === 'odendi' || d === 'tamam' ? 'Ödendi' : d === 'kapandi' ? 'Kasada kapatıldı' : 'Ödeme bekleniyor';
  const { masa } = gitti;
  return (
    <>
      <div className="tt-gitti">
        <h1>{masa ? 'Masaya yazıldı' : 'Kasaya gitti'}</h1>
        <div>
          <span>{masa ? masaKisa(masa).replace(/ \d+$/, '') : 'Adisyon'}</span>
          <strong className={String(masa ? masa.split(' ').pop() : gitti.no).length > 2 ? 'uzun' : ''}>{masa ? masa.split(' ').pop() : gitti.no}</strong>
          <span>{masa ? 'Hesabı masada' : 'Müşteri kasada ödeyecek'}</span>
          <b>{TLk(gitti.toplam)}</b>
        </div>
        {!masa && <p className={odeme === 'Ödendi' ? 'odendi' : ''} role="status">{odeme}</p>}
      </div>
      <div className="tt-sol tt-hazirla">
        <h1>Hazırlanacaklar</h1>
        <div className="tt-h-liste">
          {gitti.satirlar.filter((s) => s.sandvic).map((s) => (
            <section key={s.key} className="tt-h-sandvic">
              <h2>{s.adet > 1 ? `${s.adet}× ` : ''}{s.ad}</h2>
              <div>{s.parcalar.slice(1).map((x) => { const ad = okunurAd(x.p); const img = malzemeResmi(ad); return <figure key={x.p.id}><i>{img && <img src={img} alt="" />}</i><figcaption>{x.adet > 1 ? `${x.adet}× ` : ''}{ad}</figcaption></figure>; })}</div>
            </section>
          ))}
          <div className="tt-h-diger">
            {gitti.satirlar.filter((s) => !s.sandvic).map((s) => {
              const { p } = s.parcalar[0];
              const f = fotolar.get(String(p.id));
              return <div key={s.key}>{cayMi(p) ? (buyukMu(p) ? <BuyukCay renk={CAY_RENK[s.cay]} en={84} /> : <KucukCay renk={CAY_RENK[s.cay]} en={56} />) : sicakIcecekMi(p) && !f ? <Fincan en={84} /> : f && <img src={f} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}<b>{s.adet > 1 ? `${s.adet}× ` : ''}{s.ad}</b></div>;
            })}
          </div>
        </div>
        <div className="tt-h-alt">
          <Dugme className="tt-cizgili" onClick={yazAc}>Kasaya yaz</Dugme>
          <Dugme className="tt-koyu" onClick={bitir}>Hazır, sıradaki müşteri</Dugme>
        </div>
      </div>
    </>
  );
}

function Lazim({ kim, yon, geri, soyle }) {
  const [liste, setListe] = useState(null);
  const [secim, setSecim] = useState([]);
  const [yazi, setYazi] = useState('');
  const [gonderiyor, setGonderiyor] = useState(false);
  useEffect(() => {
    let iptal = false;
    supabase.from('tezgah_lazim').select('*').order('sira').order('id').then(({ data, error }) => { if (!iptal) setListe(error ? [] : data || []); });
    return () => { iptal = true; };
  }, []);
  const degis = (ad) => setSecim((l) => (l.includes(ad) ? l.filter((x) => x !== ad) : [...l, ad]));
  async function ekle(e) {
    e.preventDefault();
    const ad = yazi.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!ad) return;
    const kucuk = (s) => s.toLocaleLowerCase('tr-TR');
    const eski = (liste || []).find((x) => kucuk(x.ad) === kucuk(ad));
    const son = eski ? eski.ad : ad.charAt(0).toLocaleUpperCase('tr-TR') + ad.slice(1);
    setYazi('');
    setSecim((l) => (l.includes(son) ? l : [...l, son]));
    if (eski) return;
    const { data } = await supabase.from('tezgah_lazim').insert({ ad: son, ekleyen: kim }).select().maybeSingle();
    setListe((l) => [...(l || []), data || { id: son, ad: son }]);
  }
  async function gonder() {
    if (!secim.length || gonderiyor) return;
    setGonderiyor(true);
    const id = yeniId();
    let hata = null;
    try { ({ error: hata } = await supabase.from('tezgah_haber').insert({ id, tip: 'lazim', kim, maddeler: secim }).select('id').maybeSingle()); } catch (e) { hata = e; }
    setGonderiyor(false);
    if (hata) { soyle('Gönderilemedi. İnterneti kontrol et, tekrar bas'); return; }
    if (yon.lazim.paketci) bildirimYolla(id);
    soyle('Kasaya gitti');
    geri();
  }
  const resimli = (liste || []).filter((x) => x.gorsel);
  const yazili = (liste || []).filter((x) => !x.gorsel);
  const resim = (g) => (/^k-/.test(g) ? `/tezgah-gorsel/kat/${g}.webp` : `/tezgah-gorsel/${g}.webp`);
  return (
    <>
      <div className="tt-sol">
        <div className="tt-ust2"><Dugme className="tt-cizgili tt-geri" onClick={geri}>Geri</Dugme><h1>Ne lazım?</h1></div>
        <div className="tt-lazim">
          <div className="tt-l-resimli">{resimli.map((x) => <Dugme key={x.id} aria-pressed={secim.includes(x.ad)} className={secim.includes(x.ad) ? 'secili' : ''} onClick={() => degis(x.ad)}><i><img src={resim(x.gorsel)} alt="" /></i><b>{x.ad}</b></Dugme>)}</div>
          <div className="tt-l-yazili">{yazili.map((x) => <Dugme key={x.id} aria-pressed={secim.includes(x.ad)} className={secim.includes(x.ad) ? 'secili' : ''} onClick={() => degis(x.ad)}>{x.ad}</Dugme>)}</div>
        </div>
      </div>
      <aside className="tt-sag">
        <h2 className="tt-s-ad">Kasaya gidecek</h2>
        <div className="tt-satirlar">
          {secim.map((ad) => <div key={ad} className="tt-satir"><div><b>{ad}</b></div><Dugme className="tt-acik tt-cikar" onClick={() => degis(ad)}>Çıkar</Dugme></div>)}
          {!secim.length && <p className="tt-bos">Eksik olanlara dokun, burada toplansın.</p>}
        </div>
        <form className="tt-l-form" onSubmit={ekle}>
          <label htmlFor="tt-lazim-yaz">Listede yoksa yaz</label>
          <div><input id="tt-lazim-yaz" value={yazi} onChange={(e) => setYazi(e.target.value)} placeholder="Örn. mısır" maxLength={40} autoComplete="off" /><button type="submit" className="tt-d tt-koyu">Ekle</button></div>
        </form>
        <Dugme className="tt-gonder" disabled={!secim.length || gonderiyor} onClick={gonder}>{gonderiyor ? 'Gönderiliyor…' : 'Kasaya gönder'}</Dugme>
      </aside>
    </>
  );
}
