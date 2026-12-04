import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import StorePagination from '../../components/StorePagination';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, formatRupiah } from '../../services/api';
import { ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, formatDateTime, isLoggedIn } from '../../services/store';

const TABS = [{ value: '', label: 'All' }, ...Object.entries(ORDER_STATUS_LABEL).map(([value, label]) => ({ value, label }))];

export default function CustomerOrders() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const page = Number(params.get('page')) || 1;

  const [orders, setOrders] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const setParam = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries({ page: '', ...changes }).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) next.delete(k);
      else next.set(k, String(v));
    });
    setParams(next);
  };

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate('/login', { replace: true });
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    // GET /orders
    apiRequest('/orders', { auth: 'customer', params: { status, page, per_page: 10 } }).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        setOrders([]);
        setMeta(null);
        setError(r.message);
        return;
      }
      setOrders(r.data || []);
      setMeta(r.meta || null);
    });
    return () => {
      cancelled = true;
    };
  }, [status, page, navigate]);

  return (
    <div className="cust-page">
      <CustomerNavbar />

      <main className="st-main bg-muted">
        <div className="cust-container">
          <div className="st-head">
            <div>
              <h1 className="section-heading">My Orders</h1>
              <p className="section-sub">Track your purchases and payment status.</p>
            </div>
          </div>

          <div className="st-tabs" role="group" aria-label="Order status">
            {TABS.map((t) => (
              <button key={t.value} type="button" className={`st-chip ${status === t.value ? 'active' : ''}`} onClick={() => setParam({ status: t.value })}>
                {t.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="st-skeleton" style={{ aspectRatio: '4 / 1' }} aria-busy="true" />
          ) : error ? (
            <div className="st-alert error" role="alert">{error}</div>
          ) : orders.length === 0 ? (
            <div className="st-empty">
              <h3>No orders yet</h3>
              <p>{status ? 'There are no orders with this status.' : 'When you place an order, it will show up here.'}</p>
              <Link to="/shop" className="st-btn primary">Start Shopping</Link>
            </div>
          ) : (
            <>
              {orders.map((o) => (
                <article key={o.order_number} className="st-order-card">
                  <div className="st-order-top">
                    <div>
                      <div className="st-order-no">{o.order_number}</div>
                      <div className="st-order-date">{formatDateTime(o.created_at)}</div>
                    </div>
                    <div className="st-badges">
                      <span className={`st-badge ${o.status}`}>{ORDER_STATUS_LABEL[o.status] || o.status}</span>
                      <span className={`st-badge ${o.payment_status}`}>{PAYMENT_STATUS_LABEL[o.payment_status] || o.payment_status}</span>
                    </div>
                  </div>
                  <div className="st-order-items">
                    {(o.items || []).slice(0, 2).map((i) => `${i.product_name} (${i.variant_size}) × ${i.quantity}`).join(', ')}
                    {o.items_count > 2 && ` and ${o.items_count - 2} more`}
                  </div>
                  <div className="st-order-foot">
                    <div className="st-order-total">{formatRupiah(o.grand_total)}</div>
                    <Link to={`/orders/${o.order_number}`} className="st-btn outline sm">View Details</Link>
                  </div>
                </article>
              ))}
              <StorePagination meta={meta} onChange={(n) => setParam({ page: n })} />
            </>
          )}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}
