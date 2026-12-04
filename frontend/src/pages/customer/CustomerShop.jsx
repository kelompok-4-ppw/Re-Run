import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import StoreProductCard from '../../components/StoreProductCard';
import StorePagination from '../../components/StorePagination';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, fetchCategories } from '../../services/api';
import { isLoggedIn, toggleWishlist } from '../../services/store';

const PER_PAGE = 12;
const BADGES = [
  { value: '', label: 'All Conditions' },
  { value: 'new', label: 'New' },
  { value: 'pre_loved', label: 'Pre-loved' },
  { value: 'limited', label: 'Limited' },
];
const SORTS = [
  { value: 'latest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
];

export default function CustomerShop() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const badge = params.get('badge') || '';
  const sort = params.get('sort') || 'latest';
  const available = params.get('available') === '1';
  const page = Number(params.get('page')) || 1;

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wishlistIds, setWishlistIds] = useState([]);
  const [notice, setNotice] = useState('');

  const setParam = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries({ page: '', ...changes }).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined || v === false) next.delete(k);
      else next.set(k, String(v));
    });
    setParams(next);
  };

  useEffect(() => {
    fetchCategories().then(setCategories);
  }, []);

  // GET /products (filter, sort, dan halaman diproses server)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    apiRequest('/products', {
      auth: 'customer',
      params: {
        search: q,
        category,
        badge,
        sort,
        available: available ? 1 : '',
        per_page: PER_PAGE,
        page,
      },
    }).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        setProducts([]);
        setMeta(null);
        setError(r.message);
        return;
      }
      const list = r.data || [];
      setProducts(list);
      setMeta(r.meta || null);
      setWishlistIds(list.filter((p) => p.is_wishlisted).map((p) => p.id));
    });
    return () => {
      cancelled = true;
    };
  }, [q, category, badge, sort, available, page]);

  const handleToggleWishlist = async (product) => {
    setNotice('');
    if (!isLoggedIn()) {
      navigate('/login');
      return;
    }
    const r = await toggleWishlist(product.id);
    if (!r.ok) {
      setNotice(r.message);
      return;
    }
    setWishlistIds((prev) =>
      r.data?.is_wishlisted ? [...new Set([...prev, product.id])] : prev.filter((id) => id !== product.id)
    );
  };

  const hasFilters = q || category || badge || available || sort !== 'latest';

  return (
    <div className="cust-page">
      <CustomerNavbar initialSearch={q} />

      <main className="st-main">
        <div className="cust-container">
          <div className="st-head">
            <div>
              <h1 className="section-heading">Shop Catalog</h1>
              <p className="section-sub">
                {q ? `Results for "${q}"` : 'Run-ready tees and pieces that deserve another story.'}
              </p>
            </div>
          </div>

          <div className="st-filter-bar">
            <div className="st-chips" role="group" aria-label="Category">
              <button type="button" className={`st-chip ${!category ? 'active' : ''}`} onClick={() => setParam({ category: '' })}>
                All
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`st-chip ${category === c.slug ? 'active' : ''}`}
                  onClick={() => setParam({ category: c.slug })}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div className="st-filter-controls">
              <select className="st-select" aria-label="Condition" value={badge} onChange={(e) => setParam({ badge: e.target.value })}>
                {BADGES.map((b) => (
                  <option key={b.value} value={b.value}>{b.label}</option>
                ))}
              </select>
              <select className="st-select" aria-label="Sort by" value={sort} onChange={(e) => setParam({ sort: e.target.value === 'latest' ? '' : e.target.value })}>
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
              <label className="st-check">
                <input type="checkbox" checked={available} onChange={(e) => setParam({ available: e.target.checked ? '1' : '' })} />
                In stock only
              </label>
              {hasFilters && (
                <button type="button" className="st-btn outline sm" onClick={() => setParams(new URLSearchParams())}>
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {notice && <div className="st-alert error" role="alert">{notice}</div>}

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
              <p>Try a different keyword or clear your filters.</p>
              <button type="button" className="st-btn primary" onClick={() => setParams(new URLSearchParams())}>View all products</button>
            </div>
          ) : (
            <>
              <p className="st-result-count">{meta?.total ?? products.length} products</p>
              <div className="popular-grid">
                {products.map((p) => (
                  <StoreProductCard
                    key={p.id}
                    product={p}
                    isWishlisted={wishlistIds.includes(p.id)}
                    onToggleWishlist={handleToggleWishlist}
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
