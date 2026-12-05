import { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import StoreProductCard, { TshirtSilhouette } from '../../components/StoreProductCard';
import StoreToast, { useToast } from '../../components/StoreToast';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, formatRupiah, resolveImageUrl } from '../../services/api';
import {
  BADGE_MAP,
  LOW_STOCK_LIMIT,
  addVariantToCart,
  isLoggedIn,
  measurementFor,
  quickAddVariant,
  toggleWishlist,
} from '../../services/store';

function Chevron({ dir }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
      <polyline points={dir === 'left' ? '15 18 9 12 15 6' : '9 18 15 12 9 6'} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function CustomerProductDetail() {
  const { id: slug } = useParams();
  const navigate = useNavigate();
  const [toast, showToast, closeToast] = useToast();

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const [activeImage, setActiveImage] = useState(0);
  const [variantId, setVariantId] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [sizeError, setSizeError] = useState(false);
  const [wishlistIds, setWishlistIds] = useState([]);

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
    setSizeError(false);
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
  const threshold = (v) => v?.low_stock_threshold ?? LOW_STOCK_LIMIT;

  const selectVariant = (v) => {
    setVariantId(v.id);
    setQuantity(1);
    setSizeError(false);
  };

  const go = (delta) => {
    if (images.length < 2) return;
    setActiveImage((i) => (i + delta + images.length) % images.length);
  };

  const handleToggleWishlist = async (target) => {
    if (!isLoggedIn()) {
      navigate('/login');
      return;
    }
    const r = await toggleWishlist(target.id);
    if (!r.ok) {
      showToast('error', 'Something went wrong', r.message);
      return;
    }
    setWishlistIds((prev) =>
      r.data?.is_wishlisted ? [...new Set([...prev, target.id])] : prev.filter((x) => x !== target.id)
    );
  };

  const handleQuickAddRelated = async (target) => {
    const v = quickAddVariant(target);
    if (!v) {
      navigate(`/product/${target.slug}`);
      return;
    }
    const r = await addVariantToCart(target, v, 1);
    if (r.ok) showToast('success', 'Added to cart', `${target.name} (${v.size}) is in your cart.`);
    else showToast('error', 'Something went wrong', r.message);
  };

  const handleAddToCart = async () => {
    if (!variant) {
      setSizeError(true);
      return;
    }
    setAdding(true);
    const r = await addVariantToCart(product, variant, quantity);
    setAdding(false);
    if (r.ok) showToast('success', 'Added to cart', `${product.name} (${variant.size}) is in your cart.`);
    else showToast('error', 'Something went wrong', r.message);
  };

  const scrollToSpecs = (e) => {
    e.preventDefault();
    document.getElementById('product-specs')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const specs = product
    ? [
        ['Material', product.material],
        ['Fit', product.fit],
        [variant ? `Measurements (${variant.size})` : 'Measurements', measurementFor(product.size_guide, variant?.size)],
        ['Care', product.care_instructions],
        ['Shipping Info', product.shipping_return_info],
      ].filter(([, value]) => value)
    : [];

  // Status stok: pill + keterangan di bawah pilihan ukuran
  let pill = { cls: 'in', text: 'In Stock' };
  let note = 'Select a size to see stock';
  if (product && !product.is_available) {
    pill = { cls: 'out', text: 'Sold Out' };
    note = 'This product is currently sold out.';
  } else if (variant) {
    if (variant.stock <= threshold(variant)) {
      pill = { cls: 'low', text: 'Low Stock' };
      note = `Only ${variant.stock} left in size ${variant.size}`;
    } else {
      note = `${variant.stock} available in size ${variant.size}`;
    }
  }

  return (
    <div className="cust-page">
      <CustomerNavbar />
      <StoreToast toast={toast} onClose={closeToast} />

      <main className="st-detail-main">
        {loading ? (
          <div className="cust-container">
            <div className="st-detail-grid" aria-busy="true">
              <div className="st-skeleton" />
              <div className="st-skeleton" style={{ aspectRatio: '1 / 0.8' }} />
            </div>
          </div>
        ) : notFound ? (
          <div className="cust-container" style={{ paddingTop: 40 }}>
            <div className="st-empty">
              <h3>Product not found</h3>
              <p>This product may have been removed or the link is incorrect.</p>
              <Link to="/shop" className="st-btn primary">Back to Shop</Link>
            </div>
          </div>
        ) : error ? (
          <div className="cust-container" style={{ paddingTop: 40 }}>
            <div className="st-alert error" role="alert">{error}</div>
          </div>
        ) : product ? (
          <>
            <div className="cust-container">
              <nav className="st-crumbs plain" aria-label="Breadcrumb">
                <Link to="/home">Home</Link>
                <span className="st-crumb-sep" aria-hidden="true">&rsaquo;</span>
                <Link to="/shop">Shop</Link>
                <span className="st-crumb-sep" aria-hidden="true">&rsaquo;</span>
                <span aria-current="page">{product.name}</span>
              </nav>

              <div className="st-detail-grid">
                <div>
                  <div className="st-gallery-main">
                    <TshirtSilhouette size={160} />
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
                    {images.length > 1 && (
                      <>
                        <button type="button" className="st-gal-arrow left" aria-label="Previous image" onClick={() => go(-1)}><Chevron dir="left" /></button>
                        <button type="button" className="st-gal-arrow right" aria-label="Next image" onClick={() => go(1)}><Chevron dir="right" /></button>
                        <span className="st-gal-count">{activeImage + 1} / {images.length}</span>
                      </>
                    )}
                  </div>
                  {images.length > 1 && (
                    <div className="st-thumbs">
                      {images.slice(0, 4).map((src, i) => (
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
                  <h1 className="st-detail-title">{product.name}</h1>
                  <div className="st-detail-price">{formatRupiah(product.base_price)}</div>
                  {product.description && <p className="st-detail-desc">{product.description}</p>}

                  {(badge || product.condition) && (
                    <div className="st-condition">
                      <strong>Condition</strong>
                      {badge && <span className="st-cond-badge">{badge.label}</span>}
                      {product.condition && <span>{product.condition}</span>}
                    </div>
                  )}

                  <div className="st-size-head">
                    <span className="st-label" id="size-label">Select Size</span>
                    {product.size_guide && <a href="#product-specs" className="st-size-guide" onClick={scrollToSpecs}>Size guide</a>}
                  </div>
                  <div className="st-sizes" role="group" aria-labelledby="size-label">
                    {(product.variants || []).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        disabled={v.stock <= 0}
                        className={`st-size-btn ${v.id === variantId ? 'active' : ''}`}
                        aria-pressed={v.id === variantId}
                        title={v.stock <= 0 ? 'Sold out' : undefined}
                        onClick={() => selectVariant(v)}
                      >
                        {v.size}
                      </button>
                    ))}
                  </div>
                  {sizeError && <p className="st-size-error" role="alert">Please select a size first.</p>}

                  <div className="st-avail-row">
                    <strong>Availability</strong>
                    <span className={`st-stock-pill ${pill.cls}`}><i aria-hidden="true" />{pill.text}</span>
                    <span className="st-stock-text">{note}</span>
                  </div>

                  <div className="st-buy-row">
                    <div className="st-stepper" aria-label="Quantity">
                      <button type="button" aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity((n) => n - 1)}>&minus;</button>
                      <span>{quantity}</span>
                      <button type="button" aria-label="Increase quantity" disabled={!variant || quantity >= variant.stock} onClick={() => setQuantity((n) => n + 1)}>+</button>
                    </div>
                    <button type="button" className="st-btn primary st-add-btn" disabled={adding || !product.is_available} onClick={handleAddToCart}>
                      {adding ? 'Adding...' : 'Add to Cart'}
                    </button>
                  </div>

                  {specs.length > 0 && (
                    <dl className="st-specs" id="product-specs">
                      {specs.map(([label, value]) => (
                        <div key={label} className="st-spec-row">
                          <dt>{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              </div>
            </div>

            {related.length > 0 && (
              <section className="st-related">
                <div className="cust-container">
                  <h2 className="section-heading" style={{ marginBottom: 6 }}>Related Products</h2>
                  <p className="section-sub" style={{ marginBottom: 28 }}>You might also like these pieces.</p>
                  <div className="popular-grid">
                    {related.map((p) => (
                      <StoreProductCard
                        key={p.id}
                        product={p}
                        isWishlisted={wishlistIds.includes(p.id)}
                        onToggleWishlist={handleToggleWishlist}
                        onQuickAdd={handleQuickAddRelated}
                      />
                    ))}
                  </div>
                </div>
              </section>
            )}
          </>
        ) : null}
      </main>

      <CustomerFooter />
    </div>
  );
}
