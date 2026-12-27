import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CircleUser, KeyRound, Trash2, UserPlus } from 'lucide-react';
import { kullaniciIslemi } from '../../services/supabase';
import { ROLLER } from '../../services/yetki';
import { kullaniciDegistir } from '../../services/oturum';
import './Kullanicilar.css';

const BOS = { ad: '', rol: 'tezgahtar', sifre: '' };
const enAz = (rol) => (rol === 'yonetici' ? 8 : 6);

export default function Kullanicilar({ onNavigate, kullanici }) {
  const [liste, setListe] = useState(null);
  const [hata, setHata] = useState('');
  const [bilgi, setBilgi] = useState('');
  const [yeni, setYeni] = useState(BOS);
  const [mesgul, setMesgul] = useState(false);
  const [sifreKisi, setSifreKisi] = useState(null);
  const [yeniSifre, setYeniSifre] = useState('');
  const [silKisi, setSilKisi] = useState(null);

  const yukle = useCallback(async () => {
    try { setListe((await kullaniciIslemi({ islem: 'liste' })).kullanicilar); } catch (e) { setHata(e.message); }
  }, []);
  useEffect(() => { if (kullanici) yukle(); }, [yukle, kullanici]);

  async function yap(govde, tamam) {
    if (mesgul) return false;
    setMesgul(true); setHata(''); setBilgi('');
    try {
      await kullaniciIslemi(govde);
      await yukle();
      setBilgi(tamam);
      return true;
    } catch (e) { setHata(e.message); return false; } finally { setMesgul(false); }
  }

  async function ekle(e) {
    e.preventDefault();
    if (await yap({ islem: 'ekle', ...yeni }, `${yeni.ad} açıldı`)) setYeni(BOS);
  }
  async function sifreKaydet(e) {
    e.preventDefault();
    if (await yap({ islem: 'sifre', id: sifreKisi.id, sifre: yeniSifre }, `${sifreKisi.ad} için yeni şifre kaydedildi`)) { setSifreKisi(null); setYeniSifre(''); }
  }

  return (
    <div className="kl-sayfa">
      <header className="kl-ust">
        <button type="button" className="kl-geri" onClick={() => onNavigate('settings')}><ArrowLeft size={18} /> Yönetim Paneli</button>
        <h1>Kullanıcılar</h1>
      </header>
      {hata && <p className="kl-mesaj kotu" role="alert">{hata}</p>}
      {bilgi && <p className="kl-mesaj iyi" role="status">{bilgi}</p>}

      <section className="kl-kart kl-simdi">
        <CircleUser size={40} />
        <div className="kl-ad"><b>{kullanici ? kullanici.ad : 'Şifresiz kullanılıyor'}</b><span>{kullanici ? 'Şu an bu cihazda giriş yapan kullanıcı' : 'Kullanıcıları yönetmek için giriş yap'}</span></div>
        <button type="button" className="kl-ana" onClick={kullaniciDegistir}>{kullanici ? 'Kullanıcı değiştir' : 'Giriş yap'}</button>
      </section>

      {kullanici && <section className="kl-kart">
        <h2>Yeni kullanıcı</h2>
        <form className="kl-form" onSubmit={ekle}>
          <label><span>Adı</span>
            <input value={yeni.ad} maxLength={30} onChange={(e) => setYeni({ ...yeni, ad: e.target.value })} placeholder="Örn. Fadime" autoComplete="off" /></label>
          <label><span>Ne görsün</span>
            <select value={yeni.rol} onChange={(e) => setYeni({ ...yeni, rol: e.target.value })}>
              {Object.entries(ROLLER).map(([k, r]) => <option key={k} value={k}>{r.ad}</option>)}
            </select></label>
          <label><span>Şifresi (en az {enAz(yeni.rol)})</span>
            <input value={yeni.sifre} onChange={(e) => setYeni({ ...yeni, sifre: e.target.value })} autoComplete="off" autoCapitalize="none" spellCheck="false" /></label>
          <button className="kl-ana" disabled={mesgul || !yeni.ad.trim() || yeni.sifre.length < enAz(yeni.rol)}><UserPlus size={18} /> Kullanıcı aç</button>
        </form>
        <p className="kl-not">{ROLLER[yeni.rol].ad}: {ROLLER[yeni.rol].aciklama}.</p>
      </section>}

      {kullanici && <section className="kl-kart">
        <h2>Açık kullanıcılar</h2>
        {!liste && !hata && <p className="kl-not">Yükleniyor…</p>}
        {(liste || []).map((k) => {
          const ben = k.id === kullanici?.id;
          return (
            <div key={k.id} className={`kl-satir ${k.aktif ? '' : 'kapali'}`}>
              <div className="kl-ad"><b>{k.ad}{ben ? ' (sen)' : ''}</b><span>{k.aktif ? ROLLER[k.rol].aciklama : 'Kapalı, giriş yapamaz'}</span></div>
              <select aria-label={`${k.ad} ne görsün`} value={k.rol} disabled={ben || mesgul}
                onChange={(e) => yap({ islem: 'guncelle', id: k.id, rol: e.target.value }, `${k.ad} artık: ${ROLLER[e.target.value].ad}`)}>
                {Object.entries(ROLLER).map(([r, v]) => <option key={r} value={r}>{v.ad}</option>)}
              </select>
              <button type="button" className="kl-dugme" disabled={mesgul} onClick={() => { setSifreKisi(k); setYeniSifre(''); setHata(''); }}><KeyRound size={16} /> Şifre</button>
              {!ben && <button type="button" className="kl-dugme" disabled={mesgul} onClick={() => yap({ islem: 'guncelle', id: k.id, aktif: !k.aktif }, `${k.ad} ${k.aktif ? 'kapatıldı' : 'açıldı'}`)}>{k.aktif ? 'Kapat' : 'Aç'}</button>}
              {!ben && <button type="button" className="kl-dugme kirmizi" disabled={mesgul} aria-label={`${k.ad} sil`} onClick={() => setSilKisi(k)}><Trash2 size={16} /></button>}
            </div>
          );
        })}
      </section>}

      {sifreKisi && (
        <div className="kl-perde" onClick={() => setSifreKisi(null)}>
          <form className="kl-pencere" onClick={(e) => e.stopPropagation()} onSubmit={sifreKaydet}>
            <h3>{sifreKisi.ad}: yeni şifre</h3>
            <input autoFocus aria-label="Yeni şifre" value={yeniSifre} onChange={(e) => setYeniSifre(e.target.value)} placeholder={`En az ${enAz(sifreKisi.rol)} karakter`} autoComplete="off" autoCapitalize="none" spellCheck="false" />
            {hata && <p className="kl-mesaj kotu">{hata}</p>}
            <div className="kl-alt">
              <button type="button" className="kl-dugme" aria-label="Kapat" onClick={() => setSifreKisi(null)}>Vazgeç</button>
              <button className="kl-ana" disabled={mesgul || yeniSifre.length < enAz(sifreKisi.rol)}>Kaydet</button>
            </div>
          </form>
        </div>
      )}
      {silKisi && (
        <div className="kl-perde" onClick={() => setSilKisi(null)}>
          <div className="kl-pencere" onClick={(e) => e.stopPropagation()}>
            <h3>{silKisi.ad} silinsin mi?</h3>
            <p className="kl-not">Bir daha giriş yapamaz. Girdiği satışlar silinmez. Geçici olarak durdurmak için "Kapat" yeterli.</p>
            <div className="kl-alt">
              <button type="button" className="kl-dugme" aria-label="Kapat" onClick={() => setSilKisi(null)}>Vazgeç</button>
              <button type="button" className="kl-ana" disabled={mesgul} onClick={async () => { const k = silKisi; setSilKisi(null); await yap({ islem: 'sil', id: k.id }, `${k.ad} silindi`); }}>Sil</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
