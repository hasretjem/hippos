import { useEffect, useRef, useState } from 'react';
import BaglantiSeridi from './components/BaglantiSeridi';
import SurumSeridi from './components/SurumSeridi';
import FisUyari from './web/FisUyari';
import DirectSale from './pages/DirectSale/DirectSale';
import Tables from './pages/Tables/Tables';
import Settings from './pages/Settings/Settings';
import Products from './pages/Products/Products';
import Cariler from './pages/Cariler/Cariler';
import GunSonu from './pages/GunSonu/GunSonu';
import Paketci from './pages/Paketci/Paketci';
import MutfakPaneli from './pages/MutfakPaneli/MutfakPaneli';
import Muhasebe2 from './pages/Muhasebe2/Muhasebe2';
import Muhasebe3 from './pages/Muhasebe3/Muhasebe3';
import PersonelKlasoru from './pages/PersonelKlasoru/PersonelKlasoru';
import StokSiparis from './pages/StokSiparis/StokSiparis';
import Veri from './pages/Veri/Veri';
import Receteler from './pages/Receteler/Receteler';
import FaturaGirisi from './pages/FaturaGirisi/FaturaGirisi';
import OnlineSiparis from './pages/OnlineSiparis/OnlineSiparis';
import KasaRapor from './pages/KasaRapor/KasaRapor';
import BottomNav from './components/BottomNav/BottomNav';
import MobilTabloYoneticisi from './components/MobilTablo/MobilTabloYoneticisi';
import useIsMobile from './hooks/useIsMobile';
import useHipposData, { QUICK_SALE } from './hooks/useHipposData';
import usePlatformOtoFatura from './hooks/usePlatformOtoFatura';
import useStokTakip from './hooks/useStokTakip';
import { useGeriTusu } from './hooks/useGeriTusu';
import { supabase } from './services/supabase';
import useWebSiparis from './web/useWebSiparis';
import WebMenu from './web/WebMenu';
import TopluFiyat from './pages/TopluFiyat/TopluFiyat';
import Kullanicilar from './pages/Kullanicilar/Kullanicilar';
import { sayfaAcikMi } from './services/yetki';
import useTezgah from './tezgah/useTezgah';
import Tezgah from './pages/Tezgah/Tezgah';
import TezgahHaberleri from './pages/TezgahHaberleri/TezgahHaberleri';

export default function App({ kullanici = null }) {
  // Paketçi kendi telefonundan /paketci adresine girer — ana panelden tamamen ayrı,
  // bağımsız bir mobil sayfa. Aynı Supabase verisini kullanır ama farklı arayüz.
  const isPaketciRoute = typeof window !== 'undefined' && window.location.pathname.startsWith('/paketci');
  // Mutfak personeli de kendi telefonundan /mutfak adresine girer — aynı mantık.
  const isMutfakRoute = typeof window !== 'undefined' && window.location.pathname.startsWith('/mutfak');

  // Realtime kotasını gereksiz yere doldurmamak için: paketçinin telefonu ya da mutfak
  // tableti, ana paneldeki HER tabloyu (cari hareketleri, satış geçmişi, ürün düzenleme
  // geçmişi vs.) dinlemeye hiç ihtiyaç duymuyor — sadece kendi ekranına lazım olanı dinlesin.
  // Tezgahtarın tableti: /tezgah
  const isTezgahRoute = typeof window !== 'undefined' && window.location.pathname.startsWith('/tezgah');
  const dataScope = isPaketciRoute ? 'paketci' : isMutfakRoute ? 'mutfak' : isTezgahRoute ? 'tezgah' : 'full';
  const baseData = useHipposData(dataScope);
  // Stok Sipariş modülü — ayrı, izole hook (kendi broadcast kanalı), her scope'ta aktif:
  // ana panel takip listelerini yönetir, mutfak/paketçi kendi sekmelerine sayım gönderir.
  const stok = useStokTakip(true);
  // Web sitesinden gelen siparişler (sadece ana panelde: kasa PC'leri ve yönetici telefonu)
  const web = useWebSiparis({
    etkin: dataScope === 'full' || dataScope === 'tezgah',
    sadeceStok: dataScope === 'tezgah',
    products: baseData.products,
    packages: baseData.packages,
    openPackage: baseData.openPackage,
    setOrderItemsRemote: baseData.setOrderItemsRemote,
  });
  // Tezgahtan gelen siparişler, masa haberleri, lazım listesi
  const tezgah = useTezgah();
  // Platform dönem faturaları ve Muhasebe2 aktarımı — yalnız ana panelde (kasa PC'leri, yönetici telefonu)
  usePlatformOtoFatura(dataScope === 'full', baseData.cariler, baseData.cariFaturalar);
  const data = { ...baseData, stok, web, tezgah };
  const [activePage, setActivePage] = useState('tables');
  // Telefon görünümü: tabloları ekrana sığdıran yardımcı (masaüstünde hiç bağlanmaz)
  const mobil = useIsMobile();
  const [selectedTable, setSelectedTable] = useState(QUICK_SALE);

  // Geri tuşu: gezilen sayfaların sırası (en son açılan en sonda)
  const sayfaGecmisi = useRef([]);
  const aktifSayfaRef = useRef(activePage);
  aktifSayfaRef.current = activePage;
  useGeriTusu(() => {
    if (isPaketciRoute || isMutfakRoute || isTezgahRoute) return false;
    const gecmis = sayfaGecmisi.current;
    if (gecmis.length) {
      setActivePage(gecmis.pop());
      return true;
    }
    if (aktifSayfaRef.current !== 'tables') {
      setActivePage('tables');
      return true;
    }
    return false;
  });

  useEffect(() => {
    async function testConnection() {
      // Supabase 'tables' tablosu test çağrısı
      const { data, error } = await supabase.from('tables').select('*');

      if (error) {
        console.error('❌ Supabase Bağlantı Hatası:', error.message);
      } else {
        console.log('✅ Supabase Bağlantısı Başarılı! Masalar:', data);
      }
    }

    testConnection();
  }, []);

  if (isPaketciRoute) {
    return <><SurumSeridi /><Paketci data={data} /></>;
  }
  if (isMutfakRoute) {
    return <><SurumSeridi /><MutfakPaneli data={data} /></>;
  }
  if (isTezgahRoute) {
    return <><SurumSeridi /><Tezgah data={data} kullanici={kullanici} /></>;
  }

  function handleNavigate(page, opts) {
    // Yetkisi olmayan sayfaya hiçbir yoldan geçilmez (menüde de görünmez)
    if (!sayfaAcikMi(kullanici, page)) return;
    if (page === 'tables' || page === 'pos' || page === 'settings' || page === 'products' || page === 'cariler' || page === 'endofday' || page === 'muhasebe2' || page === 'muhasebe3' || page === 'personelklasoru' || page === 'stoksiparis' || page === 'veri' || page === 'receteler' || page === 'faturagirisi' || page === 'onlinesiparis' || page === 'reports' || page === 'webmenu' || page === 'toplufiyat' || page === 'kullanicilar' || page === 'tezgahhaberleri') {
      // Sadece alt menüden "Hızlı Satış"a bilerek tıklanınca seçili masa sıfırlanır.
      // Masalar sayfasından bir masaya girerken (opts.resetTable verilmez) buna dokunulmaz.
      if (page === 'pos' && opts?.resetTable) setSelectedTable(QUICK_SALE);
      if (page !== aktifSayfaRef.current) {
        const gecmis = sayfaGecmisi.current;
        const i = gecmis.indexOf(page);
        // Daha önce geçilen bir sayfaya dönülüyorsa geçmişi oraya kadar kısalt (döngü oluşmasın)
        if (i >= 0) gecmis.length = i;
        else gecmis.push(aktifSayfaRef.current);
        if (gecmis.length > 30) gecmis.shift();
      }
      setActivePage(page);
    } else {
      // Kasa & Rapor sayfası henüz hazır değil
      alert('Bu sayfa henüz hazırlanıyor.');
    }
  }

  return (
    <>
      <BaglantiSeridi />
      <SurumSeridi />
      <FisUyari />
      {mobil && <MobilTabloYoneticisi />}
      {activePage === 'pos' && (
        <DirectSale
          data={data}
          selectedTable={selectedTable}
          setSelectedTable={setSelectedTable}
          onNavigate={handleNavigate}
        />
      )}
      {activePage === 'tables' && (
        <Tables data={data} setSelectedTable={setSelectedTable} onNavigate={handleNavigate} kullanici={kullanici} />
      )}
      {activePage === 'settings' && (
        <Settings data={data} onNavigate={handleNavigate} kullanici={kullanici} />
      )}
      {activePage === 'products' && (
        <Products data={data} onNavigate={handleNavigate} />
      )}
      {activePage === 'cariler' && (
        <Cariler data={data} onNavigate={handleNavigate} />
      )}
      {activePage === 'endofday' && (
        <GunSonu data={data} onNavigate={handleNavigate} />
      )}
      {activePage === 'reports' && (
        <KasaRapor onNavigate={handleNavigate} />
      )}
      {activePage === 'muhasebe2' && (
        <Muhasebe2 onNavigate={handleNavigate} />
      )}
      {activePage === 'muhasebe3' && (
        <Muhasebe3 onNavigate={handleNavigate} />
      )}
      {activePage === 'personelklasoru' && (
        <PersonelKlasoru onNavigate={handleNavigate} />
      )}
      {activePage === 'stoksiparis' && (
        <StokSiparis data={data} onNavigate={handleNavigate} />
      )}
      {activePage === 'veri' && (
        <Veri onNavigate={handleNavigate} />
      )}
      {activePage === 'receteler' && (
        <Receteler onNavigate={handleNavigate} />
      )}
      {activePage === 'faturagirisi' && (
        <FaturaGirisi onNavigate={handleNavigate} />
      )}
      {activePage === 'webmenu' && (
        <WebMenu data={data} onNavigate={handleNavigate} />
      )}
      {activePage === 'toplufiyat' && (
        <TopluFiyat data={data} onNavigate={handleNavigate} />
      )}
      {activePage === 'kullanicilar' && (
        <Kullanicilar onNavigate={handleNavigate} kullanici={kullanici} />
      )}
      {activePage === 'tezgahhaberleri' && (
        <TezgahHaberleri data={data} onNavigate={handleNavigate} />
      )}
      {activePage === 'onlinesiparis' && (
        <OnlineSiparis data={data} onNavigate={handleNavigate} />
      )}
      {activePage !== 'products' && activePage !== 'pos' && activePage !== 'endofday' && activePage !== 'muhasebe2' && activePage !== 'muhasebe3' && activePage !== 'personelklasoru' && activePage !== 'stoksiparis' && activePage !== 'veri' && activePage !== 'receteler' && activePage !== 'faturagirisi' && activePage !== 'onlinesiparis' && activePage !== 'webmenu' && activePage !== 'toplufiyat' && activePage !== 'kullanicilar' && activePage !== 'tezgahhaberleri' && <BottomNav kullanici={kullanici} activePage={activePage} onNavigate={handleNavigate} paketciBekleyenSayisi={(data.cariTeslimatBildirimleri || []).filter((b) => b.durum === 'bekliyor').length} stokOkunmadi={stok.toplamOkunmadi} />}
    </>
  );
}