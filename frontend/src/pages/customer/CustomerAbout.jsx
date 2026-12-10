import { Link } from 'react-router-dom';
import CustomerNavbar from '../../components/CustomerNavbar';
import CustomerFooter from '../../components/CustomerFooter';
import '../../styles/customer-landing.css';
import '../../styles/customer-about.css';

const VALUES = [
  {
    title: 'Performance',
    desc: 'Breathable, quick-dry fabrics tested on every run.',
    icon: <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />,
  },
  {
    title: 'Honest',
    desc: 'Clear sizing and honest fabric details.',
    icon: <path d="M20 6L9 17l-5-5" />,
  },
  {
    title: 'Durable',
    desc: 'Built to last, wash after wash.',
    icon: <path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-4z" />,
  },
  {
    title: 'Fair',
    desc: 'Fair prices with no hidden fees.',
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9 12h6M12 9v6" />
      </>
    ),
  },
];

export default function CustomerAbout() {
  return (
    <div className="cust-page">
      <CustomerNavbar />

      <main>
        <section className="about-hero">
          <div className="cust-container about-hero-inner">
            <span className="section-eyebrow">Our Story</span>
            <h1 className="about-hero-title">Tees made to keep moving.</h1>
            <p className="about-hero-desc">
              Re-Run began with a simple question: why settle for running tees that fall apart
              after a few washes? We make tees that keep up with every run.
            </p>
          </div>
        </section>

        <section className="landing-section">
          <div className="cust-container about-story">
            <div className="about-story-text">
              <span className="section-eyebrow">Brand Story</span>
              <h2 className="section-heading">Built on quality, not on trends.</h2>
              <p className="about-paragraph">
                Founded in Jakarta in 2024, Re-Run designs running T-shirts with breathable
                fabrics, flatlock seams, and honest sizing. Every tee is tested on real runs,
                from morning jogs to race day.
              </p>
              <p className="about-paragraph">
                Every order is packed with care and shipped within two days, because good style
                should be easy.
              </p>
            </div>

            <blockquote className="about-quote">
              <p className="about-quote-text">&ldquo;Wear it again. Wear it better.&rdquo;</p>
              <p className="about-quote-sub">
                Our philosophy is simple: fewer, better tees, worn for longer. Running is a
                habit, not a season.
              </p>
            </blockquote>
          </div>
        </section>

        <section className="landing-section about-values-section">
          <div className="cust-container">
            <h2 className="section-heading about-values-heading">What we stand for</h2>
            <div className="about-values-grid">
              {VALUES.map((v) => (
                <div className="about-value-card" key={v.title}>
                  <span className="about-value-icon" aria-hidden="true">
                    <svg
                      width="20"
                      height="20"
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

        <section className="about-cta">
          <div className="cust-container about-cta-inner">
            <h2 className="about-cta-title">Ready to find your next favorite tee?</h2>
            <Link to="/shop" className="hero-btn-primary">
              Shop Now
            </Link>
          </div>
        </section>
      </main>

      <CustomerFooter />
    </div>
  );
}
