// Paketçi telefonu ve mutfak ekranının üstünde: tezgahtan "lazım" ve masaların sıcak içeceği.
// Kime gideceği Yönetim Paneli › Tezgah haberleri'nden seçilir; seçilmemişse burada hiçbir şey görünmez.
import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { IcecekIkon } from './ikonlar';
import { bildirimAc, bildirimDurumu, bildirimTazele } from './bildirim';
import './kartlar.css';

const dk = (ts) => { const d = Math.max(0, Math.floor((Date.now() - ts) / 60000)); return d < 1 ? 'şimdi' : `${d} dk`; };

function BildirimDugmesi({ rol, ad }) {
  const [durum, setDurum] = useState(null);
  const [hata, setHata] = useState('');
  const [mesgul, setMesgul] = useState(false);
  useEffect(() => { bildirimDurumu().then(setDurum).catch(() => setDurum('yok')); bildirimTazele(rol, ad); }, [rol, ad]);
  if (durum === 'engelli') return <p className="tzk-not">Bildirimler bu telefonda kapalı. Chrome › site ayarları › Bildirimler'den izin ver.</p>;
  if (durum !== 'kapali') return null;
  return (
    <div className="tzk-bildirim">
      <span><BellRing size={20} /> Tezgahtan haber gelince telefonun çalsın</span>
      <button type="button" disabled={mesgul} onClick={async () => {
        setMesgul(true); setHata('');
        try { await bildirimAc(rol, ad); setDurum('acik'); } catch (e) { setHata(e.message); setDurum(await bildirimDurumu()); }
        setMesgul(false);
      }}>{mesgul ? 'Açılıyor…' : 'Bildirimleri aç'}</button>
      {hata && <em>{hata}</em>}
    </div>
  );
}

export default function TezgahKartlari({ tezgah, rol, ad }) {
  const [, tik] = useState(0);
  useEffect(() => { const t = setInterval(() => tik((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  if (!tezgah) return null;
  const { haberler, yon, ustlen, kapat, icecekBitti } = tezgah;
  const acik = yon.lazim[rol] || yon.sicak[rol];
  if (!acik) return null;
  const lazim = yon.lazim[rol] ? haberler.filter((h) => h.tip === 'lazim' && (h.durum === 'acik' || (h.durum === 'alindi' && h.alan === ad))) : [];
  const masalar = yon.sicak[rol] ? haberler.map((h) => ({ h, l: h.tip === 'masa' && h.durum === 'acik' ? (h.icecekler || []).filter((x) => x.t !== 's' && !x.bitti) : [] })).filter((x) => x.l.length) : [];
  return (
    <div className="tzk">
      {rol === 'paketci' && <BildirimDugmesi rol={rol} ad={ad} />}
      {lazim.map((h) => (
        <article key={h.id} className="tzk-kart lazim">
          <header><b>Lazım</b><span>{h.kim ? `${h.kim} · ` : ''}{dk(h.ts)}</span></header>
          <p>{(h.maddeler || []).join(', ')}</p>
          {h.durum === 'acik'
            ? <button type="button" onClick={() => ustlen(h, ad)}>Tamam, bende</button>
            : <button type="button" className="ikinci" onClick={() => kapat(h)}>Getirdim</button>}
        </article>
      ))}
      {masalar.map(({ h, l }) => (
        <article key={h.id} className="tzk-kart">
          <header><b>{h.masa.replace('Alt Masa', 'Alt Kat')}</b><span>{h.kim ? `${h.kim} · ` : ''}{dk(h.ts)}</span></header>
          <ul>{l.map((x) => <li key={x.k}>{x.n}× <IcecekIkon x={x} /> {x.t === 'b' ? `Büyük çay, ${x.ad}` : x.t === 'k' ? `Küçük çay, ${x.ad}` : `${x.tur} ${x.ad}`}</li>)}</ul>
          <button type="button" onClick={() => icecekBitti(h, l.map((x) => x.k))}>Tamam</button>
        </article>
      ))}
    </div>
  );
}
