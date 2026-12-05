import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import StoreProductCard from './StoreProductCard';
import { apiRequest } from '../services/api';
import { addVariantToCart, isLoggedIn, quickAddVariant, toggleWishlist } from '../services/store';

// Keadaan kosong (wishlist / keranjang) + deretan produk rekomendasi dari GET /products
export default function StoreEmpty({ title, text, heading, showToast }) {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [wishIds, setWishIds] = useState([]);

  useEffect(() => {
    let cancelled = false;
    apiRequest('/products', { auth: 'customer', params: { per_page: 4, available: 1 } }).then((r) => {
      if (cancelled || !r.ok) return;
      const list = r.data || [];
      setProducts(list);
      setWishIds(list.filter((p) => p.is_wishlisted).map((p) => p.id));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const onWish = async (p) => {
    if (!isLoggedIn()) {
      navigate('/login');
      return;
    }
    const r = await toggleWishlist(p.id);
    if (!r.ok) {
      showToast?.('error', 'Something went wrong', r.message);
      return;
    }
    setWishIds((prev) => (r.data?.is_wishlisted ? [...new Set([...prev, p.id])] : prev.filter((id) => id !== p.id)));
  };

  const onQuickAdd = async (p) => {
    const v = quickAddVariant(p);
    if (!v) {
      navigate(`/product/${p.slug}`);
      return;
    }
    const r = await addVariantToCart(p, v, 1);
    if (r.ok) showToast?.('success', 'Added to cart', `${p.name} (${v.size}) is in your cart.`);
    else showToast?.('error', 'Something went wrong', r.message);
  };

  return (
    <div className="st-empty-wrap">
      <div className="st-empty-hero">
        <h2>{title}</h2>
        <p>{text}</p>
        <Link to="/shop" className="st-btn primary">Explore Products</Link>
      </div>
      {products.length > 0 && (
        <section>
          <h3 className="st-empty-heading">{heading}</h3>
          <div className="popular-grid">
            {products.map((p) => (
              <StoreProductCard key={p.id} product={p} isWishlisted={wishIds.includes(p.id)} onToggleWishlist={onWish} onQuickAdd={onQuickAdd} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
