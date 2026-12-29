// Sandviç malzemelerinin fişte yazan miktarı ("Kaşar ×4").
// Sayılar Online Sipariş'teki kayıtlardan gelir: hazır sandviçte reçetesi, Kendi Sandviçin'de ve ekstralarda "Ekstralar" listesi.
// Orada bir sayı değişince fiş de değişir. Listede olmayan malzemede kasadaki addaki sayı ("Helva 2 Dlm"), o da yoksa hiçbir şey yazmaz.
// Birim yazılmaz (dilim, tutam, ölçek); jambonlarda sayı yarım dilimdir (dana jambon ×3 = 1,5 dilim).
// [ad kalıbı] — sıra önemli (eski kaşar kaşardan, sosis/patates sosisten önce).
const TURLER = [
  ['eskiKasar', /eski ka[şs]ar/], ['kasar', /ka[şs]ar/], ['cedar', /çedar/],
  ['beyazPeynir', /ezine|beyaz pey/], ['kremPeynir', /krem peynir/],
  ['sosisPatates', /sosis.*pat/], ['sosis', /sosis/], ['patates', /patates/],
  ['danaJambon', /dana jam/], ['tavukJambon', /tavuk jam/], ['salam', /salam/], ['kavurma', /kavurma/],
  ['yumurta', /yumurta/], ['zeytinEzmesi', /zeytin ezme/], ['ezme', /(acılı|kahvaltılık) ezme/], ['amerikan', /amerikan/],
  ['cekSiyah', /çekirdekli siyah/], ['cekYesil', /çekirdekli yeşil/],
  ['kesikSiyah', /kesik siyah/], ['kesikYesil', /kesik yeşil/], ['kesik', /kesik zeytin/],
  ['tursu', /turşu/], ['salatalik', /salatalık/], ['domates', /domates/],
  ['biber', /biber/], ['kivircik', /kıvırcık/], ['roka', /roka/], ['maydanoz', /maydanoz/],
  ['havuc', /havuç/], ['lahana', /lahana/],
];
export const turBul = (ad) => {
  const s = String(ad || '').normalize('NFC').replace(/\u0307/g, '').toLocaleLowerCase('tr-TR');
  return /ekmek/.test(s) ? null : TURLER.find(([, re]) => re.test(s)) || null;
};

// Kasadaki addaki sayı: "B. Helva 2 Dlm" → 2
function addan(ad) {
  const m = String(ad || '').match(/(\d+(?:[.,]\d+)?)\s*(dlm|adt|ad|kşk)\b/i);
  return m ? Number(m[1].replace(',', '.')) : null;
}

export function porsiyonBulucu(ol) {
  const ekstra = new Map();
  (ol?.ekstralar || []).forEach((e) => { const t = turBul(e.ad); if (t && !ekstra.has(t[0])) ekstra.set(t[0], e); });
  const malzeme = new Map((ol?.malzemeler || []).map((m) => [Number(m.id), m]));
  const tek = (urun, boy) => {
    const t = turBul(urun.satisAdi || urun.ad);
    if (!t) return addan(urun.ad);
    const n = Number(ekstra.get(t[0])?.[boy === 'normal' ? 'adet_kucuk' : 'adet_buyuk']);
    return n > 0 ? n : addan(urun.ad);
  };
  return {
    // Tek malzeme (Kendi Sandviçin, hazır sandviçe eklenen ekstra)
    tek,
    // Hazır sandviç: reçetedeki toplam, o malzemenin kasadaki satırlarına bölünür (2 satır kaşar + reçete 8 → ×4 ve ×4)
    recete(sandvic, boy, urunler) {
      const toplam = new Map();
      (sandvic?.[boy]?.kalemler || []).forEach((k) => {
        const t = !k.secimli && turBul(malzeme.get(Number(k.malzeme_id))?.ad);
        if (t) toplam.set(t[0], (toplam.get(t[0]) || 0) + (Number(k.adet) || 0));
      });
      const turler = urunler.map((u) => turBul(u.satisAdi || u.ad));
      // Reçetede "Kesik zeytin" tek kalemdir; kasada siyah / yeşil / karışık ayrı ürün
      const say = (t) => toplam.get(t[0]) || (/^kesik/.test(t[0]) ? toplam.get('kesik') : 0);
      return urunler.map((u, i) => {
        const t = turler[i];
        const n = t ? say(t) : 0;
        if (!(n > 0)) return tek(u, boy);
        // Tam bölünmezse artan ilk satırlara yazılır (5 → ×3 ve ×2)
        const satirlar = turler.flatMap((x, j) => (x && x[0] === t[0] ? [j] : []));
        const taban = Math.floor(n / satirlar.length);
        return taban + (satirlar.indexOf(i) < n - taban * satirlar.length ? 1 : 0);
      });
    },
  };
}

// → "×4"
export const porsiyonYaz = (n) => (n > 0 ? `×${String(n).replace('.', ',')}` : '');
