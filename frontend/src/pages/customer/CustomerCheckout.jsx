import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CheckoutHeader from '../../components/CheckoutHeader';
import CheckoutSummary from '../../components/CheckoutSummary';
import CustomerFooter from '../../components/CustomerFooter';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, resolveImageUrl } from '../../services/api';
import { PROMO_KEY, isLoggedIn, productImage, readGuestCart } from '../../services/store';
import { METHOD_GROUPS } from '../../services/checkout';

const EMPTY_FORM = { name: '', email: '', phone: '', address: '', city: '', postal_code: '' };

function readPromo() {
  try {
    return JSON.parse(sessionStorage.getItem(PROMO_KEY) || 'null');
  } catch {
    return null;
  }
}

function validate(f) {
  const e = {};
  if (!f.name.trim()) e.name = 'Please enter your full name.';
  if (!f.email.trim()) e.email = 'Please enter your email address.';
  else if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = 'Please enter a valid email address.';
  const digits = f.phone.replace(/\D/g, '');
  if (!f.phone.trim()) e.phone = 'Please enter your phone number.';
  else if (digits.length < 10) e.phone = 'Please enter a valid phone number (min. 10 digits).';
  if (!f.address.trim()) e.address = 'Please enter your shipping address.';
  if (!f.city.trim()) e.city = 'Please enter your city.';
  if (!f.postal_code.trim()) e.postal_code = 'Please enter your postal code.';
  return e;
}

export default function CustomerCheckout() {
  const navigate = useNavigate();
  const loggedIn = isLoggedIn();

  const [lines, setLines] = useState([]);
  const [subtotal, setSubtotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [form, setForm] = useState(EMPTY_FORM);
  const [touched, setTouched] = useState({});
  const [serverErrors, setServerErrors] = useState({});
  const [method, setMethod] = useState('');
  const [methodError, setMethodError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const promo = readPromo(); // { code, discount_amount }
  const discount = Math.min(promo?.discount_amount || 0, subtotal);
  const total = Math.max(0, subtotal - discount);

  // Ringkasan: GET /cart (login) atau keranjang tamu di browser
  useEffect(() => {
    let cancelled = false;
    if (!loggedIn) {
      const list = readGuestCart();
      setLines(list.map((i) => ({ key: i.variantId, name: i.name, size: i.size, qty: i.qty, price: i.price * i.qty, image: i.image })));
      setSubtotal(list.reduce((s, i) => s + i.price * i.qty, 0));
      setLoading(false);
      return undefined;
    }
    Promise.all([apiRequest('/cart', { auth: 'customer' }), apiRequest('/me', { auth: 'customer' })]).then(([cart, me]) => {
      if (cancelled) return;
      setLoading(false);
      if (!cart.ok) {
        setLoadError(cart.message);
      } else {
        const items = cart.data?.items || [];
        setLines(items.map((i) => ({
          key: i.id,
          name: i.product.name,
          size: i.variant.size,
          qty: i.quantity,
          price: i.line_total,
          image: i.product.imageUrl || resolveImageUrl(i.product.primary_image?.image_url || i.product.primary_image?.image_path) || productImage(i.product),
        })));
        setSubtotal(cart.data?.summary?.subtotal ?? items.reduce((s, i) => s + i.line_total, 0));
      }
      if (me.ok && me.data) {
        // Isi otomatis dari profil bila ada (hanya field yang tersedia)
        setForm((f) => ({
          name: f.name || me.data.name || '',
          email: f.email || me.data.email || '',
          phone: f.phone || me.data.phone || '',
          address: f.address || me.data.address || '',
          city: f.city || me.data.city || '',
          postal_code: f.postal_code || me.data.postal_code || '',
        }));
      }
    });
    return () => { cancelled = true; };
  }, [loggedIn]);

  const errors = validate(form);
  const fieldError = (k) => ((touched[k] || touched.all) ? (errors[k] || serverErrors[k]) : serverErrors[k]);
  const fieldOk = (k) => touched[k] && !errors[k] && !serverErrors[k] && form[k].trim();

  const setField = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (serverErrors[k]) setServerErrors((s) => ({ ...s, [k]: undefined }));
  };
  const blur = (k) => () => setTouched((t) => ({ ...t, [k]: true }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setTouched({ all: true });
    let invalid = Object.keys(errors).length > 0;
    if (!method) {
      setMethodError('Please choose a payment method.');
      invalid = true;
    }
    if (invalid) {
      document.querySelector('[aria-invalid="true"], .st-co-methods-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }

    const body = {
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      postal_code: form.postal_code.trim(),
      payment_method: method,
      shipping_cost: 0, // ongkir sementara "Included"
    };
    if (promo?.code) body.promo_code = promo.code;
    // Tamu wajib kirim items; user login memakai keranjang di server
    if (!loggedIn) body.items = readGuestCart().map((i) => ({ product_variant_id: i.variantId, quantity: i.qty }));

    setSubmitting(true);
    // POST /checkout
    const r = await apiRequest('/checkout', { method: 'POST', auth: loggedIn ? 'customer' : undefined, body });
    setSubmitting(false);

    if (!r.ok) {
      if (r.status === 422 && r.errors) {
        const next = {};
        Object.entries(r.errors).forEach(([k, v]) => { next[k] = Array.isArray(v) ? v[0] : v; });
        setServerErrors(next);
        const known = ['name', 'email', 'phone', 'address', 'city', 'postal_code'];
        if (next.payment_method) setMethodError(next.payment_method);
        const others = Object.entries(next).filter(([k]) => !known.includes(k) && k !== 'payment_method');
        setFormError(others.length ? others.map(([, v]) => v).join(' ') : r.message || '');
      } else {
        setFormError(r.message || 'Failed to place your order. Please try again.');
      }
      return;
    }

    const orderNumber = r.data?.order?.order_number || r.data?.payment_instruction?.order_number;
    navigate(`/payment/${encodeURIComponent(orderNumber)}`, { state: { instruction: r.data?.payment_instruction }, replace: true });
  };

  const empty = !loading && !loadError && lines.length === 0;

  return (
    <div className="cust-page">
      <CheckoutHeader label="Secure checkout" />

      <section className="st-band">
        <div className="cust-container st-band-inner">
          <div>
            <nav className="st-crumbs" aria-label="Breadcrumb"><Link to="/cart">&lsaquo; Back to cart</Link></nav>
            <h1 className="st-band-title">Checkout</h1>
          </div>
        </div>
      </section>

      <main className="st-main bg-muted">
        <div className="cust-container">
          {loading ? (
            <div className="st-skeleton" style={{ aspectRatio: '3 / 1' }} aria-busy="true" />
          ) : loadError ? (
            <div className="st-alert error" role="alert">{loadError}</div>
          ) : empty ? (
            <div className="st-empty">
              <h3>Your cart is waiting.</h3>
              <p>Add a T-shirt to your cart before checking out.</p>
              <Link to="/shop" className="st-btn primary">Explore Products</Link>
            </div>
          ) : (
            <form className="st-co-layout" onSubmit={handleSubmit} noValidate>
              <div>
                {formError && <div className="st-alert error" role="alert">{formError}</div>}

                <section className="st-card st-co-card">
                  <h2 className="st-co-h">Customer Information</h2>
                  <p className="st-co-sub">We&rsquo;ll use these details to confirm and deliver your order.</p>

                  <div className="st-form-grid">
                    <Field id="co-name" label="Full Name" error={fieldError('name')} ok={fieldOk('name') && 'Looks good'} className="full">
                      <input id="co-name" className="st-input" autoComplete="name" value={form.name} onChange={setField('name')} onBlur={blur('name')} aria-invalid={!!fieldError('name')} />
                    </Field>
                    <Field id="co-email" label="Email" error={fieldError('email')} help="Order confirmation will be sent here" className="full">
                      <input id="co-email" type="email" className="st-input" autoComplete="email" value={form.email} onChange={setField('email')} onBlur={blur('email')} aria-invalid={!!fieldError('email')} />
                    </Field>
                    <Field id="co-phone" label="Phone Number" error={fieldError('phone')} className="full">
                      <input id="co-phone" type="tel" className="st-input" autoComplete="tel" value={form.phone} onChange={setField('phone')} onBlur={blur('phone')} aria-invalid={!!fieldError('phone')} />
                    </Field>
                    <Field id="co-address" label="Shipping Address" error={fieldError('address')} help="Include street, number, and building name." className="full">
                      <textarea id="co-address" className="st-textarea" autoComplete="street-address" value={form.address} onChange={setField('address')} onBlur={blur('address')} aria-invalid={!!fieldError('address')} />
                    </Field>
                    <Field id="co-city" label="City" error={fieldError('city')}>
                      <input id="co-city" className="st-input" autoComplete="address-level2" value={form.city} onChange={setField('city')} onBlur={blur('city')} aria-invalid={!!fieldError('city')} />
                    </Field>
                    <Field id="co-postal" label="Postal Code" error={fieldError('postal_code')}>
                      <input id="co-postal" className="st-input" inputMode="numeric" autoComplete="postal-code" value={form.postal_code} onChange={setField('postal_code')} onBlur={blur('postal_code')} aria-invalid={!!fieldError('postal_code')} />
                    </Field>
                  </div>
                </section>

                <section className="st-card st-co-card">
                  <h2 className="st-co-h">Payment Method</h2>
                  <p className="st-co-sub">Choose how you&rsquo;d like to pay. You&rsquo;ll complete payment securely on the next step.</p>

                  {METHOD_GROUPS.map((g) => (
                    <fieldset key={g.key} className="st-co-group">
                      <legend>{g.title}</legend>
                      <div className={`st-co-methods cols-${g.cols}`}>
                        {g.options.map((o) => (
                          <label key={o.id} className={`st-co-method${method === o.id ? ' selected' : ''}`}>
                            <input type="radio" name="payment_method" value={o.id} checked={method === o.id} onChange={() => { setMethod(o.id); setMethodError(''); }} />
                            <span className="st-co-badge">{o.badge}</span>
                            <span className="st-co-method-text"><strong>{o.name}</strong><small>{o.desc}</small></span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                  {methodError && <p className="st-co-error st-co-methods-error" role="alert">{methodError}</p>}
                </section>
              </div>

              <aside>
                <CheckoutSummary lines={lines} subtotal={subtotal} discount={discount} promoCode={promo?.code} total={total}>
                  <button type="submit" className="st-btn primary block" style={{ marginTop: 16 }} disabled={submitting}>
                    {submitting ? 'Placing order...' : 'Place Order'}
                  </button>
                </CheckoutSummary>
              </aside>
            </form>
          )}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}

function Field({ id, label, error, ok, help, className = '', children }) {
  return (
    <div className={`st-field ${className}`}>
      <label htmlFor={id}>{label}</label>
      <div className={`st-co-control${error ? ' invalid' : ''}${ok ? ' valid' : ''}`}>{children}</div>
      {error ? <p className="st-co-error" role="alert">{error}</p>
        : ok ? <p className="st-co-ok">&#10003; {ok}</p>
        : help ? <p className="st-co-help">{help}</p> : null}
    </div>
  );
}
