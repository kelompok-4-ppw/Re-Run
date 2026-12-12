import { Link } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import '../../styles/customer-landing.css';
import '../../styles/customer-about.css';

const VALUES = [
  {
    title: 'Performance',
    desc: 'Breathable, quick-dry fabrics tested on every run.',
    icon: <path d="M20 6L9 17l-5-5" />,
  },
  {
    title: 'Honest',
    desc: 'Clear sizing and honest fabric details.',
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4.5M12 16h.01" />
      </>
    ),
  },
  {
    title: 'Durable',
    desc: 'Built to last, wash after wash.',
    icon: (
      <>
        <path d="M21 12a9 9 0 0 0-15.5-6.2L3 8.5" />
        <path d="M3 3.5v5h5" />
        <path d="M3 12a9 9 0 0 0 15.5 6.2L21 15.5" />
        <path d="M21 20.5v-5h-5" />
      </>
    ),
  },
  {
    title: 'Fair',
    desc: 'Fair prices with no hidden fees.',
    icon: <path d="M12 2v20M17 6.5C16 5 14.2 4.5 12 4.5c-2.8 0-4.5 1.3-4.5 3.3 0 4.7 9.5 2.3 9.5 7 0 2-1.9 3.4-5 3.4-2.4 0-4.4-.7-5.5-2.2" />,
  },
];

export default function CustomerAbout() {
  return (
    <div className="cust-page">
      <CustomerNavbar />

      <main>
        {/* Our Story */}
        <section className="about-hero">
          <div className="cust-container about-hero-inner">
            <div className="about-hero-text">
              <span className="about-eyebrow">Our Story</span>
              <h1 className="about-hero-title">Tees made to keep moving.</h1>
              <p className="about-hero-desc">
                Re-Run began with a simple question: why settle for running tees that fall apart
                after a few washes? We make tees that keep up with every run.
              </p>
            </div>

            <div className="about-hero-visual" aria-hidden="true">
              <div className="about-hero-badge">
                <svg width="64" height="40" viewBox="0 0 46 28" fill="none">
                  <path
                    d="M16.5 11.8C25.5 8.8 35 5.8 44.5 2.8C41.2 12.2 34.2 19.6 24.2 24.2C26.8 20.8 27.4 18.2 26.3 16.1L1.2 26.6L25.4 14.8C23.4 13.1 20.4 12.1 16.5 11.8Z"
                    fill="var(--color-primary-navy)"
                  />
                </svg>
                <span>RERUN</span>
              </div>
            </div>
          </div>
        </section>

        {/* Brand Story */}
        <section className="about-story-section">
          <div className="cust-container about-story">
            <div className="about-story-visual" aria-hidden="true">
              <svg width="150" height="150" viewBox="0 0 64 64" fill="none" stroke="#c5cedd" strokeWidth="1.2" strokeLinejoin="round">
                <path d="M21.5 11C23.6 14.1 27.4 16 32 16C36.6 16 40.4 14.1 42.5 11L54.5 16.8C55.6 17.3 56.1 18.6 55.6 19.7L51.3 29.2C50.8 30.3 49.5 30.8 48.4 30.3L43 28V50.5C43 52.4 41.4 54 39.5 54H24.5C22.6 54 21 52.4 21 50.5V28L15.6 30.3C14.5 30.8 13.2 30.3 12.7 29.2L8.4 19.7C7.9 18.6 8.4 17.3 9.5 16.8L21.5 11Z" />
              </svg>
            </div>

            <div className="about-story-text">
              <span className="about-eyebrow">Brand Story</span>
              <h2 className="about-heading">Built on quality, not on trends.</h2>
              <p className="about-paragraph">
                Founded in Jakarta in 2024, Re-Run designs running T-shirts with breathable fabrics,
                flatlock seams, and honest sizing. Every tee is tested on real runs, from morning
                jogs to race day.
              </p>
              <p className="about-paragraph">
                Every order is packed with care and shipped within two days &mdash; because good
                style should be easy.
              </p>
            </div>
          </div>
        </section>

        {/* Quote */}
        <section className="about-quote-section">
          <div className="cust-container about-quote">
            <p className="about-quote-text">&ldquo;Wear it again. Wear it better.&rdquo;</p>
            <p className="about-quote-sub">
              Our philosophy is simple: fewer, better tees, worn for longer. Running is a habit, not
              a season.
            </p>
          </div>
        </section>

        {/* Values */}
        <section className="about-values-section">
          <div className="cust-container">
            <h2 className="about-values-heading">What we stand for</h2>
            <div className="about-values-grid">
              {VALUES.map((v) => (
                <div className="about-value-card" key={v.title}>
                  <span className="about-value-icon" aria-hidden="true">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {v.icon}
                    </svg>
                  </span>
                  <h3 className="about-value-title">{v.title}</h3>
                  <p className="about-value-desc">{v.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="about-cta">
          <div className="cust-container about-cta-inner">
            <h2 className="about-cta-title">Ready to find your next favorite tee?</h2>
            <Link to="/shop" className="about-cta-btn">
              Shop Now
            </Link>
          </div>
        </section>
      </main>

      <CustomerFooter />
    </div>
  );
}
