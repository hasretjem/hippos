import { useEffect, useState } from 'react';

// Yüklü faturaların en yeni fatura tarihi ve son yükleme zamanı. "yenile" değişince tekrar okunur.
export function useSonFatura(yenile = 0) {
  const [bilgi, setBilgi] = useState(null);
  useEffect(() => {
    let iptal = false;
    fetch('/api/recete?resource=xmlSonTarih')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => !iptal && j && setBilgi(j))
      .catch(() => {});
    return () => {
      iptal = true;
    };
  }, [yenile]);
  return bilgi;
}

export const tarihGoster = (t) => (t ? `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}` : '—');
export const zamanGoster = (z) =>
  z ? new Date(z).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

// Ayarlar'daki Fatura Girişi butonu için tek satır
export default function SonFaturaSatiri() {
  const b = useSonFatura();
  if (!b || !b.sonFatura) return null;
  return <span className="st-action-sub st-son-fatura">Son fatura: {tarihGoster(b.sonFatura)}</span>;
}
