import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import '../Kullanicilar/Kullanicilar.css';
import './TezgahHaberleri.css';
import { supabase } from '../../services/supabase';
import { YON_VARSAYILAN, tezgahAyarOku, tezgahAyarYaz } from '../../tezgah/useTezgah';

const KISILER = [['kasa', 'Kasa'], ['mutfak', 'Mutfak'], ['paketci', 'Paketçi']];
const TURLER = [['lazim', 'Lazım olanlar', 'Kırmızı lahana, ton balığı, poşet…'], ['sicak', 'Masanın sıcak içeceği', 'Masa 8, 3 çay']];
const kucuk = (s) => s.toLocaleLowerCase('tr-TR');

// Yönetim Paneli › Tezgah haberleri: tabletteki "Kasaya yaz" listesi ve haberin kime gideceği
export default function TezgahHaberleri({ data, onNavigate }) {
  const [liste, setListe] = useState(null);
  const [yon, setYon] = useState(null);
  const [yeni, setYeni] = useState('');
  const [hata, setHata] = useState('');
  const [silinen, setSilinen] = useState(null);

  const yukle = useCallback(async () => {
    try {
      const [l, y] = await Promise.all([supabase.from('tezgah_lazim').select('*').order('sira').order('id'), tezgahAyarOku('yon')]);
      if (l.error) throw new Error(l.error.message);
      setListe(l.data || []);
      setYon({ lazim: { ...YON_VARSAYILAN.lazim, ...y?.lazim }, sicak: { ...YON_VARSAYILAN.sicak, ...y?.sicak } });
      setHata('');
    } catch { setHata('Bilgiler okunamadı. İnterneti kontrol edip sayfayı tekrar aç.'); }
  }, []);
  useEffect(() => { yukle(); }, [yukle]);

  async function ekle(e) {
    e.preventDefault();
    const ad = yeni.trim().replace(/\s+/g, ' ');
    if (!ad) return;
    if ((liste || []).some((x) => kucuk(x.ad) === kucuk(ad))) { setHata(`${ad} zaten listede`); return; }
    const { data: r, error } = await supabase.from('tezgah_lazim').insert({ ad: ad.charAt(0).toLocaleUpperCase('tr-TR') + ad.slice(1) }).select().maybeSingle();
    if (error || !r) { setHata('Eklenemedi, tekrar dene'); return; }
    setHata('');
    setYeni('');
    setListe((l) => [r, ...(l || [])]);
  }
  async function sil(x) {
    setListe((l) => l.filter((y) => y.id !== x.id));
    setSilinen(x);
    const { error } = await supabase.from('tezgah_lazim').delete().eq('id', x.id);
    if (error) { setHata('Silinemedi, tekrar dene'); setSilinen(null); yukle(); }
  }
  async function geriAl() {
    const { ad, gorsel, ekleyen, sira } = silinen;
    setSilinen(null);
    await supabase.from('tezgah_lazim').insert({ ad, gorsel, ekleyen, sira });
    yukle();
  }
  async function yonDegis(tur, kisi) {
    const onceki = yon;
    const y = { ...yon, [tur]: { ...yon[tur], [kisi]: !yon[tur][kisi] } };
    if (!KISILER.some(([k]) => y[tur][k])) { setHata('En az bir kişi seçili kalmalı, yoksa haber kimseye gitmez'); return; }
    setYon(y);
    setHata('');
    try { await tezgahAyarYaz('yon', y); data.tezgah?.yonYukle?.(); } catch { setYon(onceki); setHata('Kaydedilemedi, tekrar dene'); }
  }

  return (
    <div className="kl-sayfa th-sayfa">
      <div className="kl-ust">
        <button type="button" className="kl-geri" onClick={() => onNavigate('settings')}><ArrowLeft size={18} /> Yönetim Paneli</button>
        <h1>Tezgah haberleri</h1>
      </div>
      {hata && <p className="kl-mesaj kotu" role="alert">{hata}</p>}
      <div className="th-iki">
        <section className="kl-kart">
          <h2>Lazım listesi</h2>
          <form className="th-ekle" onSubmit={ekle}>
            <input aria-label="Listeye ekle" value={yeni} onChange={(e) => setYeni(e.target.value)} maxLength={40} placeholder="Listeye ekle, örn. ketçap" autoComplete="off" />
            <button className="kl-ana" disabled={!yeni.trim()}>Ekle</button>
          </form>
          {silinen && <p className="th-silindi">{silinen.ad} silindi <button type="button" onClick={geriAl}>Geri al</button></p>}
          <div className="th-liste">
            {(liste || []).map((x) => (
              <div key={x.id}><span><b>{x.ad}</b>{x.ekleyen && <small>{x.ekleyen} ekledi</small>}</span><button type="button" aria-label={`${x.ad} sil`} onClick={() => sil(x)}>Sil</button></div>
            ))}
          </div>
          {liste && !liste.length && <p className="kl-not">Liste boş.</p>}
        </section>
        <div>
        <section className="kl-kart">
          <h2>Haber kime gitsin?</h2>
          {yon && TURLER.map(([tur, ad, ornek]) => (
            <div key={tur} className="th-tur">
              <b>{ad}</b><small>{ornek}</small>
              <div>{KISILER.map(([k, kAd]) => <button type="button" key={k} aria-pressed={yon[tur][k]} className={yon[tur][k] ? 'on' : ''} onClick={() => yonDegis(tur, k)}>{kAd}{yon[tur][k] && <Check size={17} strokeWidth={3} />}</button>)}</div>
            </div>
          ))}
          <p className="kl-not">Paketçi seçiliyken telefonu kilitli olsa da bildirim gelir. Önce onun telefonunda bir kez "Bildirimleri aç"a basılmalı.</p>
        </section>
        </div>
      </div>
    </div>
  );
}
