import { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import CheckoutHeader from '../../components/CheckoutHeader';
import CustomerFooter from '../../components/CustomerFooter';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest } from '../../services/api';
import { clearCartAfterPaid } from '../../services/checkout';

export default function CustomerPaymentExpired() {
  const { orderNumber } = useParams();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);

  // Pastikan statusnya memang gagal/kedaluwarsa; jika ternyata lunas atau masih menunggu, arahkan ke halaman yang tepat
  useEffect(() => {
    let cancelled = false;
    apiRequest(`/payments/${encodeURIComponent(orderNumber)}/status`).then((r) => {
      if (cancelled) return;
      if (r.ok) {
        if (r.data.payment_status === 'paid') {
          clearCartAfterPaid();
          navigate(`/order-success/${encodeURIComponent(orderNumber)}`, { replace: true });
          return;
        }
        if (r.data.payment_status === 'unpaid' && r.data.status !== 'cancelled') {
          navigate(`/payment/${encodeURIComponent(orderNumber)}`, { replace: true });
          return;
        }
      }
      setReady(true);
    });
    return () => { cancelled = true; };
  }, [orderNumber, navigate]);

  return (
    <div className="cust-page">
      <CheckoutHeader label="Secure payment" />
      <main className="st-main bg-muted">
        <div className="cust-container">
          {!ready ? (
            <div className="st-skeleton" style={{ aspectRatio: '3 / 1' }} aria-busy="true" />
          ) : (
            <div className="st-exp">
              <div className="st-exp-icon" aria-hidden="true">
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
              </div>
              <h1 className="st-exp-title">Payment time expired.</h1>
              <p className="st-exp-sub">We didn&rsquo;t receive your payment in time, so order #{orderNumber} was cancelled. Your items are still in your cart.</p>
              <div className="st-ok-actions">
                <Link to="/checkout" className="st-btn primary">Try Again</Link>
                <Link to="/cart" className="st-btn outline">Back to Cart</Link>
              </div>
            </div>
          )}
        </div>
      </main>
      <CustomerFooter />
    </div>
  );
}
