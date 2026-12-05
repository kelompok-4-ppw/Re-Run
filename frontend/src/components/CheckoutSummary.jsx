import { TshirtSilhouette } from './StoreProductCard';
import { formatRupiah } from '../services/api';

// Kartu "Order Summary" abu-abu di kolom kanan Checkout & Payment
export default function CheckoutSummary({ lines, subtotal, discount = 0, promoCode, total, children }) {
  return (
    <section className="st-co-summary" aria-label="Order summary">
      <h2 className="st-co-summary-title">Order Summary</h2>
      <div className="st-co-lines">
        {lines.map((l) => (
          <div key={l.key} className="st-co-line">
            <div className="st-co-thumb">
              <TshirtSilhouette size={26} />
              {l.image && <img src={l.image} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
            </div>
            <div className="st-co-line-info">
              <strong>{l.name}</strong>
              <span>Size {l.size} &middot; Qty {l.qty}</span>
            </div>
            <span className="st-co-line-price">{formatRupiah(l.price)}</span>
          </div>
        ))}
      </div>
      <div className="st-sum-row"><span>Subtotal</span><strong>{formatRupiah(subtotal)}</strong></div>
      {discount > 0 && (
        <div className="st-sum-row discount"><span>Discount{promoCode ? ` (${promoCode})` : ''}</span><strong>&minus;{formatRupiah(discount)}</strong></div>
      )}
      <div className="st-sum-row"><span>Shipping</span><strong>Included</strong></div>
      <div className="st-sum-row total"><span>Total</span><strong>{formatRupiah(total)}</strong></div>
      {children}
    </section>
  );
}
