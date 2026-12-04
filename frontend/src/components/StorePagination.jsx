// Paginasi sederhana berdasarkan `meta` dari paginatedResponse backend (current_page, last_page)
export default function StorePagination({ meta, onChange }) {
  if (!meta || meta.last_page <= 1) return null;
  const pages = Array.from({ length: meta.last_page }, (_, i) => i + 1);
  return (
    <nav className="st-pagination" aria-label="Pagination">
      <button type="button" className="st-page-btn" disabled={meta.current_page <= 1} onClick={() => onChange(meta.current_page - 1)}>
        Previous
      </button>
      {pages.map((n) => (
        <button
          key={n}
          type="button"
          className={`st-page-btn ${n === meta.current_page ? 'active' : ''}`}
          aria-current={n === meta.current_page ? 'page' : undefined}
          onClick={() => onChange(n)}
        >
          {n}
        </button>
      ))}
      <button type="button" className="st-page-btn" disabled={meta.current_page >= meta.last_page} onClick={() => onChange(meta.current_page + 1)}>
        Next
      </button>
    </nav>
  );
}
