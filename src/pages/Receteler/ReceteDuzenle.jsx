import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Package } from 'lucide-react';
import { ModalKabuk } from '../Muhasebe2/m2Ortak';
import SecimKutusu from './SecimKutusu';
import { MalzemeFormu } from './HamMaddeler';
import { fmt, fiyatFmt, rcApi, RECETE_BIRIMI, sayi, tarihTR, TL } from './rcOrtak';
import { firmaKisa } from './malzemeAra';

let sayac = 0;
const anahtar = () => `s${++sayac}`;

// Ürün reçetesi veya yarı mamul reçetesi düzenleme penceresi.
// urun: { id, ad, fiyat, netFiyat } (tur === 'urun');  yariMamul: { id?, ad, ciktiMiktar, ciktiBirim } (tur === 'yari_mamul')
export default function ReceteDuzenle({ tur, urun, yariMamul, malzemeler, yariMamuller, onKapat, onKaydedildi, onMalzemelerYenile }) {
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState('');
  const [bekliyor, setBekliyor] = useState(false);
  const [satirlar, setSatirlar] = useState([]);
  const [gerekmez, setGerekmez] = useState(false);
  const [receteId, setReceteId] = useState(null);
  const [ad, setAd] = useState(yariMamul?.ad || '');
  const [ciktiMiktar, setCiktiMiktar] = useState(yariMamul?.ciktiMiktar ? String(yariMamul.ciktiMiktar) : '');
  const [ciktiBirim, setCiktiBirim] = useState(yariMamul?.ciktiBirim || 'g');
  const [yeni, setYeni] = useState(null); // { key, ad } — yeni malzeme penceresi
  const [olcuYeni, setOlcuYeni] = useState(null); // { key, malzemeId, ad, miktar } — satırdan hızlı ölçü ekleme

  useEffect(() => {
    let iptal = false;
    (async () => {
      try {
        const q = tur === 'urun' ? { urunId: urun.id } : yariMamul?.id ? { id: yariMamul.id } : null;
        if (!q) {
          setSatirlar([{ key: anahtar(), secim: '', miktar: '', olcu: '', paket: false }]);
          return;
        }
        const j = await rcApi('receteDetay', { query: q });
        if (iptal) return;
        if (j.recete) {
          setReceteId(j.recete.id);
          setGerekmez(!!j.recete.gerekmez);
        }
        const s = (j.kalemler || []).map((k) => ({
          key: anahtar(),
          secim: k.malzemeId ? `m:${k.malzemeId}` : `a:${k.altReceteId}`,
          // Ölçüyle yazılmış satır ("2 dilim") ölçüsüyle açılır; yoksa gram/ml/adet
          miktar: String(k.olcu ? k.olcuAdet : k.miktar).replace('.', ','),
          olcu: k.olcu || '',
          paket: !!k.paket,
        }));
        setSatirlar(s.length ? s : [{ key: anahtar(), secim: '', miktar: '', olcu: '', paket: false }]);
      } catch (e) {
        if (!iptal) setHata(e.message);
      } finally {
        if (!iptal) setYukleniyor(false);
      }
    })();
    return () => {
      iptal = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const malzemeMap = useMemo(() => new Map(malzemeler.map((m) => [m.id, m])), [malzemeler]);
  const ymMap = useMemo(() => new Map(yariMamuller.map((m) => [m.id, m])), [yariMamuller]);

  const secenekler = useMemo(
    () => [
      ...malzemeler
        .filter((m) => m.aktif)
        .filter((m) => tur === 'urun' || m.tur !== 'ambalaj')
        .map((m) => ({ id: `m:${m.id}`, ad: m.ad, grup: m.tur === 'ambalaj' ? 'Ambalaj' : 'Malzeme', ek: m.fiyat != null ? `${fiyatFmt(Math.round(m.fiyat * 100) / 100)} ₺/${m.birim}` : 'fiyat yok', alt: [firmaKisa(m.firma), m.fiyatTarihi ? tarihTR(m.fiyatTarihi) : ''].filter(Boolean).join(' · '), ara: m.ara || [] })),
      ...yariMamuller
        .filter((y) => y.id !== receteId)
        .map((y) => ({ id: `a:${y.id}`, ad: y.ad, grup: 'Yarı mamul', ek: `${fiyatFmt(y.birimMaliyet)} ₺/${y.ciktiBirim}` })),
    ],
    [malzemeler, yariMamuller, receteId, tur],
  );

  const secenekMap = useMemo(() => new Map(secenekler.map((s) => [s.id, s])), [secenekler]);

  function satirHesap(s) {
    const miktar = sayi(s.miktar);
    if (!s.secim || !(miktar > 0)) return { tutar: null, birim: '' };
    const [t, id] = [s.secim.slice(0, 1), s.secim.slice(2)];
    if (t === 'm') {
      const m = malzemeMap.get(id);
      if (!m) return { tutar: null, birim: '' };
      const birim = RECETE_BIRIMI[m.birim];
      const o = s.olcu ? (m.olculer || []).find((x) => x.ad === s.olcu) : null;
      const taban = o ? miktar * Number(o.miktar) : miktar; // g / ml / adet
      const esdeger = o ? `= ${fmt(taban, taban % 1 ? 2 : 0)} ${birim}` : '';
      if (m.fiyat == null) return { tutar: null, birim, fiyatYok: true, taban, esdeger };
      const bolen = m.birim === 'adet' ? 1 : 1000;
      return { tutar: (m.fiyat / bolen) * taban * (1 / (1 - (m.fire || 0) / 100)), birim, fire: m.fire, taban, esdeger };
    }
    const y = ymMap.get(id);
    if (!y) return { tutar: null, birim: '' };
    if (y.eksik && y.eksik.length) return { tutar: null, birim: y.ciktiBirim, fiyatYok: true };
    return { tutar: y.birimMaliyet * miktar, birim: y.ciktiBirim };
  }

  const toplamlar = useMemo(() => {
    let yerinde = 0;
    let paket = 0;
    let eksik = false;
    let girilenMiktar = 0;
    satirlar.forEach((s) => {
      const h = satirHesap(s);
      if (s.secim && sayi(s.miktar) > 0 && h.tutar == null) eksik = true;
      if (h.tutar != null) {
        if (s.paket) paket += h.tutar;
        else yerinde += h.tutar;
      }
      if (s.secim && sayi(s.miktar) > 0 && (h.birim === 'g' || h.birim === 'ml')) girilenMiktar += h.taban ?? sayi(s.miktar);
    });
    return { yerinde, paket, eksik, girilenMiktar };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [satirlar, malzemeMap, ymMap]);

  const guncelle = (key, patch) => setSatirlar((l) => l.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const sil = (key) => setSatirlar((l) => (l.length > 1 ? l.filter((s) => s.key !== key) : [{ key: anahtar(), secim: '', miktar: '', olcu: '', paket: false }]));

  // Satırdan hızlı ölçü ekleme: "1 dilim = 22 g" kaydedilir ve satır o ölçüye geçer
  async function olcuKaydet() {
    setHata('');
    const m = malzemeMap.get(olcuYeni.malzemeId);
    const ad = olcuYeni.ad.trim().toLocaleLowerCase('tr');
    try {
      const j = await rcApi('olcuKaydet', { method: 'POST', body: { malzemeId: olcuYeni.malzemeId, olculer: [...(m?.olculer || []), { ad, miktar: olcuYeni.miktar }] } });
      await onMalzemelerYenile();
      const eklenen = (j.olculer || []).find((o) => o.ad === ad);
      guncelle(olcuYeni.key, eklenen ? { olcu: eklenen.ad, miktar: '1' } : { olcu: '' });
      setOlcuYeni(null);
    } catch (e) {
      setHata(e.message);
    }
  }

  async function kaydet() {
    setHata('');
    if (tur === 'yari_mamul') {
      if (!ad.trim()) return setHata('Yarı mamul adı gerekli');
      if (!(sayi(ciktiMiktar) > 0)) return setHata('Çıktı miktarını yazın (ör. 155)');
    }
    setBekliyor(true);
    try {
      const kalemler = satirlar
        .filter((s) => s.secim)
        .map((s) => ({ malzemeId: s.secim.startsWith('m:') ? s.secim.slice(2) : null, altReceteId: s.secim.startsWith('a:') ? s.secim.slice(2) : null, miktar: s.miktar, olcu: s.secim.startsWith('m:') && s.olcu ? s.olcu : null, paket: s.paket }));
      if (!gerekmez && !kalemler.length) {
        setBekliyor(false);
        return setHata('En az bir malzeme ekleyin veya "reçete gerekmez" işaretleyin');
      }
      await rcApi('receteKaydet', {
        method: 'POST',
        body: tur === 'urun'
          ? { tur, urunId: urun.id, ad: urun.ad, gerekmez, kalemler }
          : { tur, id: receteId || yariMamul?.id || undefined, ad: ad.trim(), ciktiMiktar, ciktiBirim, kalemler },
      });
      onKaydedildi();
    } catch (e) {
      setHata(e.message);
      setBekliyor(false);
    }
  }

  const net = urun ? urun.netFiyat : 0;
  const kar = net - toplamlar.yerinde;
  const baslik = tur === 'urun' ? `Reçete — ${urun.satisAdi || urun.ad}` : yariMamul?.id ? `Yarı mamul — ${yariMamul.ad}` : 'Yeni yarı mamul';

  return (
    <ModalKabuk baslik={baslik} onKapat={onKapat} genis ekSinif="rc-modal">
      {yukleniyor ? (
        <p className="m2-empty">Yükleniyor…</p>
      ) : (
        <>
          {tur === 'yari_mamul' && (
            <div className="rc-ym-ust">
              <div>
                <label className="m2-label">Ad</label>
                <input className="m2-input" value={ad} onChange={(e) => setAd(e.target.value)} placeholder="ör. Salçalı yemek bazı" />
              </div>
              <div>
                <label className="m2-label">Bu karışımdan çıkan miktar</label>
                <div className="m2-row">
                  <input className="m2-input" inputMode="decimal" value={ciktiMiktar} onChange={(e) => setCiktiMiktar(e.target.value)} placeholder="155" />
                  <select className="m2-select rc-kisa" value={ciktiBirim} onChange={(e) => setCiktiBirim(e.target.value)}>
                    <option value="g">g</option>
                    <option value="ml">ml</option>
                    <option value="adet">adet</option>
                  </select>
                </div>
                {toplamlar.girilenMiktar > 0 && (
                  <button type="button" className="rc-link" onClick={() => setCiktiMiktar(String(toplamlar.girilenMiktar).replace('.', ','))}>
                    Çıktı = girilen toplam ({fmt(toplamlar.girilenMiktar, 0)})
                  </button>
                )}
              </div>
            </div>
          )}

          {tur === 'urun' && (
            <label className="rc-gerekmez">
              <input type="checkbox" checked={gerekmez} onChange={(e) => setGerekmez(e.target.checked)} />
              <span>Bu ürün için reçete gerekmez (kola, su gibi) — hatırlatmalarda çıkmaz</span>
            </label>
          )}

          {!(tur === 'urun' && gerekmez) && (
            <>
              <div className="m2-table-wrap rc-tablo-kaydir">
                <table className="m2-table rc-recete-tablo">
                  <thead>
                    <tr>
                      <th>Malzeme / yarı mamul</th>
                      <th className="sayi">Miktar</th>
                      {tur === 'urun' && <th title="Yalnızca paket satışlarda maliyete eklenir">Paket</th>}
                      <th className="sayi">Maliyet</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {satirlar.map((s) => {
                      const h = satirHesap(s);
                      return (
                        <tr key={s.key}>
                          <td className="rc-hucre-sec">
                            <SecimKutusu
                              secenekler={secenekler}
                              deger={s.secim}
                              onSec={(id) => {
                                // Malzeme değişince ölçü sıfırlanır; tek ölçüsü varsa (ör. dilim) doğrudan o seçilir
                                const m = id.startsWith('m:') ? malzemeMap.get(id.slice(2)) : null;
                                const tek = m && (m.olculer || []).length === 1 ? m.olculer[0].ad : '';
                                guncelle(s.key, { secim: id, olcu: tek });
                              }}
                              yer="Malzeme ara…"
                              onYeni={(metin) => setYeni({ key: s.key, ad: metin || '' })}
                              yeniEtiket="+ Yeni malzeme tanımla"
                            />
                            {(() => {
                              const o = s.secim ? secenekMap.get(s.secim) : null;
                              return o ? <small className="rc-secili-bilgi">{[o.ek, o.alt].filter(Boolean).join(' · ')}</small> : null;
                            })()}
                          </td>
                          <td className="sayi rc-hucre-miktar">
                            {(() => {
                              const m = s.secim.startsWith('m:') ? malzemeMap.get(s.secim.slice(2)) : null;
                              const olculer = m?.olculer || [];
                              return (
                                <>
                                  <div className="rc-miktar">
                                    <input className="m2-input" inputMode="decimal" value={s.miktar} onChange={(e) => guncelle(s.key, { miktar: e.target.value })} placeholder="0" />
                                    {m && olculer.length > 0 ? (
                                      <select className="m2-select rc-birim-sec" value={s.olcu || ''} onChange={(e) => guncelle(s.key, { olcu: e.target.value })} aria-label="Birim">
                                        <option value="">{h.birim}</option>
                                        {olculer.map((o) => (
                                          <option key={o.ad} value={o.ad}>{o.ad} ({fmt(o.miktar, o.miktar % 1 ? 2 : 0)} {h.birim})</option>
                                        ))}
                                      </select>
                                    ) : (
                                      <span>{h.birim || ''}</span>
                                    )}
                                  </div>
                                  {h.esdeger && <small className="rc-esdeger">{h.esdeger}</small>}
                                  {m && olcuYeni?.key !== s.key && (
                                    <button type="button" className="rc-olcu-ekle" onClick={() => setOlcuYeni({ key: s.key, malzemeId: m.id, ad: '', miktar: '' })}>
                                      + ölçü (dilim, ölçek…)
                                    </button>
                                  )}
                                  {m && olcuYeni?.key === s.key && (
                                    <div className="rc-olcu-mini">
                                      <span>1</span>
                                      <input className="m2-input" value={olcuYeni.ad} placeholder="dilim" autoFocus onChange={(e) => setOlcuYeni({ ...olcuYeni, ad: e.target.value })} aria-label="Ölçü adı" />
                                      <span>=</span>
                                      <input className="m2-input" inputMode="decimal" value={olcuYeni.miktar} placeholder="22" onChange={(e) => setOlcuYeni({ ...olcuYeni, miktar: e.target.value })} aria-label="Ölçü miktarı" />
                                      <span>{h.birim || RECETE_BIRIMI[m.birim]}</span>
                                      <button type="button" className="m2-btn mini" disabled={!olcuYeni.ad.trim() || !(sayi(olcuYeni.miktar) > 0)} onClick={olcuKaydet}>Ekle</button>
                                      <button type="button" className="rc-ikon-btn" aria-label="Vazgeç" onClick={() => setOlcuYeni(null)}>✕</button>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </td>
                          {tur === 'urun' && (
                            <td className="rc-hucre-paket">
                              <label className="rc-paket" title="Paket satışta eklenir">
                                <input type="checkbox" checked={s.paket} onChange={(e) => guncelle(s.key, { paket: e.target.checked })} />
                                <Package size={14} />
                                <span className="rc-mobil">Sadece pakette ekle</span>
                              </label>
                            </td>
                          )}
                          <td className={`sayi rc-hucre-tutar ${h.fiyatYok ? 'rc-uyari' : ''}`}>{h.tutar != null ? TL(h.tutar) : h.fiyatYok ? 'fiyat yok' : '—'}</td>
                          <td className="rc-hucre-sil">
                            <button type="button" className="rc-ikon-btn" onClick={() => sil(s.key)} aria-label="Satırı sil">
                              <Trash2 size={15} /> <span className="rc-mobil">Sil</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <button type="button" className="m2-btn sec mini rc-satir-ekle" onClick={() => setSatirlar((l) => [...l, { key: anahtar(), secim: '', miktar: '', olcu: '', paket: false }])}>
                <Plus size={14} style={{ verticalAlign: '-2px' }} /> Satır ekle
              </button>

              <div className="rc-ozet">
                <div>
                  <span>{tur === 'urun' ? 'Maliyet (yerinde)' : 'Toplam maliyet'}</span>
                  <b>{TL(toplamlar.yerinde)}</b>
                </div>
                {tur === 'urun' && (
                  <>
                    <div>
                      <span>Paket ek maliyeti</span>
                      <b>+ {TL(toplamlar.paket)}</b>
                    </div>
                    <div>
                      <span>KDV hariç satış</span>
                      <b>{TL(net)}</b>
                    </div>
                    <div className={kar >= 0 ? 'iyi' : 'kotu'}>
                      <span>Kâr</span>
                      <b>
                        {TL(kar)} {net > 0 && <small>(%{fmt((kar / net) * 100, 1)})</small>}
                      </b>
                    </div>
                  </>
                )}
                {tur === 'yari_mamul' && sayi(ciktiMiktar) > 0 && (
                  <div>
                    <span>Birim maliyet</span>
                    <b>
                      {fiyatFmt(toplamlar.yerinde / sayi(ciktiMiktar))} ₺/{ciktiBirim}
                    </b>
                  </div>
                )}
              </div>
              {toplamlar.eksik && <p className="rc-uyari-metin">Fiyatı olmayan malzeme var: toplam eksik hesaplanır. Ham Maddeler sekmesinden fiyat girin veya fatura yükleyin.</p>}
            </>
          )}

          {hata && <div className="m2-info r">{hata}</div>}
          <div className="m2-modal-actions">
            <button className="m2-btn sec" onClick={onKapat}>Vazgeç</button>
            <button className="m2-btn" disabled={bekliyor} onClick={kaydet}>{bekliyor ? '…' : 'Kaydet'}</button>
          </div>
        </>
      )}
      {yeni && (
        <MalzemeFormu
          m={{ ad: yeni.ad, birim: 'kg', fire: 0, tur: tur === 'urun' ? 'malzeme' : 'malzeme', aktif: true, olculer: [] }}
          onKapat={() => setYeni(null)}
          bildir={() => {}}
          onKaydedildi={async (id) => {
            await onMalzemelerYenile();
            const key = yeni.key;
            setYeni(null);
            if (id) guncelle(key, { secim: `m:${id}`, olcu: '' });
          }}
        />
      )}
    </ModalKabuk>
  );
}
