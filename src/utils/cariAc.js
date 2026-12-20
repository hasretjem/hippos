// Başka bir sayfadan (ör. satış ekranındaki web müşteri kutusu) Cariler sayfasını belirli bir cari seçili açmak için
let bekleyen = null;
export const cariAcIste = (cari) => { bekleyen = cari ? { id: cari.id, tip: cari.tip } : null; };
export const cariAcAl = () => { const x = bekleyen; bekleyen = null; return x; };
