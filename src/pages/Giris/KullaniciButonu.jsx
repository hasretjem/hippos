import { useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleUser } from 'lucide-react';
import { kullaniciDegistir } from '../../services/oturum';
import { ROLLER } from '../../services/yetki';
import './Giris.css';

// Alt menünün sonundaki düğme: kimin girdiğini gösterir, kullanıcı değiştirir.
export default function KullaniciButonu({ kullanici, ikonBoyu }) {
  const [acik, setAcik] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAcik(true)}>
        <span className="nav-icon-wrap"><CircleUser size={ikonBoyu} strokeWidth={2} /></span>
        <span className="label">{kullanici ? kullanici.ad : 'Giriş yap'}</span>
      </button>
      {acik && createPortal(
        <div className="ku-perde" onClick={() => setAcik(false)}>
          <div className="ku-pencere" onClick={(e) => e.stopPropagation()}>
            <h3>{kullanici ? kullanici.ad : 'Şifresiz kullanılıyor'}</h3>
            <p>{kullanici ? ROLLER[kullanici.rol]?.aciklama : 'Bu cihazda henüz giriş yapılmadı.'}</p>
            <button type="button" className="gr-ana" onClick={kullaniciDegistir}>{kullanici ? 'Kullanıcı değiştir' : 'Giriş yap'}</button>
            <button type="button" className="gr-ikinci" aria-label="Kapat" onClick={() => setAcik(false)}>Vazgeç</button>
          </div>
        </div>, document.body)}
    </>
  );
}
