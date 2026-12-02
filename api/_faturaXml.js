// e-Fatura (UBL-TR) XML okuyucu — Muhasebe1'deki çalışan okuyucunun aynısı, Reçete/Fatura yükleme için ortak modül.
// Dosya adı "_" ile başladığı için Vercel'de ayrı bir fonksiyon sayılmaz (fonksiyon limiti).
// Satırda "efektifBirimFiyatKdvDahil" ve "satirTutariKdvDahil": iskonto düşülmüş + KDV eklenmiş gerçek ödenen tutar.

// XML karakter kodlarını çöz: "DOMATES&amp;FES." → "DOMATES&FES."
// Boşluksuz, rakam içeren kısa bir değer (örn. "01410", "V.003", "AB-12") ürün kodudur.
function kodGibiMi(v) {
  const t = String(v || '').trim();
  return t.length > 0 && t.length <= 14 && !/\s/.test(t) && /\d/.test(t) && /^[\p{L}\d.\-_/]+$/u.test(t);
}

export function cozEntity(s) {
  if (s == null) return s;
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

// Satıcı/alıcı adı: önce firma adı (PartyName), yoksa şahıs adı soyadı (Person).
// Adres içindeki ülke/şehir adları (Country/Name "Türkiye" gibi) asla firma adı sayılmaz.
export function tarafAdi(blok) {
  const al = (re) => {
    const m = blok.match(re);
    return m && m[1].trim() ? cozEntity(m[1].trim()) : '';
  };
  const firma = al(/<cac:PartyName>\s*<cbc:Name>([^<]*)<\/cbc:Name>/);
  if (firma) return firma;
  const kisi = blok.match(/<cac:Person>([\s\S]*?)<\/cac:Person>/);
  if (kisi) {
    const parca = (t) => {
      const m = kisi[1].match(new RegExp(`<cbc:${t}>([^<]*)<\/cbc:${t}>`));
      return m ? cozEntity(m[1].trim()) : '';
    };
    const ad = [parca('Title'), parca('FirstName'), parca('MiddleName'), parca('FamilyName')].filter(Boolean).join(' ');
    if (ad) return ad;
  }
  // Son çare: adres/ülke blokları çıkarılmış hâlde ilk Name
  const temiz = blok.replace(/<cac:(PostalAddress|Country|AddressCountry|PhysicalLocation|PartyTaxScheme)>[\s\S]*?<\/cac:\1>/g, '');
  const son = temiz.match(/<cbc:Name>([^<]*)<\/cbc:Name>/);
  return son && son[1].trim() ? cozEntity(son[1].trim()) : null;
}

export function xmlGetTag(xml, tag) {
  const re = new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`);
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}

// Şirketin kendi VKN'si — fatura satıcı/alıcı taraflarından hangisinin "biz" olduğunu
// (dolayısıyla alış mı satış mı olduğunu) belirlemek için tek güvenilir yöntem bu.
// XML'deki InvoiceTypeCode alanı hem alış hem satış faturalarında aynı değeri taşıyabildiği
// için (örn. ikisi de "SATIS") ona güvenilemiyor.
export const KENDI_VKN = '0851207665';

function parseInvoiceHeader(xml) {
  const id = xmlGetTag(xml, 'cbc:ID');
  const uuid = xmlGetTag(xml, 'cbc:UUID');
  const issueDate = xmlGetTag(xml, 'cbc:IssueDate');
  const typeCode = xmlGetTag(xml, 'cbc:InvoiceTypeCode');

  const supplierBlock = xml.match(/<cac:AccountingSupplierParty>([\s\S]*?)<\/cac:AccountingSupplierParty>/);
  let supplierName = null;
  let supplierVkn = null;
  if (supplierBlock) {
    supplierName = tarafAdi(supplierBlock[1]);
    const vknMatch = supplierBlock[1].match(/<cbc:ID\s+schemeID="(?:VKN|TCKN)">([^<]*)<\/cbc:ID>/);
    supplierVkn = vknMatch ? vknMatch[1].trim() : null;
  }

  const customerBlock = xml.match(/<cac:AccountingCustomerParty>([\s\S]*?)<\/cac:AccountingCustomerParty>/);
  let customerName = null;
  let customerVkn = null;
  if (customerBlock) {
    customerName = tarafAdi(customerBlock[1]);
    const vknMatch = customerBlock[1].match(/<cbc:ID\s+schemeID="(?:VKN|TCKN)">([^<]*)<\/cbc:ID>/);
    customerVkn = vknMatch ? vknMatch[1].trim() : null;
  }

  // yon: satıcı biz isek "satis", alıcı biz isek "alis". İkisi de değilse (VKN eşleşmezse)
  // güvenli tarafta kalıp "alis" varsayılıyor — mevcut akış zaten alış için tasarlandı.
  const yon = supplierVkn === KENDI_VKN ? 'satis' : 'alis';

  const totalBlock = xml.match(/<cac:LegalMonetaryTotal>([\s\S]*?)<\/cac:LegalMonetaryTotal>/);
  let toplamKdvHaric = null, toplamKdvDahil = null, odenecekTutar = null, toplamIskonto = null, toplamVergiHaric = null;
  if (totalBlock) {
    const m1 = totalBlock[1].match(/<cbc:LineExtensionAmount[^>]*>([^<]*)<\/cbc:LineExtensionAmount>/);
    const m2 = totalBlock[1].match(/<cbc:TaxInclusiveAmount[^>]*>([^<]*)<\/cbc:TaxInclusiveAmount>/);
    const m3 = totalBlock[1].match(/<cbc:PayableAmount[^>]*>([^<]*)<\/cbc:PayableAmount>/);
    const m4 = totalBlock[1].match(/<cbc:AllowanceTotalAmount[^>]*>([^<]*)<\/cbc:AllowanceTotalAmount>/);
    const m5 = totalBlock[1].match(/<cbc:TaxExclusiveAmount[^>]*>([^<]*)<\/cbc:TaxExclusiveAmount>/);
    toplamVergiHaric = m5 ? Number(m5[1]) : null;
    toplamKdvHaric = m1 ? Number(m1[1]) : null;
    toplamKdvDahil = m2 ? Number(m2[1]) : null;
    odenecekTutar = m3 ? Number(m3[1]) : null;
    toplamIskonto = m4 ? Number(m4[1]) : null;
  }

  const taxTotalBlock = xml.match(/<cac:TaxTotal>([\s\S]*?)<\/cac:TaxTotal>/);
  let toplamKdvTutari = null;
  if (taxTotalBlock) {
    const m = taxTotalBlock[1].match(/<cbc:TaxAmount[^>]*>([^<]*)<\/cbc:TaxAmount>/);
    toplamKdvTutari = m ? Number(m[1]) : null;
  }

  // Fatura altı (genel) iskonto/ek ücretler: satır blokları çıkarıldıktan sonra kalan AllowanceCharge'lar
  const govde = xml.replace(/<cac:InvoiceLine>[\s\S]*?<\/cac:InvoiceLine>/g, '');
  const genelIskontolar = (govde.match(/<cac:AllowanceCharge>[\s\S]*?<\/cac:AllowanceCharge>/g) || []).map((b) => {
    const tutar = b.match(/<cbc:Amount[^>]*>([^<]*)<\/cbc:Amount>/);
    const taban = b.match(/<cbc:BaseAmount[^>]*>([^<]*)<\/cbc:BaseAmount>/);
    const neden = b.match(/<cbc:AllowanceChargeReason>([^<]*)<\/cbc:AllowanceChargeReason>/);
    const ek = /<cbc:ChargeIndicator>\s*true\s*<\/cbc:ChargeIndicator>/.test(b);
    const t = tutar ? Number(tutar[1]) : 0;
    const bt = taban ? Number(taban[1]) : null;
    return { tutar: t, oran: bt ? Math.round((t / bt) * 10000) / 100 : null, neden: neden ? cozEntity(neden[1].trim()) : '', ekUcret: ek };
  }).filter((x) => x.tutar > 0);

  return {
    toplamVergiHaric, genelIskontolar,
    faturaNo: id, uuid, tarih: issueDate, tip: typeCode, yon,
    tedarikciAdi: supplierName, tedarikciVkn: supplierVkn,
    aliciAdi: customerName, aliciVkn: customerVkn,
    toplamKdvHaric, toplamKdvDahil, toplamKdvTutari, toplamIskonto, odenecekTutar,
  };
}

const UNIT_CODE_MAP = {
  C62: 'Adet', KGM: 'kg', GRM: 'gr', MGM: 'mg', LTR: 'lt', MLT: 'ml', MTR: 'm', BX: 'Kutu', PA: 'Paket',
};

function parseInvoiceLines(xml) {
  const lineBlocks = xml.match(/<cac:InvoiceLine>([\s\S]*?)<\/cac:InvoiceLine>/g) || [];
  return lineBlocks.map((block, idx) => {
    const siraNo = xmlGetTag(block, 'cbc:ID') || String(idx + 1);
    const note = xmlGetTag(block, 'cbc:Note');
    const qtyMatch = block.match(/<cbc:InvoicedQuantity\s+unitCode="([^"]*)"[^>]*>([^<]*)<\/cbc:InvoicedQuantity>/);
    const unitCode = qtyMatch ? qtyMatch[1] : null;
    const miktar = qtyMatch ? Number(qtyMatch[2]) : null;

    const lineExtMatch = block.match(/<cbc:LineExtensionAmount[^>]*>([^<]*)<\/cbc:LineExtensionAmount>/);
    const satirTutari = lineExtMatch ? Number(lineExtMatch[1]) : null;

    const priceMatch = block.match(/<cac:Price>[\s\S]*?<cbc:PriceAmount[^>]*>([^<]*)<\/cbc:PriceAmount>/);
    const birimFiyat = priceMatch ? Number(priceMatch[1]) : null;

    const itemBlock = block.match(/<cac:Item>([\s\S]*?)<\/cac:Item>/);
    let urunAdi = null, urunKodu = null;
    if (itemBlock) {
      const nameMatch = itemBlock[1].match(/<cbc:Name>([^<]*)<\/cbc:Name>/);
      const descMatch = itemBlock[1].match(/<cbc:Description>([^<]*)<\/cbc:Description>/);
      // Çoğu tedarikçide cbc:Name gerçek ürün adı. Ama bazıları (örn. Beşler Et) buraya
      // ürün KODUNU yazıp asıl adı cbc:Description'a koyuyor — Description doluysa
      // onu tercih ediyoruz, boşsa Name'e düşüyoruz.
      const desc = descMatch ? descMatch[1].trim() : '';
      const ad = nameMatch ? nameMatch[1].trim() : '';
      const kodMatch = itemBlock[1].match(/<cac:SellersItemIdentification>\s*<cbc:ID[^>]*>([^<]*)<\/cbc:ID>/);
      urunKodu = kodMatch ? kodMatch[1].trim() : null;
      // Bazı tedarikçiler (örn. Recai Yüksel) tam tersini yapıyor: Description'a kısa bir
      // kod ("01410"), Name'e asıl adı yazıyor. Description kod gibiyse ve Name gerçek bir
      // adsa Name'i kullan, kodu da ürün kodu olarak sakla.
      if (desc && kodGibiMi(desc) && ad && !kodGibiMi(ad)) {
        urunAdi = cozEntity(ad);
        if (!urunKodu) urunKodu = cozEntity(desc);
      } else {
        urunAdi = cozEntity(desc || ad || null);
      }
    }

    const taxBlock = block.match(/<cac:TaxTotal>([\s\S]*?)<\/cac:TaxTotal>/);
    let kdvOrani = null, kdvTutari = null, taxableAmountXml = null;
    if (taxBlock) {
      const percentMatch = taxBlock[1].match(/<cbc:Percent>([^<]*)<\/cbc:Percent>/);
      const amountMatch = taxBlock[1].match(/<cbc:TaxAmount[^>]*>([^<]*)<\/cbc:TaxAmount>/);
      const taxableMatch = taxBlock[1].match(/<cbc:TaxableAmount[^>]*>([^<]*)<\/cbc:TaxableAmount>/);
      kdvOrani = percentMatch ? Number(percentMatch[1]) : null;
      kdvTutari = amountMatch ? Number(amountMatch[1]) : null;
      taxableAmountXml = taxableMatch ? Number(taxableMatch[1]) : null;
      // Bazı tedarikçiler (ör. SMB Elen) satırın üst TaxAmount'una hatalı tutar yazıyor (10,31 yerine 8,25);
      // asıl vergi TaxSubtotal'lardaki TaxAmount'ların toplamı. Alt kırılım varsa o esas alınır.
      const altlar = taxBlock[1].match(/<cac:TaxSubtotal>[\s\S]*?<\/cac:TaxSubtotal>/g) || [];
      const altToplam = altlar.reduce((t, a) => {
        const m = a.match(/<cbc:TaxAmount[^>]*>([^<]*)<\/cbc:TaxAmount>/);
        return t + (m ? Number(m[1]) || 0 : 0);
      }, 0);
      if (altlar.length && altToplam > 0) kdvTutari = Math.round(altToplam * 100) / 100;
    }

    const allowanceBlock = block.match(/<cac:AllowanceCharge>([\s\S]*?)<\/cac:AllowanceCharge>/);
    let iskontoOrani = 0, iskontoTutari = 0;
    if (allowanceBlock) {
      const factorMatch = allowanceBlock[1].match(/<cbc:MultiplierFactorNumeric>([^<]*)<\/cbc:MultiplierFactorNumeric>/);
      const amountMatch = allowanceBlock[1].match(/<cbc:Amount[^>]*>([^<]*)<\/cbc:Amount>/);
      const baseAmountMatch = allowanceBlock[1].match(/<cbc:BaseAmount[^>]*>([^<]*)<\/cbc:BaseAmount>/);
      iskontoTutari = amountMatch ? Number(amountMatch[1]) : 0;
      const baseAmount = baseAmountMatch ? Number(baseAmountMatch[1]) : null;
      // DÜZELTME: cbc:MultiplierFactorNumeric'in yüzde mi (27.00 = %27) yoksa 0-1 arası
      // bir çarpan mı (0.10 = %10) olduğu TEDARİKÇİYE GÖRE DEĞİŞİYOR — sabit bir kural
      // (×100 ya da ×1) her zaman doğru sonuç vermiyor. En güvenilir yöntem: Amount ve
      // BaseAmount ikisi de gerçek TL tutarı olduğu için, oranlarından (Amount/BaseAmount)
      // gerçek yüzdeyi hesaplamak — bu, tedarikçinin MultiplierFactorNumeric'i nasıl
      // yazdığından tamamen bağımsız ve her koşulda doğru.
      if (baseAmount) {
        iskontoOrani = Math.round((iskontoTutari / baseAmount) * 10000) / 100;
      } else if (factorMatch) {
        const factor = Number(factorMatch[1]);
        iskontoOrani = factor <= 1 ? factor * 100 : factor; // BaseAmount yoksa son çare tahmin
      }
    }

    // NET SATIR TUTARI (KDV hariç, iskonto düşülmüş): iki aday var —
    //  (A) XML'deki TaxableAmount (çoğu tedarikçide doğru KDV matrahı)
    //  (B) LineExtensionAmount - iskontoTutarı (brüt tutardan iskontoyu manuel düşmek)
    // Akaryakıt (ÖTV'li) faturalarda TaxableAmount alanı bazen KDV matrahı değil,
    // BİRİM fiyatı taşıyor (örn. "69.04" — 4125 TL'lik satır için anlamsız bir matrah).
    // Bunu yakalamak için her adayı kdvOrani ile çarpıp gerçek TaxAmount'a en yakın
    // olanı seçiyoruz — kör bir "TaxableAmount her zaman doğrudur" varsayımı yerine.
    const grossMinusDiscount = satirTutari != null ? satirTutari - iskontoTutari : null;
    const tutarli = (aday) => aday != null && kdvOrani != null && kdvTutari != null
      && Math.abs(aday * (kdvOrani / 100) - kdvTutari) <= Math.max(0.5, Math.abs(kdvTutari) * 0.05);
    let netSatirTutari;
    if (tutarli(taxableAmountXml)) netSatirTutari = taxableAmountXml;
    else if (tutarli(grossMinusDiscount)) netSatirTutari = grossMinusDiscount;
    else netSatirTutari = taxableAmountXml ?? grossMinusDiscount ?? satirTutari; // hiçbiri tutmuyorsa son çare

    // Tutarlılık kontrolü: miktar × birim fiyat × (1-iskonto), NET satır tutarını
    // (KDV matrahını) tutmuyorsa satır "şüpheli" işaretlenir.
    // Not: bazı tedarikçiler (ör. Metro) liste fiyatını yazıp indirimi ayrıca belirtmeden satır tutarına
    // yansıtıyor. Satır tutarı liste tutarından DÜŞÜK ve KDV ile tutarlıysa bu gizli indirimdir, şüpheli değil.
    let supheliMiktar = false;
    let hesaplananSatirTutari = null;
    if (miktar != null && birimFiyat != null) {
      hesaplananSatirTutari = miktar * birimFiyat * (1 - iskontoOrani / 100);
      if (netSatirTutari != null && Math.abs(hesaplananSatirTutari - netSatirTutari) > 0.5) {
        const gizliIndirim = netSatirTutari < hesaplananSatirTutari && netSatirTutari > 0 && (tutarli(netSatirTutari) || kdvTutari == null);
        if (!gizliIndirim) supheliMiktar = true;
      }
    } else {
      supheliMiktar = true;
    }

    // İSKONTO + KDV: "Birim Fiyat" olarak XML'deki ham cbc:PriceAmount değil, iskonto
    // düşülmüş (netSatirTutari) ve KDV eklenmiş EFEKTİF birim fiyat kullanılıyor —
    // kullanıcının fiilen ödediği, malzeme maliyetine yansıması gereken rakam bu.
    const efektifBirimFiyatKdvDahil = (miktar && netSatirTutari != null)
      ? Math.round(((netSatirTutari + (kdvTutari || 0)) / miktar) * 100) / 100
      : null;
    const satirTutariKdvDahil = netSatirTutari != null ? Math.round((netSatirTutari + (kdvTutari || 0)) * 100) / 100 : null;

    return {
      siraNo, urunAdi, urunKodu, not: note, miktar,
      birimKodu: unitCode,
      birimAdi: UNIT_CODE_MAP[unitCode] || unitCode, // tanımadığımız kodda ham haliyle
      birimFiyat, satirTutari, kdvOrani, kdvTutari, iskontoOrani, iskontoTutari,
      efektifBirimFiyatKdvDahil, satirTutariKdvDahil,
      netTutar: netSatirTutari != null ? Math.round(netSatirTutari * 100) / 100 : null,
      supheliMiktar,
      hesaplananSatirTutari: hesaplananSatirTutari != null ? Math.round(hesaplananSatirTutari * 100) / 100 : null,
    };
  });
}

// Satırların KDV dahil toplamı faturanın KDV dahil toplamını (TaxInclusiveAmount) tutmuyorsa
// (tedarikçinin XML hatası, fatura altı iskonto vb.) fark satırlara tutarlarıyla orantılı dağıtılır.
// Böylece maliyet, faturada fiilen ödenen tutarla birebir tutar. %20'den büyük farka dokunulmaz.
export function satirlariFaturayaDenkle(baslik, satirlar) {
  const hedef = Number(baslik.toplamKdvDahil);
  const toplam = satirlar.reduce((t, s) => t + (Number(s.satirTutariKdvDahil) || 0), 0);
  if (!(hedef > 0) || !(toplam > 0)) return satirlar;
  const fark = hedef - toplam;
  if (Math.abs(fark) <= 0.05 || Math.abs(fark) / hedef > 0.2) return satirlar;
  const oran = hedef / toplam;
  return satirlar.map((s) => {
    if (!(s.satirTutariKdvDahil > 0)) return s;
    const yeni = Math.round(s.satirTutariKdvDahil * oran * 100) / 100;
    return {
      ...s,
      satirTutariKdvDahil: yeni,
      efektifBirimFiyatKdvDahil: s.miktar ? Math.round((yeni / s.miktar) * 100) / 100 : s.efektifBirimFiyatKdvDahil,
      faturayaDenklendi: Math.round((yeni - s.satirTutariKdvDahil) * 100) / 100,
    };
  });
}

// Liste fiyatı (KDV dahil, fatura birimi başına) ve toplam indirim oranı: satırdaki açık iskonto +
// liste fiyatı ile ödenen tutar arasındaki gizli indirim + fatura altı indirim hepsi bu orana dahil.
export function indirimleriHesapla(satirlar) {
  return satirlar.map((s) => {
    const kdv = Number(s.kdvOrani) || 0;
    const listeBirimFiyatKdvDahil = s.birimFiyat > 0 ? Math.round(s.birimFiyat * (1 + kdv / 100) * 10000) / 10000 : null;
    let indirimOrani = null;
    if (listeBirimFiyatKdvDahil && s.miktar > 0 && s.satirTutariKdvDahil > 0) {
      const oran = (1 - s.satirTutariKdvDahil / (s.miktar * listeBirimFiyatKdvDahil)) * 100;
      indirimOrani = oran > 0.05 ? Math.round(oran * 100) / 100 : 0;
    }
    return { ...s, listeBirimFiyatKdvDahil, indirimOrani };
  });
}

export function parseFaturaXml(xmlContent) {
  const baslik = parseInvoiceHeader(xmlContent);
  return { ...baslik, satirlar: indirimleriHesapla(satirlariFaturayaDenkle(baslik, parseInvoiceLines(xmlContent))) };
}
