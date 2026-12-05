import { Link } from 'react-router-dom';

// Band judul abu-abu di bawah navbar: breadcrumb, judul, keterangan, dan aksi di kanan (sesuai Figma)
export default function StorePageBand({ crumbs = [], title, sub, count, actions }) {
  return (
    <section className="st-band">
      <div className="cust-container st-band-inner">
        <div>
          {crumbs.length > 0 && (
            <nav className="st-crumbs" aria-label="Breadcrumb">
              {crumbs.map((c, i) => (
                <span key={c.label}>
                  {i > 0 && <span className="st-crumb-sep" aria-hidden="true">&rsaquo;</span>}
                  {c.to ? <Link to={c.to}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
                </span>
              ))}
            </nav>
          )}
          <h1 className="st-band-title">
            {title}
            {count && <span className="st-band-count">{count}</span>}
          </h1>
          {sub && <p className="st-band-sub">{sub}</p>}
        </div>
        {actions && <div className="st-band-actions">{actions}</div>}
      </div>
    </section>
  );
}
