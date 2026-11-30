import { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Trash2 } from 'lucide-react';
import SecimKutusu from './SecimKutusu';
import { MalzemeFormu } from './HamMaddeler';
import { carpanOner, fiyatFmt, fmt, malzemeOner, rcApi, sayi, tarihTR, TL, xmlDosyalariniYukle } from './rcOrtak';

// Fatura kalemlerini ham maddelere bağlar. Aynı tedarikçi + ürün bir kez eşlenir; sözlüğe yazılır ve
// o kalemi taşıyan tüm faturalar (ileride yüklenecekler dahil) otomatik fiyatlanır.
export default function FaturaEsleme({ onYenile, bildir }) {
  const [faturalar, setFaturalar] = useState(null);
  const [sozluk, setSozluk] = useState([]);
  const [malzemeler, setMalzemeler] = useState([]);
  const [bolum, setBolum] = useState('bekleyen');
  const [yukleniyor, setYukleniyor] = useState(false);
  const [yeniMalzeme, setYeniMalzeme] = useState(null); // { ad, anahtar }
  const [ilerleme, setIlerleme] = useState(null); // { gonderilen, toplam }
  const [ozetKutu, setOzetKutu] = useState(null); // son yüklemenin özeti
  const [topluEsleniyor, setTopluEsleniyor] = useState(false);
  const dosyaRef = useRef(null);

  async function yukle() {
    try {
      const [x, s, m] = await Promise.all([rcApi('xmlListe'), rcApi('sozluk'), rcApi('malzemeler')]);
      setFaturalar(x.faturalar);
      setSozluk(s.kayitlar);
      setMalzemeler(m.malzemeler.filter((z) => z.aktif));
    } catch (e) {
      bildir(e.message, true);
    }
  }
  useEffect(() => {
    yukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Eşlenmemiş kalemler: tedarikçi + ürün başına TEK satır
  const bekleyenler = useMemo(() => {
    const harita = new Map();
    (faturalar || []).forEach((f) => {
      f.satirlar.forEach((s) => {
        if (s.durum !== 'bekliyor') return;
        let g = harita.get(s.anahtar);
        if (!g) {
          g = { anahtar: s.anahtar, tedarikci: f.tedarikciAdi, urunKodu: s.urunKodu, urunAdi: s.urunAdi, birimKodu: s.birimKodu, birimAdi: s.birimAdi, xmlId: f.id, satirNo: s.siraNo, satirSayisi: 0, faturaSayisi: new Set(), ornekFiyat: s.birimFiyatKdvDahil, ornekTarih: f.tarih, listeFiyat: s.listeFiyatKdvDahil, indirim: s.indirimOrani, supheli: false };
          harita.set(s.anahtar, g);
        }
        g.satirSayisi += 1;
        g.faturaSayisi.add(f.id);
        if (f.tarih > g.ornekTarih) {
          g.ornekTarih = f.tarih;
          g.ornekFiyat = s.birimFiyatKdvDahil;
          g.listeFiyat = s.listeFiyatKdvDahil;
          g.indirim = s.indirimOrani;
          g.xmlId = f.id;
          g.satirNo = s.siraNo;
        }
        if (s.supheli) g.supheli = true;
      });
    });
    return [...harita.values()].sort((a, b) => a.tedarikci.localeCompare(b.tedarikci, 'tr') || a.urunAdi.localeCompare(b.urunAdi, 'tr'));
  }, [faturalar]);

  async function yukleDosya(e) {
    const dosyalar = [...(e.target.files || [])];
    e.target.value = '';
    if (!dosyalar.length) return;
    setYukleniyor(true);
    setOzetKutu(null);
    try {
      const j = await xmlDosyalariniYukle(dosyalar, setIlerleme);
      const mesaj = [`${j.eklenen} yeni fatura`, j.mukerrer ? `${j.mukerrer} zaten yüklüydü` : '', j.duzeltilen ? `${j.duzeltilen} yüklü faturanın tutarları düzeltildi` : '', j.satisAtlandi ? `${j.satisAtlandi} satış faturası atlandı` : '', j.islenenFiyat ? `${j.islenenFiyat} kalem otomatik fiyatlandı` : '', j.hatalar.length ? `${j.hatalar.length} dosyada hata` : ''].filter(Boolean).join(' · ');
      bildir(mesaj || 'Yüklenecek fatura bulunamadı', j.hatalar.length > 0);
      let zamlar = [];
      if (j.yeniEttnler.length && j.islenenFiyat) {
        try {
          zamlar = zamlariBul(await rcApi('maliyetTablosu'), new Set(j.yeniEttnler));
        } catch {
          zamlar = [];
        }
      }
      setOzetKutu({ ...j, mesaj, zamlar });
      await yukle();
      onYenile();
    } catch (err) {
      bildir(err.message, true);
    } finally {
      setYukleniyor(false);
      setIlerleme(null);
    }
  }

  // Öneriler iki turda: (1) malzeme + kesin çarpan; (2) çarpanı bulunamayanlar için malzemenin bilinen
  // fiyatından (kayıtlı son fiyat ya da 1. turda aynı malzemeye kesin çarpanla düşen kalem) tahmin.
  const { oneriler, bilinenFiyatlar } = useMemo(() => {
    const harita = new Map();
    const bilinen = new Map(malzemeler.filter((m) => m.fiyat > 0).map((m) => [m.id, m.fiyat]));
    const mBul = (id) => malzemeler.find((x) => x.id === id);
    bekleyenler.forEach((g) => {
      const o = malzemeOner(g.urunAdi, malzemeler, sozluk);
      if (!o) return;
      const c = o.carpan > 0 ? { carpan: Number(o.carpan), kaynak: 'sözlükteki çarpan', kesin: true } : carpanOner(g, mBul(o.id), null);
      harita.set(g.anahtar, { ...o, ...(c || { carpan: null, kaynak: '', kesin: false }) });
      if (c && c.kesin && c.carpan > 0 && g.ornekFiyat > 0 && !bilinen.has(o.id)) bilinen.set(o.id, g.ornekFiyat / c.carpan);
    });
    bekleyenler.forEach((g) => {
      const o = harita.get(g.anahtar);
      if (!o || o.carpan > 0) return;
      const c = carpanOner(g, mBul(o.id), bilinen.get(o.id));
      if (c) harita.set(g.anahtar, { ...o, ...c });
    });
    return { oneriler: harita, bilinenFiyatlar: bilinen };
  }, [bekleyenler, malzemeler, sozluk]);
  // Toplu eşleme yalnızca güvenilir öneriler: malzeme adı tam tutuyor + çarpan kesin
  const tamOneriler = bekleyenler.filter((g) => {
    const o = oneriler.get(g.anahtar);
    return o && o.tam && o.kesin && o.carpan > 0 && !g.supheli;
  });

  async function topluEsle() {
    if (!tamOneriler.length) return;
    const liste = tamOneriler.map((g) => `• ${g.urunAdi} → ${malzemeler.find((m) => m.id === oneriler.get(g.anahtar).id)?.ad} (×${oneriler.get(g.anahtar).carpan})`).join('\n');
    if (!window.confirm(`Aşağıdaki ${tamOneriler.length} kalem önerildiği gibi eşlensin mi?\n\n${liste}`)) return;
    setTopluEsleniyor(true);
    let tamam = 0;
    for (const g of tamOneriler) {
      const o = oneriler.get(g.anahtar);
      try {
        await rcApi('xmlSatirEsle', { method: 'POST', body: { xmlId: g.xmlId, satirNo: g.satirNo, malzemeId: o.id, carpan: o.carpan } });
        tamam++;
      } catch (e) {
        bildir(`${g.urunAdi}: ${e.message}`, true);
      }
    }
    setTopluEsleniyor(false);
    bildir(`${tamam} kalem eşlendi`);
    await yukle();
    onYenile();
  }

  async function sozlukSil(id) {
    if (!window.confirm('Bu eşleme sözlükten silinsin mi? (Daha önce işlenmiş fiyatlar silinmez.)')) return;
    try {
      await rcApi('sozlukSil', { method: 'POST', body: { id } });
      await yukle();
    } catch (e) {
      bildir(e.message, true);
    }
  }

  return (
    <div className="m2-card rc-kart">
      <div className="rc-arac">
        <button className={`m2-chip ${bolum === 'bekleyen' ? 'on' : ''}`} onClick={() => setBolum('bekleyen')}>
          Eşleme bekleyen kalemler <b>{bekleyenler.length}</b>
        </button>
        <button className={`m2-chip ${bolum === 'sozluk' ? 'on' : ''}`} onClick={() => setBolum('sozluk')}>
          Sözlük <b>{sozluk.length}</b>
        </button>
        <span className="rc-bosluk" />
        {bolum === 'bekleyen' && tamOneriler.length > 0 && (
          <button className="m2-btn sec mini" disabled={topluEsleniyor || yukleniyor} onClick={topluEsle}>
            {topluEsleniyor ? 'Eşleniyor…' : `Önerilen ${tamOneriler.length} kalemi eşle`}
          </button>
        )}
        <input ref={dosyaRef} type="file" accept=".zip,.xml" multiple hidden onChange={yukleDosya} />
        <button className="m2-btn mini" disabled={yukleniyor} onClick={() => dosyaRef.current?.click()}>
          <Upload size={14} style={{ verticalAlign: '-2px' }} /> {yukleniyor ? (ilerleme && ilerleme.toplam ? `Yükleniyor ${ilerleme.gonderilen}/${ilerleme.toplam}` : 'Yükleniyor…') : 'ZIP / XML yükle'}
        </button>
      </div>
      <p className="m2-hint" style={{ marginTop: 0 }}>
        Faturalar yalnızca fiyat okumak için kullanılır; fiş/fatura kaydı otomatik açılmaz. Her kalem bir kez eşlenir: seçtiğiniz malzeme ve birim çarpanıyla aynı kalemi taşıyan tüm faturalar (sonradan yüklenenler dahil) otomatik fiyatlanır. Fiyat = satır tutarı (KDV + iskonto dahil) ÷ (miktar × çarpan).
      </p>

      {ozetKutu && (
        <div className="rc-yukleme-ozet">
          <div className="rc-yo-bas">
            <b>Son yükleme</b>
            <button className="rc-ikon-btn" onClick={() => setOzetKutu(null)} aria-label="Kapat">✕</button>
          </div>
          <p>{ozetKutu.mesaj || 'Yeni fatura yok'}</p>
          {ozetKutu.faturaIndirimleri?.length > 0 && (
            <div className="rc-yo-zam">
              <b>Faturalardaki indirimler</b>
              {ozetKutu.faturaIndirimleri.map((x) => (
                <div key={x.faturaNo} className="azaldi">
                  {x.tedarikci} <small>{x.faturaNo}</small>: liste {TL(x.liste)} → ödenen <b>{TL(x.odenen)}</b> (indirim {TL(x.indirim)}, %{fmt(x.oran, 1)})
                </div>
              ))}
            </div>
          )}
          {ozetKutu.zamlar.length > 0 && (
            <div className="rc-yo-zam">
              <b>Önceki alıma göre %10'dan fazla değişenler</b>
              {ozetKutu.zamlar.map((z) => (
                <div key={z.id} className={z.yuzde > 0 ? 'artti' : 'azaldi'}>
                  {z.ad}: {fiyatFmt(z.onceki)} → <b>{fiyatFmt(z.yeni)} ₺/{z.birim}</b> ({z.yuzde > 0 ? '+' : ''}%{fmt(z.yuzde, 1)}) <small>{z.firma}</small>
                </div>
              ))}
            </div>
          )}
          {ozetKutu.hatalar.length > 0 && (
            <div className="rc-yo-hata">
              {ozetKutu.hatalar.slice(0, 8).map((h, i) => <div key={i}>{h.dosya}: {h.hata}</div>)}
              {ozetKutu.hatalar.length > 8 && <div>… ve {ozetKutu.hatalar.length - 8} hata daha</div>}
            </div>
          )}
        </div>
      )}

      {faturalar === null && <p className="m2-empty">Yükleniyor…</p>}

      {faturalar && bolum === 'bekleyen' && (
        <div className="m2-table-wrap">
          <table className="m2-table rc-esle-tablo">
            <thead>
              <tr>
                <th>Tedarikçi / ürün</th>
                <th>Fatura birimi</th>
                <th className="sayi">Son fiyat (fatura birimi)</th>
                <th style={{ minWidth: 220 }}>Malzeme</th>
                <th>1 fatura birimi =</th>
                <th className="sayi">Malzeme fiyatı</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {bekleyenler.length === 0 && (
                <tr><td colSpan={7} className="m2-empty">{faturalar.length ? 'Eşleme bekleyen kalem yok.' : 'Henüz fatura yüklenmedi. XML veya ZIP yükleyin.'}</td></tr>
              )}
              {bekleyenler.map((g) => (
                <EsleSatiri key={g.anahtar} g={g} malzemeler={malzemeler} oneri={oneriler.get(g.anahtar)} bilinenFiyatlar={bilinenFiyatlar} onYeniMalzeme={() => setYeniMalzeme(g)} yeniSecilen={yeniMalzeme && yeniMalzeme.sonuc && yeniMalzeme.anahtar === g.anahtar ? yeniMalzeme.sonuc : null} onYeniTuketildi={() => setYeniMalzeme(null)}
                  onKaydet={async (body) => {
                    try {
                      const j = await rcApi('xmlSatirEsle', { method: 'POST', body: { xmlId: g.xmlId, satirNo: g.satirNo, ...body } });
                      bildir(body.yoksay ? 'Kalem yoksayıldı' : `Eşlendi — ${j.islenen} fatura satırının fiyatı işlendi`);
                      await yukle();
                      onYenile();
                    } catch (e) {
                      bildir(e.message, true);
                    }
                  }} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {faturalar && bolum === 'sozluk' && (
        <div className="m2-table-wrap">
          <p className="m2-hint" style={{ marginTop: 0 }}>Malzemeyi veya çarpanı değiştirip Kaydet'e basınca o kalemin geçmişteki tüm fiyatları yeniden hesaplanır.</p>
          <table className="m2-table rc-esle-tablo">
            <thead>
              <tr><th>Tedarikçi</th><th>Ürün</th><th style={{ minWidth: 220 }}>Malzeme</th><th>Çarpan</th><th /></tr>
            </thead>
            <tbody>
              {sozluk.length === 0 && <tr><td colSpan={5} className="m2-empty">Sözlük boş.</td></tr>}
              {sozluk.map((k) => (
                <SozlukSatiri key={`${k.id}|${k.malzemeId}|${k.carpan}|${k.yoksay}`} k={k} malzemeler={malzemeler} onSil={() => sozlukSil(k.id)}
                  onKaydet={async (body) => {
                    try {
                      const j = await rcApi('sozlukGuncelle', { method: 'POST', body: { id: k.id, ...body } });
                      bildir(`Güncellendi — ${j.islenen} fatura satırının fiyatı yeniden hesaplandı`);
                      await yukle();
                      onYenile();
                    } catch (e) {
                      bildir(e.message, true);
                    }
                  }} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {yeniMalzeme && !yeniMalzeme.sonuc && (
        <MalzemeFormu
          m={{ ad: yeniMalzeme.urunAdi, birim: 'kg', fire: 0, tur: 'malzeme', aktif: true }}
          bildir={bildir}
          onKapat={() => setYeniMalzeme(null)}
          onKaydedildi={async (id) => {
            await yukle();
            setYeniMalzeme(id ? { ...yeniMalzeme, sonuc: id } : null);
          }}
        />
      )}
    </div>
  );
}

function EsleSatiri({ g, malzemeler, oneri, bilinenFiyatlar, onKaydet, onYeniMalzeme, yeniSecilen, onYeniTuketildi }) {
  const [malzemeId, setMalzemeId] = useState(oneri ? oneri.id : '');
  const [carpan, setCarpan] = useState(oneri && oneri.carpan ? String(oneri.carpan).replace('.', ',') : '');
  const [oneriAktif, setOneriAktif] = useState(!!oneri);
  const [carpanBilgi, setCarpanBilgi] = useState(oneri && oneri.carpan ? { kaynak: oneri.kaynak, kesin: oneri.kesin, koli: oneri.koli } : null);
  const [bekliyor, setBekliyor] = useState(false);
  const secenekler = useMemo(() => malzemeler.map((m) => ({ id: m.id, ad: m.ad, grup: m.tur === 'ambalaj' ? 'Ambalaj' : '', ek: m.birim })), [malzemeler]);
  const malzeme = malzemeler.find((m) => m.id === malzemeId);

  useEffect(() => {
    if (yeniSecilen) {
      sec(yeniSecilen);
      onYeniTuketildi();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yeniSecilen, malzemeler]);

  function sec(id) {
    setMalzemeId(id);
    setOneriAktif(false);
    const m = malzemeler.find((x) => x.id === id);
    const oner = m ? carpanOner(g, m, bilinenFiyatlar.get(id)) : null;
    setCarpan(oner ? String(oner.carpan).replace('.', ',') : '');
    setCarpanBilgi(oner);
  }

  const c = sayi(carpan);
  const fiyat = malzeme && c > 0 && g.ornekFiyat ? g.ornekFiyat / c : null;
  // Mevcut son fiyattan 3 kat sapma → büyük ihtimalle çarpan yanlış
  const supheliFiyat = fiyat != null && malzeme && malzeme.fiyat > 0 && (fiyat / malzeme.fiyat > 3 || fiyat / malzeme.fiyat < 1 / 3);

  return (
    <tr>
      <td>
        <b>{g.urunAdi || '(adsız)'}</b> {g.urunKodu && <small className="rc-sonuk">{g.urunKodu}</small>}
        <div className="rc-sonuk">{g.tedarikci} · {g.faturaSayisi.size} fatura{g.supheli ? ' · ⚠ miktar/tutar şüpheli' : ''}</div>
      </td>
      <td>{g.birimAdi || g.birimKodu}</td>
      <td className="sayi">
        {g.ornekFiyat != null ? `${TL(g.ornekFiyat)}` : '—'}
        {g.indirim > 0 && g.listeFiyat > 0 && <div className="rc-indirim">liste {fiyatFmt(g.listeFiyat)} ₺ · %{fmt(g.indirim, 1)} indirim</div>}
        <div className="rc-sonuk">{tarihTR(g.ornekTarih)}</div>
      </td>
      <td className="rc-hucre-sec">
        <SecimKutusu secenekler={secenekler} deger={malzemeId} onSec={sec} yer="Malzeme seç…" onYeni={onYeniMalzeme} yeniEtiket="+ Yeni malzeme tanımla" />
        {oneriAktif && malzemeId && <div className="rc-oneri">öneri · {oneri.neden}</div>}
      </td>
      <td>
        {malzeme ? (
          <div className="rc-miktar">
            <input className="m2-input" inputMode="decimal" value={carpan} onChange={(e) => { setCarpan(e.target.value); setCarpanBilgi({ kaynak: 'elle girildi', kesin: true, koli: carpanBilgi?.koli }); }} placeholder="?" />
            <span>{carpanBilgi?.koli ? 'adet / koli' : malzeme.birim}</span>
          </div>
        ) : (
          <span className="rc-sonuk">önce malzeme seçin</span>
        )}
        {malzeme && carpanBilgi?.kaynak && <div className={`rc-carpan-kaynak ${carpanBilgi.kesin ? '' : 'tahmin'}`}>{carpanBilgi.kesin ? '' : '≈ '}{carpanBilgi.kaynak}</div>}
      </td>
      <td className="sayi">
        {fiyat != null ? <b>{fiyatFmt(fiyat)} ₺/{malzeme.birim}</b> : '—'}
        {fiyat != null && c !== 1 && <div className="rc-hesap">{fiyatFmt(g.ornekFiyat)} ₺ ÷ {fmt(c, 4).replace(/,?0+$/, '')}</div>}
        {supheliFiyat && <div className="rc-uyari-mini">⚠ son fiyat {fiyatFmt(malzeme.fiyat)} ₺ — çarpanı kontrol edin</div>}
      </td>
      <td className="rc-islem">
        <button className="m2-btn mini" disabled={!malzeme || !(c > 0) || bekliyor} onClick={async () => {
          if (supheliFiyat && !window.confirm(`Hesaplanan fiyat (${fiyatFmt(fiyat)} ₺/${malzeme.birim}) son fiyattan (${fiyatFmt(malzeme.fiyat)} ₺) çok farklı. Çarpan doğru mu? Yine de eşlensin mi?`)) return;
          setBekliyor(true); await onKaydet({ malzemeId, carpan }); setBekliyor(false);
        }}>Eşle</button>
        <button className="m2-btn sec mini" disabled={bekliyor} title="Nakliye, kira vb. — fiyat okunmasın" onClick={async () => { setBekliyor(true); await onKaydet({ yoksay: true }); setBekliyor(false); }}>Yoksay</button>
      </td>
    </tr>
  );
}

function SozlukSatiri({ k, malzemeler, onKaydet, onSil }) {
  const [malzemeId, setMalzemeId] = useState(k.malzemeId || '');
  const [carpan, setCarpan] = useState(k.yoksay ? '' : String(k.carpan).replace('.', ','));
  const [yoksay, setYoksay] = useState(k.yoksay);
  const [bekliyor, setBekliyor] = useState(false);
  const secenekler = useMemo(() => malzemeler.map((m) => ({ id: m.id, ad: m.ad, grup: m.tur === 'ambalaj' ? 'Ambalaj' : '', ek: m.birim })), [malzemeler]);
  const malzeme = malzemeler.find((m) => m.id === malzemeId);
  const c = sayi(carpan);
  const degisti = yoksay !== k.yoksay || (!yoksay && (malzemeId !== (k.malzemeId || '') || Math.abs(c - Number(k.carpan)) > 1e-9));
  const gecerli = yoksay || (malzeme && c > 0);
  return (
    <tr>
      <td>{k.tedarikci}</td>
      <td>{k.urunAdi} {k.urunKodu && <small className="rc-sonuk">({k.urunKodu})</small>}</td>
      <td className="rc-hucre-sec">
        {yoksay ? <span className="rc-sonuk">yoksayılıyor</span> : <SecimKutusu secenekler={secenekler} deger={malzemeId} onSec={setMalzemeId} yer="Malzeme seç…" />}
        <label className="rc-yoksay-sec">
          <input type="checkbox" checked={yoksay} onChange={(e) => setYoksay(e.target.checked)} /> yoksay
        </label>
      </td>
      <td>
        {!yoksay && (
          <div className="rc-miktar">
            <input className="m2-input" inputMode="decimal" value={carpan} onChange={(e) => setCarpan(e.target.value)} placeholder="?" />
            <span>{malzeme?.birim || ''}</span>
          </div>
        )}
      </td>
      <td className="rc-islem">
        <button className="m2-btn mini" disabled={!degisti || !gecerli || bekliyor} onClick={async () => { setBekliyor(true); await onKaydet(yoksay ? { yoksay: true } : { malzemeId, carpan }); setBekliyor(false); }}>
          {bekliyor ? '…' : 'Kaydet'}
        </button>
        <button className="rc-ikon-btn" onClick={onSil} aria-label="Sil"><Trash2 size={15} /></button>
      </td>
    </tr>
  );
}

// Yeni yüklenen faturalarla gelen fiyatlardan, aynı malzemenin önceki alımına göre %10'dan fazla değişenler
export function zamlariBul(veri, yeniEttnler) {
  const mMap = new Map(veri.malzemeler.map((m) => [m.id, m]));
  const grup = new Map();
  veri.alislar.forEach((a) => {
    if (!grup.has(a.m)) grup.set(a.m, []);
    grup.get(a.m).push(a);
  });
  const sonuc = [];
  grup.forEach((liste, mid) => {
    const sirali = [...liste].sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
    const yeniler = sirali.filter((a) => a.e && yeniEttnler.has(a.e));
    if (!yeniler.length) return;
    const son = yeniler[yeniler.length - 1];
    const onceki = [...sirali].reverse().find((a) => !(a.e && yeniEttnler.has(a.e)) && a.t <= son.t);
    if (!onceki || !(onceki.f > 0)) return;
    const yuzde = ((son.f - onceki.f) / onceki.f) * 100;
    if (Math.abs(yuzde) < 10) return;
    const m = mMap.get(mid);
    sonuc.push({ id: mid, ad: m?.ad || '?', birim: m?.birim || '', onceki: onceki.f, yeni: son.f, yuzde, firma: son.fi });
  });
  return sonuc.sort((a, b) => b.yuzde - a.yuzde);
}
