import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Check, ChevronRight, ChevronDown, Calculator, FlaskConical, ShoppingBasket, Store, Tags, Scale, Link2, StickyNote, Settings2, Eye, EyeOff } from 'lucide-react';
import { beyinYukle, isaretKoy, sonBeyinVerisi, gunSonuVeriGetir } from './beyinVeri';
import { modelKur, nabizHesapla, tespitUret, ozetKartlari, urunHaritasi, grupPerformansi, gordumImza, tl, yuzde, isaretli } from './beyinHesap';
import { gunSonuTahmin } from './gunSonu';
import BeyinArac from './BeyinAraclar';
import { kategoriKiyas } from './beyinKategori';
import './Beyin.css';

// Görünür araçlar (sade); diğerleri "Diğer araçlar" altında kapalı durur.
const ARACLAR = [
  { id: 'simulator', ad: 'Ya şöyle yapsaydık', alt: 'Fiyatı ya da porsiyonu değiştirsem ne olur?', Icon: Calculator },
  { id: 'fiyat', ad: 'Fiyat bekçisi', alt: 'Hangi malzemenin fiyatı değişti?', Icon: Tags },
  { id: 'kanal', ad: 'Kanal ve saat', alt: 'Dükkân, paket, site · hangi saatte ne satılıyor', Icon: Store },
];
const DIGER_ARACLAR = [
  { id: 'sepet', ad: 'Birlikte satılanlar', alt: 'Birlikte alınan ürünler', Icon: ShoppingBasket },
  { id: 'deney', ad: 'Deneyler', alt: 'Yeni ürün işe yaradı mı?', Icon: FlaskConical },
  { id: 'alim', ad: 'Alımlar ve fire', alt: 'Kilo kilo alım girişi', Icon: Scale },
  { id: 'eslestirme', ad: 'Ürün–malzeme', alt: 'Site ürünlerinin gramajları', Icon: Link2 },
  { id: 'notlar', ad: 'Notlar', alt: 'Anormal günleri açıkla', Icon: StickyNote },
  { id: 'ayarlar', ad: 'Ayarlar', alt: 'Kategori marjı, komisyon', Icon: Settings2 },
];
const GUN_ADLARI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const ILK_UYARI = 3;

const SEVIYE_RENK = { kirmizi: 'by-k', turuncu: 'by-t', sari: 'by-s', yesil: 'by-y', mavi: 'by-m' };
const SEVIYE_IKON = { kirmizi: '🔴', turuncu: '🟠', sari: '🟡', yesil: '🟢', mavi: '🔵' };

// Geçen haftanın aynı günüyle kıyas: ▲/▼ yüzde (yeşil/kırmızı)
function FarkYuzde({ simdi, once }) {
  if (!(once > 0)) return null;
  const f = (simdi - once) / once;
  const sinif = f >= 0.03 ? 'by-iyi' : f <= -0.03 ? 'by-kotu' : 'by-notr';
  return <em className={`by-fark ${sinif}`}>{Math.abs(f) < 0.005 ? 'aynı' : `${f >= 0 ? '▲' : '▼'} %${Math.round(Math.abs(f) * 100)}`}</em>;
}

function Nabiz({ n, kapsama, gs }) {
  const t = gs && gs.tahmin;
  const gecen = gs && gs.gunAdi ? `geçen ${gs.gunAdi}` : 'geçen hafta';
  return (
    <section className="by-nabiz">
      <div className="by-rakam">
        <span>BUGÜN CİRO</span>
        <b>{n ? tl(n.ciro) : '…'}</b>
        <small>
          {n ? `saat ${n.saat} itibarıyla` : 'güncelleniyor'}
          {n && n.gecenCiro > 0 && <> · <FarkYuzde simdi={n.ciro} once={n.gecenCiro} /> · {gecen} bu saatte {tl(n.gecenCiro)}</>}
        </small>
      </div>
      <div className="by-rakam">
        <span>BUGÜN TAHMİNİ KÂR</span>
        <b>{n ? tl(n.kar) : '…'}</b>
        <small title="Kâr, reçetesi olan ürünlerin satış − malzeme maliyetinden hesaplanır; reçetesi olmayanlar (çoğu yemek) kategori ortalamasıyla tahmin edilir.">
          {n && n.gecenKar > 0 ? <><FarkYuzde simdi={n.kar} once={n.gecenKar} /> · {gecen} bu saatte {tl(n.gecenKar)}</> : 'satış − malzeme maliyeti'}
          {' · '}reçetesi olan satışlar %{Math.round(kapsama.hesapOran * 100)}
        </small>
      </div>
      <div className="by-rakam by-tahmin">
        <span>GÜN SONU TAHMİNİ</span>
        {t ? (
          <>
            <b>{t.bitti ? tl(t.tahmin) : `≈ ${tl(t.tahmin)}`}</b>
            <small>
              {t.bitti
                ? 'Bu saatte normalde gün bitmiş oluyor.'
                : `büyük ihtimalle ${tl(t.alt)} – ${tl(t.ust)} arası · son ${t.gunSayisi} ${gs.gunAdi}'ye göre`}
            </small>
            {gs.gecenToplam > 0 && (
              <small>
                <FarkYuzde simdi={t.tahmin} once={gs.gecenToplam} /> · {gecen} gün sonu {tl(gs.gecenToplam)}
              </small>
            )}
          </>
        ) : (
          <>
            <b>—</b>
            <small>Yeterli geçmiş gün yok</small>
          </>
        )}
      </div>
    </section>
  );
}

function Kart({ t, onGordum, onAc, onYanlis }) {
  return (
    <article className={`by-kart ${SEVIYE_RENK[t.seviye]}`}>
      <header>
        <span className="by-tur">
          {SEVIYE_IKON[t.seviye]} {t.tur}
        </span>
        {(t.etkiMetni || t.etki) ? (
          <span className={`by-etki ${t.etki < 0 || t.etkiEksi ? 'by-eksi' : 'by-arti'}`}>{t.etkiMetni || `${t.etkiFirsat ? 'fırsat ' : ''}${isaretli(t.etki)}/ay`}</span>
        ) : null}
      </header>
      <h3>{t.baslik}</h3>
      <p>{t.cumle}</p>
      <p className="by-aksiyon">👉 {t.aksiyon}{t.not && <small className="by-kartnot"> ({t.not})</small>}</p>
      <footer>
        <button type="button" className="by-btn" onClick={() => onAc(t)}>
          Detay <ChevronRight size={16} />
        </button>
        {t.anahtar === 'supheli' && t.detay?.liste?.length > 0 && onYanlis && (
          <button type="button" className="by-btn by-kirmizi-btn" onClick={() => onYanlis(t.detay.liste)} title="Bu satışlar Beyin'de ve Ürün Satışları'nda sayılmaz; kasa kaydı değişmez">
            Yanlış giriş — raporlara katma
          </button>
        )}
        {!t.gizli && t.anahtar !== 'supheli' && (
          <button type="button" className="by-btn by-hafif" onClick={() => onGordum(t)}>
            <Check size={16} /> Gördüm
          </button>
        )}
      </footer>
    </article>
  );
}

function Harita({ harita, onUrun }) {
  if (!harita) return null;
  const KUTU = [
    { id: 'yildiz', ad: '⭐ Çok satıyor, iyi kazandırıyor', alt: 'Böyle devam', s: 'by-hy' },
    { id: 'at', ad: '⚠️ Çok satıyor, az kazandırıyor', alt: 'Fiyatına bir bak', s: 'by-ha' },
    { id: 'bulmaca', ad: '💡 Az satıyor, iyi kazandırıyor', alt: 'Daha çok öne çıkar', s: 'by-hb' },
    { id: 'tas', ad: '🪨 Az satıyor, az kazandırıyor', alt: 'Menüde kalmalı mı?', s: 'by-ht' },
  ];
  return (
    <section className="by-blok by-harita-blok">
      <h2>Menü haritası <small>son 4 hafta · "çok satıyor" = 4 haftada {Math.round(harita.adetSinir)}+ adet · "iyi kazandırıyor" = kâr oranı {yuzde(harita.marjSinir)}+</small></h2>
      <p className="by-ipucu">Reçetesi olmayan ürünler (çoğu yemek) ve küçük/büyük ekmek sandviç satırları bu haritada yok.</p>
      <div className="by-harita">
        {KUTU.map((k) => (
          <div key={k.id} className={`by-hkutu ${k.s}`}>
            <b>{k.ad}</b>
            <small>{k.alt}</small>
            <ul>
              {harita.kutu[k.id].map((u) => (
                <li key={u.ad}>
                  <button type="button" onClick={() => onUrun(u.ad)}>
                    <span>{u.ad}</span>
                    <em>{yuzde(u.marj)} · {u.adet} ad.</em>
                  </button>
                </li>
              ))}
              {!harita.kutu[k.id].length && <li className="by-dahasi">—</li>}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function Kategoriler({ satirlar, onAc }) {
  const yt = (n) => (n === null || !Number.isFinite(n) ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}%${Math.round(Math.abs(n) * 100)}`);
  return (
    <details className="by-blok by-grup">
      <summary><h2>Kategoriler <small>son 4 hafta · birine dokun: kendi içinde değerlendirme</small></h2></summary>
      <table className="by-gtablo by-kiyas">
        <thead><tr><th>Kategori</th><th className="sag">Ciro</th><th>Ciro payı</th><th className="sag">Brüt kâr</th><th>Kâr payı*</th><th className="sag">Marj</th><th className="sag">Trend</th></tr></thead>
        <tbody>
          {satirlar.map((s) => (
            <tr key={s.k} onClick={() => onAc(s.k)}>
              <td><b>{s.k}</b></td>
              <td className="sag">{tl(s.ciro)}</td>
              <td className="by-paycell"><i style={{ width: `${s.ciroPay * 100}%` }} /><span>%{Math.round(s.ciroPay * 100)}</span></td>
              <td className="sag">{s.kar === null ? '—' : tl(s.kar)}</td>
              <td className="by-paycell by-yesilpay">{s.karPay === null ? <span className="by-soluk">maliyet yok</span> : (<><i style={{ width: `${s.karPay * 100}%` }} /><span>%{Math.round(s.karPay * 100)}</span></>)}</td>
              <td className="sag">{yuzde(s.marj)}</td>
              <td className={`sag ${s.trend !== null && s.trend <= -0.1 ? 'by-kotu-y' : s.trend !== null && s.trend >= 0.1 ? 'by-iyi-y' : ''}`}>{yt(s.trend)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="by-ipucu">* Kâr payı: maliyeti bilinen (ya da tahmini marjı girilen) kategoriler arasındaki pay.</p>
    </details>
  );
}

function GrupTablo({ baslik, alt, liste, onUrun, ilk = 8, acik = false }) {
  const [hepsi, setHepsi] = useState(false);
  const l = hepsi ? liste : liste.slice(0, ilk);
  return (
    <details className="by-blok by-grup" open={acik}>
      <summary>
        <h2>{baslik} <small>{alt}</small></h2>
      </summary>
      <table className="by-gtablo">
        <thead><tr><th>Ürün</th><th className="sag">Adet</th><th className="sag">Ciro</th><th className="sag">Kâr</th><th className="sag">Marj</th></tr></thead>
        <tbody>
          {l.map((u) => (
            <tr key={u.ad} onClick={() => onUrun(u.ad)}>
              <td>{u.ad}{u.sanal ? <small> · ort. {tl(u.fiyat)}</small> : null}</td>
              <td className="sag">{Math.round(u.adet)}</td>
              <td className="sag">{tl(u.ciro)}</td>
              <td className="sag">{u.kar === null ? '—' : tl(u.kar)}</td>
              <td className="sag">{u.marj === null ? <span className="by-soluk">maliyet yok</span> : yuzde(u.marj)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {liste.length > ilk && (
        <button type="button" className="by-btn by-hafif" onClick={() => setHepsi((x) => !x)}>{hepsi ? 'Daha az' : `Tümü (${liste.length})`}</button>
      )}
    </details>
  );
}

export default function Beyin() {
  const [ilk] = useState(() => sonBeyinVerisi());
  const [d, setD] = useState(() => ilk?.d || null);
  const [eskiZaman, setEskiZaman] = useState(() => ilk?.zaman || null); // gösterilen veri önceki açılıştan mı
  const [hata, setHata] = useState('');
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hepsi, setHepsi] = useState(false);
  const [gizlileriGoster, setGizlileriGoster] = useState(false);
  const [arac, setArac] = useState(null); // { id, ... }
  const [digerAcik, setDigerAcik] = useState(false);
  const [gsVeri, setGsVeri] = useState(null);
  const [gsDenendi, setGsDenendi] = useState(false);

  // Bugünün rakamları (ciro, kâr, gün sonu tahmini): açılışta, dakikada bir ve sayfaya geri dönülünce
  const bugunYukle = useCallback(async () => {
    try {
      setGsVeri(await gunSonuVeriGetir());
    } catch {
      // eldeki son rakam kalır, bir dakika sonra yeniden denenir
    } finally {
      setGsDenendi(true);
    }
  }, []);
  useEffect(() => {
    const al = () => { if (!document.hidden) bugunYukle(); };
    al();
    const t = setInterval(al, 60000);
    document.addEventListener('visibilitychange', al);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', al); };
  }, [bugunYukle]);

  const yukle = useCallback(async () => {
    setYukleniyor(true);
    try {
      setD(await beyinYukle());
      setEskiZaman(null);
      setHata('');
    } catch (e) {
      setHata(e.message || 'Yüklenemedi');
    } finally {
      setYukleniyor(false);
    }
  }, []);
  useEffect(() => { yukle(); }, [yukle]);

  const model = useMemo(() => (d ? modelKur(d) : null), [d]);
  const tespitler = useMemo(() => (model ? tespitUret(model, d) : []), [model, d]);
  const gs = useMemo(() => {
    if (!gsVeri) return null;
    const tahmin = gunSonuTahmin(Number(gsVeri.bugun) || 0, gsVeri.gunler || []);
    const g = (gsVeri.gunler || [])[0];
    const gunAdi = g ? GUN_ADLARI[new Date(`${g[0]}T12:00:00Z`).getUTCDay()] : 'gün';
    return { tahmin, gunAdi, gecenToplam: g ? Number(g[2]) || 0 : 0 };
  }, [gsVeri]);
  const nabiz = useMemo(() => (model && (gsVeri || gsDenendi) ? nabizHesapla(model, gsVeri) : null), [model, gsVeri, gsDenendi]);
  const ozet = useMemo(() => (model ? ozetKartlari(model, tespitler) : []), [model, tespitler]);
  const harita = useMemo(() => (model ? urunHaritasi(model) : null), [model]);
  const kiyas = useMemo(() => (model ? kategoriKiyas(model) : []), [model]);
  const gruplar = useMemo(() => (model ? { menu: grupPerformansi(model, 'menu').sort((a, b) => b.ciro - a.ciro), ek: grupPerformansi(model, 'ek'), malzeme: grupPerformansi(model, 'malzeme') } : null), [model]);

  const gorunen = tespitler.filter((t) => gizlileriGoster || !t.gizli);
  const liste = hepsi ? gorunen : gorunen.slice(0, ILK_UYARI);
  const gizliSayi = tespitler.filter((t) => t.gizli).length;

  const gordum = async (t) => {
    try {
      const imza = gordumImza(model, t);
      await isaretKoy(`gordum:${t.anahtar}`, imza);
      setD((o) => ({ ...o, isaretler: [...o.isaretler.filter((i) => i.anahtar !== `gordum:${t.anahtar}`), { anahtar: `gordum:${t.anahtar}`, imza }] }));
    } catch (e) {
      setHata(e.message);
    }
  };
  const kartAc = (t) => setArac({ id: 'kart', kart: t });
  // Şüpheli satışları "yanlış giriş" say: raporlara katılmaz (kasa kaydı ve gün sonu değişmez)
  const yanlisSay = async (satirlar) => {
    try {
      for (const x of satirlar) await isaretKoy(`yanlis:${x.id}`, null);
      setD((o) => ({ ...o, isaretler: [...o.isaretler, ...satirlar.map((x) => ({ anahtar: `yanlis:${x.id}` }))] }));
    } catch (e) {
      setHata(e.message);
    }
  };

  if (!d) {
    return <div className="by-govde">{hata ? <div className="by-hata">{hata}</div> : <div className="by-bos">İşletmenin beyni düşünüyor…</div>}</div>;
  }

  return (
    <div className="by-govde">
      {hata && <div className="by-hata">{hata}</div>}
      <div className="by-ustbar">
        <span className="by-guncel">
          <b>Son güncelleme: {nabiz ? nabiz.saat : model.simdi.slice(11, 16)}</b>
          {' · '}Uyarılar ve özetler son 4 tam haftaya göre ({model.aralik}); her Pazartesi yenilenir. Bugünün rakamları dakikada bir güncellenir.
        </span>
        {eskiZaman && (
          <span className="by-eski">
            {new Date(eskiZaman).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} verisi gösteriliyor
            {yukleniyor ? ' · güncelleniyor…' : ''}
          </span>
        )}
        <button type="button" className="by-btn" onClick={() => { yukle(); bugunYukle(); }} disabled={yukleniyor}>
          <RefreshCw size={16} className={yukleniyor ? 'by-don' : ''} /> Yenile
        </button>
      </div>

      <Nabiz n={nabiz} kapsama={model.kapsama} gs={gs} />

      <section className="by-ozet-kartlar">
        {ozet.map((k, i) => (
          <div key={i} className={`by-ozet-kart by-ozet-${k.renk}`}>
            <span className="by-ozet-ikon">{k.ikon}</span>
            <div>
              <b>{k.baslik}</b>
              <small>{k.alt}</small>
            </div>
          </div>
        ))}
      </section>

      <section className="by-blok by-tespitler">
        <h2>
          {hepsi ? 'Tüm uyarılar' : 'En önemli uyarılar'} <small>{gorunen.length > ILK_UYARI && !hepsi ? `${ILK_UYARI} / ${gorunen.length}` : gorunen.length}{gizliSayi ? ` · ${gizliSayi} görüldü` : ''}</small>
        </h2>
        {liste.length === 0 && <div className="by-bos">Şu an dikkat gerektiren bir şey yok 👌</div>}
        <div className="by-kartlar">
          {liste.map((t) => (
            <Kart key={t.anahtar} t={t} onGordum={gordum} onAc={kartAc} onYanlis={yanlisSay} />
          ))}
        </div>
        <div className="by-alt-btn">
          {gorunen.length > ILK_UYARI && (
            <button type="button" className="by-btn" onClick={() => setHepsi((x) => !x)}>
              {hepsi ? `Sadece ilk ${ILK_UYARI}` : `Tümünü göster (${gorunen.length})`}
            </button>
          )}
          {gizliSayi > 0 && (
            <button type="button" className="by-btn by-hafif" onClick={() => setGizlileriGoster((x) => !x)}>
              {gizlileriGoster ? <EyeOff size={16} /> : <Eye size={16} />} {gizlileriGoster ? 'Görülenleri gizle' : 'Görülenleri de göster'}
            </button>
          )}
        </div>
      </section>

      <Harita harita={harita} onUrun={(u) => setArac({ id: 'urun', urun: u })} />

      <GrupTablo baslik="Menü performansı" alt="ana ürünler · son 4 hafta" liste={gruplar.menu} onUrun={(u) => setArac({ id: 'urun', urun: u })} />
      <GrupTablo baslik="Yan ürünler" alt="içecekler, kahvaltılıklar, site ekstraları" liste={gruplar.ek} onUrun={(u) => setArac({ id: 'urun', urun: u })} />
      <GrupTablo baslik="Sandviç malzemeleri" alt="ekmek ve sandviç içi kalemler" liste={gruplar.malzeme} onUrun={(u) => setArac({ id: 'urun', urun: u })} />
      <Kategoriler satirlar={kiyas} onAc={(k) => setArac({ id: 'kategori', k })} />

      <section className="by-blok">
        <h2>Araçlar</h2>
        <div className="by-araclar by-araclar-ana">
          {ARACLAR.map(({ id, ad, alt, Icon }) => (
            <button key={id} type="button" className="by-arac" onClick={() => setArac({ id })}>
              <Icon size={26} />
              <b>{ad}</b>
              <small>{alt}</small>
            </button>
          ))}
        </div>
        <button type="button" className="by-diger" onClick={() => setDigerAcik((x) => !x)} aria-expanded={digerAcik}>
          {digerAcik ? <ChevronDown size={18} /> : <ChevronRight size={18} />} Diğer araçlar ({DIGER_ARACLAR.length})
        </button>
        {digerAcik && (
          <div className="by-araclar">
            {DIGER_ARACLAR.map(({ id, ad, alt, Icon }) => (
              <button key={id} type="button" className="by-arac" onClick={() => setArac({ id })}>
                <Icon size={22} />
                <b>{ad}</b>
                <small>{alt}</small>
              </button>
            ))}
          </div>
        )}
      </section>

      {arac && <BeyinArac arac={arac} d={d} model={model} setD={setD} onKapat={() => setArac(null)} onAc={setArac} onYenile={yukle} />}
    </div>
  );
}
