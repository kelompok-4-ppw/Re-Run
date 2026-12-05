import { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import { TshirtSilhouette } from '../../components/StoreProductCard';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, formatRupiah } from '../../services/api';
import { ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, formatDateTime, productImage } from '../../services/store';
import { clearCartAfterPaid } from '../../services/checkout';

export default function CustomerOrderSuccess() {
  const { orderNumber } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // GET /orders/{order_number}
    apiRequest(`/orders/${encodeURIComponent(orderNumber)}`).then((r) => {
      if (cancelled) return;
      if (!r.ok) {
        setLoading(false);
        if (r.status === 404) setNotFound(true);
        else setError(r.message);
        return;
      }
      const o = r.data;
      // Halaman ini hanya untuk pesanan lunas; selain itu arahkan ke langkah yang benar
      if (o.payment_status === 'unpaid') {
        navigate(`/payment/${encodeURIComponent(orderNumber)}`, { replace: true });
        return;
      }
      if (['expired', 'failed'].includes(o.payment_status)) {
        navigate(`/payment/${encodeURIComponent(orderNumber)}/expired`, { replace: true });
        return;
      }
      if (o.payment_status === 'paid') clearCartAfterPaid();
      setOrder(o);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [orderNumber, navigate]);

  const method = order?.payment?.payment_method || order?.payment_method;
  const methodLabel = PAYMENT_METHOD_LABEL[method] || method || '-';

  return (
    <div className="cust-page">
      <CustomerNavbar />
      <main className="st-main bg-muted">
        <div className="cust-container">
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
            <div className="st-ok">
              <div className="st-ok-icon" aria-hidden="true">
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </div>
              <h1 className="st-ok-title">Your Order Has Been Placed!</h1>
              <p className="st-ok-sub">Thank you for shopping with Re-Run.</p>
              <div className="st-ok-pills">
                <span className="st-ok-id">Order ID <strong>#{order.order_number}</strong></span>
                <span className={`st-badge ${order.status}`}>{ORDER_STATUS_LABEL[order.status] || order.status}</span>
              </div>

              <section className="st-card st-ok-card">
                <h2 className="st-co-h">Order Details</h2>
                <div className="st-ok-meta">
                  <div><span>Order date</span><strong>{formatDateTime(order.created_at)}</strong></div>
                  <div><span>Payment</span><strong>{methodLabel} &middot; {order.payment_status === 'paid' ? 'Paid' : 'Refunded'}</strong></div>
                  <div className="full"><span>Ship to</span><strong>{order.name}</strong><em>{order.address}, {order.city} {order.postal_code}</em></div>
                </div>

                <div className="st-ok-items">
                  {(order.items || []).map((i) => {
                    const img = productImage(i.product);
                    return (
                      <div key={i.id} className="st-co-line">
                        <div className="st-co-thumb">
                          <TshirtSilhouette size={26} />
                          {img && <img src={img} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                        </div>
                        <div className="st-co-line-info">
                          <strong>{i.product_name}</strong>
                          <span>Size {i.variant_size} &middot; Qty {i.quantity}</span>
                        </div>
                        <span className="st-co-line-price">{formatRupiah(i.line_total)}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="st-sum-row total"><span>Total price</span><strong>{formatRupiah(order.grand_total)}</strong></div>
              </section>

              <div className="st-ok-actions">
                <Link to="/shop" className="st-btn primary">Continue Shopping</Link>
                <Link to="/home" className="st-btn outline">Back to Home</Link>
              </div>
              <p className="st-ok-track">Track this order any time at <Link to={`/orders/${encodeURIComponent(order.order_number)}`}>order details</Link>.</p>
            </div>
          ) : null}
        </div>
      </main>
      <CustomerFooter />
    </div>
  );
}
