import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, User, X } from 'lucide-react';
import { girisYap, sifresizDevam, sonGirendenCikar, sonGirenler } from '../../services/oturum';
import { kullaniciIslemi } from '../../services/supabase';
import './Giris.css';

function SifreKutusu({ deger, degis, etiket, yeni, kutuRef }) {
  const [acik, setAcik] = useState(false);
  return (
    <label className="gr-alan">
      <span>{etiket}</span>
      <span className="gr-sifre">
        <input ref={kutuRef} type={acik ? 'text' : 'password'} value={deger} onChange={(e) => degis(e.target.value)}
          autoComplete={yeni ? 'new-password' : 'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck="false" />
        <button type="button" onClick={() => setAcik((v) => !v)} aria-label={acik ? 'Şifreyi gizle' : 'Şifreyi göster'}>
          {acik ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </span>
    </label>
  );
}

function Kurulum({ geri }) {
  const [kod, setKod] = useState('');
  const [ad, setAd] = useState('Kasa 1');
  const [sifre, setSifre] = useState('');
  const [tekrar, setTekrar] = useState('');
  const [hata, setHata] = useState('');
  const [bekle, setBekle] = useState(false);
  async function gonder(e) {
    e.preventDefault();
    if (sifre !== tekrar) { setHata('İki şifre aynı değil'); return; }
    setBekle(true); setHata('');
    try {
      await kullaniciIslemi({ islem: 'kurulum', kod, ad, sifre });
      await girisYap(ad, sifre);
    } catch (er) { setHata(er.message); setBekle(false); }
  }
  return (
    <form className="gr-form" onSubmit={gonder}>
      <h1>İlk kurulum</h1>
      <p className="gr-not">Her şeyi gören ilk kullanıcıyı açıyorsun. Bu şifreyi bir yere not et.</p>
      <label className="gr-alan"><span>Kurulum kodu</span>
        <input value={kod} onChange={(e) => setKod(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck="false" autoFocus /></label>
      <label className="gr-alan"><span>Kullanıcı adı</span>
        <input value={ad} onChange={(e) => setAd(e.target.value)} autoComplete="username" maxLength={30} /></label>
      <SifreKutusu etiket="Şifre (en az 8 karakter)" deger={sifre} degis={setSifre} yeni />
      <SifreKutusu etiket="Şifre tekrar" deger={tekrar} degis={setTekrar} yeni />
      {hata && <p className="gr-hata" role="alert">{hata}</p>}
      <button className="gr-ana" disabled={bekle || !kod || !ad || !sifre}>{bekle ? 'Kuruluyor…' : 'Kullanıcıyı aç ve gir'}</button>
      <button type="button" className="gr-link" onClick={geri}>Geri</button>
    </form>
  );
}

export default function Giris({ zorunlu, uyari }) {
  const [kisiler, setKisiler] = useState(sonGirenler);
  const [ad, setAd] = useState('');
  const [secili, setSecili] = useState(false); // isim kartından mı seçildi
  const [yazarak, setYazarak] = useState(kisiler.length === 0);
  const [sifre, setSifre] = useState('');
  const [hata, setHata] = useState(uyari || '');
  const [bekle, setBekle] = useState(false);
  const [unuttum, setUnuttum] = useState(false);
  const [kurulu, setKurulu] = useState(true);
  const [kurulum, setKurulum] = useState(false);
  const sifreRef = useRef(null);

  useEffect(() => {
    if (kisiler.length) return;
    kullaniciIslemi({ islem: 'kurulum-durum' }).then((j) => setKurulu(j.kurulu)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (secili) sifreRef.current?.focus(); }, [secili]);

  function sec(k) { setAd(k); setSecili(true); setHata(''); setSifre(''); setUnuttum(false); }
  function listeye() { setSecili(false); setYazarak(false); setAd(''); setSifre(''); setHata(''); setUnuttum(false); }
  function unut(k) {
    sonGirendenCikar(k);
    const kalan = sonGirenler();
    setKisiler(kalan);
    if (!kalan.length) setYazarak(true);
  }
  async function gonder(e) {
    e.preventDefault();
    if (bekle) return;
    setBekle(true); setHata('');
    try { await girisYap(ad, sifre); } catch (er) { setHata(er.message); setSifre(''); setBekle(false); sifreRef.current?.focus(); }
  }

  const formda = secili || yazarak;
  return (
    <div className="gr-zemin">
      <div className="gr-kart">
        <img className="gr-logo" src="/hippos-logo.gif" alt="Hippos" />
        {kurulum ? <Kurulum geri={() => setKurulum(false)} /> : !formda ? (
          <div className="gr-form">
            <h1>Kim giriyor?</h1>
            {hata && <p className="gr-hata" role="alert">{hata}</p>}
            <div className="gr-kisiler">
              {kisiler.map((k) => (
                <div key={k} className="gr-kisi">
                  <button type="button" className="gr-kisi-ana" onClick={() => sec(k)}><User size={24} /><span>{k}</span></button>
                  <button type="button" className="gr-kisi-sil" onClick={() => unut(k)} aria-label={`${k} adını bu cihazdan kaldır`}><X size={16} /></button>
                </div>
              ))}
            </div>
            <button type="button" className="gr-ikinci" onClick={() => { setYazarak(true); setHata(''); }}>Başka kullanıcı</button>
          </div>
        ) : (
          <form className="gr-form" onSubmit={gonder}>
            <h1>{secili ? ad : 'Giriş yap'}</h1>
            {!secili && (
              <label className="gr-alan"><span>Kullanıcı adı</span>
                <input value={ad} onChange={(e) => setAd(e.target.value)} autoComplete="username" autoCorrect="off" spellCheck="false" autoFocus placeholder="Örn. Kasa 1" /></label>
            )}
            <SifreKutusu etiket="Şifre" deger={sifre} degis={setSifre} kutuRef={sifreRef} />
            {hata && <p className="gr-hata" role="alert">{hata}</p>}
            <button className="gr-ana" disabled={bekle || !ad || !sifre}>{bekle ? 'Giriliyor…' : 'Giriş yap'}</button>
            <button type="button" className="gr-link" onClick={() => setUnuttum((v) => !v)}>Şifremi unuttum</button>
            {unuttum && <p className="gr-not">Kasa 1 kullanıcısı <b>Yönetim Paneli › Kullanıcılar</b> bölümünden sana yeni şifre verebilir.</p>}
            {kisiler.length > 0 && <button type="button" className="gr-link" onClick={listeye}><ArrowLeft size={16} /> Kullanıcılara dön</button>}
            {!kurulu && <button type="button" className="gr-ikinci" onClick={() => setKurulum(true)}>İlk kurulumu yap</button>}
          </form>
        )}
        {!zorunlu && !kurulum && (
          <button type="button" className="gr-gecis" onClick={sifresizDevam}>Şimdilik şifresiz devam et</button>
        )}
      </div>
    </div>
  );
}
