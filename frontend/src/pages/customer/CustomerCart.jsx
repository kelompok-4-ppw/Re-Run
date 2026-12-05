import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import { TshirtSilhouette } from '../../components/StoreProductCard';
import StorePageBand from '../../components/StorePageBand';
import StoreEmpty from '../../components/StoreEmpty';
import StoreToast, { useToast } from '../../components/StoreToast';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, formatRupiah, resolveImageUrl } from '../../services/api';
import {
  PROMO_KEY,
  isLoggedIn,
  notifyStoreUpdated,
  productImage,
  readGuestCart,
  writeGuestCart,
} from '../../services/store';

// Samakan bentuk item keranjang tamu (localStorage) dengan item dari GET /cart
function fromGuest(item) {
  return {
    id: item.variantId,
    product_variant_id: item.variantId,
    quantity: item.qty,
    unit_price: item.price,
    line_total: item.price * item.qty,
    is_stock_sufficient: item.qty <= item.stock,
    variant: { id: item.variantId, size: item.size, stock: item.stock },
    product: { id: item.productId, name: item.name, slug: item.slug, imageUrl: item.image },
  };
}

function readPromo() {
  try {
    return JSON.parse(sessionStorage.getItem(PROMO_KEY) || 'null');
  } catch {
    return null;
  }
}

export default function CustomerCart() {
  const navigate = useNavigate();
  const [toast, showToast, closeToast] = useToast();
  const loggedIn = isLoggedIn();

  const [items, setItems] = useState([]);
  const [subtotal, setSubtotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState(readPromo()); // { code, discount_amount }
  const [promoMessage, setPromoMessage] = useState(null); // { ok, text }
  const [promoBusy, setPromoBusy] = useState(false);

  const savePromo = (value) => {
    setPromo(value);
    try {
      if (value) sessionStorage.setItem(PROMO_KEY, JSON.stringify(value));
      else sessionStorage.removeItem(PROMO_KEY);
    } catch {
      // Abaikan jika storage tidak tersedia
    }
  };

  // Validasi ulang promo ke POST /cart/promo (tamu wajib kirim subtotal)
  const applyPromo = useCallback(
    async (code, currentSubtotal) => {
      const body = { code };
      if (!loggedIn) body.subtotal = currentSubtotal;
      return apiRequest('/cart/promo', { method: 'POST', auth: loggedIn ? 'customer' : undefined, body });
    },
    [loggedIn]
  );

  const applyServerCart = (data) => {
    setItems(data?.items || []);
    setSubtotal(data?.summary?.subtotal ?? 0);
  };

  const applyGuestCart = () => {
    const list = readGuestCart().map(fromGuest);
    setItems(list);
    setSubtotal(list.reduce((sum, i) => sum + i.line_total, 0));
  };

  // GET /cart (login) atau keranjang tamu di browser
  useEffect(() => {
    let cancelled = false;
    if (!loggedIn) {
      applyGuestCart();
      setLoading(false);
      return undefined;
    }
    apiRequest('/cart', { auth: 'customer' }).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      applyServerCart(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [loggedIn]);

  // Jika subtotal berubah dan ada promo aktif, validasi ulang agar diskon selalu sesuai
  useEffect(() => {
    if (loading || !promo?.code) return;
    if (subtotal <= 0) {
      savePromo(null);
      return;
    }
    let cancelled = false;
    applyPromo(promo.code, subtotal).then((r) => {
      if (cancelled) return;
      if (r.ok) {
        if (r.data.discount_amount !== promo.discount_amount) {
          savePromo({ code: r.data.promo.code, discount_amount: r.data.discount_amount });
        }
      } else {
        savePromo(null);
        setPromoMessage({ ok: false, text: `Promo ${promo.code} removed: ${r.message}` });
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtotal, loading]);

  const changeQuantity = async (item, nextQty) => {
    if (nextQty < 1 || nextQty > item.variant.stock) return;
    setError('');
    if (!loggedIn) {
      const list = readGuestCart().map((i) => (i.variantId === item.id ? { ...i, qty: nextQty } : i));
      writeGuestCart(list);
      applyGuestCart();
      return;
    }
    setBusyId(item.id);
    // PATCH /cart/items/{id}
    const r = await apiRequest(`/cart/items/${item.id}`, { method: 'PATCH', auth: 'customer', body: { quantity: nextQty } });
    setBusyId(null);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    applyServerCart(r.data);
    notifyStoreUpdated();
  };

  const removeItem = async (item) => {
    setError('');
    if (!loggedIn) {
      writeGuestCart(readGuestCart().filter((i) => i.variantId !== item.id));
      applyGuestCart();
      return;
    }
    setBusyId(item.id);
    // DELETE /cart/items/{id}
    const r = await apiRequest(`/cart/items/${item.id}`, { method: 'DELETE', auth: 'customer' });
    setBusyId(null);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    applyServerCart(r.data);
    notifyStoreUpdated();
  };

  const handleApplyPromo = async (e) => {
    e.preventDefault();
    const code = promoInput.trim();
    if (!code) {
      setPromoMessage({ ok: false, text: 'Enter a promo code first.' });
      return;
    }
    setPromoBusy(true);
    setPromoMessage(null);
    const r = await applyPromo(code, subtotal);
    setPromoBusy(false);
    if (!r.ok) {
      setPromoMessage({ ok: false, text: r.message });
      return;
    }
    savePromo({ code: r.data.promo.code, discount_amount: r.data.discount_amount });
    setPromoInput('');
    setPromoMessage({ ok: true, text: `Promo ${r.data.promo.code} applied.` });
  };

  const discount = promo?.discount_amount || 0;
  const total = Math.max(0, subtotal - discount);
  const totalQty = items.reduce((sum, i) => sum + i.quantity, 0);
  const hasStockProblem = items.some((i) => !i.is_stock_sufficient);
  const empty = !loading && items.length === 0;

  return (
    <div className="cust-page">
      <CustomerNavbar />
      <StoreToast toast={toast} onClose={closeToast} />

      <StorePageBand
        crumbs={[{ label: 'Home', to: '/home' }, { label: 'Shopping Cart' }]}
        title="Shopping Cart"
        count={!loading && !empty ? `${items.length} ${items.length === 1 ? 'item' : 'items'}` : undefined}
      />

      <main className="st-main">
        <div className="cust-container">
          {!loggedIn && items.length > 0 && (
            <div className="st-alert info">
              You are shopping as a guest. <Link to="/login">Log in</Link> to save your cart to your account.
            </div>
          )}
          {error && <div className="st-alert error" role="alert">{error}</div>}

          {loading ? (
            <div className="st-skeleton" style={{ aspectRatio: '3 / 1' }} aria-busy="true" />
          ) : empty ? (
            <StoreEmpty
              title="Your cart is waiting."
              text="Looks like you haven't added anything yet. Browse our latest pieces and find something you'll love."
              heading="Popular right now"
              showToast={showToast}
            />
          ) : (
            <div className="st-cart-layout">
              <section aria-label="Cart items">
                <div className="st-cart-head" aria-hidden="true">
                  <span>Product</span>
                  <span>Quantity</span>
                  <span>Subtotal</span>
                  <span />
                </div>
                {items.map((item) => {
                  const image = item.product.imageUrl || resolveImageUrl(item.product.primary_image?.image_url || item.product.primary_image?.image_path) || productImage(item.product);
                  const busy = busyId === item.id;
                  return (
                    <div key={item.id} className="st-cart-row">
                      <div className="st-cart-prod">
                        <div className="st-cart-thumb">
                          <TshirtSilhouette size={44} />
                          {image && (
                            <img src={image} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                          )}
                        </div>
                        <div>
                          <Link to={`/product/${item.product.slug}`} className="st-cart-name">{item.product.name}</Link>
                          <div className="st-cart-sub">Size: {item.variant.size}</div>
                          <div className="st-cart-price">{formatRupiah(item.unit_price)}</div>
                          {!item.is_stock_sufficient && (
                            <div className="st-cart-warn">Only {item.variant.stock} left in this size. Please reduce the quantity.</div>
                          )}
                        </div>
                      </div>
                      <div className="st-stepper" aria-label="Quantity">
                        <button type="button" aria-label={`Decrease ${item.product.name} quantity`} disabled={busy || item.quantity <= 1} onClick={() => changeQuantity(item, item.quantity - 1)}>&minus;</button>
                        <span>{item.quantity}</span>
                        <button type="button" aria-label={`Increase ${item.product.name} quantity`} disabled={busy || item.quantity >= item.variant.stock} onClick={() => changeQuantity(item, item.quantity + 1)}>+</button>
                      </div>
                      <div className="st-line-total">{formatRupiah(item.line_total)}</div>
                      <button type="button" className="st-icon-btn" aria-label={`Remove ${item.product.name}`} disabled={busy} onClick={() => removeItem(item)}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                          <polyline points="3 6 5 6 21 6" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M19 6l-1 14H6L5 6M10 11v6M14 11v6M9 6V4h6v2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                    </div>
                  );
                })}
                <Link to="/shop" className="st-continue">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><polyline points="15 18 9 12 15 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  Continue Shopping
                </Link>
              </section>

              <aside className="st-summary" aria-label="Order summary">
                <h2>Order Summary</h2>
                <div className="st-sum-row"><span>Total items</span><strong>{totalQty}</strong></div>
                <div className="st-sum-row"><span>Subtotal</span><strong>{formatRupiah(subtotal)}</strong></div>
                {discount > 0 && (
                  <div className="st-sum-row discount"><span>Discount ({promo.code})</span><strong>&minus;{formatRupiah(discount)}</strong></div>
                )}
                <div className="st-sum-row"><span>Shipping</span><strong>Calculated at checkout</strong></div>

                <div className="st-promo">
                  {promo ? (
                    <div className="st-promo-applied">
                      <span>{promo.code} applied</span>
                      <button type="button" onClick={() => { savePromo(null); setPromoMessage(null); }}>Remove</button>
                    </div>
                  ) : (
                    <form className="st-promo-form" onSubmit={handleApplyPromo}>
                      <input className="st-input" aria-label="Promo code" placeholder="Promo code" value={promoInput} onChange={(e) => setPromoInput(e.target.value)} />
                      <button type="submit" className="st-btn outline" disabled={promoBusy}>{promoBusy ? '...' : 'Apply'}</button>
                    </form>
                  )}
                  {promoMessage && (
                    <p className={`st-promo-note ${promoMessage.ok ? 'ok' : 'bad'}`} role={promoMessage.ok ? 'status' : 'alert'}>{promoMessage.text}</p>
                  )}
                </div>

                <div className="st-sum-row total"><span>Total</span><strong>{formatRupiah(total)}</strong></div>
                <button type="button" className="st-btn primary block" disabled={hasStockProblem} onClick={() => navigate('/checkout')}>
                  Proceed to Checkout
                </button>
                {hasStockProblem && <p className="st-promo-note bad" role="alert">Some items exceed the available stock.</p>}
              </aside>
            </div>
          )}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}
