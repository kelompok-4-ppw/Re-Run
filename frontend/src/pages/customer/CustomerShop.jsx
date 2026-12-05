import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import StoreProductCard from '../../components/StoreProductCard';
import StorePagination from '../../components/StorePagination';
import StorePageBand from '../../components/StorePageBand';
import StoreToast, { useToast } from '../../components/StoreToast';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, fetchCategories } from '../../services/api';
import { addVariantToCart, isLoggedIn, quickAddVariant, stockLevel, toggleWishlist } from '../../services/store';

const PER_PAGE = 8;
const AVAILABILITY = [
  { value: '', label: 'All' },
  { value: 'in', label: 'In Stock' },
  { value: 'low', label: 'Low Stock' },
  { value: 'out', label: 'Sold Out' },
];

// Mengambil seluruh produk (maks 50 per halaman API) supaya filter stok per produk bisa dihitung akurat
async function fetchAllProducts(params) {
  const all = [];
  let page = 1;
  let last = 1;
  do {
    // eslint-disable-next-line no-await-in-loop
    const r = await apiRequest('/products', { auth: 'customer', params: { ...params, per_page: 50, page } });
    if (!r.ok) return r;
    all.push(...(r.data || []));
    last = r.meta?.last_page || 1;
    page += 1;
  } while (page <= last && page <= 20);
  return { ok: true, data: all };
}

export default function CustomerShop() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [toast, showToast, closeToast] = useToast();

  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const badge = params.get('badge') || '';
  const stock = params.get('stock') || '';
  const page = Number(params.get('page')) || 1;

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]); // produk pada halaman yang tampil
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wishlistIds, setWishlistIds] = useState([]);
  const [searchInput, setSearchInput] = useState(q);

  const setParam = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries({ page: '', ...changes }).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) next.delete(k);
      else next.set(k, String(v));
    });
    setParams(next);
  };

  useEffect(() => {
    fetchCategories().then(setCategories);
  }, []);

  useEffect(() => setSearchInput(q), [q]);

  // GET /products. Tanpa filter stok: halaman dari server. Dengan filter stok: seluruh produk diambil lalu disaring.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const base = { search: q, category, badge };

    const run = async () => {
      if (!stock) {
        const r = await apiRequest('/products', { auth: 'customer', params: { ...base, per_page: PER_PAGE, page } });
        return r.ok ? { ok: true, list: r.data || [], meta: r.meta } : r;
      }
      const r = await fetchAllProducts(base);
      if (!r.ok) return r;
      const filtered = r.data.filter((p) => stockLevel(p) === stock);
      const start = (page - 1) * PER_PAGE;
      return {
        ok: true,
        list: filtered.slice(start, start + PER_PAGE),
        meta: {
          current_page: page,
          last_page: Math.max(1, Math.ceil(filtered.length / PER_PAGE)),
          per_page: PER_PAGE,
          total: filtered.length,
          from: filtered.length ? start + 1 : 0,
          to: Math.min(start + PER_PAGE, filtered.length),
        },
      };
    };

    run().then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        setProducts([]);
        setMeta(null);
        setError(r.message);
        return;
      }
      setProducts(r.list);
      setMeta(r.meta || null);
      setWishlistIds(r.list.filter((p) => p.is_wishlisted).map((p) => p.id));
    });
    return () => {
      cancelled = true;
    };
  }, [q, category, badge, stock, page]);

  const handleToggleWishlist = async (product) => {
    if (!isLoggedIn()) {
      navigate('/login');
      return;
    }
    const r = await toggleWishlist(product.id);
    if (!r.ok) {
      showToast('error', 'Something went wrong', r.message);
      return;
    }
    setWishlistIds((prev) =>
      r.data?.is_wishlisted ? [...new Set([...prev, product.id])] : prev.filter((id) => id !== product.id)
    );
  };

  const handleQuickAdd = async (product) => {
    const variant = quickAddVariant(product);
    if (!variant) {
      navigate(`/product/${product.slug}`); // beberapa ukuran tersedia: pilih ukuran di halaman detail
      return;
    }
    const r = await addVariantToCart(product, variant, 1);
    if (r.ok) showToast('success', 'Added to cart', `${product.name} (${variant.size}) is in your cart.`);
    else showToast('error', 'Something went wrong', r.message);
  };

  const submitSearch = (e) => {
    e.preventDefault();
    setParam({ q: searchInput.trim() });
  };

  const activeCategory = categories.find((c) => c.slug === category);
  const showing = meta
    ? meta.total === 0
      ? 'No products found'
      : `Showing ${meta.from ?? (meta.current_page - 1) * meta.per_page + 1}–${meta.to ?? Math.min(meta.current_page * meta.per_page, meta.total)} of ${meta.total} products`
    : ' ';

  return (
    <div className="cust-page">
      <CustomerNavbar initialSearch={q} />
      <StoreToast toast={toast} onClose={closeToast} />

      <StorePageBand
        crumbs={[{ label: 'Home', to: '/home' }, { label: 'Shop' }]}
        title="Shop All Tees"
        sub={loading ? 'Loading products...' : showing}
        actions={
          <form className="st-band-search" onSubmit={submitSearch} role="search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              placeholder="Search your favorite products..."
              aria-label="Search products"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </form>
        }
      />

      <main className="st-main">
        <div className="cust-container">
          <div className="st-avail" role="group" aria-label="Availability">
            <span className="st-avail-label">Availability</span>
            {AVAILABILITY.map((a) => (
              <button key={a.value} type="button" className={`st-chip ${stock === a.value ? 'active' : ''}`} aria-pressed={stock === a.value} onClick={() => setParam({ stock: a.value })}>
                {a.label}
              </button>
            ))}
            {badge && (
              <button type="button" className="st-chip tag" onClick={() => setParam({ badge: '' })} aria-label={`Remove filter ${badge}`}>
                {{ new: 'New Arrivals', pre_loved: 'Pre-loved', limited: 'Limited Edition' }[badge] || badge} &times;
              </button>
            )}
            {activeCategory && (
              <button type="button" className="st-chip tag" onClick={() => setParam({ category: '' })} aria-label={`Remove category ${activeCategory.name}`}>
                {activeCategory.name} &times;
              </button>
            )}
          </div>

          {loading ? (
            <div className="st-skeleton-grid" aria-busy="true" aria-label="Loading products">
              {Array.from({ length: 8 }).map((_, i) => <div key={i} className="st-skeleton" />)}
            </div>
          ) : error ? (
            <div className="st-alert error" role="alert">
              {error}
              <button type="button" onClick={() => setParams(new URLSearchParams(params))}>Retry</button>
            </div>
          ) : products.length === 0 ? (
            <div className="st-empty">
              <h3>No products found</h3>
              <p>Try a different keyword or availability filter.</p>
              <button type="button" className="st-btn primary" onClick={() => setParams(new URLSearchParams())}>View all products</button>
            </div>
          ) : (
            <>
              <div className="popular-grid">
                {products.map((p) => (
                  <StoreProductCard
                    key={p.id}
                    product={p}
                    isWishlisted={wishlistIds.includes(p.id)}
                    onToggleWishlist={handleToggleWishlist}
                    onQuickAdd={handleQuickAdd}
                  />
                ))}
              </div>
              <StorePagination meta={meta} onChange={(n) => setParam({ page: n })} />
            </>
          )}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}
