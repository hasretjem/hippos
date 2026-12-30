// Masalar'daki sarı şerit: tezgahtan gelen siparişler, masaya yazılanların içecekleri ve lazım listesi.
// Hiç kayıt yoksa hiçbir şey çizilmez, Masalar eskisi gibi görünür. Ses çıkarmaz.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, Send } from 'lucide-react';
import { tezgahMi, TEZGAH_ON } from './useTezgah';
import { IcecekIkon } from './ikonlar';
import { okunurAd } from './urunler';
import YeniTatliKarti from './YeniTatliKarti';
import './serit.css';

const TLk = (n) => `${Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ₺`;
const dk = (ts) => { const d = Math.max(0, Math.floor((Date.now() - ts) / 60000)); return d < 1 ? 'şimdi' : d < 60 ? `${d} dk` : `${Math.floor(d / 60)} sa ${d % 60} dk`; };
const SICAK = { b: 'buyuk', k: 'kucuk', h: 'kahve' };

// Adisyon içeriği: tablette yapılan sandviç tek başlık altında, aynı ürünler "2×" olarak
export function icerikGrupla(items) {
  const l = [];
  const m = new Map();
  (items || []).forEach((i) => {
    if (i.tz?.g) {
      let g = m.get(`g:${i.tz.g}`);
      if (!g) { g = { ad: i.tz.ad, n: 1, tutar: 0, alt: [] }; m.set(`g:${i.tz.g}`, g); l.push(g); }
      g.tutar += Number(i.fiyat) || 0;
      if (!i.ekmek && !/ekmek/i.test(i.ad)) g.alt.push(okunurAd(i));
      return;
    }
    const ad = i.note ? i.ad : okunurAd(i);
    const k = `${ad}|${i.fiyat}|${!!i.note}`;
    const e = m.get(k);
    if (e) { e.n += 1; e.tutar += Number(i.fiyat) || 0; } else { const y = { ad, n: 1, tutar: Number(i.fiyat) || 0, alt: [], not: !!i.note }; m.set(k, y); l.push(y); }
  });
  return l;
}

// Düğmenin altında (yer yoksa üstünde) açılan pencere. Sayfanın en üstünde durur, kart kenarında kesilmez.
function Acilir({ hedef, kapat, children, uzerinde, ayrildi }) {
  const ref = useRef(null);
  const [yer, setYer] = useState(null);
  useLayoutEffect(() => {
    const h = hedef.getBoundingClientRect();
    const p = ref.current.getBoundingClientRect();
    const sol = Math.max(8, Math.min(h.left, window.innerWidth - p.width - 8));
    const ust = h.bottom + 6 + p.height <= window.innerHeight - 8 ? h.bottom + 6 : Math.max(8, h.top - p.height - 6);
    setYer({ left: sol, top: ust });
  }, [hedef]);
  useEffect(() => {
    const dis = (e) => { if (!ref.current?.contains(e.target) && !hedef.contains(e.target)) kapat(); };
    const esc = (e) => { if (e.key === 'Escape') kapat(); };
    document.addEventListener('pointerdown', dis);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', dis); document.removeEventListener('keydown', esc); };
  }, [hedef, kapat]);
  return createPortal(
    <div ref={ref} className="tz-pop" style={yer ? { left: yer.left, top: yer.top } : { left: 0, top: 0, visibility: 'hidden' }} onMouseEnter={uzerinde} onMouseLeave={ayrildi}>{children}</div>,
    document.body,
  );
}

function Soguklar({ liste, verildi }) {
  const dugme = useRef(null);
  const [acik, setAcik] = useState(false);
  const zaman = useRef(null);
  const ac = () => { clearTimeout(zaman.current); setAcik(true); };
  const birazdanKapat = () => { clearTimeout(zaman.current); zaman.current = setTimeout(() => setAcik(false), 250); };
  useEffect(() => () => clearTimeout(zaman.current), []);
  const n = liste.reduce((t, x) => t + x.n, 0);
  return (
    <>
      <button ref={dugme} type="button" className="tz-soguk" aria-expanded={acik} onClick={ac}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') ac(); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') birazdanKapat(); }}>
        <span>{n}</span> <span>Soğuk</span>
      </button>
      {acik && (
        <Acilir hedef={dugme.current} kapat={() => setAcik(false)} uzerinde={ac} ayrildi={birazdanKapat}>
          {liste.map((x) => <div key={x.k} className="tz-pop-soguk">{x.n}× {x.ad}</div>)}
          <button type="button" className="tz-koyu tz-verildi" onClick={() => { setAcik(false); verildi(); }}>Verildi</button>
        </Acilir>
      )}
    </>
  );
}

function Icecekler({ h, bitti }) {
  const kalan = (h?.icecekler || []).filter((x) => !x.bitti);
  const sicak = kalan.filter((x) => x.t !== 's');
  const soguk = kalan.filter((x) => x.t === 's');
  if (!kalan.length) return null;
  return (
    <div className="tz-icecekler">
      {sicak.map((x) => (
        <button key={x.k} type="button" className={`tz-sicak ${SICAK[x.t]}`} title="Mutfağa söyledim" aria-label={`${x.n} ${x.t === 'b' ? 'büyük çay' : x.t === 'k' ? 'küçük çay' : x.tur} ${x.ad}, söylendi`} onClick={() => bitti(h, [x.k])}>
          <span className="tz-n">{x.n}×</span><IcecekIkon x={x} />
          <span className="tz-tur">{x.t === 'h' ? <><span>{x.tur}</span><span>{x.ad}</span></> : x.ad}</span>
        </button>
      ))}
      {soguk.length > 0 && <Soguklar liste={soguk} verildi={() => bitti(h, soguk.map((x) => x.k))} />}
    </div>
  );
}

function SiparisKarti({ k, items, toplam, tezgah, odemeAl, ac, kim }) {
  const goz = useRef(null);
  const [acik, setAcik] = useState(false);
  const [not, setNot] = useState('');
  const [gitti, setGitti] = useState('');
  const h = k.h;
  if (k.odendi) {
    return (
      <article className="tz-kart tz-odendi">
        <div className="tz-ust">
          <span className="tz-no">{k.no}</span>
          <span className="tz-bilgi"><b>Ödendi</b><small>{h.kim && <span className="tz-kisi">{h.kim} · </span>}{dk(h.ts)}</small></span>
        </div>
        <Icecekler h={h} bitti={tezgah.icecekBitti} />
        <div className="tz-alt"><button type="button" className="tz-koyu" onClick={() => tezgah.kapat(h)}>Tamam</button></div>
      </article>
    );
  }
  return (
    <article className="tz-kart">
      <div className="tz-ust">
        <button type="button" className="tz-no" aria-label={`Adisyon ${k.no}, içindekiler`} onClick={() => setAcik((v) => !v)}>{k.no}</button>
        <span className="tz-bilgi"><b>{TLk(toplam)}</b><small>{h?.kim && <span className="tz-kisi">{h.kim} · </span>}{dk(k.ts)}</small></span>
      </div>
      <Icecekler h={h} bitti={tezgah.icecekBitti} />
      <div className="tz-alt">
        <button ref={goz} type="button" className="tz-goz" aria-label="İçindekileri gör" aria-expanded={acik} onClick={() => setAcik((v) => !v)}><Eye size={26} strokeWidth={2.4} /></button>
        <button type="button" className="tz-ode" onClick={() => odemeAl(k.masa)}>Ödeme Al</button>
      </div>
      {acik && goz.current && (
        <Acilir hedef={goz.current} kapat={() => setAcik(false)}>
          <div className="tz-pop-baslik">Adisyon {k.no}</div>
          <div className="tz-pop-liste">
            {icerikGrupla(items).map((x, i) => (
              <div key={i} className="tz-pop-satir">
                <span>{x.n > 1 ? `${x.n}× ` : ''}{x.ad}{x.alt.length > 0 && <small>{x.alt.join(', ')}</small>}</span>
                {!x.not && <b>{TLk(x.tutar)}</b>}
              </div>
            ))}
          </div>
          <div className="tz-pop-toplam"><span>Toplam</span><b>{TLk(toplam)}</b></div>
          <form className="tz-pop-not" onSubmit={async (e) => {
            e.preventDefault();
            const m = not.trim();
            if (!m) return;
            const ok = await tezgah.notYaz(`${k.no}: ${m}`, kim);
            setGitti(ok ? 'Tezgaha gitti' : 'Gönderilemedi');
            if (ok) setNot('');
            setTimeout(() => setGitti(''), 2500);
          }}>
            <input value={not} onChange={(e) => setNot(e.target.value)} maxLength={80} aria-label="Tezgaha not" placeholder={gitti || 'Tezgaha yaz: çatal istiyor'} />
            <button type="submit" className="tz-koyu" aria-label="Tezgaha gönder"><Send size={18} /></button>
          </form>
          <button type="button" className="tz-duzenle" onClick={() => { setAcik(false); ac(k.masa); }}>Siparişi aç, düzenle</button>
        </Acilir>
      )}
    </article>
  );
}

export default function TezgahSerit({ data, kullanici, odemeAl, ac }) {
  const { tezgah, orders, getTableTotal, tableOpenedAt, tazele } = data;
  const { haberler, yon } = tezgah;

  const kartlar = useMemo(() => {
    const l = [];
    const sonHaber = new Map();
    haberler.forEach((h) => { if (h.tip === 'siparis') { const e = sonHaber.get(h.masa); if (!e || h.ts >= e.ts) sonHaber.set(h.masa, h); } });
    const gorunen = new Set();
    Object.keys(orders).forEach((masa) => {
      if (!tezgahMi(masa) || !(orders[masa] || []).some((i) => !i.note)) return;
      const h = sonHaber.get(masa) || null;
      // Ödemesi az önce alındı, masanın boşaldığı bilgisi yolda: kart bir an geri görünmesin
      if (h && h.durum !== 'acik' && tezgah.azOnceDegisti(h.id)) return;
      gorunen.add(masa);
      l.push({ tip: 'siparis', id: `s:${masa}`, masa, no: masa.slice(TEZGAH_ON.length), h, ts: h?.ts || tableOpenedAt[masa] || Date.now() });
    });
    sonHaber.forEach((h, masa) => {
      if (gorunen.has(masa) || h.durum !== 'odendi') return;
      // Parası alındı ama sıcak içeceği daha mutfağa söylenmedi: unutulmasın
      if ((h.icecekler || []).some((x) => x.t !== 's' && !x.bitti)) l.push({ tip: 'siparis', odendi: true, id: h.id, masa, no: h.no, h, ts: h.ts });
    });
    haberler.forEach((h) => {
      if (h.tip === 'masa' && h.durum === 'acik' && yon.sicak.kasa) l.push({ tip: 'masa', id: h.id, h, ts: h.ts });
      if (h.tip === 'urun' && h.durum === 'acik') l.push({ tip: 'urun', id: h.id, h, ts: h.ts });
      if (h.tip === 'lazim' && (h.durum === 'acik' || h.durum === 'alindi') && yon.lazim.kasa) l.push({ tip: 'lazim', id: h.id, h, ts: h.ts });
    });
    return l.sort((a, b) => a.ts - b.ts);
  }, [haberler, orders, yon, tezgah, tableOpenedAt]);

  // Haber geldi ama adisyonun ürünleri bu kasaya ulaşmadıysa (canlı bildirim kaçtı) bir kez tazele
  const istenen = useRef(new Set());
  useEffect(() => {
    const eksik = haberler.find((h) => h.tip === 'siparis' && h.durum === 'acik' && !(orders[h.masa] || []).length && !istenen.current.has(h.id));
    if (!eksik) return undefined;
    const t = setTimeout(() => { istenen.current.add(eksik.id); tazele?.(); }, 3000);
    return () => clearTimeout(t);
  }, [haberler, orders, tazele]);

  // Tersi: ürünler geldi ama haberi (içecekler, tezgahtarın adı) gelmediyse onu da hemen sor
  const habersiz = kartlar.some((k) => k.tip === 'siparis' && (!k.h || (k.h.durum !== 'acik' && !k.odendi)));
  const { yukle } = tezgah;
  useEffect(() => {
    if (!habersiz) return undefined;
    const t = setTimeout(yukle, 1200);
    return () => clearTimeout(t);
  }, [habersiz, yukle]);

  if (!kartlar.length) return null;

  const toplamlar = { b: 0, k: 0, h: 0 };
  kartlar.forEach(({ h }) => (h?.icecekler || []).forEach((x) => { if (!x.bitti && x.t in toplamlar) toplamlar[x.t] += x.n; }));
  return (
    <section className={`tz-serit ${kartlar.length > 4 ? 'sik' : ''}`} aria-label="Gelenler">
      <h2 className="tz-baslik">
        Gelenler <span className="tz-adet">{kartlar.length}</span>
        <span className="tz-toplamlar">
          {['b', 'k', 'h'].filter((t) => toplamlar[t] > 0).map((t) => (
            <span key={t} className={`tz-sicak tz-topla ${SICAK[t]}`}><span className="tz-n">{toplamlar[t]}×</span><IcecekIkon x={{ t, ad: 'Normal' }} oran={0.72} /></span>
          ))}
        </span>
      </h2>
      <div className="tz-kartlar">
        {kartlar.map((k) => {
          if (k.tip === 'siparis') {
            return <SiparisKarti key={k.id} k={k} items={orders[k.masa]} toplam={k.odendi ? k.h.toplam : getTableTotal(k.masa)} tezgah={tezgah} odemeAl={odemeAl} ac={ac} kim={kullanici?.ad} />;
          }
          const { h } = k;
          if (k.tip === 'urun') return <YeniTatliKarti key={k.id} h={h} data={data} sure={dk(h.ts)} />;
          if (k.tip === 'masa') {
            const alt = h.masa.startsWith('Alt ');
            return (
              <article className="tz-kart" key={k.id}>
                <div className="tz-ust">
                  <span className="tz-masa"><span>{alt ? 'Alt Kat' : 'Masa'}</span><b>{h.masa.split(' ').pop()}</b></span>
                  <span className="tz-bilgi"><b className="yazi">Masaya yazıldı</b><small>{h.kim && <span className="tz-kisi">{h.kim} · </span>}{dk(h.ts)}</small></span>
                </div>
                <Icecekler h={h} bitti={tezgah.icecekBitti} />
                <div className="tz-alt"><button type="button" className="tz-koyu" onClick={() => tezgah.kapat(h)}>Tamam</button></div>
              </article>
            );
          }
          return (
            <article className="tz-kart" key={k.id}>
              <div className="tz-ust">
                <span className="tz-lazim">Lazım</span>
                <span className="tz-bilgi"><b className="yazi">{h.kim || 'Tezgah'}</b><small>{dk(h.ts)}{h.durum === 'alindi' && h.alan ? ` · ${h.alan} aldı` : ''}</small></span>
              </div>
              <div className="tz-maddeler">{(h.maddeler || []).join(', ')}</div>
              <div className="tz-alt"><button type="button" className="tz-koyu" onClick={() => tezgah.kapat(h)}>Tamam</button></div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
