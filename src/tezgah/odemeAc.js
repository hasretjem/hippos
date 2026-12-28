// Masalar'daki "Ödeme Al" → satış ekranı açılınca ödeme penceresi kendiliğinden gelsin.
let istek = null;
export function odemeAcIste(masa) { istek = { masa, ts: Date.now() }; }
export const odemeAcBekliyor = (masa) => !!istek && istek.masa === masa && Date.now() - istek.ts < 10000;
export function odemeAcBitir() { istek = null; }
