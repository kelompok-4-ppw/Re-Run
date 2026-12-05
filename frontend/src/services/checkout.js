import { CART_KEY, PROMO_KEY, notifyStoreUpdated } from './store';

// Pilihan metode bayar sesuai Figma (nilai `id` = enum payment_method di POST /checkout)
export const METHOD_GROUPS = [
  {
    key: 'qris',
    title: 'QRIS',
    cols: 1,
    options: [{ id: 'qris', badge: 'QRIS', name: 'QRIS', desc: 'All e-wallets & mobile banking' }],
  },
  {
    key: 'va',
    title: 'Virtual Account',
    cols: 2,
    options: [
      { id: 'va_bca', badge: 'BCA', name: 'BCA Virtual Account', desc: 'Verified automatically' },
      { id: 'va_bni', badge: 'BNI', name: 'BNI Virtual Account', desc: 'Verified automatically' },
      { id: 'va_bri', badge: 'BRI', name: 'BRI Virtual Account', desc: 'Verified automatically' },
      { id: 'va_mandiri', badge: 'MDR', name: 'Mandiri Bill Payment', desc: 'Verified automatically' },
    ],
  },
  {
    key: 'ewallet',
    title: 'E-Wallet',
    cols: 2,
    options: [
      { id: 'gopay', badge: 'GP', name: 'GoPay', desc: 'Pay in app' },
      { id: 'ovo', badge: 'OVO', name: 'OVO', desc: 'Pay in app' },
      { id: 'dana', badge: 'DANA', name: 'DANA', desc: 'Pay in app' },
      { id: 'shopeepay', badge: 'SPay', name: 'ShopeePay', desc: 'Pay in app' },
    ],
  },
];

export const ALL_METHODS = METHOD_GROUPS.flatMap((g) => g.options);
export const methodInfo = (id) => ALL_METHODS.find((m) => m.id === id) || { id, badge: '?', name: id || 'Payment' };

// Layout halaman Payment mengikuti payment_flow backend: OVO & DANA dibuat sebagai QRIS
export function flowOf(method) {
  if (method === 'qris' || method === 'ovo' || method === 'dana') return 'qris';
  if (method && method.startsWith('va_')) return 'va';
  return 'ewallet';
}

export const BANK_GUIDES = {
  va_bca: [
    { title: 'ATM BCA', text: 'Insert your card, choose Other Transactions › Transfer › BCA Virtual Account, enter the number above, and confirm.' },
    { title: 'm-BCA (mobile)', text: 'Open m-BCA, choose m-Transfer › BCA Virtual Account, enter the number above, then confirm with your PIN.' },
    { title: 'KlikBCA (internet banking)', text: 'Log in to KlikBCA, choose Transfer Funds › BCA Virtual Account, enter the number above, and confirm.' },
  ],
  va_bni: [
    { title: 'ATM BNI', text: 'Insert your card, choose Other Menu › Transfer › Virtual Account Billing, enter the number above, and confirm.' },
    { title: 'BNI Mobile Banking', text: 'Open BNI Mobile Banking, choose Transfer › Virtual Account Billing, enter the number above, and confirm.' },
    { title: 'BNI Internet Banking', text: 'Log in, choose Transfer › Virtual Account Billing, enter the number above, and confirm.' },
  ],
  va_bri: [
    { title: 'ATM BRI', text: 'Insert your card, choose Other Transactions › Payment › Others › BRIVA, enter the number above, and confirm.' },
    { title: 'BRImo (mobile)', text: 'Open BRImo, choose BRIVA, enter the number above, and confirm with your PIN.' },
    { title: 'Internet Banking BRI', text: 'Log in, choose Payment › BRIVA, enter the number above, and confirm.' },
  ],
  va_mandiri: [
    { title: 'ATM Mandiri', text: 'Insert your card, choose Pay/Buy › Multipayment, enter the company code and the bill key above, and confirm.' },
    { title: 'Livin’ by Mandiri', text: 'Open Livin’, choose Pay › Multipayment, enter the company code and the bill key above, and confirm.' },
    { title: 'Mandiri Internet Banking', text: 'Log in, choose Payment › Multipayment, enter the company code and the bill key above, and confirm.' },
  ],
};

// Hapus keranjang tamu & promo setelah pembayaran lunas (keranjang akun dikosongkan oleh backend)
export function clearCartAfterPaid() {
  try {
    localStorage.removeItem(CART_KEY);
    sessionStorage.removeItem(PROMO_KEY);
  } catch {
    // Abaikan jika storage tidak tersedia
  }
  notifyStoreUpdated();
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(String(text));
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = String(text);
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}
