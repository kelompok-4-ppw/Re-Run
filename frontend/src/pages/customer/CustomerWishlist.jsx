import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import StoreProductCard from '../../components/StoreProductCard';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest } from '../../services/api';
import { isLoggedIn, toggleWishlist } from '../../services/store';

export default function CustomerWishlist() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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
    setNotice('');
    const r = await toggleWishlist(product.id);
    if (!r.ok) {
      setNotice(r.message);
      return;
    }
    if (!r.data?.is_wishlisted) {
      setProducts((prev) => prev.filter((p) => p.id !== product.id));
    }
  };

  return (
    <div className="cust-page">
      <CustomerNavbar />

      <main className="st-main">
        <div className="cust-container">
          <div className="st-head">
            <div>
              <h1 className="section-heading">Saved Wishlist</h1>
              <p className="section-sub">
                {loading ? 'Loading your saved pieces...' : `${products.length} saved ${products.length === 1 ? 'piece' : 'pieces'}`}
              </p>
            </div>
          </div>

          {notice && <div className="st-alert error" role="alert">{notice}</div>}

          {loading ? (
            <div className="st-skeleton-grid" aria-busy="true">
              {Array.from({ length: 4 }).map((_, i) => <div key={i} className="st-skeleton" />)}
            </div>
          ) : error ? (
            <div className="st-alert error" role="alert">{error}</div>
          ) : products.length === 0 ? (
            <div className="st-empty">
              <h3>Your wishlist is empty</h3>
              <p>Tap the heart on any product to save it here.</p>
              <Link to="/shop" className="st-btn primary">Browse the Shop</Link>
            </div>
          ) : (
            <div className="popular-grid">
              {products.map((p) => (
                <StoreProductCard key={p.id} product={p} isWishlisted onToggleWishlist={handleRemove} />
              ))}
            </div>
          )}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}
