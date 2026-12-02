import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { rcApi } from './rcOrtak';
import './FaturaAsli.css';

// Faturanın aslı: yüklemede saklanan (inceltilmiş) XML + firmanın görünüm şablonu (XSLT).
// Şablon varsa fatura Uyumsoft/GİB görünümüyle birebir çizilir; yoksa sade bir fatura görünümü gösterilir.
// Hippos'un okuduğundan bağımsızdır: Hippos bir şeyi yanlış okusa bile burada faturada yazan görünür.

const onbellek = new Map(); // `${anahtar}|${sablon}` → yanıt

async function asliGetir({ ettn, xmlId }, sablon) {
  const anahtar = `${ettn || xmlId}|${sablon ? 1 : 0}`;
  if (onbellek.has(anahtar)) return onbellek.get(anahtar);
  const query = ettn ? { ettn } : { xmlId };
  if (sablon) query.sablon = '1';
  const j = await rcApi('faturaAsli', { query });
  onbellek.set(anahtar, j);
  return j;
}

const ns = (el, ad) => [...el.getElementsByTagNameNS('*', ad)];
const ilk = (el, ad) => ns(el, ad)[0];
const metin = (el, ad) => (ilk(el, ad)?.textContent || '').trim();
// Yalnızca doğrudan çocuk (iç içe aynı adlı etiketlere karışmamak için)
const cocuk = (el, ad) => [...(el?.children || [])].find((c) => c.localName === ad);
const cocukMetin = (el, ad) => (cocuk(el, ad)?.textContent || '').trim();

function xmlCoz(xml) {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw new Error('Fatura dosyası okunamadı');
  return d;
}

// Faturadaki bir kalem satırını, faturada yazdığı gibi döndürür
function hamSatir(doc, siraNo) {
  const satir = ns(doc, 'InvoiceLine').find((l) => cocukMetin(l, 'ID') === String(siraNo));
  if (!satir) return null;
  const item = cocuk(satir, 'Item');
  const miktarEl = cocuk(satir, 'InvoicedQuantity');
  return {
    ad: cocukMetin(item, 'Name'),
    aciklama: cocukMetin(item, 'Description'),
    saticiKodu: metin(cocuk(item, 'SellersItemIdentification') || doc.createElement('x'), 'ID'),
    marka: cocukMetin(item, 'BrandName'),
    model: cocukMetin(item, 'ModelName'),
    notlar: [...(satir.children || [])].filter((c) => c.localName === 'Note').map((c) => c.textContent.trim()).filter(Boolean),
    miktar: miktarEl?.textContent.trim(),
    birimKodu: miktarEl?.getAttribute('unitCode') || '',
  };
}

// ---------- Detaylı düzenle penceresindeki küçük kutu: "Faturada yazan" ----------
export function FaturadakiSatir({ xmlId, ettn, siraNo }) {
  const [durum, setDurum] = useState({ yukleniyor: true });
  useEffect(() => {
    let iptal = false;
    setDurum({ yukleniyor: true });
    asliGetir({ ettn, xmlId }, false)
      .then((j) => {
        if (iptal) return;
        if (j.yok) return setDurum({ yok: true });
        setDurum({ satir: hamSatir(xmlCoz(j.xml), siraNo) });
      })
      .catch((e) => !iptal && setDurum({ hata: e.message }));
    return () => {
      iptal = true;
    };
  }, [xmlId, ettn, siraNo]);

  if (durum.yukleniyor) return <div className="rc-fs rc-fs-soluk">Faturada yazan okunuyor…</div>;
  if (durum.yok) return <div className="rc-fs rc-fs-soluk">Bu faturanın aslı henüz saklanmamış. Zip'i bir kez daha yüklerseniz burada faturada yazan ve "Faturanın aslını aç" görünür.</div>;
  if (durum.hata || !durum.satir) return null;
  const s = durum.satir;
  return (
    <div className="rc-fs">
      <div className="rc-fs-bas">Faturada yazan (satır {siraNo})</div>
      {s.ad && <div><span>Ürün adı</span><b>{s.ad}</b></div>}
      {s.aciklama && <div><span>Açıklama</span><b>{s.aciklama}</b></div>}
      {s.saticiKodu && <div><span>Satıcı kodu</span><b>{s.saticiKodu}</b></div>}
      {(s.marka || s.model) && <div><span>Marka / model</span><b>{[s.marka, s.model].filter(Boolean).join(' · ')}</b></div>}
      {s.notlar.map((n, i) => (
        <div key={i}><span>Not</span><b>{n}</b></div>
      ))}
      <div><span>Miktar</span><b>{s.miktar} {s.birimKodu}</b></div>
    </div>
  );
}

// ---------- Şablonsuz faturalar için sade görünüm ----------
const kacis = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function sadeGorunum(doc) {
  const taraf = (ad) => {
    const p = ilk(doc, ad);
    if (!p) return '';
    const isim = metin(p, 'PartyName') || [metin(p, 'FirstName'), metin(p, 'FamilyName')].filter(Boolean).join(' ');
    const vkn = ns(p, 'PartyIdentification').map((x) => metin(x, 'ID')).filter(Boolean)[0] || '';
    return `<b>${kacis(isim)}</b>${vkn ? `<br><small>VKN/TCKN: ${kacis(vkn)}</small>` : ''}`;
  };
  const kok = doc.documentElement;
  const satirlar = ns(doc, 'InvoiceLine')
    .map((l) => {
      const item = cocuk(l, 'Item');
      const q = cocuk(l, 'InvoicedQuantity');
      const fiyat = cocuk(l, 'Price');
      return `<tr data-sira="${kacis(cocukMetin(l, 'ID'))}"><td>${kacis(cocukMetin(l, 'ID'))}</td><td><b>${kacis(cocukMetin(item, 'Name'))}</b>${cocukMetin(item, 'Description') ? `<br><small>${kacis(cocukMetin(item, 'Description'))}</small>` : ''}${[...l.children].filter((c) => c.localName === 'Note').map((c) => `<br><small>${kacis(c.textContent)}</small>`).join('')}</td><td class="s">${kacis(q?.textContent)} ${kacis(q?.getAttribute('unitCode'))}</td><td class="s">${kacis(fiyat ? metin(fiyat, 'PriceAmount') : '')}</td><td class="s">${kacis(cocukMetin(l, 'LineExtensionAmount'))}</td></tr>`;
    })
    .join('');
  const notlar = [...kok.children].filter((c) => c.localName === 'Note').map((c) => `<p>${kacis(c.textContent)}</p>`).join('');
  const toplam = ilk(doc, 'LegalMonetaryTotal');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font:14px/1.4 system-ui,sans-serif;color:#222;margin:16px}h2{margin:0 0 8px}table{border-collapse:collapse;width:100%;margin-top:12px}
    td,th{border:1px solid #ccc;padding:5px 7px;vertical-align:top;text-align:left}.s{text-align:right;white-space:nowrap}small{color:#555}
    .ust{display:flex;gap:24px;flex-wrap:wrap}.ust>div{flex:1;min-width:220px}
  </style></head><body>
    <h2>Fatura ${kacis(cocukMetin(kok, 'ID'))}</h2>
    <div>Tarih: ${kacis(cocukMetin(kok, 'IssueDate'))} · Tip: ${kacis(cocukMetin(kok, 'InvoiceTypeCode'))}</div>
    <div class="ust"><div><small>Satıcı</small><br>${taraf('AccountingSupplierParty')}</div><div><small>Alıcı</small><br>${taraf('AccountingCustomerParty')}</div></div>
    <table><thead><tr><th>Sıra</th><th>Mal / hizmet</th><th class="s">Miktar</th><th class="s">Birim fiyat</th><th class="s">Tutar</th></tr></thead><tbody>${satirlar}</tbody></table>
    ${toplam ? `<table><tbody>${[...toplam.children].map((c) => `<tr><td>${kacis(c.localName)}</td><td class="s">${kacis(c.textContent)}</td></tr>`).join('')}</tbody></table>` : ''}
    ${notlar}
  </body></html>`;
}

// Tarayıcılar (Chrome 2026'dan itibaren) XSLT'yi kendileri çalıştırmıyor; yoksa libxslt'nin WASM sürümü
// (xslt-polyfill, ~1,4 MB) yalnızca fatura açılınca bir kez yüklenir.
let xsltHazir = null;
function xsltYukle() {
  if (xsltHazir) return xsltHazir;
  xsltHazir = (async () => {
    let yerli = false;
    try {
      yerli = typeof window.XSLTProcessor === 'function' && /\[native code\]/.test(String(window.XSLTProcessor)) && !!new window.XSLTProcessor();
    } catch {
      yerli = false;
    }
    if (!yerli) {
      window.xsltUsePolyfillOnlyIfNeeded = true;
      window.xsltDontAutoloadXmlDocs = true;
      window.xsltPolyfillQuiet = true;
      await new Promise((ok, hata) => {
        const sc = document.createElement('script');
        sc.src = '/vendor/xslt-polyfill-1.0.38.min.js';
        sc.charset = 'utf-8'; // içine gömülü WASM, UTF-8 okunmazsa bozulur
        sc.onload = ok;
        sc.onerror = () => hata(new Error('Fatura görüntüleyici yüklenemedi'));
        document.head.appendChild(sc);
      });
      if (typeof window.xsltPolyfillReady === 'function') await window.xsltPolyfillReady();
    }
    if (typeof window.XSLTProcessor !== 'function') throw new Error('Tarayıcı fatura şablonunu çalıştıramıyor');
  })();
  xsltHazir.catch(() => {
    xsltHazir = null;
  });
  return xsltHazir;
}

// XSLT ile Uyumsoft/GİB görünümü. Faturadan gelen betikler çalışmasın diye script yasaklanır.
async function sablonlaCiz(doc, xslt) {
  await xsltYukle();
  const xsl = xmlCoz(xslt);
  const proc = new window.XSLTProcessor();
  proc.importStylesheet(xsl);
  const sonuc = await proc.transformToDocument(doc);
  if (!sonuc || !sonuc.documentElement) throw new Error('Şablon uygulanamadı');
  let html = sonuc.documentElement.outerHTML;
  if (!/<html/i.test(html)) html = `<html><head></head><body>${html}</body></html>`;
  return `<!doctype html>${html}`;
}

const GUVENLIK = `<meta http-equiv="Content-Security-Policy" content="script-src 'none'"><meta charset="utf-8">`;
const guvenli = (html) => (/<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => h + GUVENLIK) : html.replace(/<html[^>]*>/i, (h) => `${h}<head>${GUVENLIK}</head>`));

const sade = (v) => String(v || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();

// ---------- Tam ekran pencere ----------
export function FaturaAsliPenceresi({ ettn, xmlId, siraNo, onKapat }) {
  const [durum, setDurum] = useState({ yukleniyor: true });
  const iframeRef = useRef(null);

  useEffect(() => {
    let iptal = false;
    asliGetir({ ettn, xmlId }, true)
      .then(async (j) => {
        if (iptal) return;
        if (j.yok) return setDurum({ yok: true });
        const doc = xmlCoz(j.xml);
        let html;
        let sablonlu = false;
        if (j.xslt) {
          try {
            html = await sablonlaCiz(doc, j.xslt);
            sablonlu = true;
          } catch (e) {
            console.warn('Fatura şablonu uygulanamadı, sade görünüm gösteriliyor:', e);
            html = null;
          }
        }
        if (iptal) return;
        if (!html) html = sadeGorunum(doc);
        const satir = siraNo != null ? hamSatir(doc, siraNo) : null;
        setDurum({ html: guvenli(html), sablonlu, satir });
      })
      .catch((e) => !iptal && setDurum({ hata: e.message }));
    return () => {
      iptal = true;
    };
  }, [ettn, xmlId, siraNo]);

  useEffect(() => {
    // Önce bu pencere kapansın, alttaki pencere açık kalsın
    const k = (e) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onKapat();
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onKapat]);

  // Yüklenince: ekrana sığdır, ilgili kalem satırını vurgula ve ona kaydır
  const yuklendi = () => {
    const fr = iframeRef.current;
    const d = fr?.contentDocument;
    if (!d || !d.body) return;
    const genislik = d.documentElement.scrollWidth;
    if (genislik > fr.clientWidth + 4) d.body.style.zoom = String(Math.max(0.35, (fr.clientWidth - 4) / genislik));
    const s = durum.satir;
    if (!s) return;
    const arananlar = [s.ad, s.aciklama].map(sade).filter((x) => x.length >= 3);
    const enIc = [...d.querySelectorAll('tr')].filter((tr) => !tr.querySelector('tr'));
    let bulunan = enIc.find((tr) => tr.getAttribute('data-sira') === String(siraNo));
    if (!bulunan) bulunan = enIc.find((tr) => arananlar.some((a) => sade(tr.textContent).includes(a)));
    if (bulunan) {
      [...bulunan.children].forEach((td) => {
        td.style.setProperty('background', '#fff3b0', 'important');
      });
      bulunan.style.setProperty('outline', '3px solid #e94f37', 'important');
      setTimeout(() => bulunan.scrollIntoView({ block: 'center' }), 50);
    }
  };

  const yeniSekme = () => {
    const url = URL.createObjectURL(new Blob([durum.html], { type: 'text/html' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  return createPortal(
    <div className="rc-fa-perde" onClick={onKapat}>
      <div className="rc-fa" onClick={(e) => e.stopPropagation()}>
        <header className="rc-fa-bas">
          <div>
            <h3>Faturanın aslı</h3>
            <small>{durum.html ? (durum.sablonlu ? 'Faturanın kendi görünümü' : 'Sade görünüm (faturada görünüm şablonu yok)') : ' '}{durum.satir ? ' · ilgili satır sarıyla işaretli' : ''}</small>
          </div>
          <div className="rc-fa-btnlar">
            {durum.html && <button type="button" className="rc-fa-btn" onClick={yeniSekme}>Yeni sekmede aç</button>}
            <button type="button" className="rc-pop-kapat" onClick={onKapat} aria-label="Kapat">✕</button>
          </div>
        </header>
        {durum.yukleniyor && <p className="rc-fa-bilgi">Fatura açılıyor…</p>}
        {durum.yok && <p className="rc-fa-bilgi">Bu faturanın aslı henüz saklanmamış. Fatura Girişi'nden zip'i bir kez daha yüklerseniz açılabilir hale gelir.</p>}
        {durum.hata && <p className="rc-fa-bilgi hata">Fatura açılamadı: {durum.hata}</p>}
        {durum.html && <iframe ref={iframeRef} className="rc-fa-cerceve" title="Faturanın aslı" sandbox="allow-same-origin" srcDoc={durum.html} onLoad={yuklendi} />}
      </div>
    </div>,
    document.body,
  );
}
