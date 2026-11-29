import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import '../../styles/customer-landing.css';

const FEATURED_PRODUCTS = [
  {
    id: 1,
    name: 'AeroFit Running Tee',
    price: 249000,
    sizes: 'Sizes: S · M · L · XL',
    badge: 'NEW',
    badgeClass: 'new',
    mediaVariant: '',
  },
  {
    id: 2,
    name: 'CoolDry Run Tee',
    price: 389000,
    sizes: 'Sizes: M · L · XL',
    badge: 'PRE-LOVED',
    badgeClass: 'preloved',
    mediaVariant: 'variant-neutral',
  },
  {
    id: 3,
    name: 'Pace Lite Tee',
    price: 279000,
    sizes: 'Sizes: S · M · L',
    badge: 'LIMITED',
    badgeClass: 'limited',
    mediaVariant: '',
  },
  {
    id: 4,
    name: 'Race Day Tee',
    price: 159000,
    sizes: 'Sizes: S · M · L · XL',
    badge: null,
    badgeClass: '',
    mediaVariant: 'variant-neutral',
  },
];

const NEW_ARRIVALS = [
  {
    id: 5,
    name: 'Boxy Run Tee',
    price: 459000,
    sizes: 'Sizes: M · L',
    badge: 'NEW',
    badgeClass: 'new',
    mediaVariant: 'variant-neutral',
  },
  {
    id: 6,
    name: 'Lightweight Run Tee',
    price: 219000,
    sizes: 'Sizes: S · M · L',
    badge: 'NEW',
    badgeClass: 'new',
    mediaVariant: '',
  },
  {
    id: 7,
    name: 'City Run Tee',
    price: 329000,
    sizes: 'Sizes: S · M · L · XL',
    badge: 'NEW',
    badgeClass: 'new',
    mediaVariant: 'variant-neutral',
  },
  {
    id: 8,
    name: 'Seamless Run Tee',
    price: 199000,
    sizes: 'Sizes: XS · S · M',
    badge: 'NEW',
    badgeClass: 'new',
    mediaVariant: '',
  },
];

function TshirtSilhouette({ size = 86 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      <path d="M21.5 11C23.6 14.1 27.4 16 32 16C36.6 16 40.4 14.1 42.5 11L54.5 16.8C55.6 17.3 56.1 18.6 55.6 19.7L51.3 29.2C50.8 30.3 49.5 30.8 48.4 30.3L43 28V50.5C43 52.4 41.4 54 39.5 54H24.5C22.6 54 21 52.4 21 50.5V28L15.6 30.3C14.5 30.8 13.2 30.3 12.7 29.2L8.4 19.7C7.9 18.6 8.4 17.3 9.5 16.8L21.5 11Z" />
    </svg>
  );
}

function RerunDartMark() {
  return (
    <svg width="46" height="28" viewBox="0 0 36 24" fill="none" aria-hidden="true">
      <line x1="2" y1="21.5" x2="19.5" y2="13.2" stroke="var(--color-primary-navy)" strokeWidth="1.25" strokeLinecap="round" />
      <path
        d="M34 5.5L12.5 12.2C15.5 12.6 17.8 13 19.5 13.2C19.3 15.2 18.6 17.7 17.4 20.4C23.5 16.8 29.2 11.7 34 5.5Z"
        fill="var(--color-primary-navy)"
      />
    </svg>
  );
}

function ChevronRightSmall() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 3.5L10.5 8L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function CustomerHome() {
  const navigate = useNavigate();

  const [wishlistIds, setWishlistIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('rerun_customer_wishlist') || '[]');
      return Array.isArray(saved) ? saved.map((item) => (typeof item === 'object' ? item.id : item)) : [];
    } catch {
      return [];
    }
  });

  const toggleWishlist = (product) => {
    try {
      const saved = JSON.parse(localStorage.getItem('rerun_customer_wishlist') || '[]');
      const list = Array.isArray(saved) ? saved : [];
      const exists = list.some((item) => (typeof item === 'object' ? item.id === product.id : item === product.id));

      const updated = exists
        ? list.filter((item) => (typeof item === 'object' ? item.id !== product.id : item !== product.id))
        : [...list, product];

      localStorage.setItem('rerun_customer_wishlist', JSON.stringify(updated));
      setWishlistIds(updated.map((item) => (typeof item === 'object' ? item.id : item)));
      window.dispatchEvent(new Event('rerun-store-updated'));
    } catch {
      // Abaikan jika storage penuh
    }
  };

  const renderProductCard = (product) => {
    const isSaved = wishlistIds.includes(product.id);
    return (
      <div
        key={product.id}
        className="guest-prod-card"
        role="button"
        tabIndex={0}
        onClick={() => navigate(`/product/${product.id}`)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            navigate(`/product/${product.id}`);
          }
        }}
      >
        <div className={`guest-prod-media ${product.mediaVariant}`}>
          {product.badge && (
            <span className={`guest-prod-badge ${product.badgeClass}`}>{product.badge}</span>
          )}

          <button
            type="button"
            className={`guest-prod-wish-btn ${isSaved ? 'is-active' : ''}`}
            title={isSaved ? 'Remove from wishlist' : 'Save to wishlist'}
            aria-label={isSaved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
            onClick={(e) => {
              e.stopPropagation();
              toggleWishlist(product);
            }}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill={isSaved ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.9"
            >
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
          </button>

          <TshirtSilhouette size={86} />
        </div>

        <div className="guest-prod-name">{product.name}</div>
        <div className="guest-prod-price">Rp {product.price.toLocaleString('id-ID')}</div>
        <div className="guest-prod-sizes">{product.sizes}</div>
      </div>
    );
  };

  return (
    <div className="cust-page">
      <CustomerNavbar />

      {/* Section 1: Hero Split */}
      <section className="hero-split">
        <div className="hero-left">
          <div className="hero-left-inner">
            <span className="hero-eyebrow">Running T-Shirts &middot; Built to Move</span>
            <h1 className="hero-title">Find Your Next Favorite Piece.</h1>
            <p className="hero-desc">
              Discover run-ready styles and explore pieces that deserve another story.
            </p>

            <div className="hero-cta-row" style={{ marginBottom: 0 }}>
              <Link to="/shop" className="hero-btn-primary">
                Shop Now
              </Link>
              <Link to="/shop" className="hero-btn-secondary">
                Explore Collection
              </Link>
            </div>
          </div>
        </div>

        <div className="hero-right-visual" aria-hidden="true">
          <span className="hero-floating-tee solid-tee top-right">
            <TshirtSilhouette size={105} />
          </span>
          <div className="hero-glow-ring solid-tee">
            <TshirtSilhouette size={220} />
          </div>
          <span className="hero-floating-tee solid-tee bottom-left">
            <TshirtSilhouette size={95} />
          </span>
        </div>
      </section>

      {/* Section 2: Featured Products */}
      <section className="landing-section">
        <div className="cust-container">
          <div className="home-sec-header-row">
            <div>
              <h2 className="section-heading" style={{ marginBottom: '6px' }}>
                Featured Products
              </h2>
              <p className="section-sub" style={{ marginBottom: 0 }}>
                Top-rated tees from the Re-Run community.
              </p>
            </div>

            <Link to="/shop" className="home-view-all-link">
              <span>View all</span>
              <ChevronRightSmall />
            </Link>
          </div>

          <div className="popular-grid">
            {FEATURED_PRODUCTS.map(renderProductCard)}
          </div>
        </div>
      </section>

      {/* Section 3: New Arrivals */}
      <section className="landing-section bg-muted">
        <div className="cust-container">
          <div className="home-sec-header-row">
            <div>
              <h2 className="section-heading" style={{ marginBottom: '6px' }}>
                New Arrivals
              </h2>
              <p className="section-sub" style={{ marginBottom: 0 }}>
                Fresh in this week &mdash; limited quantities.
              </p>
            </div>

            <Link to="/shop?badge=NEW" className="home-view-all-link">
              <span>See what&apos;s new</span>
              <ChevronRightSmall />
            </Link>
          </div>

          <div className="popular-grid">
            {NEW_ARRIVALS.map(renderProductCard)}
          </div>
        </div>
      </section>

      {/* Section 4: About Re-Run */}
      <section className="landing-section" id="about">
        <div className="cust-container">
          <div className="about-grid">
            <div className="about-brand-card" aria-hidden="true">
              <div className="about-brand-ring">
                <div className="about-logo-circle">
                  <RerunDartMark />
                  <span className="about-logo-text">RERUN</span>
                </div>
              </div>
            </div>

            <div>
              <span className="section-eyebrow">About Re-Run</span>
              <h2 className="section-heading">Pieces that deserve another story.</h2>
              <p className="about-paragraph">
                Re-Run is a running T-shirt store built around one idea: great run gear shouldn&apos;t sit idle. We make retail-grade tees built for every kilometer &mdash; and give them a second run.
              </p>

              <ul className="about-checklist">
                <li>
                  <span className="about-check-icon" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.3">
                      <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span>Engineered for runners &mdash; breathable, quick-dry fabrics</span>
                </li>
                <li>
                  <span className="about-check-icon" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.3">
                      <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span>Clear sizing and honest fabric details</span>
                </li>
                <li>
                  <span className="about-check-icon" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.3">
                      <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span>Simple checkout with secure payment</span>
                </li>
              </ul>

              <Link to="/about" className="home-story-btn">
                Read Our Story
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Section 5: Footer */}
      <CustomerFooter />
    </div>
  );
}