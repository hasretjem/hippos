import { useEffect, useMemo, useRef, useState } from 'react';
import { secenekAra } from './malzemeAra';

// Yazarak arama yapılan seçim kutusu. secenekler: [{ id, ad, grup?, ek?, alt?, ara? }]
// alt: adın altındaki küçük bilgi (firma · tarih); ara: ayrıca aranacak adlar (firma, faturadaki ad)
// onDuzenle(id) verilirse her satırın sağında ✎ çıkar (seçmeden düzenleme penceresi açar)
export default function SecimKutusu({ secenekler, deger, onSec, yer = 'Seç…', onYeni, yeniEtiket = '+ Yeni ekle', onDuzenle }) {
  const [acik, setAcik] = useState(false);
  const [metin, setMetin] = useState('');
  const kap = useRef(null);
  const secili = secenekler.find((s) => s.id === deger);

  useEffect(() => {
    if (!acik) return undefined;
    const kapat = (e) => {
      if (kap.current && !kap.current.contains(e.target)) setAcik(false);
    };
    document.addEventListener('mousedown', kapat);
    return () => document.removeEventListener('mousedown', kapat);
  }, [acik]);

  const { liste, benzer } = useMemo(() => {
    const r = secenekAra(secenekler, metin);
    return { liste: r.liste.slice(0, 60), benzer: r.benzer };
  }, [secenekler, metin]);

  const gruplar = [];
  liste.forEach((s) => {
    const g = s.grup || '';
    let blok = gruplar.find((b) => b.g === g);
    if (!blok) gruplar.push((blok = { g, ogeler: [] }));
    blok.ogeler.push(s);
  });

  return (
    <div className="rc-sec" ref={kap}>
      <input
        className="m2-input"
        value={acik ? metin : secili ? secili.ad : ''}
        placeholder={yer}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        onFocus={() => {
          setMetin('');
          setAcik(true);
          // Telefonda klavye açılınca sonuçlar görünür kalsın: kutu pencerenin üstüne kayar
          if (window.matchMedia('(max-width: 640px)').matches) setTimeout(() => kap.current && kap.current.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250);
        }}
        onChange={(e) => {
          setMetin(e.target.value);
          setAcik(true);
        }}
      />
      {acik && (
        <div className="rc-sec-liste">
          {onYeni && !metin.trim() && (
            <button
              type="button"
              className="rc-sec-oge yeni"
              onClick={() => {
                setAcik(false);
                onYeni(metin);
              }}
            >
              {yeniEtiket}
            </button>
          )}
          {benzer && <div className="rc-sec-benzer">Tam eşleşme yok, benzerleri:</div>}
          {gruplar.map((b) => (
            <div key={b.g}>
              {b.g && <div className="rc-sec-grup">{b.g}</div>}
              {b.ogeler.map((s) => (
                <div key={s.id} className="rc-sec-satir">
                  <button
                    type="button"
                    className={`rc-sec-oge ${s.id === deger ? 'on' : ''}`}
                    onClick={() => {
                      onSec(s.id);
                      setAcik(false);
                    }}
                  >
                    <span className="rc-sec-ad">
                      {s.ad}
                      {s.alt && <em>{s.alt}</em>}
                    </span>
                    {s.ek && <small>{s.ek}</small>}
                  </button>
                  {onDuzenle && (
                    <button
                      type="button"
                      className="rc-sec-duzenle"
                      title="Malzemeyi düzenle"
                      aria-label={`${s.ad} düzenle`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAcik(false);
                        onDuzenle(s.id);
                      }}
                    >
                      ✎
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
          {!liste.length && <div className="rc-sec-bos">Sonuç yok</div>}
          {onYeni && metin.trim() && (
            <button
              type="button"
              className="rc-sec-oge yeni"
              onClick={() => {
                setAcik(false);
                onYeni(metin);
              }}
            >
              {yeniEtiket}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
