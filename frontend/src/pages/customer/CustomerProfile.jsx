import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import StorePageBand from '../../components/StorePageBand';
import StoreToast, { useToast } from '../../components/StoreToast';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, formatRupiah } from '../../services/api';
import { ORDER_STATUS_LABEL, formatDateTime, isLoggedIn } from '../../services/store';

const SIZE_OPTIONS = ['', 'XS', 'S', 'M', 'L', 'XL', 'All Size'];

const Icon = ({ children }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export default function CustomerProfile() {
  const navigate = useNavigate();
  const [toast, showToast, closeToast] = useToast();
  const [user, setUser] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [stats, setStats] = useState({ orders: 0, delivery: 0, wishlist: 0 });
  const [form, setForm] = useState({ name: '', phone: '', favorite_size: '', address: '', city: '', postal_code: '' });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState('');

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
    // GET /me (+ jumlah pesanan dan wishlist dari endpoint yang sudah ada)
    Promise.all([
      apiRequest('/me', { auth: 'customer' }),
      apiRequest('/orders', { auth: 'customer', params: { per_page: 1 } }),
      apiRequest('/orders', { auth: 'customer', params: { status: 'processing', per_page: 1 } }),
      apiRequest('/wishlist', { auth: 'customer' }),
    ]).then(([me, all, processing, wish]) => {
      if (cancelled) return;
      setLoading(false);
      if (!me.ok) {
        setLoadError(me.message);
        return;
      }
      const { recent_orders: orders, ...u } = me.data;
      setUser(u);
      setRecentOrders(orders || []);
      fillForm(u);
      setStats({
        orders: all.ok ? all.meta?.total ?? 0 : 0,
        delivery: processing.ok ? processing.meta?.total ?? 0 : 0,
        wishlist: wish.ok && Array.isArray(wish.data) ? wish.data.length : 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const setField = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  // PATCH /me (hanya field yang dikirim dari tiap bagian)
  const save = async (section, fields) => {
    if (fields.includes('name') && !form.name.trim()) {
      showToast('error', 'Something went wrong', 'Name cannot be empty.');
      return;
    }
    setSaving(section);
    const body = {};
    fields.forEach((k) => {
      body[k] = k === 'name' ? form.name.trim() : form[k];
    });
    const r = await apiRequest('/me', { method: 'PATCH', auth: 'customer', body });
    setSaving('');
    if (!r.ok) {
      showToast('error', 'Something went wrong', r.message);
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
    showToast('success', 'Saved', section === 'address' ? 'Shipping address updated.' : 'Profile updated successfully.');
  };

  const handleLogout = async () => {
    await apiRequest('/logout', { method: 'POST', auth: 'customer' });
    ['rerun_customer_token', 'rerun_customer_user', 'rerun_customer_wishlist'].forEach((k) => localStorage.removeItem(k));
    navigate('/');
  };

  const initials = (user?.name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
  const itemCount = (o) => (o.items || []).reduce((sum, i) => sum + (i.quantity || 1), 0);
  const addressLine = [user?.address, [user?.city, user?.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ');

  return (
    <div className="cust-page">
      <CustomerNavbar />
      <StoreToast toast={toast} onClose={closeToast} />

      <StorePageBand crumbs={[{ label: 'Home', to: '/home' }, { label: 'My Account' }]} title="My Account" />

      <main className="st-main">
        <div className="cust-container">
          {loading ? (
            <div className="st-skeleton" style={{ aspectRatio: '3 / 1' }} aria-busy="true" />
          ) : loadError ? (
            <div className="st-alert error" role="alert">{loadError}</div>
          ) : (
            <div className="st-account">
              <aside className="st-account-side">
                <div className="st-acc-card st-acc-id">
                  <span className="st-avatar lg" aria-hidden="true">{initials}</span>
                  <h2>{user?.name}</h2>
                  <p>{user?.email}</p>
                </div>
                <nav className="st-acc-card st-acc-nav" aria-label="Account">
                  <a href="#personal" className="active"><Icon><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></Icon>My Profile</a>
                  <Link to="/orders"><Icon><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></Icon>My Orders<span className="st-count">{stats.orders}</span></Link>
                  <Link to="/wishlist"><Icon><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z" /></Icon>Wishlist<span className="st-count">{stats.wishlist}</span></Link>
                  <a href="#shipping-address"><Icon><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></Icon>Saved Addresses</a>
                  <Link to="/forgot-password"><Icon><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></Icon>Change Password</Link>
                  <button type="button" className="danger" onClick={handleLogout}><Icon><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></Icon>Logout</button>
                </nav>
              </aside>

              <div className="st-account-main">
                <div className="st-stats">
                  <div className="st-stat"><span className="st-stat-ico"><Icon><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></Icon></span><div><strong>{stats.orders}</strong><span>Total Orders</span></div></div>
                  <div className="st-stat"><span className="st-stat-ico"><Icon><path d="M1 3h15v13H1zM16 8h4l3 3v5h-7z" /><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" /></Icon></span><div><strong>{stats.delivery}</strong><span>In Delivery</span></div></div>
                  <div className="st-stat"><span className="st-stat-ico"><Icon><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z" /></Icon></span><div><strong>{stats.wishlist}</strong><span>Wishlist Items</span></div></div>
                </div>

                <section className="st-acc-card st-acc-section" id="personal" aria-labelledby="pi-title">
                  <h2 id="pi-title">Personal Information</h2>
                  <p className="st-acc-sub">Update your details used for orders and delivery.</p>
                  <form onSubmit={(e) => { e.preventDefault(); save('personal', ['name', 'phone', 'favorite_size']); }} noValidate>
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
                        <label htmlFor="pf-size">Preferred Size</label>
                        <select id="pf-size" className="st-input" value={form.favorite_size} onChange={setField('favorite_size')}>
                          {SIZE_OPTIONS.map((s) => (
                            <option key={s} value={s}>{s || 'Not set'}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="st-form-actions">
                      <button type="button" className="st-btn outline" onClick={() => fillForm(user)}>Cancel</button>
                      <button type="submit" className="st-btn primary" disabled={saving === 'personal'}>{saving === 'personal' ? 'Saving...' : 'Save Changes'}</button>
                    </div>
                  </form>
                </section>

                <section className="st-acc-card st-acc-section" id="shipping-address" aria-labelledby="sa-title">
                  <h2 id="sa-title">Shipping Address</h2>
                  <p className="st-acc-sub">Choose where we deliver your tees.</p>
                  {addressLine && (
                    <div className="st-addr-card">
                      <span className="st-addr-ico"><Icon><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></Icon></span>
                      <div>
                        <strong>Home <em>Default</em></strong>
                        <span>{user?.name}{user?.phone ? ` · ${user.phone}` : ''}</span>
                        <p>{addressLine}</p>
                      </div>
                    </div>
                  )}
                  <form onSubmit={(e) => { e.preventDefault(); save('address', ['address', 'city', 'postal_code']); }} noValidate>
                    <div className="st-form-grid">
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
                    <div className="st-form-actions">
                      <button type="submit" className="st-btn primary" disabled={saving === 'address'}>{saving === 'address' ? 'Saving...' : 'Save Address'}</button>
                    </div>
                  </form>
                </section>

                <section className="st-acc-card st-acc-section" aria-labelledby="ro-title">
                  <div className="st-acc-head">
                    <h2 id="ro-title">Recent Orders</h2>
                    <Link to="/orders" className="st-link">View all orders</Link>
                  </div>
                  {recentOrders.length === 0 ? (
                    <p className="st-acc-sub" style={{ marginBottom: 0 }}>You have no orders yet.</p>
                  ) : (
                    <div className="st-table-wrap">
                      <table className="st-table">
                        <thead>
                          <tr><th>Order ID</th><th>Date</th><th>Items</th><th>Total</th><th>Status</th></tr>
                        </thead>
                        <tbody>
                          {recentOrders.map((o) => {
                            const n = itemCount(o);
                            return (
                              <tr key={o.order_number}>
                                <td><Link to={`/orders/${o.order_number}`}>{o.order_number}</Link></td>
                                <td>{formatDateTime(o.created_at).split(',')[0]}</td>
                                <td>{n} {n === 1 ? 'item' : 'items'}</td>
                                <td>{formatRupiah(o.grand_total)}</td>
                                <td><span className={`st-status ${o.status}`}><i aria-hidden="true" />{ORDER_STATUS_LABEL[o.status] || o.status}</span></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}
