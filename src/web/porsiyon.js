// Sandviç malzemelerinin fişte yazan porsiyonu ("Kaşar (4 dilim)").
// Sayılar Online Sipariş'teki kayıtlardan gelir: hazır sandviçte reçetesi, Kendi Sandviçin'de ve ekstralarda "Ekstralar" listesi.
// Orada bir sayı değişince fiş de değişir. Listede olmayan malzemede kasadaki addaki sayı ("Helva 2 Dlm"), o da yoksa hiçbir şey yazmaz.
// [ad kalıbı, birim, çarpan] — sıra önemli (eski kaşar kaşardan, sosis/patates sosisten önce).
// Jambonlar listede YARIM dilim sayılır (3 yarım dilim = 1,5 dilim); kaşar ve çedar kasada da kesilmiş dilimle anılır.
const TURLER = [
  ['eskiKasar', /eski ka[şs]ar/, 'dilim'], ['kasar', /ka[şs]ar/, 'dilim'], ['cedar', /çedar/, 'dilim'],
  ['beyazPeynir', /ezine|beyaz pey/, 'dilim'], ['kremPeynir', /krem peynir/, 'ölçek'],
  ['sosisPatates', /sosis.*pat/, 'kaşık'], ['sosis', /sosis/, 'adet'], ['patates', /patates/, 'tutam'],
  ['danaJambon', /dana jam/, 'dilim', 0.5], ['tavukJambon', /tavuk jam/, 'dilim', 0.5], ['salam', /salam/, 'dilim'], ['kavurma', /kavurma/, 'dilim'],
  ['yumurta', /yumurta/, 'adet'], ['zeytinEzmesi', /zeytin ezme/, 'ölçek'], ['ezme', /(acılı|kahvaltılık) ezme/, 'ölçek'], ['amerikan', /amerikan/, 'ölçek'],
  ['cekSiyah', /çekirdekli siyah/, 'ölçek'], ['cekYesil', /çekirdekli yeşil/, 'ölçek'],
  ['kesikSiyah', /kesik siyah/, 'ölçek'], ['kesikYesil', /kesik yeşil/, 'ölçek'], ['kesik', /kesik zeytin/, 'ölçek'],
  ['tursu', /turşu/, 'ölçek'], ['salatalik', /salatalık/, 'dilim'], ['domates', /domates/, 'dilim'],
  ['biber', /biber/, 'porsiyon'], ['kivircik', /kıvırcık/, 'tutam'], ['roka', /roka/, 'tutam'], ['maydanoz', /maydanoz/, 'tutam'],
  ['havuc', /havuç/, 'tutam'], ['lahana', /lahana/, 'tutam'],
];
const turBul = (ad) => {
  const s = String(ad || '').normalize('NFC').replace(/\u0307/g, '').toLocaleLowerCase('tr-TR');
  return /ekmek/.test(s) ? null : TURLER.find(([, re]) => re.test(s)) || null;
};
const birimle = (tur, adet) => ({ sayi: adet * (tur[3] || 1), birim: tur[2] });

// Kasadaki addaki sayı: "B. Helva 2 Dlm" → 2 dilim
function addan(ad) {
  const m = String(ad || '').match(/(\d+(?:[.,]\d+)?)\s*(dlm|adt|ad|kşk)\b/i);
  if (!m) return null;
  const b = m[2].toLocaleLowerCase('tr-TR');
  return { sayi: Number(m[1].replace(',', '.')), birim: b === 'dlm' ? 'dilim' : b === 'kşk' ? 'kaşık' : 'adet' };
}

export function porsiyonBulucu(ol) {
  const ekstra = new Map();
  (ol?.ekstralar || []).forEach((e) => { const t = turBul(e.ad); if (t && !ekstra.has(t[0])) ekstra.set(t[0], e); });
  const malzeme = new Map((ol?.malzemeler || []).map((m) => [Number(m.id), m]));
  const tek = (urun, boy) => {
    const t = turBul(urun.satisAdi || urun.ad);
    if (!t) return addan(urun.ad);
    const n = Number(ekstra.get(t[0])?.[boy === 'normal' ? 'adet_kucuk' : 'adet_buyuk']);
    return n > 0 ? birimle(t, n) : addan(urun.ad);
  };
  return {
    // Tek malzeme (Kendi Sandviçin, hazır sandviçe eklenen ekstra)
    tek,
    // Hazır sandviç: reçetedeki toplam, o malzemenin kasadaki satırlarına eşit bölünür (2 satır kaşar + reçete 8 → 4 + 4)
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
        return n > 0 ? birimle(t, n / turler.filter((x) => x && x[0] === t[0]).length) : tek(u, boy);
      });
    },
  };
}

// → "4 dilim" · birleşmiş satırda "toplam 8 dilim"
export const porsiyonYaz = (p, birlesik) => (p?.sayi > 0 ? `${birlesik ? 'toplam ' : ''}${String(Math.round(p.sayi * 10) / 10).replace('.', ',')} ${p.birim}` : '');
