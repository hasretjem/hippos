import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BellOff, Eye, Check, X, Globe } from 'lucide-react';
import { kisaAdres, kisiGruplari, odemeAdi, telGoster } from './webMenu';
import './web.css';

const TL = (n) => `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(Number(n) || 0)} ₺`;
const saat = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

// "Mutfağa Not" düğmesinin sağındaki kutu: susturma ikonu + bekleyen sayısı. Bekleyen varken iki renk arasında yanıp söner.
export function WebZilKutusu({ web }) {
  if (!web?.aktif) return null;
  const n = web.bekleyenler.length;
  return (
    <button
      type="button"
      className={`web-zil ${n ? 'web-zil-yanip' : ''}`}
      onClick={web.sustur}
      title={n ? 'Web siparişi zilini sustur' : 'Bekleyen web siparişi yok'}
    >
      <BellOff size={22} />
      <span className="web-zil-sayi">{n}</span>
    </button>
  );
}

function Icerik({ s, konum }) {
  return createPortal(
    <div className="web-pop" style={konum}>
      <div className="web-pop-baslik">Web #{s.kod} · {s.musteri?.ad}</div>
      {kisiGruplari(s.kalemler).map((g) => (
        <Fragment key={g.ad}>
      {g.ad && <div className="web-pop-kisi">{g.ad}</div>}
      {g.kalemler.map((k, i) => (
        <div key={i} className="web-pop-satir">
          <div className="web-pop-ust">
            <span>{k.adet}× {k.ad}</span>
            <b>{TL((Number(k.birim) || 0) * (Number(k.adet) || 1))}</b>
          </div>
          {k.tip === 'sandvic' && ((k.secimler || []).length > 0 || (k.ekstralar || []).length > 0) && (
            <div className="web-pop-alt">{[...(k.secimler || []).map((x) => x.ad), ...(k.ekstralar || []).map((e) => `+${e.ad}${e.adet > 1 ? ` ×${e.adet}` : ''}`)].join(', ')}</div>
          )}
          {(k.tip === 'byo' || k.tip === 'tabak') && (
            <div className="web-pop-alt">{[k.ekmek?.ad, ...(k.malzemeler || []).map((m) => (m.adet > 1 ? `${m.ad} ×${m.adet}` : m.ad))].filter(Boolean).join(', ')}</div>
          )}
          {k.not && <div className="web-pop-not">Not: {k.not}</div>}
        </div>
      ))}
        </Fragment>
      ))}
      {s.not_metni && <div className="web-pop-not">Sipariş notu: {s.not_metni}</div>}
      <div className="web-pop-toplam"><span>Toplam</span><b>{TL(s.toplam)}</b></div>
    </div>,
    document.body,
  );
}

// Açılır pencere sayfanın en üstünde, düğmenin solunda; ekrandan taşmaz.
function konumHesapla(el) {
  const r = el.getBoundingClientRect();
  const W = window.innerWidth;
  const H = window.innerHeight;
  if (W < 760) return { left: 10, right: 10, top: 80, width: 'auto' };
  const gen = 460;
  const left = r.left - gen - 12 >= 10 ? r.left - gen - 12 : Math.min(r.right + 12, W - gen - 10);
  const top = Math.max(10, Math.min(r.top - 60, H - 200));
  return { left, top, width: gen, maxHeight: H - top - 16 };
}

// Red sebebi penceresi (Paketler kartı ve satış ekranı şeridi ortak kullanır)
function RedPenceresi({ s, mesgul, kapat, reddet }) {
  const [sebep, setSebep] = useState('');
  return createPortal(
    <div className="web-red-ort" onClick={(e) => { e.stopPropagation(); kapat(); }}>
      <div className="web-red-pencere" onClick={(e) => e.stopPropagation()}>
        <h3>Web #{s.kod} reddedilsin mi?</h3>
        <p>Müşteri sipariş sayfasında bu sebebi görecek.</p>
        <div className="web-red-hazir">
          {['Şu an yoğunuz', 'Ürün tükendi', 'Kapanış saati geçti', 'Adrese ulaşamıyoruz'].map((h) => (
            <button type="button" key={h} className={sebep === h ? 'on' : ''} onClick={() => setSebep(h)}>{h}</button>
          ))}
        </div>
        <textarea rows={2} value={sebep} onChange={(e) => setSebep(e.target.value)} placeholder="Sebep yazın…" autoFocus />
        <div className="web-red-alt">
          <button type="button" onClick={kapat}>Vazgeç</button>
          <button type="button" className="web-red-onay" disabled={!sebep.trim() || mesgul} onClick={() => reddet(sebep)}>Reddet</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Kart({ s, web, bildir, ac }) {
  const [gozKonum, setGozKonum] = useState(null);
  const gozRef = useRef(null);
  const [redAcik, setRedAcik] = useState(false);
  const mesgul = web.isleniyor === s.id;
  const m = s.musteri || {};

  const tukenen = web.tukenenler ? web.tukenenler(s) : [];
  const firinda = web.firindakiEkmekler ? web.firindakiEkmekler(s) : [];
  async function onay() {
    if (tukenen.length && !window.confirm(`Bu siparişte tükendi işaretli ürün var: ${tukenen.join(', ')}.\n\nMüşteriyle konuşup paketi düzelttiysen yine de onaylayabilirsin. Onaylansın mı?`)) return;
    const r = await web.onayla(s);
    if (r.ok) {
      bildir(`Web #${s.kod} onaylandı · ${r.paket}${r.eksikler?.length ? ` — bulunamayan: ${r.eksikler.join(', ')}` : ''}`);
      // Onaydan sonra fiş Masalar'dan basılır; siparişe girmek istenirse paket kartına dokunulur
    } else if (r.mesaj) bildir(r.mesaj);
  }
  // Kartın boş yerine tıklayınca: onaylamadan pakete döker ve satış ekranında açar.
  // Onay/Red satış ekranının üstündeki şeritten de yapılabilir.
  async function karttanAc() {
    if (mesgul) return;
    const r = await web.ac(s);
    if (r?.ok && ac) ac(r.paket);
    else if (r?.mesaj) bildir(r.mesaj);
  }
  useEffect(() => {
    if (!gozKonum) return undefined;
    const kapat = (e) => { if (!gozRef.current?.contains(e.target)) setGozKonum(null); };
    document.addEventListener('pointerdown', kapat);
    return () => document.removeEventListener('pointerdown', kapat);
  }, [gozKonum]);
  async function red(sebep) {
    const r = await web.reddet(s, sebep);
    if (r.ok) { setRedAcik(false); bildir(`Web #${s.kod} reddedildi`); } else if (r.mesaj) bildir(r.mesaj);
  }

  return (
    <div className={`web-kart ${mesgul ? 'mesgul' : ''}`} onClick={karttanAc} role="button" title="Satış ekranında aç">
      <div className="web-kart-ust">
        <span className="web-etiket"><Globe size={13} /> WEB</span>
        <span className="web-kart-no">#{s.kod}</span>
        <span className="web-kart-saat">{saat(s.created_at)}</span>
        <b className="web-kart-tutar">{TL(s.toplam)}</b>
      </div>
      <div className="web-kart-musteri">{m.ad}</div>
      <div className="web-kart-alt"><b>{kisaAdres(m)}</b> · {telGoster(m.telefon)} · {odemeAdi(s.odeme)}{s.acik_paket ? <b className="web-kart-acik"> · içine girildi, onay bekliyor</b> : null}</div>
      {tukenen.length > 0 && <div className="web-tukendi-uyari">⚠ Tükendi: {tukenen.join(', ')} — müşteriyi arayın</div>}
      {firinda.length > 0 && <div className="web-firin-not">🥖 Ekmek fırında: {firinda.map((e) => `${e.ad} (~${e.dk} dk)`).join(', ')} — ekmek çıkınca hazırlayıp gönderin</div>}
      <div className="web-kart-dugmeler">
        <div
          className="web-goz-kap"
          ref={gozRef}
          onClick={(e) => e.stopPropagation()}
          onMouseEnter={(e) => { if (window.matchMedia('(hover: hover)').matches) setGozKonum(konumHesapla(e.currentTarget)); }}
          onMouseLeave={() => { if (window.matchMedia('(hover: hover)').matches) setGozKonum(null); }}
        >
          <button type="button" className="web-btn web-btn-goz" onClick={(e) => { if (!window.matchMedia('(hover: hover)').matches) { const el = e.currentTarget; setGozKonum((k) => (k ? null : konumHesapla(el))); } }} aria-label="Sipariş içeriği"><Eye size={18} /></button>
          {gozKonum && <Icerik s={s} konum={gozKonum} />}
        </div>
        <button type="button" className="web-btn web-btn-onay" disabled={mesgul} onClick={(e) => { e.stopPropagation(); onay(); }}><Check size={18} /> Onayla</button>
        <button type="button" className="web-btn web-btn-red" disabled={mesgul} onClick={(e) => { e.stopPropagation(); setRedAcik(true); }}><X size={18} /> Reddet</button>
      </div>
      {redAcik && <RedPenceresi s={s} mesgul={mesgul} kapat={() => setRedAcik(false)} reddet={red} />}
    </div>
  );
}

// Satış ekranının üstünde: bu paket onay bekleyen bir web siparişiyse Onayla / Reddet
export function WebSiparisSerit({ web, paket, cikis }) {
  const [redAcik, setRedAcik] = useState(false);
  const [mesaj, setMesaj] = useState('');
  const s = web?.aktif ? web.paketinSiparisi(paket) : null;
  if (!s) return mesaj ? <div className="web-serit tamam">{mesaj}</div> : null;
  const m = s.musteri || {};
  const mesgul = web.isleniyor === s.id;
  const tukenen = web.tukenenler ? web.tukenenler(s) : [];
  const firinda = web.firindakiEkmekler ? web.firindakiEkmekler(s) : [];
  async function onay() {
    if (tukenen.length && !window.confirm(`Bu siparişte tükendi işaretli ürün var: ${tukenen.join(', ')}.\n\nPaketi düzelttiysen yine de onaylayabilirsin. Onaylansın mı?`)) return;
    const r = await web.onayla(s);
    setMesaj(r.ok ? `Web #${s.kod} onaylandı ✓` : r.mesaj || 'Onaylanamadı');
    setTimeout(() => setMesaj(''), 4000);
  }
  function red(sebep) {
    // Önce satış ekranından çık (açık taslak kaydedilsin), sonra reddet ve paketi boşalt
    setRedAcik(false);
    cikis?.();
    web.reddet(s, sebep);
  }
  return (
    <div className="web-serit">
      <span className="web-etiket"><Globe size={13} /> WEB #{s.kod}</span>
      <span className="web-serit-yazi"><b>Onay bekliyor</b> · {m.ad} · {kisaAdres(m)} · {odemeAdi(s.odeme)}{tukenen.length > 0 && <b className="web-tukendi-uyari-ic"> · ⚠ Tükendi: {tukenen.join(', ')}</b>}{firinda.length > 0 && <b className="web-firin-ic"> · 🥖 Ekmek fırında: {firinda.map((e) => `${e.ad} ~${e.dk} dk`).join(', ')}</b>}</span>
      <button type="button" className="web-btn web-btn-onay" disabled={mesgul} onClick={onay}><Check size={18} /> Onayla</button>
      <button type="button" className="web-btn web-btn-red" disabled={mesgul} onClick={() => setRedAcik(true)}><X size={18} /> Reddet</button>
      {redAcik && <RedPenceresi s={s} mesgul={mesgul} kapat={() => setRedAcik(false)} reddet={red} />}
    </div>
  );
}

// Paketler sütununun en üstünde bekleyen web siparişleri
export function WebSiparisKartlari({ web, ac }) {
  const [mesaj, setMesaj] = useState('');
  // Son gelen sipariş en üstte
  const acikOlmayanlar = [...(web?.bekleyenler || [])].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  if (!web?.aktif || (!acikOlmayanlar.length && !mesaj)) return null;
  const bildir = (t) => { setMesaj(t); setTimeout(() => setMesaj(''), 5000); };
  return (
    <div className="web-kartlar">
      {acikOlmayanlar.map((s) => <Kart key={s.id} s={s} web={web} bildir={bildir} ac={ac} />)}
      {mesaj && <div className="web-bildirim">{mesaj}</div>}
    </div>
  );
}

// Satış ekranında açılmış (paket olmuş) ama henüz onaylanmamış web siparişi:
// ayrı kart yerine kendi paket kartının hemen altında küçük Onayla / Reddet şeridi
export function WebPaketEki({ web, paket }) {
  const [redAcik, setRedAcik] = useState(false);
  const [gozKonum, setGozKonum] = useState(null);
  const s = web?.aktif ? web.paketinSiparisi(paket) : null;
  if (!s) return null;
  const mesgul = web.isleniyor === s.id;
  const hover = () => window.matchMedia('(hover: hover)').matches;
  return (
    <div className="web-paket-eki">
      <span className="web-etiket"><Globe size={13} /> WEB #{s.kod}</span>
      <span className="web-paket-eki-yazi">Onay bekliyor</span>
      <div
        className="web-goz-kap"
        onMouseEnter={(e) => { if (hover()) setGozKonum(konumHesapla(e.currentTarget)); }}
        onMouseLeave={() => { if (hover()) setGozKonum(null); }}
      >
        <button type="button" className="web-btn web-btn-goz" onClick={(e) => { if (!hover()) { const el = e.currentTarget; setGozKonum((k) => (k ? null : konumHesapla(el))); } }} aria-label="Sipariş içeriği"><Eye size={16} /></button>
        {gozKonum && <Icerik s={s} konum={gozKonum} />}
      </div>
      <button type="button" className="web-btn web-btn-onay" disabled={mesgul} onClick={() => web.onayla(s)}><Check size={16} /> Onayla</button>
      <button type="button" className="web-btn web-btn-red" disabled={mesgul} onClick={() => setRedAcik(true)}><X size={16} /> Reddet</button>
      {redAcik && <RedPenceresi s={s} mesgul={mesgul} kapat={() => setRedAcik(false)} reddet={(sebep) => { setRedAcik(false); web.reddet(s, sebep); }} />}
    </div>
  );
}
