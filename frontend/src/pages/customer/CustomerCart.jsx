import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import { TshirtSilhouette } from '../../components/StoreProductCard';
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
  const hasStockProblem = items.some((i) => !i.is_stock_sufficient);

  return (
    <div className="cust-page">
      <CustomerNavbar />

      <main className="st-main bg-muted">
        <div className="cust-container">
          <div className="st-head">
            <div>
              <h1 className="section-heading">Shopping Cart</h1>
              <p className="section-sub">
                {loading ? 'Loading your cart...' : `${items.length} ${items.length === 1 ? 'item' : 'items'} in your cart`}
              </p>
            </div>
          </div>

          {!loggedIn && items.length > 0 && (
            <div className="st-alert info">
              You are shopping as a guest. <Link to="/login">Log in</Link> to save your cart to your account.
            </div>
          )}
          {error && <div className="st-alert error" role="alert">{error}</div>}

          {loading ? (
            <div className="st-skeleton" style={{ aspectRatio: '3 / 1' }} aria-busy="true" />
          ) : items.length === 0 ? (
            <div className="st-empty">
              <h3>Your cart is empty</h3>
              <p>Looks like you have not added anything yet.</p>
              <Link to="/shop" className="st-btn primary">Continue Shopping</Link>
            </div>
          ) : (
            <div className="st-two-col">
              <section className="st-card" aria-label="Cart items">
                {items.map((item) => {
                  const image = item.product.imageUrl || resolveImageUrl(item.product.primary_image?.image_url || item.product.primary_image?.image_path) || productImage(item.product);
                  const busy = busyId === item.id;
                  return (
                    <div key={item.id} className="st-cart-row">
                      <div className="st-cart-thumb">
                        <TshirtSilhouette size={42} />
                        {image && (
                          <img src={image} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                        )}
                      </div>
                      <div>
                        <Link to={`/product/${item.product.slug}`} className="st-cart-name">{item.product.name}</Link>
                        <div className="st-cart-sub">Size {item.variant.size} &middot; {formatRupiah(item.unit_price)}</div>
                        <div className="st-cart-actions">
                          <div className="st-stepper" style={{ height: 36 }}>
                            <button type="button" aria-label={`Decrease ${item.product.name} quantity`} disabled={busy || item.quantity <= 1} onClick={() => changeQuantity(item, item.quantity - 1)}>&minus;</button>
                            <span>{item.quantity}</span>
                            <button type="button" aria-label={`Increase ${item.product.name} quantity`} disabled={busy || item.quantity >= item.variant.stock} onClick={() => changeQuantity(item, item.quantity + 1)}>+</button>
                          </div>
                          <button type="button" className="st-link-btn" disabled={busy} onClick={() => removeItem(item)}>Remove</button>
                        </div>
                        {!item.is_stock_sufficient && (
                          <div className="st-cart-warn">
                            Only {item.variant.stock} left in this size. Please reduce the quantity.
                          </div>
                        )}
                      </div>
                      <div className="st-line-total">{formatRupiah(item.line_total)}</div>
                    </div>
                  );
                })}
              </section>

              <aside>
                <section className="st-card" aria-label="Promo code">
                  <h2 className="st-card-title">Promo Code</h2>
                  {promo ? (
                    <div className="st-alert success" style={{ marginBottom: 0 }}>
                      {promo.code} applied
                      <button type="button" onClick={() => { savePromo(null); setPromoMessage(null); }}>Remove</button>
                    </div>
                  ) : (
                    <form className="st-promo-form" onSubmit={handleApplyPromo}>
                      <input className="st-input" aria-label="Promo code" placeholder="Enter code" value={promoInput} onChange={(e) => setPromoInput(e.target.value)} />
                      <button type="submit" className="st-btn outline" disabled={promoBusy}>{promoBusy ? '...' : 'Apply'}</button>
                    </form>
                  )}
                  {promoMessage && (
                    <p className={`st-promo-note ${promoMessage.ok ? 'ok' : 'bad'}`} role={promoMessage.ok ? 'status' : 'alert'} style={{ marginTop: 10, marginBottom: 0 }}>
                      {promoMessage.text}
                    </p>
                  )}
                </section>

                <section className="st-card" aria-label="Order summary">
                  <h2 className="st-card-title">Order Summary</h2>
                  <div className="st-sum-row"><span>Subtotal</span><strong>{formatRupiah(subtotal)}</strong></div>
                  {discount > 0 && (
                    <div className="st-sum-row discount"><span>Discount ({promo.code})</span><strong>&minus;{formatRupiah(discount)}</strong></div>
                  )}
                  <div className="st-sum-row"><span>Shipping</span><strong>Calculated at checkout</strong></div>
                  <div className="st-sum-row total"><span>Total</span><strong>{formatRupiah(total)}</strong></div>
                  <button
                    type="button"
                    className="st-btn primary block"
                    style={{ marginTop: 16 }}
                    disabled={hasStockProblem}
                    onClick={() => navigate('/checkout')}
                  >
                    Proceed to Checkout
                  </button>
                  {hasStockProblem && (
                    <p className="st-promo-note bad" role="alert" style={{ marginTop: 10, marginBottom: 0 }}>
                      Some items exceed the available stock.
                    </p>
                  )}
                  <Link to="/shop" className="st-btn outline block" style={{ marginTop: 10 }}>Continue Shopping</Link>
                </section>
              </aside>
            </div>
          )}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}
