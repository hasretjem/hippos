import html2canvas from 'html2canvas';

// Zam özetini (eski/yeni fiyat, maliyet, marj, platformlar) ekran dışında sabit genişlikte çizip PNG yapar.
const KIRMIZI = '#E94F37';
const KOYU = '#393E41';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TLF = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const tl = (n) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? '—' : `${TLF.format(Number(n))} ₺`);
const yz = (n, isaret) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : `${isaret && n > 0 ? '+' : ''}%${(Math.round(n * 1000) / 10).toLocaleString('tr-TR')}`);
const tarihSaat = (iso) => (iso ? new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

function sablon(p) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;top:-99999px;left:-99999px;width:860px;background:#fff;color:#222;font-family:Inter,Arial,sans-serif;border:2px solid #222;';
  const oz = p.ozet || {};
  const t = oz.toplam || {};
  const durum = { bekliyor: 'Bekliyor', uygulandi: 'Uygulandı', geri_alindi: 'Geri alındı', iptal: 'İptal' }[p.durum] || p.durum;
  const zaman = p.durum === 'bekliyor' ? `Yürürlük: ${tarihSaat(p.yurur_zaman)}` : `Uygulama: ${tarihSaat(p.uygulama || p.yurur_zaman)}`;
  let h = `<div style="background:${KIRMIZI};color:#fff;padding:14px 16px;display:flex;justify-content:space-between;align-items:baseline">
      <span style="font-family:'Geom-BlackItalic',sans-serif;font-size:28px">Perpa Sandviç</span>
      <span style="font-size:15px;font-weight:800">${esc(p.ad || 'Zam')} · ${esc(durum)}</span></div>
    <div style="padding:8px 16px;font-size:13px;color:#555;border-bottom:1px solid #ddd">${esc(zaman)} · ${(p.kalemler || []).length} ürün · ort. ${yz(t.ortYuzde, true)}
      ${t.ciro != null ? ` · aylık tahmini ciro ${tl(Math.round(t.ciro))} → <b>${tl(Math.round(t.yCiro))}</b>` : ''}
      ${t.kar ? ` · brüt kâr ${tl(Math.round(t.kar))} → <b>${tl(Math.round(t.yKar))}</b>` : ''}</div>`;
  const th = 'padding:5px 8px;font-size:11px;text-transform:uppercase;text-align:right;color:#fff;background:' + KOYU;
  const td = 'padding:4px 8px;font-size:12.5px;border-bottom:1px solid #eee;text-align:right;white-space:nowrap';
  const katlar = new Map();
  (p.kalemler || []).forEach((k) => { if (!katlar.has(k.kategori)) katlar.set(k.kategori, []); katlar.get(k.kategori).push(k); });
  katlar.forEach((l, k) => {
    h += `<div style="padding:10px 16px 0;font-family:'Geom-BlackItalic',sans-serif;font-size:19px;color:${KIRMIZI}">${esc(k)}</div>
      <table style="width:calc(100% - 32px);margin:4px 16px 0;border-collapse:collapse">
      <tr><th style="${th};text-align:left">Ürün</th><th style="${th}">Eski</th><th style="${th}">Yeni</th><th style="${th}">Değişim</th><th style="${th}">Maliyet</th><th style="${th}">Eski marj</th><th style="${th}">Yeni marj</th></tr>`;
    l.forEach((x, i) => {
      const m = Number(x.maliyet) > 0 ? Number(x.maliyet) : null;
      const bg = i % 2 ? '#fafafa' : '#fff';
      h += `<tr style="background:${bg}"><td style="${td};text-align:left;white-space:normal">${esc(x.gorunen || x.ad)}</td>
        <td style="${td}">${tl(x.eski)}</td><td style="${td};font-weight:800">${tl(x.yeni)}</td>
        <td style="${td};color:#B3261E;font-weight:700">${yz(x.eski > 0 ? x.yeni / x.eski - 1 : null, true)}</td>
        <td style="${td};color:#777">${m ? tl(m) : '—'}</td>
        <td style="${td}">${m && x.eski > 0 ? yz((x.eski - m) / x.eski) : '—'}</td>
        <td style="${td};font-weight:700">${m && x.yeni > 0 ? yz((x.yeni - m) / x.yeni) : '—'}</td></tr>`;
    });
    h += '</table>';
  });
  (oz.platformlar || []).filter((pl) => pl.satirlar?.length).forEach((pl) => {
    const girildi = oz.girildi?.[pl.anahtar];
    h += `<div style="margin:14px 16px 0;padding:6px 10px;background:${esc(pl.renk || '#555')};color:${esc(pl.yazi || '#fff')};font-weight:800;font-size:15px;border-radius:6px 6px 0 0">${esc(pl.ad)} · ${esc(pl.fiyatTuru || '')} · ${girildi ? 'platforma girildi ✓' : 'platforma girilecek'}</div>
      <table style="width:calc(100% - 32px);margin:0 16px;border-collapse:collapse">`;
    pl.satirlar.forEach((r, i) => {
      h += `<tr style="background:${i % 2 ? '#fafafa' : '#fff'}"><td style="${td};text-align:left;white-space:normal">${esc(r.ad)}</td><td style="${td}">${tl(r.eski)}</td><td style="${td};font-weight:800">${tl(r.yeni)}</td><td style="${td};color:#B3261E">${yz(r.eski > 0 ? r.yeni / r.eski - 1 : null, true)}</td></tr>`;
    });
    h += '</table>';
  });
  h += `<div style="padding:12px 16px;font-size:11px;color:#888">Hippos · Toplu Fiyat Güncelleme · ${esc(tarihSaat(new Date().toISOString()))}</div>`;
  el.innerHTML = h;
  return el;
}

export async function zamPng(p) {
  const el = sablon(p);
  document.body.appendChild(el);
  try {
    const yukseklik = el.offsetHeight;
    const scale = yukseklik * 2 > 30000 ? Math.max(1, 30000 / yukseklik) : 2;
    const canvas = await html2canvas(el, { backgroundColor: '#fff', scale });
    return await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
  } finally {
    document.body.removeChild(el);
  }
}

// Telefonda paylaş menüsü, bilgisayarda PNG indirme
export async function zamPaylas(p) {
  const blob = await zamPng(p);
  if (!blob) throw new Error('Görsel oluşturulamadı');
  const ad = `${String(p.ad || 'zam').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'zam'}.png`;
  const dosya = new File([blob], ad, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [dosya] })) {
    try {
      await navigator.share({ files: [dosya], title: p.ad || 'Zam' });
      return 'paylasildi';
    } catch (e) {
      if (e?.name === 'AbortError') return 'iptal';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = ad;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'indirildi';
}
