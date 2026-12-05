import { apiRequest, resolveImageUrl } from './api';

// ---------------------------------------------------------------------------
// Helper storefront customer: sesi, keranjang tamu, wishlist, label status.
// Semua data akun (keranjang, wishlist, pesanan) berasal dari API; hanya keranjang TAMU
// yang disimpan di browser (localStorage 'rerun_customer_cart'), sesuai kontrak backend:
// guest checkout mengirim items[] sendiri dan promo guest mengirim `subtotal`.
// ---------------------------------------------------------------------------

export const CART_KEY = 'rerun_customer_cart';
export const PROMO_KEY = 'rerun_cart_promo';

export const isLoggedIn = () => Boolean(localStorage.getItem('rerun_customer_token'));

export const notifyStoreUpdated = () => window.dispatchEvent(new Event('rerun-store-updated'));

export const BADGE_MAP = {
  new: { label: 'NEW', className: 'new' },
  pre_loved: { label: 'PRE-LOVED', className: 'preloved' },
  limited: { label: 'LIMITED', className: 'limited' },
};

export const ORDER_STATUS_LABEL = {
  pending: 'Pending',
  processing: 'Processing',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const PAYMENT_STATUS_LABEL = {
  unpaid: 'Unpaid',
  paid: 'Paid',
  expired: 'Expired',
  failed: 'Failed',
  refunded: 'Refunded',
};

export const PAYMENT_METHOD_LABEL = {
  qris: 'QRIS',
  va_bca: 'BCA Virtual Account',
  va_bni: 'BNI Virtual Account',
  va_bri: 'BRI Virtual Account',
  va_mandiri: 'Mandiri Bill Payment',
  gopay: 'GoPay',
  shopeepay: 'ShopeePay',
  ovo: 'OVO (QRIS)',
  dana: 'DANA (QRIS)',
};

export function formatDateTime(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function productImage(product) {
  return resolveImageUrl(product?.primary_image?.image_url || product?.primary_image?.image_path);
}

// ----- Keranjang tamu (client-side) -----------------------------------------
export function readGuestCart() {
  try {
    const list = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    return Array.isArray(list) ? list.filter((i) => i && i.variantId) : [];
  } catch {
    return [];
  }
}

export function writeGuestCart(items) {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
  } catch {
    // Abaikan jika storage penuh
  }
  notifyStoreUpdated();
}

// item: { variantId, productId, slug, name, price, size, image, stock }; mengembalikan false jika melebihi stok
export function addToGuestCart(item, quantity) {
  const items = readGuestCart();
  const existing = items.find((i) => i.variantId === item.variantId);
  const nextQty = (existing ? existing.qty : 0) + quantity;
  if (nextQty > item.stock) return false;
  if (existing) {
    existing.qty = nextQty;
    existing.stock = item.stock;
  } else {
    items.push({ ...item, qty: quantity });
  }
  writeGuestCart(items);
  return true;
}

// Setelah login/register: pindahkan keranjang tamu ke keranjang akun lewat POST /cart/items
export async function mergeGuestCartIntoAccount() {
  const items = readGuestCart();
  if (items.length === 0) return;
  const remaining = [];
  for (const item of items) {
    const r = await apiRequest('/cart/items', {
      method: 'POST',
      auth: 'customer',
      body: { product_variant_id: item.variantId, quantity: item.qty },
    });
    if (!r.ok && r.status === 0) remaining.push(item); // jaringan gagal: simpan untuk dicoba lagi
  }
  writeGuestCart(remaining);
}

// ----- Wishlist -------------------------------------------------------------
// Cache localStorage hanya mencerminkan GET /wishlist agar badge navbar tidak perlu menunggu.
export async function refreshWishlistCache() {
  const r = await apiRequest('/wishlist', { auth: 'customer' });
  if (r.ok && Array.isArray(r.data)) {
    try {
      localStorage.setItem('rerun_customer_wishlist', JSON.stringify(r.data));
    } catch {
      // Abaikan jika storage penuh
    }
    notifyStoreUpdated();
  }
  return r;
}

export async function toggleWishlist(productId) {
  const r = await apiRequest('/wishlist/toggle', {
    method: 'POST',
    auth: 'customer',
    body: { product_id: productId },
  });
  if (r.ok) await refreshWishlistCache();
  return r;
}

// ----- Stok & tambah ke keranjang (dipakai Shop, Detail, Wishlist) ------------
export const LOW_STOCK_LIMIT = 5;

export function totalStock(product) {
  if (typeof product?.total_stock === 'number') return product.total_stock;
  return (product?.variants || []).reduce((sum, v) => sum + (v.stock || 0), 0);
}

// 'in' | 'low' | 'out' untuk filter Availability di halaman Shop
export function stockLevel(product) {
  const total = totalStock(product);
  if (total <= 0) return 'out';
  return total <= LOW_STOCK_LIMIT ? 'low' : 'in';
}

// Tambah satu varian ke keranjang (akun lewat POST /cart/items, tamu di browser)
export async function addVariantToCart(product, variant, quantity = 1) {
  if (isLoggedIn()) {
    const r = await apiRequest('/cart/items', {
      method: 'POST',
      auth: 'customer',
      body: { product_variant_id: variant.id, quantity },
    });
    if (!r.ok) return { ok: false, message: r.message };
    notifyStoreUpdated();
    return { ok: true };
  }
  const ok = addToGuestCart(
    {
      variantId: variant.id,
      productId: product.id,
      slug: product.slug,
      name: product.name,
      price: product.base_price,
      size: variant.size,
      image: productImage(product),
      stock: variant.stock,
    },
    quantity
  );
  return ok ? { ok: true } : { ok: false, message: `Only ${variant.stock} left in size ${variant.size}. Check your cart.` };
}

// Quick Add: kalau hanya ada satu ukuran tersedia, langsung ditambahkan; kalau lebih, pelanggan memilih ukuran di halaman detail.
export function quickAddVariant(product) {
  const open = (product?.variants || []).filter((v) => v.stock > 0);
  return open.length === 1 ? open[0] : null;
}

// Kode SKU di database per varian (mis. RR-SS-001-M); tabel admin menampilkan kode produknya (RR-SS-001)
export function productCode(sku, size) {
  if (!sku) return '-';
  if (size) {
    const suffix = `-${String(size).replace(/\s+/g, '').toUpperCase()}`;
    if (sku.toUpperCase().endsWith(suffix)) return sku.slice(0, -suffix.length);
  }
  return sku.replace(/-(XXS|XS|S|M|L|XL|XXL|ALLSIZE)$/i, '');
}

// size_guide berformat "S: ... | M: ... | L: ..."; ambil bagian untuk ukuran terpilih (jika formatnya berbeda, tampilkan apa adanya)
export function measurementFor(sizeGuide, size) {
  if (!sizeGuide) return '';
  const parts = String(sizeGuide).split('|').map((x) => x.trim()).filter(Boolean);
  const keyed = parts.map((x) => x.match(/^([A-Za-z ]{1,8}):\s*(.+)$/)).filter(Boolean);
  if (keyed.length < 2 || keyed.length !== parts.length) return sizeGuide;
  if (!size) return sizeGuide;
  const hit = keyed.find((m) => m[1].trim().toUpperCase() === String(size).toUpperCase());
  return hit ? hit[2] : sizeGuide;
}
