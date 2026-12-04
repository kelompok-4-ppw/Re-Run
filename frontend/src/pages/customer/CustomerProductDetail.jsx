import { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import StoreProductCard, { TshirtSilhouette, HeartIcon } from '../../components/StoreProductCard';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, formatRupiah, resolveImageUrl } from '../../services/api';
import {
  BADGE_MAP,
  addToGuestCart,
  isLoggedIn,
  notifyStoreUpdated,
  productImage,
  toggleWishlist,
} from '../../services/store';

export default function CustomerProductDetail() {
  const { id: slug } = useParams();
  const navigate = useNavigate();

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const [activeImage, setActiveImage] = useState(0);
  const [variantId, setVariantId] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'error' | 'success', text }
  const [wishlistIds, setWishlistIds] = useState([]);
  const [openAcc, setOpenAcc] = useState('size_guide');

  // GET /products/{slug}
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setNotFound(false);
    setProduct(null);
    setVariantId(null);
    setQuantity(1);
    setActiveImage(0);
    setFeedback(null);
    apiRequest(`/products/${encodeURIComponent(slug)}`, { auth: 'customer' }).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        if (r.status === 404) setNotFound(true);
        else setError(r.message);
        return;
      }
      const p = r.data?.product;
      const rel = r.data?.related_products || [];
      setProduct(p);
      setRelated(rel);
      setWishlistIds([p, ...rel].filter((x) => x?.is_wishlisted).map((x) => x.id));
    });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const variant = product?.variants?.find((v) => v.id === variantId) || null;
  const images = (product?.images || []).map((img) => resolveImageUrl(img.image_url || img.image_path)).filter(Boolean);
  const badge = product ? BADGE_MAP[product.badge] : null;

  const selectVariant = (v) => {
    setVariantId(v.id);
    setQuantity(1);
    setFeedback(null);
  };

  const handleToggleWishlist = async (target) => {
    setFeedback(null);
    if (!isLoggedIn()) {
      navigate('/login');
      return;
    }
    const r = await toggleWishlist(target.id);
    if (!r.ok) {
      setFeedback({ type: 'error', text: r.message });
      return;
    }
    setWishlistIds((prev) =>
      r.data?.is_wishlisted ? [...new Set([...prev, target.id])] : prev.filter((x) => x !== target.id)
    );
  };

  const handleAddToCart = async () => {
    if (!variant) {
      setFeedback({ type: 'error', text: 'Please select a size first.' });
      return;
    }
    setFeedback(null);
    setAdding(true);

    if (isLoggedIn()) {
      // POST /cart/items
      const r = await apiRequest('/cart/items', {
        method: 'POST',
        auth: 'customer',
        body: { product_variant_id: variant.id, quantity },
      });
      setAdding(false);
      if (!r.ok) {
        setFeedback({ type: 'error', text: r.message });
        return;
      }
      notifyStoreUpdated();
    } else {
      // Keranjang tamu disimpan di browser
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
      setAdding(false);
      if (!ok) {
        setFeedback({ type: 'error', text: `Only ${variant.stock} left in size ${variant.size}. Check your cart.` });
        return;
      }
    }
    setFeedback({ type: 'success', text: `${product.name} (${variant.size}) added to your cart.` });
  };

  const accordion = product
    ? [
        { key: 'size_guide', title: 'Size Guide', body: product.size_guide },
        { key: 'care', title: 'Care Instructions', body: product.care_instructions },
        { key: 'shipping', title: 'Shipping & Returns', body: product.shipping_return_info },
      ].filter((a) => a.body)
    : [];

  const meta = product
    ? [
        ['Condition', product.condition],
        ['Material', product.material],
        ['Fit', product.fit],
      ].filter(([, value]) => value)
    : [];

  return (
    <div className="cust-page">
      <CustomerNavbar />

      <main className="st-main">
        <div className="cust-container">
          {loading ? (
            <div className="st-detail-grid" aria-busy="true">
              <div className="st-skeleton" />
              <div className="st-skeleton" style={{ aspectRatio: '1 / 0.8' }} />
            </div>
          ) : notFound ? (
            <div className="st-empty">
              <h3>Product not found</h3>
              <p>This product may have been removed or the link is incorrect.</p>
              <Link to="/shop" className="st-btn primary">Back to Shop</Link>
            </div>
          ) : error ? (
            <div className="st-alert error" role="alert">{error}</div>
          ) : product ? (
            <>
              <nav className="st-breadcrumb" aria-label="Breadcrumb">
                <Link to="/shop">Shop</Link>
                {product.category && (
                  <>
                    <span>/</span>
                    <Link to={`/shop?category=${product.category.slug}`}>{product.category.name}</Link>
                  </>
                )}
                <span>/</span>
                {product.name}
              </nav>

              <div className="st-detail-grid">
                <div>
                  <div className="st-gallery-main">
                    <TshirtSilhouette size={140} />
                    {images[activeImage] && (
                      <img
                        src={images[activeImage]}
                        alt={product.name}
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    )}
                    {badge && <span className={`guest-prod-badge ${badge.className}`}>{badge.label}</span>}
                  </div>
                  {images.length > 1 && (
                    <div className="st-thumbs">
                      {images.map((src, i) => (
                        <button
                          key={src}
                          type="button"
                          className={`st-thumb ${i === activeImage ? 'active' : ''}`}
                          aria-label={`Show image ${i + 1}`}
                          onClick={() => setActiveImage(i)}
                        >
                          <img src={src} alt="" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <span className="section-eyebrow">{product.category?.name || 'Re-Run'}</span>
                  <h1 className="st-detail-title">{product.name}</h1>
                  <div className="st-detail-price">{formatRupiah(product.base_price)}</div>
                  {product.description && <p className="st-detail-desc">{product.description}</p>}

                  {meta.length > 0 && (
                    <dl className="st-meta-list">
                      {meta.map(([label, value]) => (
                        <div key={label} className="st-meta-item">
                          <dt>{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  <span className="st-label" id="size-label">Select Size</span>
                  <div className="st-sizes" role="group" aria-labelledby="size-label">
                    {(product.variants || []).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        disabled={v.stock <= 0}
                        className={`st-size-btn ${v.id === variantId ? 'active' : ''}`}
                        aria-pressed={v.id === variantId}
                        onClick={() => selectVariant(v)}
                      >
                        {v.size}
                      </button>
                    ))}
                  </div>
                  <p className={`st-stock-note ${variant && variant.stock <= (variant.low_stock_threshold ?? 5) ? 'warn' : ''}`}>
                    {!product.is_available
                      ? 'This product is currently out of stock.'
                      : variant
                        ? variant.stock <= (variant.low_stock_threshold ?? 5)
                          ? `Only ${variant.stock} left in size ${variant.size}`
                          : `${variant.stock} in stock`
                        : ' '}
                  </p>

                  {feedback && (
                    <div className={`st-alert ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
                      {feedback.text}
                      {feedback.type === 'success' && <Link to="/cart">View cart</Link>}
                    </div>
                  )}

                  <div className="st-buy-row">
                    <div className="st-stepper" aria-label="Quantity">
                      <button type="button" aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity((n) => n - 1)}>&minus;</button>
                      <span>{quantity}</span>
                      <button type="button" aria-label="Increase quantity" disabled={!variant || quantity >= variant.stock} onClick={() => setQuantity((n) => n + 1)}>+</button>
                    </div>
                    <button type="button" className="st-btn primary" style={{ flex: 1, minWidth: 160 }} disabled={adding || !product.is_available} onClick={handleAddToCart}>
                      {adding ? 'Adding...' : 'Add to Cart'}
                    </button>
                    <button
                      type="button"
                      className={`st-wish-btn ${wishlistIds.includes(product.id) ? 'is-active' : ''}`}
                      title={wishlistIds.includes(product.id) ? 'Remove from wishlist' : 'Save to wishlist'}
                      aria-label={wishlistIds.includes(product.id) ? 'Remove from wishlist' : 'Save to wishlist'}
                      onClick={() => handleToggleWishlist(product)}
                    >
                      <HeartIcon filled={wishlistIds.includes(product.id)} size={18} />
                    </button>
                  </div>

                  {accordion.length > 0 && (
                    <div className="st-accordion">
                      {accordion.map((a) => (
                        <div key={a.key} className="st-acc-item">
                          <button type="button" className="st-acc-btn" aria-expanded={openAcc === a.key} onClick={() => setOpenAcc(openAcc === a.key ? '' : a.key)}>
                            {a.title}
                            <span aria-hidden="true">{openAcc === a.key ? '−' : '+'}</span>
                          </button>
                          {openAcc === a.key && <div className="st-acc-body">{a.body}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {related.length > 0 && (
                <section className="st-related">
                  <div className="home-sec-header-row">
                    <h2 className="section-heading" style={{ marginBottom: 0 }}>You May Also Like</h2>
                    <Link to={product.category ? `/shop?category=${product.category.slug}` : '/shop'} className="home-view-all-link">
                      <span>View all</span>
                    </Link>
                  </div>
                  <div className="popular-grid">
                    {related.map((p) => (
                      <StoreProductCard key={p.id} product={p} isWishlisted={wishlistIds.includes(p.id)} onToggleWishlist={handleToggleWishlist} />
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : null}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}
