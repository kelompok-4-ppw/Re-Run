import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, formatRupiah } from '../../services/api';
import { ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, formatDateTime, isLoggedIn } from '../../services/store';

const SIZE_OPTIONS = ['', 'XS', 'S', 'M', 'L', 'XL', 'All Size'];

export default function CustomerProfile() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [form, setForm] = useState({ name: '', phone: '', favorite_size: '', address: '', city: '', postal_code: '' });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }

  const fillForm = (u) =>
    setForm({
      name: u.name || '',
      phone: u.phone || '',
      favorite_size: u.favorite_size || '',
      address: u.address || '',
      city: u.city || '',
      postal_code: u.postal_code || '',
    });

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate('/login', { replace: true });
      return undefined;
    }
    let cancelled = false;
    // GET /me
    apiRequest('/me', { auth: 'customer' }).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        setLoadError(r.message);
        return;
      }
      const { recent_orders: orders, ...u } = r.data;
      setUser(u);
      setRecentOrders(orders || []);
      fillForm(u);
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const setField = (key) => (e) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
    setMessage(null);
  };

  // PATCH /me
  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setMessage({ ok: false, text: 'Name cannot be empty.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    const r = await apiRequest('/me', {
      method: 'PATCH',
      auth: 'customer',
      body: { ...form, name: form.name.trim() },
    });
    setSaving(false);
    if (!r.ok) {
      setMessage({ ok: false, text: r.message });
      return;
    }
    setUser(r.data);
    fillForm(r.data);
    try {
      localStorage.setItem('rerun_customer_user', JSON.stringify(r.data));
    } catch {
      // Abaikan jika storage penuh
    }
    window.dispatchEvent(new Event('rerun-store-updated'));
    setMessage({ ok: true, text: 'Profile updated successfully.' });
  };

  const initial = (user?.name || '?').trim().charAt(0).toUpperCase();

  return (
    <div className="cust-page">
      <CustomerNavbar />

      <main className="st-main bg-muted">
        <div className="cust-container">
          <div className="st-head">
            <div>
              <h1 className="section-heading">My Profile</h1>
              <p className="section-sub">Manage your personal details and delivery address.</p>
            </div>
          </div>

          {loading ? (
            <div className="st-skeleton" style={{ aspectRatio: '3 / 1' }} aria-busy="true" />
          ) : loadError ? (
            <div className="st-alert error" role="alert">{loadError}</div>
          ) : (
            <div className="st-two-col">
              <form className="st-card" onSubmit={handleSave} noValidate>
                <div className="st-profile-head">
                  <span className="st-avatar" aria-hidden="true">{initial}</span>
                  <div>
                    <h2>{user?.name}</h2>
                    <p>{user?.email}</p>
                  </div>
                </div>

                {message && (
                  <div className={`st-alert ${message.ok ? 'success' : 'error'}`} role={message.ok ? 'status' : 'alert'}>
                    {message.text}
                  </div>
                )}

                <div className="st-form-grid">
                  <div className="st-field">
                    <label htmlFor="pf-name">Full Name</label>
                    <input id="pf-name" className="st-input" value={form.name} onChange={setField('name')} />
                  </div>
                  <div className="st-field">
                    <label htmlFor="pf-email">Email</label>
                    <input id="pf-email" className="st-input" value={user?.email || ''} readOnly />
                  </div>
                  <div className="st-field">
                    <label htmlFor="pf-phone">Phone Number</label>
                    <input id="pf-phone" className="st-input" value={form.phone} onChange={setField('phone')} />
                  </div>
                  <div className="st-field">
                    <label htmlFor="pf-size">Favorite Size</label>
                    <select id="pf-size" className="st-input" value={form.favorite_size} onChange={setField('favorite_size')}>
                      {SIZE_OPTIONS.map((s) => (
                        <option key={s} value={s}>{s || 'Not set'}</option>
                      ))}
                    </select>
                  </div>
                  <div className="st-field full">
                    <label htmlFor="pf-address">Address</label>
                    <textarea id="pf-address" className="st-textarea" value={form.address} onChange={setField('address')} />
                  </div>
                  <div className="st-field">
                    <label htmlFor="pf-city">City</label>
                    <input id="pf-city" className="st-input" value={form.city} onChange={setField('city')} />
                  </div>
                  <div className="st-field">
                    <label htmlFor="pf-postal">Postal Code</label>
                    <input id="pf-postal" className="st-input" value={form.postal_code} onChange={setField('postal_code')} />
                  </div>
                </div>

                <button type="submit" className="st-btn primary" style={{ marginTop: 20 }} disabled={saving}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </form>

              <aside>
                <section className="st-card">
                  <h2 className="st-card-title">Recent Orders</h2>
                  {recentOrders.length === 0 ? (
                    <p style={{ fontSize: 13.5, color: 'var(--color-text-secondary)' }}>You have no orders yet.</p>
                  ) : (
                    recentOrders.map((o) => (
                      <div key={o.order_number} className="st-line" style={{ flexDirection: 'column', gap: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <Link to={`/orders/${o.order_number}`} className="st-cart-name">{o.order_number}</Link>
                          <strong>{formatRupiah(o.grand_total)}</strong>
                        </div>
                        <div className="st-badges">
                          <span className={`st-badge ${o.status}`}>{ORDER_STATUS_LABEL[o.status] || o.status}</span>
                          <span className={`st-badge ${o.payment_status}`}>{PAYMENT_STATUS_LABEL[o.payment_status] || o.payment_status}</span>
                        </div>
                        <span className="st-order-date">{formatDateTime(o.created_at)}</span>
                      </div>
                    ))
                  )}
                  <Link to="/orders" className="st-btn outline block" style={{ marginTop: 14 }}>View All Orders</Link>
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
