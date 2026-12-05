import { Link } from 'react-router-dom';
import Logo from './Logo';

// Header minimal untuk Checkout, Payment, dan Payment Expired (sesuai Figma)
export default function CheckoutHeader({ label = 'Secure checkout' }) {
  return (
    <header className="st-co-header">
      <div className="cust-container st-co-header-inner">
        <Link to="/home" aria-label="Re-Run home"><Logo /></Link>
        <span className="st-co-secure">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          {label}
        </span>
      </div>
    </header>
  );
}
