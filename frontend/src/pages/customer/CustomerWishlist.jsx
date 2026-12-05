import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import StoreProductCard from '../../components/StoreProductCard';
import StorePageBand from '../../components/StorePageBand';
import StoreEmpty from '../../components/StoreEmpty';
import StoreToast, { useToast } from '../../components/StoreToast';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest } from '../../services/api';
import { addVariantToCart, isLoggedIn, quickAddVariant, toggleWishlist } from '../../services/store';

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <polyline points="3 6 5 6 21 6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 6l-1 14H6L5 6M10 11v6M14 11v6M9 6V4h6v2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function CustomerWishlist() {
  const navigate = useNavigate();
  const [toast, showToast, closeToast] = useToast();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate('/login', { replace: true });
      return undefined;
    }
    let cancelled = false;
    // GET /wishlist
    apiRequest('/wishlist', { auth: 'customer' }).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setProducts(r.data || []);
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const handleRemove = async (product) => {
    const r = await toggleWishlist(product.id);
    if (!r.ok) {
      showToast('error', 'Something went wrong', r.message);
      return;
    }
    if (!r.data?.is_wishlisted) setProducts((prev) => prev.filter((p) => p.id !== product.id));
  };

  // Add to Cart per kartu: satu ukuran tersedia langsung masuk keranjang, selain itu pilih ukuran di halaman detail
  const handleAdd = async (product) => {
    const variant = quickAddVariant(product);
    if (!variant) {
      navigate(`/product/${product.slug}`);
      return;
    }
    const r = await addVariantToCart(product, variant, 1);
    if (r.ok) showToast('success', 'Added to cart', `${product.name} (${variant.size}) is in your cart.`);
    else showToast('error', 'Something went wrong', r.message);
  };

  // POST /wishlist/toggle untuk tiap produk (tidak ada endpoint "hapus semua")
  const handleClearAll = async () => {
    if (!window.confirm('Remove all items from your wishlist?')) return;
    setBusy(true);
    let failed = 0;
    for (const p of products) {
      // eslint-disable-next-line no-await-in-loop
      const r = await toggleWishlist(p.id);
      if (r.ok && !r.data?.is_wishlisted) setProducts((prev) => prev.filter((x) => x.id !== p.id));
      else failed += 1;
    }
    setBusy(false);
    if (failed) showToast('error', 'Something went wrong', `${failed} item(s) could not be removed.`);
  };

  // Add All to Cart: hanya produk dengan satu ukuran tersedia yang bisa langsung dimasukkan
  const handleAddAll = async () => {
    setBusy(true);
    let added = 0;
    let needSize = 0;
    let soldOut = 0;
    let lastError = '';
    for (const p of products) {
      const open = (p.variants || []).filter((v) => v.stock > 0);
      if (open.length === 0) {
        soldOut += 1;
      } else if (open.length > 1) {
        needSize += 1;
      } else {
        // eslint-disable-next-line no-await-in-loop
        const r = await addVariantToCart(p, open[0], 1);
        if (r.ok) added += 1;
        else lastError = r.message;
      }
    }
    setBusy(false);
    if (lastError) {
      showToast('error', 'Something went wrong', lastError);
      return;
    }
    const parts = [];
    if (needSize) parts.push(`${needSize} need a size, open the item to choose one`);
    if (soldOut) parts.push(`${soldOut} sold out`);
    showToast(added ? 'success' : 'error', added ? `${added} item${added > 1 ? 's' : ''} added to cart` : 'Nothing added', parts.join(' · '));
  };

  const empty = !loading && !error && products.length === 0;

  return (
    <div className="cust-page">
      <CustomerNavbar />
      <StoreToast toast={toast} onClose={closeToast} />

      <StorePageBand
        crumbs={[{ label: 'Home', to: '/home' }, { label: 'Wishlist' }]}
        title="My Wishlist"
        sub={loading ? 'Loading your saved items...' : `${products.length} saved ${products.length === 1 ? 'item' : 'items'}`}
        actions={
          products.length > 0 && (
            <>
              <button type="button" className="st-text-btn" disabled={busy} onClick={handleClearAll}><TrashIcon />Clear all</button>
              <button type="button" className="st-btn primary" disabled={busy} onClick={handleAddAll}>Add All to Cart</button>
            </>
          )
        }
      />

      <main className="st-main">
        <div className="cust-container">
          {loading ? (
            <div className="st-skeleton-grid" aria-busy="true">
              {Array.from({ length: 4 }).map((_, i) => <div key={i} className="st-skeleton" />)}
            </div>
          ) : error ? (
            <div className="st-alert error" role="alert">{error}</div>
          ) : empty ? (
            <StoreEmpty
              title="Your wishlist is empty."
              text="Tap the heart on any running tee to save it here for later."
              heading="You might like"
              showToast={showToast}
            />
          ) : (
            <div className="popular-grid">
              {products.map((p) => {
                const soldOut = !(p.variants || []).some((v) => v.stock > 0);
                return (
                  <StoreProductCard
                    key={p.id}
                    product={p}
                    isWishlisted
                    onToggleWishlist={handleRemove}
                    footer={
                      soldOut ? (
                        <button type="button" className="st-card-btn" disabled>Sold Out</button>
                      ) : (
                        <button type="button" className="st-card-btn" onClick={() => handleAdd(p)}>Add to Cart</button>
                      )
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}
