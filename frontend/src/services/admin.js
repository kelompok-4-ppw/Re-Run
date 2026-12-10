// Helper kecil untuk halaman admin (Dashboard, Orders, Order Detail)

export const capitalize = (v) => (v ? String(v).charAt(0).toUpperCase() + String(v).slice(1) : '');

// "20 Nov 2026"
export function formatAdminDate(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

// "20 Nov 2026, 14:32"
export function formatAdminDateTime(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  const date = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${date}, ${time}`;
}

// YYYY-MM-DD (waktu lokal) untuk parameter date_from / date_to
export function toDateParam(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function daysAgoParam(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toDateParam(d);
}

export const formatNumber = (n) => Number(n || 0).toLocaleString('id-ID');
