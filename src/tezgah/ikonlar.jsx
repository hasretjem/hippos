// Bardak ikonları: büyük çay kulplu, küçük çay ince belli, kahve fincan. Çayın rengi açık/normal/demli.
const INK = '#1F2326';
export const CAY_RENK = { Açık: '#E0762A', Normal: '#A8260F', Demli: '#4A0F08' };
export function BuyukCay({ renk = CAY_RENK.Normal, en = 34 }) {
  return (
    <svg aria-hidden="true" width={en} height={en * 0.94} viewBox="0 0 36 34" style={{ flexShrink: 0 }}>
      <path d="M25 9h4.5c2.5 0 4 1.700 4 4v5c0 2.500-1.700 4.200-4.200 4.200H25" fill="none" stroke={INK} strokeWidth="3.2" />
      <path d="M3 2.500h23v24c0 3-2 5-5 5H8c-3 0-5-2-5-5z" fill="#FFFFFF" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M6 9h17v17.200c0 1.500-.9 2.300-2.300 2.300H8.300C6.900 28.500 6 27.700 6 26.200z" fill={renk} />
    </svg>
  );
}
export function KucukCay({ renk = CAY_RENK.Normal, en = 20 }) {
  return (
    <svg aria-hidden="true" width={en} height={en * 1.3} viewBox="0 0 22 28" style={{ flexShrink: 0 }}>
      <path d="M5.500 2h11c0 4.500-2.200 6-2.200 9 0 3.500 2.700 5 2.700 9 0 2.600-1.400 4-3.200 4H8.200C6.400 24 5 22.600 5 20c0-4 2.700-5.500 2.700-9 0-3-2.200-4.500-2.200-9z" fill={renk} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M2 26.500h18" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
export function Fincan({ en = 28 }) {
  return (
    <svg aria-hidden="true" width={en} height={en * 0.82} viewBox="0 0 34 28" style={{ flexShrink: 0 }}>
      <path d="M23 7h3.500c2.300 0 3.800 1.500 3.800 3.600s-1.500 3.700-3.800 3.700H22" fill="none" stroke={INK} strokeWidth="2.6" />
      <path d="M4 4.500h20c0 10-2.500 16-7 16h-6c-4.500 0-7-6-7-16z" fill="#FFFFFF" stroke={INK} strokeWidth="2.3" strokeLinejoin="round" />
      <ellipse cx="14" cy="5.500" rx="9.600" ry="3" fill="#4A2412" stroke={INK} strokeWidth="1.6" />
      <path d="M2 25h25" stroke={INK} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
// İçecek türüne göre ikon: b büyük çay, k küçük çay, h kahve ve diğer sıcak
export function IcecekIkon({ x, oran = 1 }) {
  if (x.t === 'b') return <BuyukCay renk={CAY_RENK[x.ad]} en={33 * oran} />;
  if (x.t === 'k') return <KucukCay renk={CAY_RENK[x.ad]} en={20 * oran} />;
  return <Fincan en={28 * oran} />;
}
