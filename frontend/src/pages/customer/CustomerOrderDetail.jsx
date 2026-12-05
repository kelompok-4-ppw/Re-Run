import { useState, useEffect, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, formatRupiah } from '../../services/api';
import {
  ORDER_STATUS_LABEL,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
  formatDateTime,
  isLoggedIn,
} from '../../services/store';

// Detail pesanan. Alamat ini juga dipakai backend sebagai callback e-wallet: {FRONTEND_URL}/orders/{order_number}
export default function CustomerOrderDetail() {
  const { orderNumber } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusNote, setStatusNote] = useState(null); // { ok, text }

  const load = useCallback(async () => {
    // GET /orders/{order_number}
    const r = await apiRequest(`/orders/${encodeURIComponent(orderNumber)}`);
    setLoading(false);
    if (!r.ok) {
      if (r.status === 404) setNotFound(true);
      else setError(r.message);
      return;
    }
    setOrder(r.data);
  }, [orderNumber]);

  useEffect(() => {
    setLoading(true);
    setError('');
    setNotFound(false);
    load();
  }, [load]);

  // GET /payments/{order_number}/status : sinkron status terbaru dari Midtrans
  const handleCheckStatus = async () => {
    setChecking(true);
    setStatusNote(null);
    const r = await apiRequest(`/payments/${encodeURIComponent(orderNumber)}/status`);
    if (!r.ok) {
      setChecking(false);
      setStatusNote({ ok: false, text: r.message });
      return;
    }
    await load();
    setChecking(false);
    setStatusNote({
      ok: true,
      text: `Payment status: ${PAYMENT_STATUS_LABEL[r.data.payment_status] || r.data.payment_status}.`,
    });
  };

  const payment = order?.payment;
  const method = payment?.payment_method || order?.payment_method;

  return (
    <div className="cust-page">
      <CustomerNavbar />

      <main className="st-main bg-muted">
        <div className="cust-container">
          {isLoggedIn() && (
            <nav className="st-breadcrumb" aria-label="Breadcrumb">
              <Link to="/orders">My Orders</Link><span>/</span>{orderNumber}
            </nav>
          )}

          {loading ? (
            <div className="st-skeleton" style={{ aspectRatio: '3 / 1' }} aria-busy="true" />
          ) : notFound ? (
            <div className="st-empty">
              <h3>Order not found</h3>
              <p>Please check the order number and try again.</p>
              <Link to="/shop" className="st-btn primary">Back to Shop</Link>
            </div>
          ) : error ? (
            <div className="st-alert error" role="alert">{error}</div>
          ) : order ? (
            <>
              <div className="st-head">
                <div>
                  <h1 className="section-heading">Order {order.order_number}</h1>
                  <p className="section-sub">Placed on {formatDateTime(order.created_at)}</p>
                </div>
                <div className="st-badges">
                  <span className={`st-badge ${order.status}`}>{ORDER_STATUS_LABEL[order.status] || order.status}</span>
                  <span className={`st-badge ${order.payment_status}`}>{PAYMENT_STATUS_LABEL[order.payment_status] || order.payment_status}</span>
                </div>
              </div>

              <div className="st-two-col">
                <div>
                  <section className="st-card">
                    <h2 className="st-card-title">Items</h2>
                    {(order.items || []).map((i) => (
                      <div key={i.id} className="st-line">
                        <span>
                          {i.product?.slug ? <Link to={`/product/${i.product.slug}`} className="st-cart-name">{i.product_name}</Link> : i.product_name}
                          <span style={{ color: 'var(--color-text-secondary)' }}> &middot; Size {i.variant_size} &times; {i.quantity}</span>
                        </span>
                        <strong>{formatRupiah(i.line_total)}</strong>
                      </div>
                    ))}
                  </section>

                  <section className="st-card">
                    <h2 className="st-card-title">Shipping Information</h2>
                    <div className="st-kv">
                      <div>{order.name}</div>
                      <div><span>{order.email} &middot; {order.phone}</span></div>
                      <div><span>{order.address}, {order.city} {order.postal_code}</span></div>
                      {order.notes && <div><span>Notes: {order.notes}</span></div>}
                    </div>
                  </section>

                  {(order.histories || []).length > 0 && (
                    <section className="st-card">
                      <h2 className="st-card-title">Order Timeline</h2>
                      <ul className="st-timeline">
                        {[...order.histories].reverse().map((h) => (
                          <li key={h.id}>
                            <strong>{ORDER_STATUS_LABEL[h.status] || h.status} &middot; {PAYMENT_STATUS_LABEL[h.payment_status] || h.payment_status}</strong>
                            {h.note && <div>{h.note}</div>}
                            <div>{formatDateTime(h.created_at)}</div>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>

                <aside>
                  <section className="st-card">
                    <h2 className="st-card-title">Payment Summary</h2>
                    <div className="st-sum-row"><span>Subtotal</span><strong>{formatRupiah(order.subtotal)}</strong></div>
                    {order.discount_amount > 0 && (
                      <div className="st-sum-row discount"><span>Discount{order.promo_code ? ` (${order.promo_code})` : ''}</span><strong>&minus;{formatRupiah(order.discount_amount)}</strong></div>
                    )}
                    <div className="st-sum-row"><span>Shipping</span><strong>{formatRupiah(order.shipping_cost)}</strong></div>
                    <div className="st-sum-row total"><span>Total</span><strong>{formatRupiah(order.grand_total)}</strong></div>
                  </section>

                  <section className="st-card">
                    <h2 className="st-card-title">Payment</h2>
                    <div className="st-kv">
                      <div><span>Method: </span>{PAYMENT_METHOD_LABEL[method] || method || '-'}</div>
                      {payment?.va_number && <div><span>Virtual account / bill key: </span><strong>{payment.va_number}</strong></div>}
                      {payment?.expired_at && order.payment_status === 'unpaid' && <div><span>Pay before: </span>{formatDateTime(payment.expired_at)}</div>}
                      {payment?.paid_at && <div><span>Paid at: </span>{formatDateTime(payment.paid_at)}</div>}
                    </div>

                    {order.payment_status === 'unpaid' && payment?.instructions?.steps && (
                      <>
                        <p style={{ fontSize: 13.5, fontWeight: 700, marginTop: 12 }}>{payment.instructions.title}</p>
                        <ol className="st-steps">
                          {payment.instructions.steps.map((s) => <li key={s}>{s}</li>)}
                        </ol>
                      </>
                    )}

                    {statusNote && (
                      <div className={`st-alert ${statusNote.ok ? 'success' : 'error'}`} role={statusNote.ok ? 'status' : 'alert'} style={{ marginTop: 14, marginBottom: 0 }}>
                        {statusNote.text}
                      </div>
                    )}

                    {order.payment_status === 'unpaid' && order.status !== 'cancelled' && (
                      <Link to={`/payment/${encodeURIComponent(order.order_number)}`} className="st-btn outline block" style={{ marginTop: 14 }}>Continue Payment</Link>
                    )}

                    {order.payment_status === 'unpaid' && (
                      <button type="button" className="st-btn primary block" style={{ marginTop: 14 }} disabled={checking} onClick={handleCheckStatus}>
                        {checking ? 'Checking...' : 'Check Payment Status'}
                      </button>
                    )}
                  </section>
                </aside>
              </div>
            </>
          ) : null}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}
