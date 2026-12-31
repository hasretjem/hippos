// Masalar'daki genel bildirim alanı: platformlardan (Yemeksepeti, Trendyol Go, Migros Yemek…) ödeme günü gelmiş
// dönem faturaları ve platforma borç (Cariler'deki bakiyeden, tek kart: "Ödeme Yap"). "Geldi" faturayı havaleyle tahsil eder; "Gelmedi" dersen bildirim
// çözülene kadar durur. Hiç bildirim yoksa hiçbir şey çizmez.
import { useMemo, useState } from 'react';
import { Banknote, Clock } from 'lucide-react';
import { TL } from '../../hooks/useHipposData';
import { usePlatformCariler } from '../../hooks/usePlatformLogolari';
import OdemeYapModal from '../OdemeYap/OdemeYapModal';
import { bugunStr, donemTipi, odenecekBorc, tahminiOdeme } from '../../pages/Cariler/platformOdeme';
import { m2Cagri } from '../../services/muhasebe2Koprusu';
import './PlatformOdemeSerit.css';

const BANKA_ANAHTAR = 'platform-odeme-banka';
const kisaTarih = (s) => {
  if (!s) return '';
  const d = new Date(`${s}T12:00:00`);
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
};
const gunAdi = (s) => new Date(`${s}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'long' });
const donemYazi = (f) => (f.donemBaslangic && f.donemBitis ? `${kisaTarih(f.donemBaslangic)} – ${kisaTarih(f.donemBitis)}` : f.tarih);

export default function PlatformOdemeSerit({ data }) {
  const platformCariler = usePlatformCariler();
  const [geldi, setGeldi] = useState(null); // { f, pl, bankalar, banka, yukleniyor, hata, busy }
  const [odemeYap, setOdemeYap] = useState(null); // { cari, onerilen }
  const bugun = bugunStr();

  const bildirimler = useMemo(() => {
    const l = [];
    (data.cariFaturalar || []).forEach((f) => {
      const pl = platformCariler[f.cariId];
      if (!pl) return;
      if (f.tutar < 0) return; // borç aşağıda cari bakiyesinden tek kart olarak
      const kalan = Math.round((f.tutar - (f.tahsilatTutar || 0)) * 100) / 100;
      if (kalan <= 0.005 || !f.donemBitis) return;
      const t = tahminiOdeme(f.donemBitis, donemTipi(pl));
      if (!t || t > bugun) return;
      l.push({ f, pl, tur: 'odeme', kalan, beklenen: t, sira: t });
    });
    (data.cariler || []).forEach((cari) => {
      const pl = platformCariler[cari.id];
      if (!pl) return;
      const borc = odenecekBorc(data.getCariBakiye(cari.id), (data.cariHareketler || []).filter((h) => h.cariId === cari.id));
      if (borc > 0) l.push({ f: { id: `borc-${cari.id}` }, pl, tur: 'borc', cari, borc, sira: '' });
    });
    return l.sort((a, b) => (a.sira < b.sira ? -1 : a.sira > b.sira ? 1 : 0));
  }, [data.cariFaturalar, data.cariHareketler, data.cariOdemeler, data.cariler, platformCariler, bugun]);

  if (bildirimler.length === 0) return null;

  async function geldiAc(f, pl) {
    const kayitli = (() => { try { return localStorage.getItem(BANKA_ANAHTAR) || ''; } catch { return ''; } })();
    setGeldi({ f, pl, bankalar: [], banka: kayitli, yukleniyor: true, hata: '', busy: false });
    try {
      const j = await m2Cagri('musteriYontemler', { method: 'GET' });
      const bankalar = j.bankalar || [];
      setGeldi((g) => g && ({ ...g, bankalar, banka: bankalar.includes(g.banka) ? g.banka : (bankalar[0] || ''), yukleniyor: false }));
    } catch (e) {
      setGeldi((g) => g && ({ ...g, yukleniyor: false, hata: `Banka listesi alınamadı: ${e.message}` }));
    }
  }

  async function geldiOnay() {
    const g = geldi;
    if (!g || g.busy || !g.banka) return;
    setGeldi({ ...g, busy: true, hata: '' });
    const sonuc = await data.futuraTamOde(g.f.id, 'HAVALE', { yontemTuru: 'Banka Havalesi', hesapAdi: g.banka });
    if (sonuc && sonuc.ok === false) { setGeldi({ ...g, busy: false, hata: sonuc.mesaj || 'Kaydedilemedi' }); return; }
    try { localStorage.setItem(BANKA_ANAHTAR, g.banka); } catch { /* yoksay */ }
    setGeldi(null);
  }

  return (
    <section className="po-serit">
      <div className="po-baslik"><Banknote size={18} /> Platform ödemeleri <span className="po-sayi">{bildirimler.length}</span></div>
      <div className="po-liste">
        {bildirimler.map(({ f, pl, tur, kalan, beklenen, cari, borc }) => (
          <div key={f.id} className={`po-kart ${tur}`} title={tur === 'odeme' ? `${pl.ad} ${donemYazi(f)} · ${kisaTarih(beklenen)} ${gunAdi(beklenen)} yatmış olmalıydı` : undefined} style={{ '--pl-bg': pl.renk || '#444', '--pl-fg': pl.yazi || '#fff' }}>
            <div className="po-kart-ust">
              <span className="po-platform">{pl.logo && <img src={pl.logo} alt="" />}{pl.ad}</span>
              <span className="po-donem">{tur === 'borc' ? "Borcumuz" : donemYazi(f)}</span>
            </div>
            {tur === 'odeme' ? (
              <>
                <div className="po-tutar">{TL(kalan)}</div>
                <div className="po-not">
                  {beklenen < bugun ? `${kisaTarih(beklenen)} yatmalıydı` : 'Bugün yatacak'}
                  {f.kontrol?.gelmedi && <span className="po-gelmedi" title={`${kisaTarih(f.kontrol.gelmedi)} bakıldı, gelmemişti`}><Clock size={11} /> {kisaTarih(f.kontrol.gelmedi)} gelmedi</span>}
                </div>
                <div className="po-dugmeler">
                  <button type="button" className="po-geldi" onClick={() => geldiAc(f, pl)}>Geldi</button>
                  <button type="button" className="po-gelmedi-btn" onClick={() => data.faturaKontrolYaz(f.id, { ...(f.kontrol || {}), gelmedi: bugun })}>Gelmedi</button>
                </div>
              </>
            ) : (
              <>
                <div className="po-tutar borc">{TL(borc)}</div>
                <div className="po-dugmeler">
                  <button type="button" className="po-yap" title="Yemek kartı komisyonu borcu. Dün ve bugünün siparişleri henüz faturalanmadığı için dahil değil." onClick={() => setOdemeYap({ cari, onerilen: borc })}>Ödeme Yap</button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {odemeYap && <OdemeYapModal data={data} cari={odemeYap.cari} onerilen={odemeYap.onerilen} onKapat={() => setOdemeYap(null)} />}

      {geldi && (
        <div className="po-modal-arka" onClick={() => !geldi.busy && setGeldi(null)}>
          <div className="po-modal" onClick={(e) => e.stopPropagation()}>
            <h3>{geldi.pl.ad} ödemesi geldi mi?</h3>
            <p><b>{donemYazi(geldi.f)}</b> dönemi · <b>{TL(geldi.f.tutar - (geldi.f.tahsilatTutar || 0))}</b></p>
            <p className="po-modal-not">Tutar farklı yattıysa Cariler › {geldi.pl.ad} › Faturalar'dan "Tutarı Düzelt" ya da "Kısmi Ödeme Al" ile işle.</p>
            {geldi.yukleniyor && <p className="po-modal-not">Hesaplar yükleniyor…</p>}
            {geldi.bankalar.length > 0 && (
              <label className="po-banka">
                Yattığı hesap
                <select value={geldi.banka} onChange={(e) => setGeldi({ ...geldi, banka: e.target.value })}>
                  {geldi.bankalar.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </label>
            )}
            {geldi.hata && <p className="po-hata">{geldi.hata}</p>}
            <div className="po-modal-dugmeler">
              <button type="button" className="po-vazgec" disabled={geldi.busy} onClick={() => setGeldi(null)}>Vazgeç</button>
              <button type="button" className="po-geldi" disabled={geldi.busy || !geldi.banka} onClick={geldiOnay}>{geldi.busy ? 'Kaydediliyor…' : 'Evet, geldi'}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
