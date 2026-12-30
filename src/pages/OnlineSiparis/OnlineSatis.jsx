import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, ClipboardPaste, Pencil, Trash2, X } from 'lucide-react';
import './OnlineSatis.css';
import { olYukle } from './olVeri';
import { urunBul, yaziRengi } from './olRenk';
import { useSvgIcon } from '../../components/ProductButton';
import { resolveButtonStyle } from '../../constants/themeDefaults';
import { YEMEK_KARTLARI } from '../../constants/yemekKartlari';
import { BUFE_AD, EKMEKLER, boyAd, bufeKalemi, ekstraKalemi, icecekKalemi, menuKalemi, menuListesi, menuSorulari, odemeBul, platformP, sandvicKalemleri, siparisNoBul, yatan } from './olSatis';

const TL0 = (n) => `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(Number(n) || 0)} ₺`;
const SEKMELER = [
  ['menuler', 'Menüler'],
  ['ekstralar', 'Ekstralar'],
  ['icecekler', 'İçecekler'],
];
const BOYLAR = ['buyuk', 'normal'];

// Veriyi her kategori değişiminde yeniden çekmemek için kısa ömürlü önbellek.
let onbellek = null;
let onbellekZaman = 0;
// Seçilen platform kategori değişiminde kaybolmasın (sepette online kalem yokken).
let sonPlatform = null;

// Menü düğmeleri için uyumlu zemin renkleri (her sandviç sabit bir renk alır).
const MENU_RENKLERI = ['#f4a259', '#5b8e7d', '#bc4b51', '#8cb369', '#4a6fa5', '#e9c46a', '#9b5de5', '#2a9d8f', '#d17a22', '#6d597a'];

function Dugme({ ad, fiyat, renk, yazi, ikon, rozet, onClick, sinif = '' }) {
  const bg = renk || '#f6f7eb';
  const fg = yazi || yaziRengi(bg);
  const svgDosya = typeof ikon === 'string' && ikon.endsWith('.svg') ? ikon : null;
  const svg = useSvgIcon(svgDosya);
  return (
    <button className={`pb-card os-dugme ${sinif}`} style={{ background: bg }} onClick={onClick}>
      {svgDosya && svg && <span className="pb-icon-watermark pb-icon-svg" style={{ color: fg }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />}
      {!svgDosya && ikon && <span className="pb-icon-watermark" aria-hidden="true">{ikon}</span>}
      {rozet ? <span className="os-rozet">×{rozet}</span> : null}
      <div className="pb-text-box">
        <span className="pb-name" style={{ color: fg }}>{ad}</span>
      </div>
      <span className="pb-price os-fiyat" style={{ color: fg }}>{TL0(fiyat)}</span>
    </button>
  );
}

function Ikili({ secenekler, deger, onSec }) {
  return (
    <div className="os-ikili">
      {secenekler.map(([d, etiket]) => (
        <button key={String(d)} type="button" className={deger === d ? 'on' : ''} onClick={() => onSec(d)}>
          {deger === d && <Check size={18} />} {etiket}
        </button>
      ))}
    </div>
  );
}

// Tek pencere: ekmek seçimi, alternatif ekmek, müşteri seçimli sorular, müşteri notu, sipariş no, ödeme yöntemi — hepsi alt alta.
// duzenle: sepetteki sandviç kalemi verilirse yalnızca ekmek, alternatif ekmek ve not değiştirilir.
function SiparisPopup({ popup, duzenle = null, ilkSiparisNo, ilkOdeme, onKapat, onEkle }) {
  const { boy, menu } = popup;
  const sorular = useMemo(() => (menu ? menuSorulari(menu.h) : []), [menu]);
  const [ekmek, setEkmek] = useState(duzenle ? duzenle.online.ekmek : null);
  const [altEkmek, setAltEkmek] = useState(duzenle ? !!duzenle.online.altEkmek : null);
  const [secimler, setSecimler] = useState({});
  const [not, setNot] = useState(duzenle?.online.not || '');
  const [siparisNo, setSiparisNo] = useState(ilkSiparisNo || '');
  // Ödeme yöntemi: aynı siparişin önceki sandviçinde seçildiyse hazır gelir
  const [odemeTur, setOdemeTur] = useState(ilkOdeme?.tur || null);
  const [marka, setMarka] = useState(ilkOdeme?.marka || null);
  const [uyari, setUyari] = useState('');
  const odemeTamam = odemeTur === 'kart' || (odemeTur === 'yemek' && !!marka);
  const secimTamam = ekmek !== null && altEkmek !== null && sorular.every((q) => secimler[q.index]);
  const hazir = secimTamam && (duzenle || odemeTamam);
  const odeme = odemeTur === 'yemek' ? { tur: 'yemek', marka } : { tur: 'kart' };

  async function yapistir(yaz) {
    setUyari('');
    try {
      const metin = await navigator.clipboard.readText();
      if (metin && metin.trim()) yaz(metin.trim());
      else setUyari('Panoda metin yok');
    } catch {
      setUyari('Panoya erişilemedi');
    }
  }

  return (
    <div className="ds-modal-overlay os-ortu" onClick={onKapat}>
      <div className="ds-modal os-popup" onClick={(e) => e.stopPropagation()}>
        <div className="os-popup-bas">
          <h3>{duzenle ? duzenle.ad : `${menu ? menu.sandvic.ad : BUFE_AD} · ${boyAd(boy)}`}</h3>
          <button className="ds-modal-x" onClick={onKapat} aria-label="Kapat"><X size={18} /></button>
        </div>

        <div className="os-alan">
          <span className="os-etiket">Ekmek seçimi</span>
          <Ikili secenekler={EKMEKLER[boy].map((e) => [e, e])} deger={ekmek} onSec={setEkmek} />
        </div>

        <div className="os-alan">
          <span className="os-etiket">Alternatif ekmek istiyor mu?</span>
          <Ikili secenekler={[[true, 'Evet, kabul ediyor'], [false, 'Hayır, kabul etmiyor']]} deger={altEkmek} onSec={setAltEkmek} />
        </div>

        {sorular.map((q) => (
          <div className="os-alan" key={q.index}>
            <span className="os-etiket">{q.soru}</span>
            <div className="os-ikili cok">
              {q.secenekler.map((o) => (
                <button key={o.id} type="button" className={secimler[q.index] === o.id ? 'on' : ''} onClick={() => setSecimler((s) => ({ ...s, [q.index]: o.id }))}>
                  {secimler[q.index] === o.id && <Check size={18} />} {o.ad}
                </button>
              ))}
            </div>
          </div>
        ))}

        <div className="os-alan">
          <span className="os-etiket">Müşteri notu</span>
          <div className="os-not">
            <textarea rows={3} placeholder="Müşterinin notu varsa buraya yaz ya da yapıştır" value={not} onChange={(e) => setNot(e.target.value)} />
            <div className="os-not-dugmeler">
              <button type="button" onClick={() => yapistir((m) => setNot((n) => (n ? `${n} ${m}` : m)))}><ClipboardPaste size={16} /> Yapıştır</button>
              <button type="button" className="sil" onClick={() => setNot('')}><Trash2 size={16} /> Sil</button>
            </div>
          </div>
        </div>

        {!duzenle && <div className="os-alan">
          <span className="os-etiket">Sipariş no (isteğe bağlı)</span>
          <div className="os-not os-sipno-satir">
            <input className="os-sipno" inputMode="text" placeholder="Platformdaki sipariş numarası" value={siparisNo} onChange={(e) => setSiparisNo(e.target.value)} />
            <div className="os-not-dugmeler">
              <button type="button" onClick={() => yapistir((m) => setSiparisNo(m.replace(/\s+/g, ' ')))}><ClipboardPaste size={16} /> Yapıştır</button>
              <button type="button" className="sil" onClick={() => setSiparisNo('')}><Trash2 size={16} /> Sil</button>
            </div>
          </div>
        </div>}

        {!duzenle && <div className="os-alan">
          <span className="os-etiket">Ödeme yöntemi</span>
          <Ikili secenekler={[['kart', 'Kredi Kartı'], ['yemek', 'Yemek Kartı']]} deger={odemeTur} onSec={setOdemeTur} />
          {odemeTur === 'yemek' && (
            <div className="os-ikili os-yemek-kartlari">
              {YEMEK_KARTLARI.map((m) => (
                <button key={m} type="button" className={marka === m ? 'on' : ''} onClick={() => setMarka(m)}>
                  {marka === m && <Check size={18} />} {m}
                </button>
              ))}
            </div>
          )}
        </div>}

        {uyari && <p className="os-uyari">{uyari}</p>}
        <div className="os-popup-alt">
          <span className="os-popup-fiyat">{menu ? TL0(menu.fiyat) : ''}</span>
          <button className="os-ekle" disabled={!hazir} onClick={() => onEkle({ ekmek, altEkmek, secimler, not, siparisNo, odeme })}>
            {hazir ? (duzenle ? 'Kaydet' : 'Ekle') : !secimTamam ? 'Ekmek ve seçimleri işaretle' : odemeTur === 'yemek' ? 'Hangi yemek kartı? Seç' : 'Ödeme yöntemini seç'}
          </button>
        </div>
      </div>
    </div>
  );
}

// O boyda birden fazla sandviç varken ekstranın hangisine ekleneceği sorulur.
function HangiSandvic({ ekstra, boy, sandvicler, items, onSec, onKapat }) {
  return (
    <div className="ds-modal-overlay os-ortu" onClick={onKapat}>
      <div className="ds-modal os-popup" onClick={(e) => e.stopPropagation()}>
        <div className="os-popup-bas">
          <h3>{ekstra.ad} hangi sandviçe?</h3>
          <button className="ds-modal-x" onClick={onKapat} aria-label="Kapat"><X size={18} /></button>
        </div>
        <div className="os-hangi">
          {sandvicler.map((s, n) => {
            const ekler = items.filter((i) => i.online?.ustId === s.id).map((i) => i.online.malzeme);
            return (
              <button key={s.id} type="button" onClick={() => onSec(s)}>
                {n + 1}. {s.ad}
                <small>{[s.online.ekmek, ...ekler].join(', ')}</small>
              </button>
            );
          })}
          <button type="button" onClick={() => onSec(null)}>Hiçbiri<small>Fişte ayrı "Ekstra ({boyAd(boy)})" olarak yazar</small></button>
        </div>
      </div>
    </div>
  );
}

// Satış ekranı > "Online sipariş" kategorisi: Menüler / Ekstralar / İçecekler.
export default function OnlineSatis({ data, draftItems, onEkle, onSiparisNo, bildir, sekmeIstegi, duzen, onDuzen, onKalemGuncelle }) {
  const [veri, setVeri] = useState(() => onbellek);
  const [hata, setHata] = useState('');
  const [sekme, setSekme] = useState(duzen ? 'ekstralar' : sekmeIstegi?.sekme || 'menuler');
  useEffect(() => {
    if (sekmeIstegi?.sekme) setSekme(sekmeIstegi.sekme);
  }, [sekmeIstegi]);
  const [popup, setPopup] = useState(null); // { boy, menu? }
  // Malzeme eklenen sandviç: { id, bugu } — bugu: sepetteki "Düzenle" ile açıldı (ekranın geri kalanı buğulu).
  const aktifKalem = duzen ? draftItems.find((i) => i.id === duzen.id) || null : null;
  const aktifBufe = aktifKalem ? { id: aktifKalem.id, boy: aktifKalem.online.boy, ekmek: aktifKalem.online.ekmek } : null;
  const duzenleniyor = !!(aktifKalem && duzen.bugu);
  useEffect(() => {
    if (duzen?.bugu) setSekme('ekstralar');
  }, [duzen]);
  const [ekmekPopup, setEkmekPopup] = useState(false);
  const [hangi, setHangi] = useState(null); // { ekstra, boy, sandvicler }
  const kolonRef = { buyuk: useRef(null), normal: useRef(null) };
  const [secilenPlatform, setSecilenPlatform] = useState(() => sonPlatform);
  const platformSec = (a) => { sonPlatform = a; setSecilenPlatform(a); };
  const onlineAdet = draftItems.filter((i) => i.online).length;
  // Sepette online kalem varsa platform onlardan gelir (eski kayıtlarda platform yoksa Yemeksepeti sayılır).
  const sepetPlatform = onlineAdet ? draftItems.find((i) => i.online?.platform)?.online.platform.anahtar || 'yemeksepeti' : null;
  // Sipariş kapanıp sepet boşalınca bir sonraki sipariş için platform yeniden sorulur.
  const oncekiAdet = useRef(onlineAdet);
  useEffect(() => {
    if (oncekiAdet.current > 0 && onlineAdet === 0) platformSec(null);
    oncekiAdet.current = onlineAdet;
  }, [onlineAdet]);

  useEffect(() => {
    let iptal = false;
    if (onbellek && Date.now() - onbellekZaman < 60000) return undefined;
    olYukle()
      .then((v) => {
        onbellek = v;
        onbellekZaman = Date.now();
        if (!iptal) setVeri(v);
      })
      .catch((e) => { if (!iptal) setHata(e.message); });
    return () => { iptal = true; };
  }, []);

  const urunler = useMemo(() => (data.products || []).filter((u) => u.durum !== 'PASIF'), [data.products]);
  const sandvicUrunleri = useMemo(() => urunler.filter((u) => u.kategori === 'SOĞUK SANDVİÇ'), [urunler]);
  const urunMap = useMemo(() => new Map((data.products || []).map((u) => [u.id, u])), [data.products]);
  const kategoriMap = useMemo(() => new Map((data.categories || []).map((c) => [c.name, c])), [data.categories]);
  const platformlar = veri?.platformlar || [];
  const aktifPlatform = platformlar.find((x) => x.anahtar === (sepetPlatform || secilenPlatform)) || null;
  const platformBekliyor = platformlar.length > 0 && !aktifPlatform;
  // Seçilen platformun oranları ve fiyatlarıyla parametreler (satış ekranında yalnızca o platformun fiyatı görünür).
  const pp = useMemo(() => (veri && veri.p ? platformP(veri.p, aktifPlatform) : null), [veri, aktifPlatform]);
  const menuler = useMemo(() => (veri && pp ? menuListesi(veri, urunMap, pp) : { buyuk: [], normal: [] }), [veri, urunMap, pp]);
  const ekstralar = useMemo(() => (veri?.ekstralar || []).filter((e) => e.aktif !== false), [veri]);
  // Ekstra düğmeleri Soğuk Sandviç ile aynı yerde dursun: "Sıra" = düğmenin yeri; atlanan numaralar boş kalır.
  const ekstraYerleri = useMemo(() => {
    const yerler = [];
    let sonraki = 1;
    [...ekstralar].sort((x, y) => x.sira - y.sira || x.id - y.id).forEach((e) => {
      const yer = Math.max(Math.round(Number(e.sira)) || sonraki, sonraki);
      while (yerler.length < yer - 1) yerler.push(null);
      yerler.push(e);
      sonraki = yer + 1;
    });
    return yerler;
  }, [ekstralar]);
  const icecekler = useMemo(() => (veri?.icecekler || []).filter((e) => e.aktif !== false), [veri]);
  // Soğuk Sandviç panellerindeki düğmeler (yer sırasıyla): ekstranın yeri = o düğmenin yeri;
  // renk ve simge de o düğmeden gelir.
  const panelUrunleri = useMemo(() => {
    const sirali = (yon) =>
      sandvicUrunleri
        .filter((u) => !u.isAzVariant && (u.altKategori || '').toLocaleLowerCase('tr-TR') === `${yon} sandviç`)
        .sort((a, b) => (a.menuSirasi ?? 50) - (b.menuSirasi ?? 50) || a.ad.localeCompare(b.ad, 'tr'));
    return { buyuk: sirali('büyük'), normal: sirali('küçük') };
  }, [sandvicUrunleri]);
  const stil = (u) => (u ? resolveButtonStyle(u, kategoriMap.get(u.kategori) || null) : null);
  const ekstraStili = (e, yer, boy) => {
    const u = panelUrunleri[boy][yer] || urunBul(e.ad, sandvicUrunleri);
    const st = stil(u);
    return st ? { renk: st.backgroundColor, yazi: st.textColor, ikon: st.icon } : { renk: '#e5e7eb', ikon: null };
  };
  const icecekStilleri = useMemo(() => {
    const m = new Map();
    const digerleri = urunler.filter((u) => u.kategori !== 'SOĞUK SANDVİÇ');
    icecekler.forEach((e) => {
      const u = urunBul(e.ad.replace(/\s*\(.*?\)\s*/g, ''), digerleri) || urunBul(e.ad.split(' ')[0], digerleri);
      const st = u ? resolveButtonStyle(u, kategoriMap.get(u.kategori) || null) : null;
      m.set(e.id, st ? { renk: st.backgroundColor, yazi: st.textColor, ikon: st.icon } : { renk: '#e5e7eb', ikon: 'cup_with_straw.svg' });
    });
    return m;
  }, [icecekler, urunler, kategoriMap]);
  const menuRengi = (id) => MENU_RENKLERI[(Number(id) - 1 + MENU_RENKLERI.length) % MENU_RENKLERI.length];

  const siparisNo = siparisNoBul(draftItems);
  // Ekstra rozetleri: şerit açıkken o sandviçe eklenenler, değilken siparişteki bütün ekstralar sayılır.
  const ekstraSayisi = useMemo(() => {
    const m = new Map();
    draftItems.forEach((i) => {
      const o = i.online;
      if (!o || o.tur !== 'ekstra') return;
      if (duzen && o.ustId !== duzen.id) return;
      const k = `${o.boy}|${o.malzeme}`;
      m.set(k, (m.get(k) || 0) + 1);
    });
    return m;
  }, [draftItems, duzen]);
  const icecekSayisi = useMemo(() => {
    const m = new Map();
    draftItems.forEach((i) => { if (i.online?.tur === 'icecek') m.set(i.ad, (m.get(i.ad) || 0) + 1); });
    return m;
  }, [draftItems]);

  function popupEkle({ ekmek, altEkmek, secimler, not, siparisNo: no, odeme }) {
    const p = pp;
    const kalem = popup.menu
      ? menuKalemi({ menu: popup.menu, p, ekmek, altEkmek, secimler, not, siparisNo: no, odeme })
      : bufeKalemi({ boy: popup.boy, p, ekmek, altEkmek, not, siparisNo: no, odeme });
    onEkle([kalem]);
    if (no && no.trim()) onSiparisNo(no.trim());
    if (!popup.menu) {
      onDuzen({ id: kalem.id, bugu: false });
      setSekme('ekstralar');
    }
    setPopup(null);
  }

  function ekstraEkle(ekstra, boy, ustId) {
    onEkle([ekstraKalemi({ ekstra, boy, p: pp, ustId, siparisNo })]);
    bildir(`${ekstra.ad} eklendi`);
  }
  // Şerit açıksa o sandviçe; değilse o boyda tek sandviç varsa ona bağlanır, birden fazlaysa sorulur, hiç yoksa ayrı ekstra olur.
  function ekstraSec(ekstra, boy) {
    if (aktifBufe && aktifBufe.boy === boy) return ekstraEkle(ekstra, boy, aktifBufe.id);
    const sandvicler = sandvicKalemleri(draftItems, boy);
    if (sandvicler.length > 1) return setHangi({ ekstra, boy, sandvicler });
    return ekstraEkle(ekstra, boy, sandvicler[0]?.id || null);
  }
  const bitti = () => { onDuzen(null); setEkmekPopup(false); setSekme('menuler'); };
  // Hazır menünün kendi malzemesini çıkar / geri koy (fiyat değişmez, fişte "KOYMA" yazar)
  function malzemeCikar(n) {
    onKalemGuncelle(aktifKalem.id, { kalemler: aktifKalem.online.kalemler.map((k, j) => (j === n ? { ...k, cikar: !k.cikar } : k)) });
  }

  const kaydir = (boy, yon) => {
    const el = kolonRef[boy].current;
    if (el) el.scrollBy({ top: yon * el.clientHeight, behavior: 'smooth' });
  };
  const kolonBas = (boy, baslik) => (
    <div className="ds-split-col-head">
      <h3 className="ds-split-col-title">{baslik}</h3>
      <div className="ds-split-col-scrollbtns">
        <button onClick={() => kaydir(boy, -1)}><ChevronUp size={22} /></button>
        <button onClick={() => kaydir(boy, 1)}><ChevronDown size={22} /></button>
      </div>
    </div>
  );

  if (veri && platformBekliyor) {
    return (
      <div className="os-panel">
        <div className="os-platform-sec">
          <h3>Sipariş hangi platformdan geldi?</h3>
          <div className="os-platform-dugmeler">
            {platformlar.map((x) => (
              <button key={x.anahtar} type="button" className="os-platform-dugme" style={{ '--pl-bg': x.renk || '#444', '--pl-fg': x.yazi || '#fff' }} onClick={() => platformSec(x.anahtar)}>
                {x.logo && <img className="os-pl-logo buyuk" src={x.logo} alt="" />}
                <span>{x.ad}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="os-panel">
      {aktifPlatform && (
        <div className="os-platform-serit" style={{ '--pl-bg': aktifPlatform.renk, '--pl-fg': aktifPlatform.yazi }}>
          <b>{aktifPlatform.ad}</b>
          <span>fiyatları · düğmelerde hesabına yatacak tutar</span>
          <span className="os-bosluk" />
          {!onlineAdet && (
            <button type="button" onClick={() => platformSec(null)}>Platformu değiştir</button>
          )}
        </div>
      )}
      <div className="os-ust">
        <div className="os-sekmeler">
          {SEKMELER.map(([k, e]) => (
            <button key={k} className={sekme === k ? 'on' : ''} onClick={() => setSekme(k)}>{e}</button>
          ))}
        </div>
        {siparisNo && <span className="os-sipno-rozet">Sipariş no: <b>{siparisNo}</b></span>}
      </div>

      {aktifBufe && (
        <div className="os-serit">
          <span>
            <b>{aktifKalem.ad} · {aktifBufe.ekmek}</b> {duzenleniyor ? 'düzenleniyor' : 'için malzeme seç'}
            {duzenleniyor && <span className="os-serit-ipucu">Eklemek için aşağıdan seç, eklenen ekstrayı çıkarmak için sepette ✕'e bas</span>}
          </span>
          {duzenleniyor && <button className="ikincil" onClick={() => setEkmekPopup(true)}><Pencil size={15} /> Ekmek / Not</button>}
          {sekme !== 'ekstralar' && <button className="ikincil" onClick={() => setSekme('ekstralar')}>Ekstralara git</button>}
          <button onClick={bitti}><Check size={16} /> Bitti</button>
          {duzenleniyor && (aktifKalem.online.kalemler || []).length > 0 && (
            <div className="os-icindekiler">
              {aktifKalem.online.kalemler.map((k, n) => (
                <button key={`${k.ad}-${n}`} type="button" className={k.cikar ? 'cikti' : ''} onClick={() => malzemeCikar(n)} title={k.cikar ? 'Geri koy' : 'Çıkar'}>
                  {!k.cikar && <X size={14} />} {k.ad}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {hata && <div className="os-bos">Online sipariş verisi yüklenemedi: {hata}</div>}
      {!veri && !hata && <div className="os-bos">Yükleniyor…</div>}

      {veri && sekme !== 'icecekler' && (
        <div className="ds-split-cols os-govde">
          {BOYLAR.map((boy) => {
            const yon = boy === 'buyuk' ? 'büyük' : 'küçük';
            const kapali = sekme === 'ekstralar' && aktifBufe && aktifBufe.boy !== boy;
            return (
              <div className={`ds-split-col ${yon} ${kapali ? 'os-kapali' : ''}`} key={boy} ref={kolonRef[boy]}>
                {kolonBas(boy, sekme === 'menuler' ? `${boyAd(boy)} menüler` : `${boyAd(boy)} ekstralar`)}
                {sekme === 'menuler' ? (
                  <div className="ds-product-grid os-menu-grid">
                    <Dugme
                      ad={BUFE_AD}
                      fiyat={yatan(boy === 'buyuk' ? pp.ekmek_fiyat_buyuk : pp.ekmek_fiyat_kucuk, pp)}
                      renk="#e94f37"
                      yazi="#ffffff"
                      ikon="bread.svg"
                      sinif="os-bufe"
                      onClick={() => setPopup({ boy })}
                    />
                    {menuler[boy].map((x) => (
                      <Dugme key={x.sandvic.id} ad={x.sandvic.ad} fiyat={x.fiyat} renk={menuRengi(x.sandvic.id)} ikon="sandwich.svg" onClick={() => setPopup({ boy, menu: x })} />
                    ))}
                  </div>
                ) : (
                  <div className="ds-product-grid">
                    {ekstraYerleri.map((e, yer) => !e ? (
                      <div key={`bos-${yer}`} className="os-bos-yer" aria-hidden="true" />
                    ) : (
                      <Dugme
                        key={e.id}
                        ad={e.ad}
                        fiyat={yatan(boy === 'buyuk' ? e.fiyat_buyuk : e.fiyat_kucuk, pp, e, boy)}
                        {...ekstraStili(e, yer, boy)}
                        rozet={ekstraSayisi.get(`${boy}|${e.ad}`)}
                        onClick={() => ekstraSec(e, boy)}
                      />
                    ))}
                  </div>
                )}
                {sekme === 'menuler' && menuler[boy].length === 0 && <p className="os-bos kucuk">Bu boyda platform fiyatı girilmiş menü yok (Ayarlar › Online Sipariş).</p>}
              </div>
            );
          })}
        </div>
      )}

      {veri && sekme === 'icecekler' && (
        <div className="os-govde os-tek">
          <div className="ds-product-grid os-icecek-grid">
            {icecekler.map((e) => (
              <Dugme
                key={e.id}
                ad={e.ad}
                fiyat={yatan(e.fiyat, pp, e)}
                {...icecekStilleri.get(e.id)}
                rozet={icecekSayisi.get(e.ad)}
                onClick={() => {
                  onEkle([icecekKalemi({ icecek: e, p: pp, siparisNo })]);
                  bildir(`${e.ad} eklendi`);
                }}
              />
            ))}
          </div>
        </div>
      )}

      {ekmekPopup && aktifKalem && (
        <SiparisPopup
          popup={{ boy: aktifBufe.boy }}
          duzenle={aktifKalem}
          onKapat={() => setEkmekPopup(false)}
          onEkle={({ ekmek, altEkmek, not }) => { onKalemGuncelle(aktifKalem.id, { ekmek, altEkmek: !!altEkmek, not: not.trim() }); setEkmekPopup(false); }}
        />
      )}
      {hangi && (
        <HangiSandvic
          {...hangi}
          items={draftItems}
          onKapat={() => setHangi(null)}
          onSec={(s) => {
            ekstraEkle(hangi.ekstra, hangi.boy, s ? s.id : null);
            // Seçilen sandviç şeritte kalır: ardından seçilen ekstralar yeniden sorulmadan ona eklenir
            if (s) onDuzen({ id: s.id, bugu: false });
            setHangi(null);
          }}
        />
      )}
      {popup && veri && <SiparisPopup popup={popup} ilkSiparisNo={siparisNo} ilkOdeme={odemeBul(draftItems)} onKapat={() => setPopup(null)} onEkle={popupEkle} />}
    </div>
  );
}
