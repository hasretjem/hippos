import { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Trash2 } from 'lucide-react';
import SecimKutusu from './SecimKutusu';
import useIsMobile from '../../hooks/useIsMobile';
import { kisaFirma } from '../KasaRapor/maliyet/maliyetHesap';
import { MalzemeFormu } from './HamMaddeler';
import { FaturaAsliPenceresi, FaturadakiSatir } from './FaturaAsli';
import { carpanOner, fiyatFmt, fmt, malzemeOner, olcuBirimiMi, paketCoz, paketSecenekleri, rcApi, sayi, tarihTR, TL, xmlDosyalariniYukle } from './rcOrtak';

// Fatura kalemlerini ham maddelere bağlar. Aynı tedarikçi + ürün bir kez eşlenir; sözlüğe yazılır ve
// o kalemi taşıyan tüm faturalar (ileride yüklenecekler dahil) otomatik fiyatlanır.
export default function FaturaEsleme({ onYenile, bildir }) {
  const [faturalar, setFaturalar] = useState(null);
  const [sozluk, setSozluk] = useState([]);
  const [malzemeler, setMalzemeler] = useState([]);
  const [tumMalzemeler, setTumMalzemeler] = useState([]);
  const [bolum, setBolum] = useState('bekleyen');
  const [yukleniyor, setYukleniyor] = useState(false);
  const [yeniMalzeme, setYeniMalzeme] = useState(null); // { ad, anahtar }
  const [duzenleMalzeme, setDuzenleMalzeme] = useState(null); // listeden ✎ ile açılan mevcut malzeme
  const malzemeDuzenle = (id) => setDuzenleMalzeme(tumMalzemeler.find((m) => m.id === id) || null);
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
      setTumMalzemeler(m.malzemeler);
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
      if (f.gizli) return; // gizli firma: eşleme listesinde gösterilmez
      f.satirlar.forEach((s) => {
        if (s.durum !== 'bekliyor') return;
        let g = harita.get(s.anahtar);
        if (!g) {
          g = { anahtar: s.anahtar, tedarikci: f.tedarikciAdi, urunKodu: s.urunKodu, urunAdi: s.urunAdi, birimKodu: s.birimKodu, birimAdi: s.birimAdi, xmlId: f.id, satirNo: s.siraNo, satirSayisi: 0, faturaSayisi: new Set(), ornekFiyat: s.birimFiyatKdvDahil, ornekTarih: f.tarih, listeFiyat: s.listeFiyatKdvDahil, indirim: s.indirimOrani, supheli: false, ornekler: [], onceki: s.onceki || null, tedarikciVkn: f.tedarikciVkn, firmaAnahtari: f.firmaAnahtari };
          harita.set(s.anahtar, g);
        }
        g.satirSayisi += 1;
        g.faturaSayisi.add(f.id);
        g.ornekler.push({ fatura: f, satir: s });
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
    harita.forEach((g) => g.ornekler.sort((a, b) => (a.fatura.tarih < b.fatura.tarih ? 1 : a.fatura.tarih > b.fatura.tarih ? -1 : 0)));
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
      // Birimi değişen malzemeden geri düşen kalem: önce önceki malzeme önerilir (çarpan yeni birime göre yeniden hesaplanır)
      const oncekiM = g.onceki && malzemeler.find((m) => m.id === g.onceki.malzemeId);
      const o = oncekiM ? { id: oncekiM.id, carpan: null, neden: 'önceki eşleme', tam: false } : malzemeOner(g.urunAdi, malzemeler, sozluk);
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

  // Gıda dışı görünen firmalar: tüm kalemleri hizmet/komisyon türü ya da %20 KDV'li ve hiçbiri eşlenmemiş
  const gidaDisiFirmalar = useMemo(() => {
    const hizmet = /hizmet|bedel|komisyon|danışman|danisman|abonelik|kira|eğitim|egitim|lisans|yazılım|yazilim|servis ücret|kargo|nakliye/i;
    const durum = new Map();
    (faturalar || []).forEach((f) => {
      if (f.gizli) return;
      const d = durum.get(f.firmaAnahtari) || { gidaDisi: true, eslenmis: false, satir: 0 };
      f.satirlar.forEach((s) => {
        d.satir += 1;
        if (s.durum === 'islendi') d.eslenmis = true;
        if (!(hizmet.test(s.urunAdi || '') || Number(s.kdvOrani) >= 20)) d.gidaDisi = false;
      });
      durum.set(f.firmaAnahtari, d);
    });
    return new Set([...durum].filter(([, d]) => d.gidaDisi && !d.eslenmis && d.satir > 0).map(([k]) => k));
  }, [faturalar]);

  const [gizliFirmalar, setGizliFirmalar] = useState(null);
  async function gizliYukle() {
    try {
      setGizliFirmalar((await rcApi('gizliFirmalar')).firmalar || []);
    } catch (e) {
      bildir(e.message, true);
    }
  }
  useEffect(() => {
    if (bolum === 'gizli' || gizliFirmalar === null) gizliYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bolum]);

  async function firmaGizle(g) {
    if (!window.confirm(`"${g.tedarikci}" firmasından gelen tüm faturalar (şimdiki ve sonraki) eşleme listesinde gizlensin mi?\n\nFaturalar silinmez; "Gizli firmalar" sekmesinden geri alabilirsiniz.`)) return;
    try {
      await rcApi('firmaGizle', { method: 'POST', body: { vkn: g.tedarikciVkn, ad: g.tedarikci } });
      bildir(`${g.tedarikci} gizlendi`);
      await yukle();
    } catch (e) {
      bildir(e.message, true);
    }
  }
  async function firmaGoster(k) {
    try {
      await rcApi('firmaGoster', { method: 'POST', body: { id: k.id } });
      bildir(`${k.ad} yeniden gösteriliyor`);
      await Promise.all([gizliYukle(), yukle()]);
    } catch (e) {
      bildir(e.message, true);
    }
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
        <button className={`m2-chip ${bolum === 'gizli' ? 'on' : ''}`} onClick={() => setBolum('gizli')}>
          Gizli firmalar{gizliFirmalar ? <> <b>{gizliFirmalar.length}</b></> : null}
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
      <details className="rc-nasil">
        <summary>Nasıl çalışır?</summary>
        Faturalar yalnızca fiyat okumak için kullanılır; fiş/fatura kaydı otomatik açılmaz. Her kalem bir kez eşlenir: seçtiğiniz malzeme ve birim çarpanıyla aynı kalemi taşıyan tüm faturalar (sonradan yüklenenler dahil) otomatik fiyatlanır. Fiyat = satır tutarı (KDV + iskonto dahil) ÷ (miktar × çarpan).
      </details>
      <p className="m2-hint rc-nasil-masaustu" style={{ marginTop: 0 }}>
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
                <EsleSatiri key={g.anahtar} g={g} malzemeler={malzemeler} oneri={oneriler.get(g.anahtar)} bilinenFiyatlar={bilinenFiyatlar} onYeniMalzeme={() => setYeniMalzeme(g)} onMalzemeDuzenle={malzemeDuzenle} onFirmaGizle={() => firmaGizle(g)} gidaDisi={gidaDisiFirmalar.has(g.firmaAnahtari)} yeniSecilen={yeniMalzeme && yeniMalzeme.sonuc && yeniMalzeme.anahtar === g.anahtar ? yeniMalzeme.sonuc : null} onYeniTuketildi={() => setYeniMalzeme(null)}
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

      {bolum === 'gizli' && (
        <div className="rc-gizli">
          <p className="m2-hint" style={{ marginTop: 0 }}>Bu firmaların faturaları yüklenmeye devam eder ama eşleme listesinde görünmez. "Göster" ile geri alabilirsiniz.</p>
          {gizliFirmalar === null && <p className="m2-empty">Yükleniyor…</p>}
          {gizliFirmalar && gizliFirmalar.length === 0 && <p className="m2-empty">Gizli firma yok. Eşleme kartlarındaki "firmayı gizle" ile ekleyebilirsiniz.</p>}
          {(gizliFirmalar || []).map((k) => (
            <div key={k.id} className="rc-gizli-satir">
              <div>
                <b>{k.ad || k.vkn}</b>
                <small>{k.vkn ? `VKN/TCKN ${k.vkn} · ` : ''}{k.faturaSayisi} fatura{k.sonFatura ? ` · son ${tarihTR(k.sonFatura)}` : ''}</small>
              </div>
              <button className="m2-btn sec mini" onClick={() => firmaGoster(k)}>Göster</button>
            </div>
          ))}
        </div>
      )}

      {faturalar && bolum === 'sozluk' && (
        <div className="m2-table-wrap">
          <p className="m2-hint" style={{ marginTop: 0 }}>Malzemeyi veya çarpanı değiştirip Kaydet'e basınca o kalemin geçmişteki tüm fiyatları yeniden hesaplanır.</p>
          <table className="m2-table rc-esle-tablo rc-sozluk-tablo">
            <thead>
              <tr><th>Tedarikçi</th><th>Ürün</th><th style={{ minWidth: 220 }}>Malzeme</th><th>Çarpan</th><th /></tr>
            </thead>
            <tbody>
              {sozluk.length === 0 && <tr><td colSpan={5} className="m2-empty">Sözlük boş.</td></tr>}
              {sozluk.map((k) => (
                <SozlukSatiri key={`${k.id}|${k.malzemeId}|${k.carpan}|${k.yoksay}`} k={k} malzemeler={malzemeler} onMalzemeDuzenle={malzemeDuzenle} onSil={() => sozlukSil(k.id)}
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

      {duzenleMalzeme && (
        <MalzemeFormu
          m={duzenleMalzeme}
          bildir={bildir}
          onKapat={() => setDuzenleMalzeme(null)}
          onKaydedildi={async () => {
            setDuzenleMalzeme(null);
            bildir('Malzeme güncellendi');
            await yukle();
            onYenile();
          }}
        />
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

function EsleSatiri({ g, malzemeler, oneri, bilinenFiyatlar, onKaydet, onYeniMalzeme, onMalzemeDuzenle, onFirmaGizle, gidaDisi, yeniSecilen, onYeniTuketildi }) {
  const [malzemeId, setMalzemeId] = useState(oneri ? oneri.id : '');
  const [carpan, setCarpan] = useState(oneri && oneri.carpan ? String(oneri.carpan).replace('.', ',') : '');
  const [oneriAktif, setOneriAktif] = useState(!!oneri);
  const [carpanBilgi, setCarpanBilgi] = useState(oneri && oneri.carpan ? { kaynak: oneri.kaynak, kesin: oneri.kesin, koli: oneri.koli } : null);
  const [detayAcik, setDetayAcik] = useState(false);
  const mobil = useIsMobile();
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
  // Fatura birimi kg/lt ise fiyat zaten o birim başına: koli/tek seçeneği gösterilmez
  const paketSec = malzeme && !olcuBirimiMi(g.birimKodu) ? paketSecenekleri(g.urunAdi, malzeme.birim) : [];
  // Mevcut son fiyattan 3 kat sapma → büyük ihtimalle çarpan yanlış
  const supheliFiyat = fiyat != null && malzeme && malzeme.fiyat > 0 && (fiyat / malzeme.fiyat > 3 || fiyat / malzeme.fiyat < 1 / 3);

  const detayPenceresi = detayAcik && (
    <DetayPenceresi
      g={g}
      malzeme={malzeme}
      carpan={c}
      onKapat={() => setDetayAcik(false)}
      onUygula={(yeni) => {
        setCarpan(String(yeni).replace('.', ','));
        setCarpanBilgi({ kaynak: 'detaylı düzenleme', kesin: true });
        setDetayAcik(false);
      }}
    />
  );
  const esle = async () => {
    if (supheliFiyat && !window.confirm(`Hesaplanan fiyat (${fiyatFmt(fiyat)} ₺/${malzeme.birim}) son fiyattan (${fiyatFmt(malzeme.fiyat)} ₺) çok farklı. Çarpan doğru mu? Yine de eşlensin mi?`)) return;
    setBekliyor(true);
    await onKaydet({ malzemeId, carpan });
    setBekliyor(false);
  };
  const yoksay = async () => {
    setBekliyor(true);
    await onKaydet({ yoksay: true });
    setBekliyor(false);
  };

  // Telefon: sade kart (etiketsiz, tek satırlık bilgiler, fiyat ve butonlar altta)
  if (mobil) {
    const kisaFiyat = (n) => (n == null ? '—' : fmt(n, n >= 10 ? 2 : 4));
    const kaynakKisa = carpanBilgi?.kaynak ? carpanBilgi.kaynak.replace(/^fatura birimi koli\/paket → /, '').replace(/^Koli: /, 'koli: ') : '';
    return (
      <tr className="rc-mkart-tr">
        <td colSpan={7}>
          <div className="rc-mk">
            <div className="rc-mk-ad">{g.urunAdi || '(adsız)'}</div>
            <div className="rc-mk-gri">
              {kisaFirma(g.tedarikci)} · {g.faturaSayisi.size} fatura ·{' '}
              <button type="button" className="rc-mk-link" onClick={() => setDetayAcik(true)}>faturayı gör ›</button>
              {!gidaDisi && (
                <>
                  {' · '}
                  <button type="button" className="rc-mk-link gri" onClick={onFirmaGizle}>gizle</button>
                </>
              )}
            </div>
            <div className="rc-mk-gri">
              {g.birimAdi || g.birimKodu} · <b>{g.ornekFiyat != null ? TL(g.ornekFiyat) : '—'}</b> · {tarihTR(g.ornekTarih)}
              {g.indirim > 0 && <span className="rc-mk-indirim"> · %{fmt(g.indirim, 0)} indirim</span>}
              {g.supheli && <span className="rc-mk-uyari"> · ⚠ şüpheli</span>}
              {gidaDisi && <div className="rc-gidadisi">Bu firma gıda dışı görünüyor · <button type="button" className="rc-gizle-link" onClick={onFirmaGizle}>firmayı gizle</button></div>}
              {g.onceki && <div className="rc-onceki">↺ Önceki: {g.onceki.malzemeAdi} ×{fmt(g.onceki.carpan, 4).replace(/,?0+$/, '')} · birim değişti, çarpanı kontrol edin</div>}
            </div>

            <div className="rc-mk-malzeme">
              <SecimKutusu secenekler={secenekler} deger={malzemeId} onSec={sec} yer="Malzeme seç…" onYeni={onYeniMalzeme} yeniEtiket="+ Yeni malzeme tanımla" onDuzenle={onMalzemeDuzenle} />
              {oneriAktif && malzemeId && <span className="rc-mk-oneri">öneri</span>}
            </div>

            {malzeme && (
              <div className="rc-mk-carpan">
                <input className="m2-input" inputMode="decimal" value={carpan} onChange={(e) => { setCarpan(e.target.value); setCarpanBilgi({ kaynak: 'elle girildi', kesin: true, koli: carpanBilgi?.koli }); }} placeholder="?" />
                <span className="rc-mk-birim">{carpanBilgi?.koli ? 'adet' : malzeme.birim}</span>
                {kaynakKisa && <span className={`rc-mk-kaynak ${carpanBilgi.kesin ? '' : 'tahmin'}`}>{carpanBilgi.kesin ? '✓' : '≈'} {kaynakKisa}</span>}
              </div>
            )}

            {paketSec.length > 0 && g.ornekFiyat > 0 && (
              <div className="rc-mk-sec">
                {paketSec.map((o) => (
                  <button
                    key={o.tur}
                    type="button"
                    className={Math.abs(c - o.carpan) < 1e-9 ? 'on' : ''}
                    onClick={() => {
                      setCarpan(String(o.carpan).replace('.', ','));
                      setCarpanBilgi({ kaynak: o.etiket, kesin: true, koli: o.tur === 'koli' && malzeme.birim === 'adet' });
                    }}
                  >
                    <span className="rc-mk-sec-ust">
                      {o.tur === 'koli' ? 'Koli' : 'Tek'} · {o.etiket.replace(/^(Koli|Tek):\s*/, '').replace(/\s*=.*$/, '').replace(/^Tek ürün$/, '1 adet')}
                    </span>
                    <b>{kisaFiyat(g.ornekFiyat / o.carpan)} ₺/{malzeme.birim}</b>
                  </button>
                ))}
              </div>
            )}

            {supheliFiyat && <div className="rc-mk-uyari">⚠ Son fiyat {kisaFiyat(malzeme.fiyat)} ₺ — çarpanı kontrol edin</div>}

            <div className="rc-mk-son">
              <div className="rc-mk-sonuc">
                {fiyat != null ? (
                  <>
                    <b>{kisaFiyat(fiyat)} ₺/{malzeme.birim}</b>
                    {c !== 1 && <small>{fmt(g.ornekFiyat, 2)} ÷ {fmt(c, 4).replace(/,?0+$/, '')}</small>}
                  </>
                ) : (
                  <small>{malzeme ? 'çarpanı girin' : 'malzeme seçin'}</small>
                )}
              </div>
              <button className="m2-btn sec" disabled={bekliyor} onClick={yoksay}>Yoksay</button>
              <button className="m2-btn" disabled={!malzeme || !(c > 0) || bekliyor} onClick={esle}>Eşle</button>
            </div>
          </div>
          {detayPenceresi}
        </td>
      </tr>
    );
  }

  return (
    <tr>
      <td>
        <b>{g.urunAdi || '(adsız)'}</b> {g.urunKodu && <small className="rc-sonuk">{g.urunKodu}</small>}
        <div className="rc-sonuk">{g.tedarikci} · {g.faturaSayisi.size} fatura{g.supheli ? ' · ⚠ miktar/tutar şüpheli' : ''}</div>
        <div className="rc-gizle-satir">
          {gidaDisi && <span className="rc-gidadisi">Bu firma gıda dışı görünüyor ·</span>}
          <button type="button" className="rc-gizle-link" onClick={onFirmaGizle}>firmayı gizle</button>
        </div>
        {g.onceki && <div className="rc-onceki">↺ Önceki eşleme: {g.onceki.malzemeAdi} ×{fmt(g.onceki.carpan, 4).replace(/,?0+$/, '')} — malzemenin birimi değişti, çarpanı kontrol edin</div>}
        <button type="button" className="rc-detay-link" onClick={() => setDetayAcik(true)}>Detaylı düzenle · faturayı gör</button>
        {detayAcik && (
          <DetayPenceresi
            g={g}
            malzeme={malzeme}
            carpan={c}
            onKapat={() => setDetayAcik(false)}
            onUygula={(yeni) => {
              setCarpan(String(yeni).replace('.', ','));
              setCarpanBilgi({ kaynak: 'detaylı düzenleme', kesin: true });
              setDetayAcik(false);
            }}
          />
        )}
      </td>
      <td>{g.birimAdi || g.birimKodu}</td>
      <td className="sayi">
        {g.ornekFiyat != null ? `${TL(g.ornekFiyat)}` : '—'}
        {g.indirim > 0 && g.listeFiyat > 0 && <div className="rc-indirim">liste {fiyatFmt(g.listeFiyat)} ₺ · %{fmt(g.indirim, 1)} indirim</div>}
        <div className="rc-sonuk">{tarihTR(g.ornekTarih)}</div>
      </td>
      <td className="rc-hucre-sec">
        <SecimKutusu secenekler={secenekler} deger={malzemeId} onSec={sec} yer="Malzeme seç…" onYeni={onYeniMalzeme} yeniEtiket="+ Yeni malzeme tanımla" onDuzenle={onMalzemeDuzenle} />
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
        {paketSec.length > 0 && g.ornekFiyat > 0 && (
          <div className="rc-secenekler">
            {paketSec.map((o) => (
              <button
                key={o.tur}
                type="button"
                className={`rc-secenek ${Math.abs(c - o.carpan) < 1e-9 ? 'on' : ''}`}
                onClick={() => {
                  setCarpan(String(o.carpan).replace('.', ','));
                  setCarpanBilgi({ kaynak: o.tur === 'koli' ? 'koli seçildi' : 'tek ürün seçildi', kesin: true, koli: o.tur === 'koli' && malzeme.birim === 'adet' });
                }}
              >
                {o.etiket} → <b>{fiyatFmt(g.ornekFiyat / o.carpan)} ₺/{malzeme.birim}</b>
              </button>
            ))}
          </div>
        )}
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

function SozlukSatiri({ k, malzemeler, onKaydet, onSil, onMalzemeDuzenle }) {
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
      <td>{k.urunAdi} {k.urunKodu && <small className="rc-sonuk">({k.urunKodu})</small>}{k.yenidenEsle && <div className="rc-onceki">↺ yeniden eşlenecek (malzemenin birimi değişti)</div>}</td>
      <td className="rc-hucre-sec">
        {yoksay ? <span className="rc-sonuk">yoksayılıyor</span> : <SecimKutusu secenekler={secenekler} deger={malzemeId} onSec={setMalzemeId} yer="Malzeme seç…" onDuzenle={onMalzemeDuzenle} />}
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

// ---------- Detaylı düzenle penceresi ----------
// Üstte faturadaki kalem satırı ve fatura özeti (genel iskonto dahil), altta paket hesabı (koli/paket/adet/boy).
// Paket bilgisi kaydedilmez; "Uygula" yalnızca çarpanı satıra yazar.
const BOY_BIRIMLERI = { gr: { boyut: 'kg', kat: 0.001 }, kg: { boyut: 'kg', kat: 1 }, ml: { boyut: 'lt', kat: 0.001 }, lt: { boyut: 'lt', kat: 1 } };

export function DetayPenceresi({ g, malzeme, carpan, onKapat, onUygula }) {
  const [idx, setIdx] = useState(0);
  const [asliAcik, setAsliAcik] = useState(false);
  const ornek = g.ornekler[idx] || g.ornekler[0];
  const f = ornek?.fatura;
  const s = ornek?.satir;
  const fd = s?.fatura;
  const d = f?.detay;

  // Paket hesabı: ürün adından ön doldurma
  const ilk = useMemo(() => {
    const p = paketCoz(g.urunAdi);
    let boyDeger = '';
    let boyBirim = malzeme?.birim === 'lt' ? 'ml' : 'gr';
    if (p && p.boy) {
      if (p.boy.deger < 1) {
        boyDeger = fmt(p.boy.deger * 1000, 0);
        boyBirim = p.boy.birim === 'kg' ? 'gr' : 'ml';
      } else {
        boyDeger = String(p.boy.deger).replace('.', ',');
        boyBirim = p.boy.birim;
      }
    }
    // Fatura birimi kg/lt: 1 fatura birimi = 1 kg (veya 1 lt)
    if (olcuBirimiMi(g.birimKodu)) {
      const lt = ['LTR', 'MLT'].includes(String(g.birimKodu).toUpperCase());
      return { mod: 'tek', paketAdet: '1', boyDeger: '1', boyBirim: lt ? 'lt' : 'kg' };
    }
    const sec = malzeme ? paketSecenekleri(g.urunAdi, malzeme.birim) : [];
    const tekSecili = sec.length > 1 && Math.abs(carpan - sec[1].carpan) < 1e-9;
    return { mod: p && p.adet > 1 && !tekSecili && !olcuBirimiMi(g.birimKodu) ? 'koli' : 'tek', paketAdet: p && p.adet > 1 ? String(p.adet) : '1', boyDeger, boyBirim };
  }, [g.urunAdi, malzeme, carpan]);
  const [mod, setMod] = useState(ilk.mod);
  const [koliPaket, setKoliPaket] = useState('1');
  const [paketAdet, setPaketAdet] = useState(ilk.paketAdet);
  const [boyDeger, setBoyDeger] = useState(ilk.boyDeger);
  const [boyBirim, setBoyBirim] = useState(ilk.boyBirim);

  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onKapat();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onKapat]);

  // Hesap
  const mb = malzeme?.birim;
  const adetSayisi = mod === 'koli' ? (sayi(koliPaket) || 1) * (sayi(paketAdet) || 0) : 1;
  let sonuc = null;
  let hata = '';
  let aciklama = '';
  if (!malzeme) hata = 'Hesap için önce satırda malzeme seçin.';
  else if (mb === 'adet') {
    sonuc = adetSayisi;
    aciklama = mod === 'koli' ? `${sayi(koliPaket) > 1 ? `${fmt(sayi(koliPaket), 0)} paket × ` : ''}${fmt(sayi(paketAdet) || 0, 0)} adet` : '1 adet';
  } else {
    const bb = BOY_BIRIMLERI[boyBirim];
    const bd = sayi(boyDeger);
    if (!(bd > 0)) hata = 'Bir adedin ağırlığını/hacmini girin.';
    else if (!bb || bb.boyut !== mb) hata = `Malzeme ${mb} biriminde; boyu ${mb === 'kg' ? 'gr veya kg' : 'ml veya lt'} olarak girin.`;
    else {
      sonuc = Math.round(adetSayisi * bd * bb.kat * 10000) / 10000;
      aciklama = mod === 'koli' ? `${sayi(koliPaket) > 1 ? `${fmt(sayi(koliPaket), 0)} paket × ` : ''}${fmt(sayi(paketAdet) || 0, 0)} adet × ${boyDeger} ${boyBirim}` : `${boyDeger} ${boyBirim}`;
    }
  }
  if (sonuc != null && !(sonuc > 0)) {
    hata = 'Adet sıfırdan büyük olmalı.';
    sonuc = null;
  }
  const birimFiyat = s?.birimFiyatKdvDahil;

  return (
    <div className="rc-pop-perde" onClick={onKapat}>
      <div className="rc-pop" onClick={(e) => e.stopPropagation()}>
        <header className="rc-pop-bas">
          <div>
            <h3>{g.urunAdi}</h3>
            <small>{g.tedarikci}</small>
          </div>
          <button type="button" className="rc-pop-kapat" onClick={onKapat} aria-label="Kapat">✕</button>
        </header>

        {f && (
          <section className="rc-pop-bolum">
            <div className="rc-pop-fatura-bas">
              <span><b>Fatura {f.faturaNo}</b> · {tarihTR(f.tarih)}</span>
              <button type="button" className="rc-fa-ac" onClick={() => setAsliAcik(true)}>📄 Faturanın aslını aç</button>
              {g.ornekler.length > 1 && (
                <span className="rc-pop-gezin">
                  <button type="button" disabled={idx >= g.ornekler.length - 1} onClick={() => setIdx(idx + 1)}>‹ önceki</button>
                  {idx + 1} / {g.ornekler.length}
                  <button type="button" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>sonraki ›</button>
                </span>
              )}
            </div>
            <div className="rc-pop-tablo-kap">
              <table className="rc-pop-tablo">
                <thead>
                  <tr>
                    <th>Sıra</th>
                    <th>Kod</th>
                    <th>Ürün</th>
                    <th className="sayi">Miktar</th>
                    <th className="sayi">Birim fiyat</th>
                    <th className="sayi">İskonto</th>
                    <th className="sayi">Net tutar</th>
                    <th className="sayi">KDV</th>
                    <th className="sayi">Satır toplamı</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{s.siraNo}</td>
                    <td>{s.urunKodu || '—'}</td>
                    <td>{s.urunAdi}</td>
                    <td className="sayi">{fmt(s.miktar, s.miktar % 1 ? 3 : 0)} {s.birimAdi || s.birimKodu}</td>
                    <td className="sayi">{fd?.birimFiyat != null ? TL(fd.birimFiyat) : '—'}</td>
                    <td className="sayi">{fd?.iskontoTutari > 0 ? <>%{fmt(fd.iskontoOrani, 2)}<small>{TL(fd.iskontoTutari)}</small></> : '—'}</td>
                    <td className="sayi">{fd?.netTutar != null ? TL(fd.netTutar) : '—'}</td>
                    <td className="sayi">%{fmt(s.kdvOrani || 0, 0)}{fd?.kdvTutari != null && <small>{TL(fd.kdvTutari)}</small>}</td>
                    <td className="sayi"><b>{TL(s.satirTutariKdvDahil)}</b></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <FaturadakiSatir xmlId={f.id} siraNo={s.siraNo} />
            {asliAcik && <FaturaAsliPenceresi xmlId={f.id} siraNo={s.siraNo} onKapat={() => setAsliAcik(false)} />}
            {(!fd || fd.birimFiyat == null) && <p className="rc-pop-not">Bu faturanın kalem ayrıntıları eski yüklemeden. Zip'i bir kez daha yüklerseniz birim fiyat, iskonto ve KDV de görünür.</p>}
            {s.indirimOrani > 0 && s.listeFiyatKdvDahil > 0 && (
              <p className="rc-pop-not yesil">Liste fiyatına göre toplam indirim: %{fmt(s.indirimOrani, 1)} (liste {TL(s.listeFiyatKdvDahil)} → ödenen {TL(s.birimFiyatKdvDahil)}, KDV dahil, fatura birimi başına)</p>
            )}
            <div className="rc-pop-ozet">
              {d?.malHizmetToplam != null && <div><span>Mal / hizmet toplamı</span><b>{TL(d.malHizmetToplam)}</b></div>}
              {d?.toplamIskonto > 0 && <div><span>Toplam iskonto</span><b>{TL(d.toplamIskonto)}</b></div>}
              {(d?.genelIskontolar || []).map((x, i) => (
                <div key={i} className="vurgu">
                  <span>{x.ekUcret ? 'Fatura altı ek ücret' : 'Fatura altı genel iskonto'}{x.neden ? ` (${x.neden})` : ''}{x.oran ? ` %${fmt(x.oran, 2)}` : ''}</span>
                  <b>{x.ekUcret ? '+' : '−'}{TL(x.tutar)}</b>
                </div>
              ))}
              {d && !(d.genelIskontolar || []).length && <div className="soluk"><span>Fatura altı genel iskonto</span><b>yok</b></div>}
              {d?.vergiHaric != null && <div><span>Vergiler hariç toplam</span><b>{TL(d.vergiHaric)}</b></div>}
              {f.kdvTutari != null && <div><span>KDV</span><b>{TL(f.kdvTutari)}</b></div>}
              {f.toplam != null && <div><span>Vergiler dahil toplam</span><b>{TL(f.toplam)}</b></div>}
              {f.odenecek != null && <div className="kalin"><span>Ödenecek tutar</span><b>{TL(f.odenecek)}</b></div>}
              {fd?.denklendi ? (
                <div className="vurgu"><span>Bu kaleme düşen fatura toplamı farkı</span><b>{fd.denklendi > 0 ? '+' : ''}{TL(fd.denklendi)}</b></div>
              ) : null}
            </div>
          </section>
        )}

        <section className="rc-pop-bolum">
          <h4>Paket hesabı{malzeme ? ` → ${malzeme.ad} (${malzeme.birim})` : ''}</h4>
          {olcuBirimiMi(g.birimKodu) && <p className="rc-pop-not yesil">Faturanın birimi {String(g.birimKodu).toUpperCase().startsWith('L') || String(g.birimKodu).toUpperCase() === 'MLT' ? 'litre' : 'kilogram'}: fiyat zaten bu birim başına, çarpan 1. Paket bilgisi hesaba girmez.</p>}
          <div className="rc-pop-mod">
            <span>Faturadaki fiyat neyin fiyatı?</span>
            <button type="button" className={mod === 'koli' ? 'on' : ''} onClick={() => setMod('koli')}>Koli / paket</button>
            <button type="button" className={mod === 'tek' ? 'on' : ''} onClick={() => setMod('tek')}>Tek ürün</button>
          </div>
          <div className="rc-pop-alanlar">
            {mod === 'koli' && (
              <>
                <label>
                  Kolide kaç paket
                  <input className="m2-input" inputMode="numeric" value={koliPaket} onChange={(e) => setKoliPaket(e.target.value)} />
                  <small>koli içinde ayrıca paket yoksa 1</small>
                </label>
                <label>
                  Pakette kaç adet
                  <input className="m2-input" inputMode="numeric" value={paketAdet} onChange={(e) => setPaketAdet(e.target.value)} />
                </label>
              </>
            )}
            {mb !== 'adet' && (
              <label>
                Bir adet ne kadar
                <span className="rc-pop-boy">
                  <input className="m2-input" inputMode="decimal" value={boyDeger} onChange={(e) => setBoyDeger(e.target.value)} placeholder="ör. 250" />
                  <select className="m2-input" value={boyBirim} onChange={(e) => setBoyBirim(e.target.value)}>
                    {Object.keys(BOY_BIRIMLERI).map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </span>
              </label>
            )}
          </div>
          <div className={`rc-pop-sonuc ${hata ? 'hata' : ''}`}>
            {hata ? (
              hata
            ) : (
              <>
                1 {s?.birimAdi || g.birimAdi || 'fatura birimi'} = {aciklama} = <b>{fmt(sonuc, 4).replace(/,?0+$/, '')} {mb}</b>
                {birimFiyat > 0 && (
                  <div>
                    {TL(birimFiyat)} ÷ {fmt(sonuc, 4).replace(/,?0+$/, '')} = <b>{fiyatFmt(birimFiyat / sonuc)} ₺/{mb}</b>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="rc-pop-butonlar">
            <button type="button" className="m2-btn sec" onClick={onKapat}>Vazgeç</button>
            <button type="button" className="m2-btn" disabled={!(sonuc > 0)} onClick={() => onUygula(sonuc)}>Uygula (çarpan {sonuc > 0 ? fmt(sonuc, 4).replace(/,?0+$/, '') : '—'})</button>
          </div>
        </section>
      </div>
    </div>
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
