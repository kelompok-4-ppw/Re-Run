const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

export const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(amount || 0);

const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

export function resolveImageUrl(path) {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  if (String(path).startsWith('/storage/')) return `${API_ORIGIN}${path}`;
  return `${API_ORIGIN}/storage/${String(path).replace(/^\/+/, '')}`;
}

// Ubah bentuk produk dari API (/products) ke bentuk yang dipakai komponen (ProductCard, dll).
export function normalizeProduct(p) {
  if (!p || p.base_price === undefined) return p;
  return {
    ...p,
    price: p.base_price,
    category: p.category?.name ?? p.category ?? '',
    image: resolveImageUrl(p.primary_image?.image_path),
  };
}

export async function fetchProducts(params = {}) {
  const r = await apiRequest('/products', { params, auth: 'customer' });
  if (!r.ok) return { data: [], error: r.message };
  return { data: (r.data || []).map(normalizeProduct), meta: r.meta };
}

// ---------------------------------------------------------------------------
// Helper request ke API (membaca pembungkus ApiResponse: { status, message, data, meta, errors })
// ---------------------------------------------------------------------------
export const NETWORK_ERROR_MESSAGE = 'Cannot reach the server. Please check your connection and try again.';

export function firstErrorMessage(json, fallback) {
  if (json?.errors && typeof json.errors === 'object') {
    const first = Object.values(json.errors).flat()[0];
    if (first) return String(first);
  }
  return json?.message || fallback;
}

/**
 * Request ke API. Tidak pernah mengembalikan data palsu:
 * - jaringan gagal  -> { ok: false, status: 0, message: NETWORK_ERROR_MESSAGE }
 * - HTTP error      -> { ok: false, status, message, errors, json }
 * - sukses          -> { ok: true, status, data, meta, message, json }
 * `auth` = 'admin' | 'customer' menyisipkan Bearer token dari localStorage.
 * Jika admin menerima 401, token dihapus dan halaman diarahkan ke /admin/login;
 * jika customer menerima 401, token dihapus dan halaman diarahkan ke /login.
 */
export async function apiRequest(path, { method = 'GET', params, body, auth } = {}) {
  const query = params
    ? new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
      ).toString()
    : '';
  const headers = { Accept: 'application/json' };
  const tokenKey = auth === 'admin' ? 'rerun_admin_token' : auth === 'customer' ? 'rerun_customer_token' : null;
  const token = tokenKey ? localStorage.getItem(tokenKey) : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload = body;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}${query ? `?${query}` : ''}`, { method, headers, body: payload });
  } catch {
    return { ok: false, status: 0, message: NETWORK_ERROR_MESSAGE };
  }

  const json = await res.json().catch(() => null);

  if (res.status === 401 && auth === 'admin') {
    localStorage.removeItem('rerun_admin_token');
    window.location.assign('/admin/login');
  }
  if (res.status === 401 && auth === 'customer') {
    localStorage.removeItem('rerun_customer_token');
    localStorage.removeItem('rerun_customer_user');
    window.location.assign('/login');
  }

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      message: firstErrorMessage(json, `Request failed (${res.status}).`),
      errors: json?.errors,
      json,
    };
  }
  return { ok: true, status: res.status, data: json?.data, meta: json?.meta, message: json?.message, json };
}

export async function fetchCategories() {
  const r = await apiRequest('/categories');
  return r.ok && Array.isArray(r.data) ? r.data : [];
}
